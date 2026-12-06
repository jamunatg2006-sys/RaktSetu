"""FastAPI app: all /api routes + SSE stream + /api/ai/* (Groq w/ mock fallback)."""
import uuid, random, json, asyncio, os, hashlib, hmac, base64
from datetime import datetime, timedelta
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from .store import init, db, q_all, audit, engine, to_dict, Site, Unit, User, Request, Transfer, Agent, Task, Ledger, AIAction, Manifest, TemperatureLog, Notification, StockEvent
from .seed import seed
from . import logic
from . import ai_service
from . import routing

app = FastAPI(title="Blood & Platelet Exchange API")
_raw_origins = os.getenv("CORS_ORIGINS") or os.getenv("FRONTEND_ORIGIN") or "https://raktsetu-chi.vercel.app/"
_origins = [o.strip().rstrip("/") for o in _raw_origins.split(",") if o.strip()]
_allow_all = "*" in _origins or not _origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_all else _origins,
    allow_credentials=not _allow_all,
    allow_methods=["*"],
    allow_headers=["*"],
)
init()
try:
    if not q_all("sites"):
        seed("demo")
except Exception:
    pass

VERSION = {"n": 0}
def bump(): VERSION["n"] += 1
def units_map():
    m = {}
    for u in q_all("units"): m.setdefault(u["site_id"], []).append(u)
    return m
def site_dict():
    return {s["id"]: s for s in q_all("sites")}

# ---------- auth ----------
AUTH_SECRET = os.getenv("AUTH_SECRET", "raktsetu-demo-secret").encode()

def _hash_pw(pw: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), b"raktsetu-salt", 10000).hex()

def _make_token(payload: dict) -> str:
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
    sig = hmac.new(AUTH_SECRET, raw.encode(), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"

def _verify_token(token: str) -> dict | None:
    try:
        raw, sig = token.split(".", 1)
        expected = hmac.new(AUTH_SECRET, raw.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        return json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
    except Exception:
        return None

class RegisterIn(BaseModel):
    email: str
    password: str
    role: str  # hospital | bank | admin
    site_id: str = ""

class LoginIn(BaseModel):
    email: str
    password: str

@app.post("/api/auth/register")
def auth_register(body: RegisterIn):
    email = body.email.strip().lower()
    role = body.role.strip().lower()
    if role not in ("hospital", "bank", "admin"):
        raise HTTPException(400, "Role must be hospital, bank, or admin")
    if "@" not in email or len(body.password) < 4:
        raise HTTPException(400, "Valid email and password (min 4 chars) required")
    default_site = "hosp-1" if role == "hospital" else "bank-a"
    site_id = body.site_id or default_site
    uid = "u-" + uuid.uuid4().hex[:8]
    with db() as s:
        if s.query(User).filter_by(email=email).first():
            raise HTTPException(409, "An account with this email already exists")
        s.add(User(id=uid, email=email, password_hash=_hash_pw(body.password), site_id=site_id, role=role, language="en"))
    user_out = {"id": uid, "email": email, "role": role, "site_id": site_id}
    audit(email, "auth.register", role)
    return {"token": _make_token(user_out), "user": user_out}

@app.post("/api/auth/login")
def auth_login(body: LoginIn):
    email = body.email.strip().lower()
    pw_hash = _hash_pw(body.password)
    with db() as s:
        u = s.query(User).filter_by(email=email).first()
        if not u or not hmac.compare_digest(u.password_hash or "", pw_hash):
            raise HTTPException(401, "Invalid email or password")
        user_out = {"id": u.id, "email": u.email, "role": u.role, "site_id": u.site_id}
    audit(email, "auth.login", user_out["role"])
    return {"token": _make_token(user_out), "user": user_out}

@app.get("/api/auth/me")
def auth_me(authorization: str = Header(default="")):
    token = authorization.replace("Bearer ", "").strip()
    data = _verify_token(token)
    if not data:
        raise HTTPException(401, "Invalid or expired session")
    return {"user": data}

# ---------- core ----------
@app.get("/api/sites")
def sites(): return q_all("sites")

@app.post("/api/sites/{sid}/refresh")
def refresh_site(sid: str):
    with db() as s:
        site = s.query(Site).filter_by(id=sid).first()
        if not site: raise HTTPException(404, "site not found")
        site.last_updated = datetime.now().isoformat()
    audit("bank", "site.stock-refreshed", sid)
    bump()
    return {"ok": True, "site_id": sid}

class SiteSettings(BaseModel):
    daily_demand: float | None = None
    safety_stock: int | None = None

@app.post("/api/sites/{sid}/settings")
def update_site_settings(sid: str, body: SiteSettings, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    if x_role in ("hospital", "agent"):
        raise HTTPException(403, "Only blood bank or admin staff can update site settings")
    if x_role == "bank" and x_site_id and x_site_id != sid:
        raise HTTPException(403, "Cannot modify another blood bank's settings")
    with db() as s:
        site = s.query(Site).filter_by(id=sid).first()
        if not site:
            raise HTTPException(404, "site not found")
        if body.daily_demand is not None:
            if body.daily_demand < 0:
                raise HTTPException(400, "daily_demand must be >= 0")
            site.daily_demand = float(body.daily_demand)
        if body.safety_stock is not None:
            if body.safety_stock < 0:
                raise HTTPException(400, "safety_stock must be >= 0")
            site.safety_stock = int(body.safety_stock)
        site.last_updated = datetime.now().isoformat()
        out = to_dict(site)
    audit("bank", "site.settings-updated", sid, f"demand={out['daily_demand']}, safety={out['safety_stock']}")
    bump()
    return {"ok": True, "site": out}

@app.get("/api/units")
def units(site_id: str = ""):
    all_u = q_all("units")
    now = datetime.now()
    for u in all_u:
        if u["status"] == "available" and logic.days_left(u["expires_at"], now) <= 0:
            u["status"] = "expired"
    return [u for u in all_u if not site_id or u["site_id"] == site_id]

SHELF_DEFAULTS = {"platelet": 5, "rdp": 5, "sdp": 5, "redcell": 35, "prbc": 35, "ffp": 365}

class UnitAdd(BaseModel):
    site_id: str
    component: str = "platelet"
    abo_rh: str = "O+"
    quantity: int = 1
    added_at: str = ""
    expires_at: str = ""
    needs_fresh: bool = False

@app.post("/api/units")
def add_units(body: UnitAdd, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    if x_role in ("hospital", "agent"):
        raise HTTPException(403, "Only blood bank or admin staff can add inventory")
    if x_role == "bank" and x_site_id and x_site_id != body.site_id:
        raise HTTPException(403, "Cannot modify another blood bank's stock")
    if body.quantity < 1 or body.quantity > 50:
        raise HTTPException(400, "Quantity must be between 1 and 50")
    now = datetime.now()
    added = body.added_at or now.isoformat()
    comp_key = body.component.lower()
    if body.expires_at:
        exp_iso = body.expires_at
    else:
        exp_iso = (now + timedelta(days=SHELF_DEFAULTS.get(comp_key, 5))).isoformat()
    created = []
    with db() as s:
        site = s.query(Site).filter_by(id=body.site_id).first()
        if not site:
            raise HTTPException(404, "site not found")
        site.last_updated = now.isoformat()
        for _ in range(body.quantity):
            uid = "u-" + uuid.uuid4().hex[:6]
            u = Unit(
                id=uid, site_id=body.site_id, origin_site_id=body.site_id,
                component=body.component, abo_rh=body.abo_rh,
                added_at=added, expires_at=exp_iso, status="available",
                needs_fresh=1 if body.needs_fresh else 0,
                tti_cleared=1, tti_report_ref=f"TTI-SIM-{uid[-4:].upper()}",
            )
            s.add(u)
            s.add(StockEvent(
                site_id=body.site_id, unit_id=uid, event_type="added",
                component=body.component, abo_rh=body.abo_rh, quantity=1,
                detail=f"Added exp {exp_iso[:10]}", ts=now.isoformat(),
            ))
            created.append(uid)
    audit("bank", "unit.added", body.site_id, f"{body.quantity}x {body.component} {body.abo_rh}")
    bump()
    return {"ok": True, "created": created}

@app.post("/api/units/{uid}/status")
def update_unit_status(uid: str, body: dict, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    new_status = body.get("status", "")
    if new_status not in ("available", "reserved", "issued", "expired", "quarantined", "transferred", "discarded"):
        raise HTTPException(400, "Invalid unit status")
    if x_role in ("hospital", "agent"):
        raise HTTPException(403, "Only blood bank or admin staff can update inventory")
    with db() as s:
        u = s.query(Unit).filter_by(id=uid).first()
        if not u:
            raise HTTPException(404, "unit not found")
        if x_role == "bank" and x_site_id and u.site_id != x_site_id:
            raise HTTPException(403, "Cannot modify another blood bank's stock")
        old = u.status
        u.status = new_status
        site = s.query(Site).filter_by(id=u.site_id).first()
        if site:
            site.last_updated = datetime.now().isoformat()
        s.add(StockEvent(
            site_id=u.site_id, unit_id=uid, event_type=new_status,
            component=u.component, abo_rh=u.abo_rh, quantity=1,
            detail=f"{old} -> {new_status}", ts=datetime.now().isoformat(),
        ))
    audit("bank", f"unit.{new_status}", uid)
    bump()
    return {"ok": True, "unit_id": uid, "status": new_status}

@app.get("/api/stock-history")
def stock_history(site_id: str = "", x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    if x_role in ("hospital", "agent"):
        raise HTTPException(403, "Private bank stock history is restricted")
    target = x_site_id if (x_role == "bank" and x_site_id) else site_id
    rows = q_all("stock_events")
    if target:
        rows = [r for r in rows if r["site_id"] == target]
    return list(reversed(rows))[:100]

@app.get("/api/forecast")
def forecast(site_id: str, component: str = "platelet", days: int = 7):
    s = next((x for x in q_all("sites") if x["id"] == site_id), None)
    if not s: raise HTTPException(404, "site not found")
    return {"site": site_id, "component": component, "points": logic.forecast(s["daily_demand"], days)}

@app.get("/api/recommendations")
def recs():
    sites = q_all("sites"); now = datetime.now()
    r = logic.propose(sites, units_map(), now, ledger=q_all("ledger"))
    nm = {s["id"]: s["name"] for s in sites}
    for x in r:
        x["from_name"] = nm.get(x["from_site"]); x["to_name"] = nm.get(x["to_site"])
    return r

@app.get("/api/wastage/predict")
def predict_wastage_api(site_id: str = "", abo_rh: str = "", component: str = "", risk_level: str = "", horizon: str = "7d"):
    if horizon not in ("24h", "48h", "72h", "7d"):
        raise HTTPException(400, "horizon must be 24h, 48h, 72h, or 7d")
    sites = q_all("sites")
    um = units_map()
    now = datetime.now()
    events = q_all("stock_events")
    rec_list = logic.propose(sites, um, now, max_per_day=10, ledger=q_all("ledger"))
    out = logic.predict_wastage(sites, um, now, stock_events=events, recs=rec_list, horizon=horizon)
    filtered_units = out["units"]
    if site_id:
        filtered_units = [u for u in filtered_units if u["site_id"] == site_id]
    if abo_rh:
        filtered_units = [u for u in filtered_units if u["abo_rh"] == abo_rh]
    if component:
        filtered_units = [u for u in filtered_units if u["component"] == component]
    if risk_level:
        filtered_units = [u for u in filtered_units if u["risk_level"] == risk_level]
    if horizon != "7d":
        filtered_units = [u for u in filtered_units if u["within_horizon"]]
    out["filtered_units"] = filtered_units
    return out

@app.post("/api/wastage/predict/refresh")
def refresh_wastage_api(horizon: str = "7d"):
    res = predict_wastage_api(horizon=horizon)
    bump()
    return res

@app.post("/api/recommendations/explain")
def explain_rec_api(body: dict = {}):
    sites = q_all("sites")
    um = units_map()
    now = datetime.now()
    nm = {s["id"]: s["name"] for s in sites}
    stale_sites = [s["name"] for s in sites if s.get("type") != "hospital" and logic.is_site_stale(s, now)]
    rec_list = logic.propose(sites, um, now, max_per_day=10, ledger=q_all("ledger"))
    for x in rec_list:
        x["from_name"] = nm.get(x["from_site"], x["from_site"])
        x["to_name"] = nm.get(x["to_site"], x["to_site"])

    matched = None
    if body.get("type") != "do_nothing" and body.get("from_site"):
        matched = next(
            (r for r in rec_list
             if r["from_site"] == body.get("from_site")
             and r["to_site"] == body.get("to_site")
             and r["component"] == body.get("component", r["component"])
             and (not body.get("type") or r["type"] == body.get("type"))),
            None,
        )
    elif rec_list and body.get("type") != "do_nothing":
        matched = rec_list[0]

    explanation = ai_service.explain_redistribution(matched, {"stale_sites": stale_sites})
    _log_ai(
        "redistribution-explainer",
        json.dumps({"from": body.get("from_site", ""), "to": body.get("to_site", ""), "type": explanation["recommendation_type"]}),
        ["propose", "explain_redistribution"],
        {"unit_ids": explanation.get("selected_unit_ids", []), "llm_used": explanation.get("llm_used")},
        "en",
    )
    return explanation

class Decide(BaseModel):
    from_site: str; to_site: str; component: str = "platelet"; units: int = 2
    return_units: int = 0; type: str = "give"; reason: str = ""

@app.post("/api/recommendations/approve")
def approve(d: Decide):
    tid = "t-" + uuid.uuid4().hex[:8]
    is_swap = d.type == "swap" and d.return_units > 0
    is_take_back = d.type == "take_back"
    net_owed = max(0, d.units - d.return_units)
    lid = None
    with db() as s:
        s.add(Transfer(
            id=tid, from_site=d.from_site, to_site=d.to_site, units=d.units,
            return_units=d.return_units, type=d.type,
            requested_by="coordinator", approved_by="bank-staff",
            partner_approved=0 if is_swap else 1,
            status="pending_partner_approval" if is_swap else "approved",
            agent_id="", fee=400, component=d.component, proposed_by="human",
        ))
        if is_take_back:
            rem_to_apply = d.units
            open_rows = s.query(Ledger).filter_by(creditor=d.to_site, debtor=d.from_site, component=d.component).all()
            for row in open_rows:
                if row.status == "settled" or rem_to_apply <= 0:
                    continue
                owed = max(0, row.units - (row.paid_units or 0))
                apply_u = min(owed, rem_to_apply)
                if apply_u > 0:
                    row.paid_units = (row.paid_units or 0) + apply_u
                    row.status = "settled" if row.paid_units >= row.units else "partially_settled"
                    rem_to_apply -= apply_u
                    lid = row.id
        elif not is_swap and net_owed > 0:
            lid = "l-" + uuid.uuid4().hex[:8]
            s.add(Ledger(
                id=lid, creditor=d.from_site, debtor=d.to_site,
                component=d.component, units=net_owed, paid_units=0,
                transfer_id=tid, due_by=(datetime.now() + timedelta(days=30)).isoformat(),
                status="open",
            ))
    audit("bank-staff", "transfer.approved", f"{d.units}x {d.component} {d.from_site}->{d.to_site} ({d.type})")
    bump()
    return {"transfer_id": tid, "ledger_id": lid, "status": "pending_partner_approval" if is_swap else "approved"}

@app.post("/api/transfers/{tid}/partner-approve")
def partner_approve(tid: str):
    with db() as s:
        tr = s.query(Transfer).filter_by(id=tid).first()
        if not tr:
            raise HTTPException(404, "transfer not found")
        if tr.partner_approved:
            raise HTTPException(409, "Transfer already partner-approved")
        tr.partner_approved = 1
        # Move FEFO units without resetting expiry
        out_units = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="available").order_by(Unit.expires_at).limit(tr.units).all()
        for u in out_units:
            u.site_id = tr.to_site
            s.add(StockEvent(site_id=tr.from_site, unit_id=u.id, event_type="transferred", component=u.component, abo_rh=u.abo_rh, detail=f"Swap out to {tr.to_site}", ts=datetime.now().isoformat()))
        if tr.return_units > 0:
            ret_units = s.query(Unit).filter_by(site_id=tr.to_site, component=tr.component, status="available").order_by(Unit.expires_at.desc()).limit(tr.return_units).all()
            for u in ret_units:
                u.site_id = tr.from_site
                s.add(StockEvent(site_id=tr.to_site, unit_id=u.id, event_type="transferred", component=u.component, abo_rh=u.abo_rh, detail=f"Swap return to {tr.from_site}", ts=datetime.now().isoformat()))
        net_owed = max(0, tr.units - tr.return_units)
        if net_owed == 0:
            tr.status = "settled"
        else:
            tr.status = "approved"
            s.add(Ledger(
                id="l-" + uuid.uuid4().hex[:8], creditor=tr.from_site, debtor=tr.to_site,
                component=tr.component, units=net_owed, paid_units=0,
                transfer_id=tr.id, due_by=(datetime.now() + timedelta(days=30)).isoformat(),
                status="open",
            ))
    audit("bank-partner", "transfer.partner-approved", tid)
    bump()
    return {"ok": True, "status": "settled" if net_owed == 0 else "approved"}

@app.post("/api/recommendations/decline")
def decline(d: Decide):
    audit("bank-staff", "transfer.declined", f"{d.from_site}->{d.to_site} reason={d.reason}"); bump()
    return {"ok": True}

# allocation
@app.post("/api/allocation/run")
def alloc_run(body: dict = {}):
    sites = q_all("sites"); reqs = q_all("requests")
    pend = [r for r in reqs if r["status"] == "pending"]
    out = logic.allocate(pend, sites, units_map(), datetime.now())
    with db() as s:
        s.add(AIAction(agent_name="allocator", input=json.dumps({"pending": len(pend)}),
              tool_calls_json=json.dumps(["run_allocation"]), proposal_json=json.dumps(out),
              status="proposed", approved_by="", language=body.get("language", "en"),
              created_at=datetime.now().isoformat()))
    bump(); return out

@app.post("/api/allocation/approve")
def alloc_approve(body: dict):
    aid = body.get("action_id")
    with db() as s:
        a = s.query(AIAction).filter_by(id=aid).first()
        if a: a.status = "approved"; a.approved_by = body.get("approved_by", "coordinator")
    audit("coordinator", "allocation.approved", str(aid)); bump(); return {"ok": True}

# ledger
@app.get("/api/ledger")
def ledger(site_id: str = "", x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    if x_role in ("hospital", "agent"):
        raise HTTPException(403, "Private blood bank ledger is restricted")
    out = q_all("ledger"); now = datetime.now()
    scope = x_site_id if (x_role == "bank" and x_site_id) else site_id
    if scope:
        out = [r for r in out if r["creditor"] == scope or r["debtor"] == scope]
    for r in out:
        if r["status"] in ("open", "partially_settled"):
            try:
                if datetime.fromisoformat(r["due_by"]) < now: r["status"] = "overdue"
            except Exception: pass
    return out

@app.post("/api/ledger/{lid}/repay")
def repay_ledger(lid: str, body: dict):
    units = int(body.get("units", 1))
    comp = body.get("component", "")
    if units < 1:
        raise HTTPException(400, "Repayment units must be >= 1")
    with db() as s:
        r = s.query(Ledger).filter_by(id=lid).first()
        if not r:
            raise HTTPException(404, "ledger entry not found")
        if comp and comp.lower() != r.component.lower():
            raise HTTPException(400, f"Component mismatch: {comp} cannot settle {r.component} obligation")
        if r.status == "settled":
            raise HTTPException(409, "Ledger entry is already settled")
        r.paid_units = min(r.units, (r.paid_units or 0) + units)
        r.status = "settled" if r.paid_units >= r.units else "partially_settled"
        status_out = r.status
        paid_out = r.paid_units
        rem_out = max(0, r.units - r.paid_units)
    audit("bank", "ledger.repaid", lid, f"+{units}u (paid {paid_out}/{r.units})")
    bump()
    return {"ok": True, "status": status_out, "paid_units": paid_out, "remaining": rem_out}

@app.post("/api/ledger/claim")
def claim(d: dict):
    lid = "l-" + uuid.uuid4().hex[:8]
    with db() as s:
        s.add(Ledger(id=lid, creditor=d.get("creditor","bank-a"), debtor=d.get("debtor","bank-b"),
              component=d.get("component","platelet"), units=int(d.get("units",2)),
              due_by=(datetime.now()+timedelta(days=30)).isoformat(), status="open"))
    bump(); return {"id": lid}

@app.post("/api/ledger/settle/{lid}")
def settle(lid: str):
    with db() as s:
        r = s.query(Ledger).filter_by(id=lid).first()
        if r: r.status = "settled"
    audit("coordinator", "ledger.settled", lid); bump(); return {"ok": True}

# requests
class ReqIn(BaseModel):
    hospital_id: str; bank_id: str = ""; component: str = "platelet"; abo_rh: str = "O+"
    units: int = 2; urgency: str = "routine"; needed_by: str = ""; delivery_mode: str = "agent"
    needs_fresh: bool = False; source: str = "form"

@app.get("/api/requests/rank")
def rank(hospital_id: str, component: str = "platelet", abo_rh: str = "O+", urgency: str = "routine", needs_fresh: bool = False):
    req = {"hospital_id": hospital_id, "component": component, "abo_rh": abo_rh, "urgency": urgency, "needs_fresh": needs_fresh}
    return logic.rank_banks(req, q_all("sites"), units_map(), datetime.now(), include_out_of_stock=True)

@app.get("/api/hospital/availability")
def hospital_availability(hospital_id: str = "hosp-1", component: str = "", abo_rh: str = ""):
    sites = q_all("sites")
    um = units_map()
    now = datetime.now()
    hosp = next((s for s in sites if s["id"] == hospital_id), None)
    banks_out = []
    rows_out = []
    for s in sites:
        if s["type"] not in ("bank", "storage"):
            continue
        avail = [
            u for u in um.get(s["id"], [])
            if u.get("status") == "available" and logic.days_left(u["expires_at"], now) > 0
        ]
        if component:
            avail = [u for u in avail if u["component"].lower() == component.lower()]
        if abo_rh:
            avail = [u for u in avail if u["abo_rh"] == abo_rh]
        km = round(logic.haversine_km(hosp["lat"], hosp["lng"], s["lat"], s["lng"]), 1) if hosp else 5.0
        eta_min = round(logic.travel_days(km) * 24 * 60)
        by_comp = {}
        by_group = {}
        for u in avail:
            by_comp[u["component"]] = by_comp.get(u["component"], 0) + 1
            by_group[u["abo_rh"]] = by_group.get(u["abo_rh"], 0) + 1
        sorted_u = sorted(avail, key=lambda u: u["expires_at"])
        nearest_exp = sorted_u[0]["expires_at"] if sorted_u else ""
        rem_days = round(logic.days_left(nearest_exp, now), 1) if nearest_exp else None
        banks_out.append({
            "bank_id": s["id"],
            "bank_name": s["name"],
            "lat": s["lat"],
            "lng": s["lng"],
            "km": km,
            "eta_min": eta_min,
            "total_available": len(avail),
            "by_component": by_comp,
            "by_group": by_group,
            "nearest_expiry": nearest_exp,
            "remaining_days": rem_days,
            "last_updated": s.get("last_updated"),
            "status": "Available" if len(avail) > 0 else "Out of Stock",
        })
        # Grouped rows for component + blood group expiry table
        grouped = {}
        for u in avail:
            key = (u["component"], u["abo_rh"])
            grouped.setdefault(key, []).append(u)
        for (comp, grp), grp_units in grouped.items():
            grp_sorted = sorted(grp_units, key=lambda x: x["expires_at"])
            exp0 = grp_sorted[0]["expires_at"]
            rows_out.append({
                "bank_id": s["id"],
                "bank_name": s["name"],
                "component": comp,
                "abo_rh": grp,
                "available": len(grp_units),
                "nearest_expiry": exp0,
                "remaining_days": round(logic.days_left(exp0, now), 1),
                "km": km,
                "eta_min": eta_min,
                "last_updated": s.get("last_updated"),
            })
    rows_out.sort(key=lambda r: (r["remaining_days"], r["km"]))
    return {"banks": banks_out, "rows": rows_out}

@app.post("/api/requests")
def create_req(r: ReqIn, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    if x_role == "hospital" and x_site_id and x_site_id != r.hospital_id:
        raise HTTPException(403, "Hospital cannot submit a request on behalf of another hospital")
    rid = "r-" + uuid.uuid4().hex[:8]
    now_iso = datetime.now().isoformat()
    with db() as s:
        s.add(Request(
            id=rid, hospital_id=r.hospital_id, bank_id=r.bank_id, component=r.component,
            abo_rh=r.abo_rh, units=r.units, urgency=r.urgency,
            needed_by=r.needed_by or (datetime.now() + timedelta(days=1)).isoformat(),
            delivery_mode=r.delivery_mode, status="pending",
            needs_fresh=1 if r.needs_fresh else 0, source=r.source, created_at=now_iso,
        ))
    audit(r.hospital_id, "request.created", rid, f"{r.units}x {r.component} {r.abo_rh} -> {r.bank_id}")
    bump()
    return {"id": rid, "status": "pending"}

@app.get("/api/requests")
def list_req(): return q_all("requests")

def _accept(rid, units=None, x_role="", x_site_id=""):
    with db() as s:
        r = s.query(Request).filter_by(id=rid).first()
        if not r: raise HTTPException(404, "request not found")
        if r.status in ("approved", "partial", "delivered"):
            raise HTTPException(409, "Request already processed")
        bank_id = r.bank_id or x_site_id or "bank-b"
        if x_role == "bank" and x_site_id and r.bank_id and r.bank_id != x_site_id:
            raise HTTPException(403, "Cannot approve request directed to another blood bank")
        n = int(units or r.units)
        now = datetime.now()
        avail = s.query(Unit).filter_by(site_id=bank_id, component=r.component, status="available").order_by(Unit.expires_at).all()
        avail = [u for u in avail if logic.days_left(u.expires_at, now) > 0]
        matching = [u for u in avail if u.abo_rh == r.abo_rh]
        if not matching:
            matching = [u for u in avail if logic.compatible(u.abo_rh, r.abo_rh)]
        if len(matching) < n:
            raise HTTPException(400, f"Insufficient eligible stock at {bank_id} ({len(matching)} available, {n} requested)")
        for u in matching[:n]:
            u.status = "reserved"
            s.add(StockEvent(site_id=bank_id, unit_id=u.id, event_type="reserved", component=u.component, abo_rh=u.abo_rh, detail=f"Reserved for {rid}", ts=now.isoformat()))
        r.bank_id = bank_id
        r.status = "approved" if n >= r.units else "partial"
        tid = "t-" + uuid.uuid4().hex[:8]
        mode, hosp = r.delivery_mode, r.hospital_id
        s.add(Transfer(id=tid, request_id=r.id, from_site=bank_id, to_site=r.hospital_id, units=n, type="request",
              requested_by=r.hospital_id, approved_by=bank_id, status="approved",
              agent_id="", fee=400, component=r.component, proposed_by="human"))
    # Leave approved agent-delivery transfers unassigned so the operator can review
    # AI Route Optimization & Agent Assignment before confirming dispatch.
    audit(bank_id, "request.accepted", rid, f"reserved {n}u (mode={mode})"); bump()
    return {"transfer_id": tid, "reserved": n, "status": "approved"}

@app.post("/api/requests/{rid}/accept")
def req_accept(rid: str, body: dict = {}, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    return _accept(rid, body.get("units"), x_role, x_site_id)

@app.post("/api/requests/{rid}/partial")
def req_partial(rid: str, body: dict, x_role: str = Header(default=""), x_site_id: str = Header(default="")):
    return _accept(rid, body.get("units", 1), x_role, x_site_id)
@app.post("/api/requests/{rid}/decline")
def req_decline(rid: str, body: dict = {}):
    with db() as s:
        r = s.query(Request).filter_by(id=rid).first()
        if r: r.status = "declined"
    with db() as s:
        s.add(AIAction(agent_name="negotiator", input=json.dumps({"request_id": rid}),
              tool_calls_json=json.dumps(["rank_banks"]),
              proposal_json=json.dumps({"draft": f"Bank declined {rid}; auto-offer drafted to next ranked bank with partial-swap counter-offer."}),
              status="proposed", approved_by="", language="en", created_at=datetime.now().isoformat()))
    audit("bank-staff", "request.declined", rid); bump(); return {"ok": True}

@app.get("/api/transfers")
def transfers(): return q_all("transfers")

@app.post("/api/transfers/request-agent")
def req_agent(body: dict):
    if body.get("transfer_id"): return mk_task(body["transfer_id"], body.get("requested_by", "bank-staff"))
    tid = "t-" + uuid.uuid4().hex[:8]
    with db() as s:
        s.add(Transfer(id=tid, from_site=body["from_site"], to_site=body["to_site"],
              units=int(body.get("units", 2)), type=body.get("type", "give"),
              requested_by=body.get("requested_by", "bank-staff"), approved_by="",
              status="requested", agent_id="", fee=400,
              component=body.get("component", "platelet"), proposed_by="human"))
    return mk_task(tid, body.get("requested_by", "bank-staff"))

class ReturnReq(BaseModel):
    hospital_id: str
    bank_id: str
    component: str = "platelet"
    abo_rh: str = "O+"
    units: int = 1
    delivery_mode: str = "agent"
    reason: str = "Unused valid units"

@app.post("/api/returns")
def create_return(body: ReturnReq):
    if body.units < 1:
        raise HTTPException(400, "Return units must be >= 1")
    now = datetime.now()
    with db() as s:
        avail = s.query(Unit).filter_by(site_id=body.hospital_id, component=body.component, status="available").order_by(Unit.expires_at).all()
        valid = [u for u in avail if u.abo_rh == body.abo_rh and logic.days_left(u.expires_at, now) > 0]
        if not valid:
            valid = [u for u in avail if logic.days_left(u.expires_at, now) > 0]
        if len(valid) < body.units:
            raise HTTPException(400, f"Insufficient unused valid {body.component} units at {body.hospital_id} ({len(valid)} available)")
        for u in valid[:body.units]:
            u.status = "reserved"
            s.add(StockEvent(site_id=body.hospital_id, unit_id=u.id, event_type="reserved", component=u.component, abo_rh=u.abo_rh, detail=f"Reserved for return to {body.bank_id}", ts=now.isoformat()))
        tid = "ret-" + uuid.uuid4().hex[:8]
        s.add(Transfer(
            id=tid, from_site=body.hospital_id, to_site=body.bank_id,
            units=body.units, type="return", requested_by=body.hospital_id,
            approved_by="", status="return_requested", agent_id="", fee=400,
            component=body.component, proposed_by="human",
        ))
    task_info = mk_task(tid, body.hospital_id) if body.delivery_mode == "agent" else None
    audit(body.hospital_id, "return.requested", tid, f"{body.units}x {body.component} -> {body.bank_id} ({body.delivery_mode})")
    bump()
    return {"transfer_id": tid, "status": "return_requested", "task": task_info}

@app.post("/api/returns/{trid}/quality-check")
def return_quality_check(trid: str, body: dict):
    passed = bool(body.get("passed", True))
    temp_ok = bool(body.get("temp_ok", True))
    note = body.get("note", "")
    ok = passed and temp_ok
    now_iso = datetime.now().isoformat()
    with db() as s:
        tr = s.query(Transfer).filter_by(id=trid).first()
        if not tr or tr.type != "return":
            raise HTTPException(404, "Return transfer not found")
        cand = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="reserved").order_by(Unit.expires_at).limit(tr.units).all()
        if not cand:
            cand = s.query(Unit).filter_by(site_id=tr.to_site, component=tr.component, status="reserved").order_by(Unit.expires_at).limit(tr.units).all()
        for u in cand:
            if ok:
                u.site_id = tr.to_site
                u.status = "available"
                s.add(StockEvent(site_id=tr.to_site, unit_id=u.id, event_type="returned_ok", component=u.component, abo_rh=u.abo_rh, detail=f"Return QC passed ({note or 'transport/storage OK'})", ts=now_iso))
            else:
                u.site_id = tr.to_site
                u.status = "quarantined"
                s.add(StockEvent(site_id=tr.to_site, unit_id=u.id, event_type="quarantined", component=u.component, abo_rh=u.abo_rh, detail=f"Return QC failed ({note or 'storage/quality check failed'})", ts=now_iso))
        tr.status = "closed" if ok else "quarantined_review"
        tr.approved_by = tr.to_site
        to_site_out = tr.to_site
        status_out = tr.status
        task = s.query(Task).filter_by(transfer_id=trid).first()
        if task:
            task.temp_ok = 1 if temp_ok else 0
            task.status = "closed" if ok else "failed_temp"
            task.delivered_at = task.delivered_at or now_iso
            if task.agent_id:
                ag = s.query(Agent).filter_by(id=task.agent_id).first()
                if ag and ag.kind == "human":
                    ag.status = "on_shift"
    audit(to_site_out or "bank", "return.quality_check", trid, f"passed={ok} {note}")
    bump()
    return {"ok": True, "passed": ok, "status": status_out}

# agents
@app.get("/api/agents")
def agents(): return q_all("agents")

@app.post("/api/agents/{aid}/shift")
def shift(aid: str, body: dict):
    with db() as s:
        a = s.query(Agent).filter_by(id=aid).first()
        if a: a.status = body.get("status", "on_shift")
    bump(); return {"ok": True}

@app.post("/api/agents/{aid}/location")
def update_agent_location(aid: str, body: dict):
    lat = body.get("lat")
    lng = body.get("lng")
    if not routing.valid_coords(lat, lng):
        raise HTTPException(400, "Invalid latitude or longitude coordinates")
    now_iso = datetime.now().isoformat()
    with db() as s:
        a = s.query(Agent).filter_by(id=aid).first()
        if not a:
            raise HTTPException(404, "agent not found")
        a.last_lat = float(lat)
        a.last_lng = float(lng)
        a.location_updated_at = now_iso
        out = to_dict(a)
    audit("agent", "agent.location-updated-demo", aid, f"{lat},{lng}")
    bump()
    return {"ok": True, "demo_location": True, "agent": out}

@app.get("/api/transfers/{trid}/route-optimize")
def route_optimize(trid: str):
    trs = q_all("transfers")
    tr = next((x for x in trs if x["id"] == trid), None)
    if not tr:
        raise HTTPException(404, "transfer not found")
    reqs = {r["id"]: r for r in q_all("requests")}
    req = reqs.get(tr.get("request_id", ""), {})
    urgency = req.get("urgency", "normal")
    needed_by = req.get("needed_by", "")
    opt = logic.optimize_agent_assignment(
        tr, q_all("agents"), site_dict(), tasks=q_all("tasks"),
        now=datetime.now(), needed_by=needed_by, urgency=urgency,
    )
    explanation = ai_service.explain_route_assignment(opt, tr)
    return {
        "transfer": tr,
        "optimization": opt,
        "explanation": explanation,
    }

@app.post("/api/transfers/{trid}/assign-agent")
def assign_transfer_agent(trid: str, body: dict):
    agent_id = (body.get("agent_id") or "").strip()
    if not agent_id:
        raise HTTPException(400, "agent_id is required")
    trs = q_all("transfers")
    tr = next((x for x in trs if x["id"] == trid), None)
    if not tr:
        raise HTTPException(404, "transfer not found")
    existing_tasks = [t for t in q_all("tasks") if t["transfer_id"] == trid and t["status"] in ("assigned", "accepted", "picked_up", "in_transit")]
    if existing_tasks:
        raise HTTPException(409, f"Transfer {trid} already has an active assigned task ({existing_tasks[0]['id']})")
    reqs = {r["id"]: r for r in q_all("requests")}
    req = reqs.get(tr.get("request_id", ""), {})
    opt = logic.optimize_agent_assignment(
        tr, q_all("agents"), site_dict(), tasks=q_all("tasks"),
        now=datetime.now(), needed_by=req.get("needed_by", ""), urgency=req.get("urgency", "normal"),
    )
    chosen = next((a for a in opt.get("eligible_agents", []) if a["agent_id"] == agent_id), None)
    if not chosen:
        inel = next((a for a in opt.get("ineligible_agents", []) if a["agent_id"] == agent_id), None)
        reason = "; ".join(inel.get("ineligible_reasons", [])) if inel else "Agent is not eligible for this transfer"
        raise HTTPException(400, f"Agent {agent_id} failed eligibility checks: {reason}")

    otp = f"{random.randint(1000, 9999)}"
    now_iso = datetime.now().isoformat()
    time_limit_h = max(1.0, round(chosen["total_duration_min"] / 60.0 + 1.0, 2))
    with db() as s:
        t_row = s.query(Transfer).filter_by(id=trid).first()
        req_task = s.query(Task).filter_by(transfer_id=trid, status="requested").first()
        if req_task:
            task_id = req_task.id
            req_task.agent_id = agent_id
            req_task.status = "assigned"
            req_task.assigned_at = now_iso
            req_task.time_limit = time_limit_h
            otp = req_task.otp
        else:
            task_id = "task-" + uuid.uuid4().hex[:8]
            s.add(Task(
                id=task_id, transfer_id=trid, agent_id=agent_id,
                requested_by=body.get("requested_by", "operator"),
                pickup_site=tr["from_site"], drop_site=tr["to_site"],
                status="assigned", assigned_at=now_iso, picked_at="", delivered_at="",
                otp=otp, time_limit=time_limit_h, qr_confirmed=0, progress=0.0,
            ))
        t_row.agent_id = agent_id
        t_row.status = "assigned"
        ag = s.query(Agent).filter_by(id=agent_id).first()
        if ag:
            ag.status = "busy"
    audit("operator", "task.route-assigned", f"{task_id} -> {agent_id}", f"{chosen['total_distance_km']}km, {chosen['total_duration_min']}m")
    bump()
    return {"ok": True, "task_id": task_id, "agent_id": agent_id, "otp": otp, "route": chosen}

@app.get("/api/tasks")
def tasks(agent_id: str = ""):
    all_t = q_all("tasks")
    trs = {tr["id"]: tr for tr in q_all("transfers")}
    reqs = {r["id"]: r for r in q_all("requests")}
    sd = site_dict()
    um = units_map()
    for t in all_t:
        tr = trs.get(t["transfer_id"])
        if tr:
            comp = tr.get("component", "platelet")
            req_eq, req_temp = logic.required_equipment_for(comp)
            req = reqs.get(tr.get("request_id", ""), {})
            t["component"] = comp
            t["units"] = tr.get("units", 1)
            t["transfer_type"] = tr.get("type", "give")
            t["request_id"] = tr.get("request_id", "")
            t["urgency"] = req.get("urgency", "normal")
            t["needed_by"] = req.get("needed_by", "")
            t["required_equipment"] = req_eq
            t["required_temp_range"] = req_temp
            cands = [u["id"] for u in um.get(tr["from_site"], []) if u["component"] == comp and u["status"] in ("reserved", "available")]
            t["unit_ids"] = cands[:t["units"]]
            a_site = sd.get(t["pickup_site"])
            b_site = sd.get(t["drop_site"])
            if a_site and b_site:
                rt = routing.calculate_route(a_site["lat"], a_site["lng"], b_site["lat"], b_site["lng"])
                t["route_distance_km"] = rt.get("distance_km", 0)
                t["eta_min"] = rt.get("duration_min", 0)
                t["route_provider"] = rt.get("provider", "osrm")
                t["route_geometry"] = rt.get("geometry", [])
    if agent_id: return [t for t in all_t if t["agent_id"] in ("", agent_id)]
    return all_t

@app.post("/api/tasks/{tid}/accept")
def task_accept(tid: str):
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t: raise HTTPException(404, "task not found")
        t.status = "accepted"
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        if tr: tr.status = "accepted"
    audit("agent", "task.accepted", tid); bump()
    return {"ok": True, "status": "accepted"}

@app.post("/api/tasks/{tid}/decline")
def task_decline(tid: str):
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        old = t.agent_id if t else ""
        if t and t.agent_id:
            a = s.query(Agent).filter_by(id=t.agent_id).first()
            if a and a.kind == "human": a.status = "on_shift"
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first() if t else None
        others = [a for a in q_all("agents") if a["id"] != old]
        a2 = logic.assign_agent({"from_site": tr.from_site, "to_site": tr.to_site}, others, site_dict()) if tr else {"ok": False}
        if a2.get("ok") and t:
            t.agent_id = a2["agent_id"]; t.status = "assigned"
            ag = s.query(Agent).filter_by(id=a2["agent_id"]).first()
            if ag: ag.status = "busy"
        elif t:
            t.agent_id = ""; t.status = "requested"
    audit(old, "task.declined", tid); bump()
    return {"ok": True, "reassigned": a2.get("agent_id")}

def mk_task(transfer_id, requested_by="coordinator"):
    with db() as s:
        t = s.query(Transfer).filter_by(id=transfer_id).first()
        a = logic.assign_agent({"from_site": t.from_site, "to_site": t.to_site}, q_all("agents"), site_dict())
        otp = f"{random.randint(1000,9999)}"
        task_id = "task-" + uuid.uuid4().hex[:8]
        if a.get("ok"):
            s.add(Task(id=task_id, transfer_id=transfer_id, agent_id=a["agent_id"], requested_by=requested_by,
                  pickup_site=t.from_site, drop_site=t.to_site, status="assigned",
                  assigned_at=datetime.now().isoformat(), picked_at="", delivered_at="",
                  otp=otp, time_limit=6.0, qr_confirmed=0, progress=0.0))
            t.agent_id = a["agent_id"]; t.status = "assigned"
            ag = s.query(Agent).filter_by(id=a["agent_id"]).first()
            if ag: ag.status = "busy"
        else:
            s.add(Task(id=task_id, transfer_id=transfer_id, agent_id="", requested_by=requested_by,
                  pickup_site=t.from_site, drop_site=t.to_site, status="requested",
                  assigned_at=datetime.now().isoformat(), picked_at="", delivered_at="",
                  otp=otp, time_limit=6.0, qr_confirmed=0, progress=0.0))
    audit(requested_by, "task.created", f"{task_id} fallback={a.get('fallback','')}")
    out = {"task_id": task_id, "transfer_id": transfer_id, **a, "otp": otp}
    with db() as s:
        s.add(AIAction(agent_name="dispatcher", input=json.dumps({"transfer_id": transfer_id}),
              tool_calls_json=json.dumps(["assign_agent"]),
              proposal_json=json.dumps({"assigned": a.get("agent_id"), "kind": a.get("kind", "human"), "eta_h": a.get("eta_h")}),
              status="proposed", approved_by="", language="en", created_at=datetime.now().isoformat()))
    bump(); return {"task_id": task_id, **a, "otp": otp}

@app.post("/api/tasks/{tid}/status")
def task_status(tid: str, body: dict):
    st = body.get("status", "in_transit")
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t: raise HTTPException(404, "task not found")
        t.status = st
        if st == "picked_up": t.picked_at = datetime.now().isoformat(); t.progress = 0.35
        if st == "in_transit": t.progress = 0.65
        if st == "delivered": t.delivered_at = datetime.now().isoformat(); t.progress = 1.0
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        if tr: tr.status = st
    audit("agent", f"task.{st}", tid); bump(); return {"ok": True, "status": st}

@app.post("/api/tasks/{tid}/qr-confirm")
def qr(tid: str, body: dict = {}):
    unit_id = (body.get("unit_id") or "").strip()
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t: raise HTTPException(404, "task not found")
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        if unit_id and tr:
            match = s.query(Unit).filter_by(id=unit_id, site_id=tr.from_site).first()
            if not match:
                raise HTTPException(400, f"Unit ID {unit_id} not found at pickup site {tr.from_site}")
        t.qr_confirmed = 1; t.status = "picked_up"; t.picked_at = datetime.now().isoformat(); t.progress = 0.35
        if tr: tr.status = "picked_up"
    audit("agent", "task.qr-confirmed", tid, f"unit={unit_id}" if unit_id else "simulated")
    bump(); return {"ok": True, "status": "picked_up", "unit_id": unit_id}

@app.post("/api/tasks/{tid}/fail-delivery")
def fail_delivery(tid: str, body: dict):
    outcome = body.get("outcome", "rejected")  # rejected | delayed
    reason = body.get("reason", "Delivery rejected or delayed")
    if outcome not in ("rejected", "delayed"):
        raise HTTPException(400, "outcome must be rejected or delayed")
    now_iso = datetime.now().isoformat()
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t: raise HTTPException(404, "task not found")
        t.status = "failed_delivery" if outcome == "rejected" else "delayed"
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        flagged = []
        if tr:
            tr.status = "failed_delivery" if outcome == "rejected" else "delayed"
            if outcome == "rejected":
                cand = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="reserved").order_by(Unit.expires_at).limit(tr.units).all()
                if not cand:
                    cand = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="available").order_by(Unit.expires_at).limit(tr.units).all()
                for u in cand:
                    u.status = "quarantined"
                    flagged.append(u.id)
                    s.add(StockEvent(site_id=tr.from_site, unit_id=u.id, event_type="quarantined", component=u.component, abo_rh=u.abo_rh, detail=f"Failed delivery ({reason})", ts=now_iso))
        if t.agent_id:
            ag = s.query(Agent).filter_by(id=t.agent_id).first()
            if ag and ag.kind == "human":
                ag.status = "on_shift"
        task_status_out = t.status
    audit("coordinator", f"coordinator.alert.{outcome}_delivery", tid, f"{reason} (flagged={flagged})")
    bump()
    return {"ok": True, "status": task_status_out, "flagged_units": flagged, "coordinator_notified": True}

@app.post("/api/tasks/{tid}/reassign")
def reassign_task(tid: str, body: dict = {}):
    return task_decline(tid)

@app.post("/api/transfers/{trid}/quarantine-decision")
def quarantine_decision(trid: str, body: dict):
    decision = body.get("decision", "quarantine")  # return | quarantine | discard
    note = body.get("note", "")
    if decision not in ("return", "quarantine", "discard"):
        raise HTTPException(400, "decision must be return, quarantine, or discard")
    now_iso = datetime.now().isoformat()
    with db() as s:
        tr = s.query(Transfer).filter_by(id=trid).first()
        if not tr: raise HTTPException(404, "transfer not found")
        units_q = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="quarantined").limit(tr.units).all()
        if not units_q:
            units_q = s.query(Unit).filter_by(site_id=tr.to_site, component=tr.component, status="quarantined").limit(tr.units).all()
        for u in units_q:
            if decision == "return":
                u.status = "available"
                ev = "returned_ok"
            elif decision == "discard":
                u.status = "discarded"
                ev = "discarded"
            else:
                u.status = "quarantined"
                ev = "quarantined"
            s.add(StockEvent(site_id=u.site_id, unit_id=u.id, event_type=ev, component=u.component, abo_rh=u.abo_rh, detail=f"Coordinator decision: {decision} {note}".strip(), ts=now_iso))
        tr.status = "closed" if decision in ("return", "discard") else "quarantined_review"
        tr_status_out = tr.status
        task = s.query(Task).filter_by(transfer_id=trid).first()
        if task and decision in ("return", "discard"):
            task.status = "closed"
    audit("coordinator", f"transfer.decision.{decision}", trid, note)
    bump()
    return {"ok": True, "decision": decision, "status": tr_status_out}

@app.post("/api/tasks/{tid}/temperature")
def log_temperature(tid: str, body: dict):
    reading = float(body.get("reading_c", 22.0))
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t: raise HTTPException(404, "task not found")
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        comp = tr.component if tr else "platelet"
        if comp == "platelet":
            req_range = "20-24°C (agitated)"
            ok = 20.0 <= reading <= 24.0
        else:
            req_range = "2-6°C (cold chain)"
            ok = 2.0 <= reading <= 6.0
        log_id = f"TLOG-{uuid.uuid4().hex[:6].upper()}"
        s.add(TemperatureLog(
            id=log_id, task_id=tid, component=comp, reading_c=reading,
            required_range=req_range, temp_ok=1 if ok else 0,
            recorded_at=datetime.now().isoformat(),
            note="Simulated temperature check" + ("" if ok else " — FAILED: units flagged for quarantine"),
        ))
        t.temp_ok = 1 if ok else 0
        t.temperature_log_ref = log_id
        if not ok and tr:
            cand = s.query(Unit).filter_by(site_id=tr.from_site, component=comp, status="available").limit(tr.units).all()
            for u in cand:
                u.status = "quarantined"
            tr.status = "quarantined_review"
            t.status = "failed_temp"
    audit("agent", f"task.temp-{'ok' if ok else 'fail'}", tid, f"{reading}C ({log_id})")
    bump()
    return {"ok": True, "temp_ok": ok, "log_id": log_id, "reading_c": reading, "required_range": req_range}

@app.get("/api/temperature-logs")
def temperature_logs():
    return q_all("temperature_logs")

@app.get("/api/manifests")
def list_manifests():
    return q_all("manifests")

@app.post("/api/transfers/{trid}/manifest")
def generate_manifest(trid: str):
    with db() as s:
        tr = s.query(Transfer).filter_by(id=trid).first()
        if not tr: raise HTTPException(404, "transfer not found")
        existing = s.query(Manifest).filter_by(transfer_id=trid).first()
        if existing:
            notif = s.query(Notification).filter_by(transfer_id=trid).first()
            return {"manifest": to_dict(existing), "notification": to_dict(notif) if notif else None}
        units = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component).limit(tr.units).all()
        if not units:
            units = s.query(Unit).filter_by(site_id=tr.to_site, component=tr.component).limit(tr.units).all()
        unit_ids = [u.id for u in units]
        tti_ref = units[0].tti_report_ref if units and units[0].tti_report_ref else "TTI-SIM-VERIFIED"
        abo = units[0].abo_rh if units else "O+"
        task = s.query(Task).filter_by(transfer_id=trid).first()
        ag = s.query(Agent).filter_by(id=tr.agent_id).first() if tr.agent_id else None
        tlog = s.query(TemperatureLog).filter_by(id=task.temperature_log_ref).first() if (task and task.temperature_log_ref) else None
        man_id = f"MAN-{uuid.uuid4().hex[:6].upper()}"
        sbtc_ref = f"SBTC-SIM-{uuid.uuid4().hex[:6].upper()}"
        req_range = "20-24°C (agitated)" if tr.component == "platelet" else "2-6°C (cold chain)"
        actual_log = f"{tlog.id}: {tlog.reading_c}°C (Simulated)" if tlog else "Pending temperature check (Simulated)"
        agent_desc = f"{ag.name} ({ag.id}) · {ag.vehicle}" if ag else "Unassigned / Direct collection"
        handover = f"{tr.status} (OTP {task.otp} Simulated)" if task else tr.status
        now_iso = datetime.now().isoformat()
        man = Manifest(
            id=man_id, transfer_id=trid, from_site=tr.from_site, to_site=tr.to_site,
            component=tr.component, abo_rh=abo, unit_ids_json=json.dumps(unit_ids),
            tti_verified=1, tti_report_ref=tti_ref, required_temp_range=req_range,
            actual_temp_log=actual_log, agent_details=agent_desc,
            handover_status=handover, created_at=now_iso,
        )
        notif = Notification(
            id=f"NOTIF-{uuid.uuid4().hex[:6].upper()}", transfer_id=trid,
            authority="SBTC (Simulated)", status="simulated_recorded",
            submitted_at=now_iso, reference_no=sbtc_ref,
            acknowledgement="Simulated SBTC record only — generating a manifest does not submit a live regulatory notification",
        )
        s.add(man); s.add(notif)
        tr.manifest_id = man_id
        tr.sbtc_intimation_status = "simulated_recorded"
        tr.sbtc_reference = sbtc_ref
        man_dict = to_dict(man); notif_dict = to_dict(notif)
    audit("coordinator", "manifest.generated", trid, man_id)
    bump()
    return {"manifest": man_dict, "notification": notif_dict}

@app.post("/api/tasks/{tid}/otp-confirm")
def otp(tid: str, body: dict):
    with db() as s:
        t = s.query(Task).filter_by(id=tid).first()
        if not t or body.get("otp") != t.otp:
            raise HTTPException(400, "Wrong OTP — rejected")
        if t.status in ("delivered", "closed"):
            raise HTTPException(409, "Task already delivered and closed")
        t.status = "delivered"; t.delivered_at = datetime.now().isoformat(); t.progress = 1.0
        tr = s.query(Transfer).filter_by(id=t.transfer_id).first()
        if tr:
            cand = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="reserved").order_by(Unit.expires_at).limit(tr.units).all()
            if len(cand) < tr.units:
                extra = s.query(Unit).filter_by(site_id=tr.from_site, component=tr.component, status="available").order_by(Unit.expires_at).limit(tr.units - len(cand)).all()
                cand.extend(extra)
            moved = 0
            for u in cand:
                u.site_id = tr.to_site
                u.status = "available"
                moved += 1
                s.add(StockEvent(site_id=tr.from_site, unit_id=u.id, event_type="issued", component=u.component, abo_rh=u.abo_rh, detail=f"Handed over to {tr.to_site}", ts=datetime.now().isoformat()))
            tr.status = "closed"
            if tr.request_id:
                req_row = s.query(Request).filter_by(id=tr.request_id).first()
                if req_row:
                    req_row.status = "delivered"
            for l in s.query(Ledger).filter_by(creditor=tr.from_site, debtor=tr.to_site, component=tr.component, status="open").all():
                l.status = "settled"
            ag = s.query(Agent).filter_by(id=t.agent_id).first()
            if ag:
                ag.completed_tasks = (ag.completed_tasks or 0) + 1
                if ag.kind == "human":
                    ag.status = "on_shift"
            t.status = "closed"
            audit("agent", "task.delivered-otp-ok", tid)
            bump(); return {"ok": True, "moved": moved}
    bump(); return {"ok": True, "moved": 0}

# simulate / impact / scenarios / reset / overview / audit
@app.post("/api/simulate")
def simulate(body: dict):
    days = int(body.get("days", 7))
    sites = q_all("sites"); um = units_map(); now = datetime.now()
    def total_waste(unit_dict):
        w = 0
        for s in sites:
            if s["type"] == "hospital":
                continue
            avail = [u for u in unit_dict.get(s["id"], []) if u["status"] == "available"]
            for comp in ("platelet", "redcell"):
                cu = [u for u in avail if u["component"] == comp]
                if cu:
                    w += logic.simulate(cu, s["daily_demand"], days, now)["wasted"]
        return w
    off = total_waste(um)
    recs = logic.propose(sites, um, now, max_per_day=10, ledger=q_all("ledger"))
    moved = {s["id"]: list(um.get(s["id"], [])) for s in sites}
    for r in recs:
        pool = sorted([u for u in moved[r["from_site"]] if u["component"] == r["component"] and u["status"] == "available"], key=lambda u: u["expires_at"])[:r["units"]]
        moved[r["from_site"]] = [u for u in moved[r["from_site"]] if u not in pool]
        moved[r["to_site"]] = moved.get(r["to_site"], []) + pool
    on = total_waste(moved)
    return {"off": {"wasted": off}, "on": {"wasted": on, "saved": max(0, off - on)}}

@app.get("/api/impact")
def impact():
    s = simulate({"days": 30})
    saved = s["on"]["saved"]
    waste_off = s["off"]["wasted"]
    reduction_pct = round((saved / waste_off) * 100, 1) if waste_off > 0 else 0.0
    daily_saved = round(saved / 30.0, 2)
    monthly_saved = saved
    annual_saved = round(saved * 12)
    return {"waste_off": waste_off, "waste_on": s["on"]["wasted"], "units_saved": saved,
            "daily_saved": daily_saved, "monthly_saved": monthly_saved, "annual_saved": annual_saved,
            "reduction_pct": reduction_pct,
            "shortages_avoided": max(0, saved // 2), "avg_response_min": 22, "avg_delivery_min": 74,
            "assumptions": "synthetic/demo estimates, calibrated to published discard rates",
            "revenue": {"subscription": 5000, "fee": 400, "agent_cost": 225, "pilot_sites": 25, "growth_sites": 125}}

@app.get("/api/scenarios")
def scenarios():
    with engine.connect() as c:
        r = c.exec_driver_sql("SELECT v FROM meta WHERE k='scenario'").fetchone()
    return {"current": r[0] if r else "demo", "options": ["demo", "random"]}

@app.post("/api/scenarios/{name}")
def set_scenario(name: str):
    seed(name if name in ("demo", "random") else "demo"); bump(); return {"ok": True, "scenario": name}

@app.post("/api/reset")
def reset(body: dict = {}):
    seed(body.get("scenario", "demo")); audit("system", "demo.reset", body.get("scenario", "demo")); bump()
    return {"ok": True}

@app.get("/api/overview")
def overview():
    s = simulate({"days": 30}); reqs = q_all("requests"); tasks = q_all("tasks"); agents = q_all("agents")
    stuck = [t for t in tasks if t["status"] in ("requested", "assigned")]
    return {"waste_off": s["off"]["wasted"], "waste_on": s["on"]["wasted"], "units_saved": s["on"]["saved"],
            "shortages_avoided": max(0, s["on"]["saved"] // 2), "avg_response_min": 22, "avg_delivery_min": 74,
            "open_requests": len([r for r in reqs if r["status"] == "pending"]),
            "active_transfers": len([t for t in q_all("transfers") if t["status"] != "closed"]),
            "stuck_tasks": stuck, "agents_on_shift": len([a for a in agents if a["status"] == "on_shift"]),
            "agents_busy": len([a for a in agents if a["status"] == "busy"])}

@app.get("/api/audit")
def get_audit():
    return [{"id": a["id"], "ts": a["ts"], "actor": a["actor"], "action": a["action"], "detail": a.get("detail","")} for a in q_all("audit_log")][::-1][:200]

@app.get("/api/stream")
async def stream():
    async def gen():
        last = -1
        for _ in range(900):
            if VERSION["n"] != last:
                last = VERSION["n"]
                yield f"data: {json.dumps({'v': last, 'ts': datetime.now().isoformat()})}\n\n"
            await asyncio.sleep(2)
    return StreamingResponse(gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

# ---------- AI ----------
class ChatIn(BaseModel):
    messages: list = []; language: str = "en"; role: str = "coordinator"
    site_id: str = ""; page: str = ""; entity: str = ""; scenario: str = "demo"
    debug: bool = False

def _adapters():
    return {
        "sites": lambda: q_all("sites"),
        "units_map": units_map,
        "rank": lambda req: logic.rank_banks(req, q_all("sites"), units_map(), datetime.now()),
        "recs": recs,
        "requests": lambda: q_all("requests"),
        "transfers": transfers,
        "tasks": lambda: q_all("tasks"),
        "ledger": ledger,
        "agents": agents,
        "overview": overview,
    }

def _chat_ctx(b: ChatIn):
    return {"role": b.role, "site_id": b.site_id or "", "language": b.language,
            "page": b.page or "", "entity": b.entity or "",
            "scenario": b.scenario or "demo"}

def _log_ai(name, inp, tools, proposal, lang):
    with db() as s:
        a = AIAction(agent_name=name, input=inp[:2000], tool_calls_json=json.dumps(tools),
              proposal_json=json.dumps(proposal)[:4000], status="proposed", approved_by="",
              language=lang, created_at=datetime.now().isoformat())
        s.add(a); s.flush(); return a.id

@app.post("/api/ai/chat")
def ai_chat(b: ChatIn):
    # Phase-1 pipeline: rules-first intent -> server runs tools -> LLM phrases.
    text = ""
    for m in (b.messages or [])[::-1]:
        if isinstance(m, dict) and m.get("role") == "user" and (m.get("content") or "").strip():
            text = m["content"]; break
    out = ai_service.answer(text, _chat_ctx(b), _adapters(), log_fn=_log_ai)
    if not b.debug:
        out.pop("debug", None)
    return out

@app.get("/api/ai/chat/stream")
async def ai_chat_stream(q: str = "hello", language: str = "en", role: str = "coordinator",
                         site_id: str = "", page: str = "", entity: str = "",
                         scenario: str = "demo", debug: bool = False):
    ctx = {"role": role, "site_id": site_id, "language": language,
           "page": page, "entity": entity, "scenario": scenario}
    ad = _adapters()
    def gen():
        for ev in ai_service.answer_stream(q, ctx, ad, log_fn=_log_ai):
            if not debug and ev.get("type") == "done":
                ev = {k: v for k, v in ev.items() if k != "debug"}
            yield f"data: {json.dumps(ev)}\n\n"
        yield "data: [DONE]\n\n"
    async def agen():
        for chunk in gen(): yield chunk; await asyncio.sleep(0)
    return StreamingResponse(agen(), media_type="text/event-stream")

@app.post("/api/ai/parse-request")
def ai_parse(b: dict):
    out = ai_service.parse_request(b.get("text", ""), b.get("language", "en"))
    _log_ai("intake", b.get("text", ""), ["parse-request"], out, b.get("language", "en"))
    return out

@app.post("/api/ai/explain-forecast")
def ai_explain(b: dict):
    s = next((x for x in q_all("sites") if x["id"] == b.get("site_id", "bank-a")), None)
    fc = logic.forecast(s["daily_demand"], 7) if s else []
    at_risk = [u for u in units_map().get(b.get("site_id", "bank-a"), []) if u["component"] == "platelet"]
    prompt = f"Forecast for {s['name'] if s else '?'}: {fc}. Platelet units: {len(at_risk)}."
    text = ai_service.chat([{"role": "user", "content": "Why is this bank at risk? " + prompt}], lang=b.get("language", "en"))
    _log_ai("forecast-explainer", prompt, ["get_forecast"], {"reply": text[:500]}, b.get("language", "en"))
    return {"reply": text, "forecast": fc, "mock": ai_service.is_mock()}

@app.post("/api/ai/allocate-explain")
def ai_alloc_explain(b: dict):
    out = alloc_run(b)
    text = ai_service.chat([{"role": "user",
        "content": "Explain this allocation to a coordinator: " + json.dumps(out)[:1500]}], lang=b.get("language", "en"))
    return {**out, "explanation": text, "mock": ai_service.is_mock()}

@app.post("/api/ai/dispatch-brief")
def ai_dispatch(b: dict):
    t = next((x for x in q_all("transfers") if x["id"] == b.get("transfer_id", "")), None)
    lang = b.get("language", "en")
    brief = f"Pickup {t['from_site'] if t else '?'} → drop {t['to_site'] if t else '?'}. " if t else "No transfer. "
    cold = "Platelets: 20–24C, agitated, NEVER refrigerated. " if (t or {}).get("component") == "platelet" else "Red cells: 2–6C cold chain. "
    text = ai_service.chat([{"role": "user", "content": "Write a 3-line agent task brief. " + brief + cold}], lang=lang)
    _log_ai("dispatcher", brief, ["assign_agent"], {"brief": text[:500]}, lang)
    return {"brief": text, "mock": ai_service.is_mock()}

@app.post("/api/ai/negotiate")
def ai_negotiate(b: dict):
    text = ai_service.chat([{"role": "user",
        "content": f"Draft a polite message to the next ranked bank after decline/timeout of {b.get('request_id')}. Suggest partial units or swap instead of give."}],
        lang=b.get("language", "en"))
    _log_ai("negotiator", str(b.get("request_id")), ["rank_banks"], {"draft": text[:500]}, b.get("language", "en"))
    return {"draft": text, "mock": ai_service.is_mock()}

@app.get("/api/ai/briefing")
def ai_briefing(language: str = "en"):
    ov = overview()
    text = ai_service.chat([{"role": "user",
        "content": f"Daily briefing: waste OFF {ov['waste_off']} ON {ov['waste_on']}, open requests {ov['open_requests']}, stuck tasks {len(ov['stuck_tasks'])}. 4 bullets."}], lang=language)
    _log_ai("briefing", "daily", ["watchdog"], {"brief": text[:600]}, language)
    return {"brief": text, "kpis": ov, "mock": ai_service.is_mock()}

@app.get("/api/ai/watchdog")
def ai_watchdog(language: str = "en"):
    alerts = []
    now = datetime.now()
    for s in q_all("sites"):
        try: h = (now - datetime.fromisoformat(s["last_updated"])).total_seconds() / 3600
        except Exception: h = 0
        if h > 6: alerts.append({"kind": "stale_data", "site": s["id"], "detail": f"no update for {h:.0f}h"})
    for t in q_all("tasks"):
        if t["status"] in ("requested", "assigned"): alerts.append({"kind": "stuck_task", "site": t["id"], "detail": f"{t['pickup_site']}→{t['drop_site']} {t['status']}"})
    for l in q_all("ledger"):
        if l["status"] == "open":
            try:
                if datetime.fromisoformat(l["due_by"]) < now: alerts.append({"kind": "overdue", "site": l["id"], "detail": f"{l['creditor']}←{l['debtor']} {l['units']}u"})
            except Exception: pass
    text = ai_service.chat([{"role": "user", "content": "Summarise these ops alerts in 3 lines: " + json.dumps(alerts)[:1200]}], lang=language)
    return {"alerts": alerts, "summary": text, "mock": ai_service.is_mock()}

@app.post("/api/ai/transcribe")
def ai_transcribe(b: dict):
    # Browser Web Speech API does live STT; server fallback = mock note
    return {"text": b.get("text", ""), "mock": True, "note": "live STT runs in browser (Web Speech API); server STT needs GROQ_STT_MODEL"}

@app.post("/api/ai/speak")
def ai_speak(b: dict):
    return {"ok": True, "mock": True, "note": "live TTS runs in browser (speechSynthesis); server TTS needs GROQ_TTS_MODEL"}

@app.post("/api/ai/voice-intent")
def ai_voice(b: dict):
    text = b.get("text", ""); lang = b.get("language", "en")
    parsed = ai_service.parse_request(text, lang)
    ranks = logic.rank_banks({"hospital_id": b.get("hospital_id", "hosp-1"), "component": parsed["component"],
        "abo_rh": parsed["abo_rh"], "urgency": parsed["urgency"], "needs_fresh": parsed["needs_fresh"]},
        q_all("sites"), units_map(), datetime.now())
    top = ranks[0] if ranks else None
    spoken = (f"{'Emergency. ' if parsed['urgency']=='emergency' else ''}Top bank: {top['bank'] if top else 'none eligible'}, "
              f"{top['available'] if top else 0} units, {top['km'] if top else '?'} km." if top else "No eligible bank found.")
    _log_ai("voice-availability", text, ["rank_banks", "parse-request"], {"parsed": parsed, "top": top}, lang)
    return {"parsed": parsed, "ranks": ranks[:3], "spoken": spoken, "mock": ai_service.is_mock()}

AGENT_META = [
    {"name": "chatbot", "autonomy": "suggest only", "desc": "answers availability, explains recs, tracks status"},
    {"name": "voice-availability", "autonomy": "suggest only", "desc": "hold-to-talk availability answers"},
    {"name": "voice-swap", "autonomy": "suggest only", "desc": "spoken swap proposals, voice/button confirm"},
    {"name": "allocator", "autonomy": "auto-draft", "desc": "allocate scarce stock, human approves"},
    {"name": "dispatcher", "autonomy": "auto-draft", "desc": "human agent vs courier vs fallback + brief"},
    {"name": "negotiator", "autonomy": "suggest only", "desc": "drafts next-bank message on decline/timeout"},
    {"name": "intake", "autonomy": "auto-draft", "desc": "free text/voice → structured request"},
    {"name": "forecast-explainer", "autonomy": "suggest only", "desc": "plain-language risk reasons"},
    {"name": "watchdog", "autonomy": "suggest only", "desc": "rules detect, LLM summarises"},
    {"name": "briefing", "autonomy": "suggest only", "desc": "daily needs-attention digest"},
    {"name": "agent-voice", "autonomy": "suggest only", "desc": "hands-free agent updates + nav brief"},
]
KILLED = set()

@app.get("/api/ai/agents")
def ai_agents():
    acts = q_all("ai_actions")
    out = []
    for m in AGENT_META:
        mine = [a for a in acts if a["agent_name"] == m["name"]]
        appr = len([a for a in mine if a["status"] == "approved"])
        out.append({**m, "proposals": len(mine), "approval_rate": round(appr / len(mine), 2) if mine else None,
                    "killed": m["name"] in KILLED,
                    "note": "Auto-approval NOT implemented — needs regulatory review." if m["autonomy"] == "auto-draft" else ""})
    return {"agents": out, "mock": ai_service.is_mock(), "model_docs": ai_service.MODEL_DOC_URL}

@app.post("/api/ai/agents/{name}/autonomy")
def ai_autonomy(name: str, body: dict):
    audit("coordinator", "ai.autonomy", f"{name} -> {body.get('autonomy')}"); return {"ok": True, "note": "suggest-only enforced; auto-execution disabled pending regulatory review"}

@app.post("/api/ai/agents/{name}/kill")
def ai_kill(name: str, body: dict = {}):
    if body.get("killed", True): KILLED.add(name)
    else: KILLED.discard(name)
    audit("coordinator", "ai.killswitch", f"{name} killed={name in KILLED}"); bump()
    return {"ok": True, "killed": name in KILLED}

@app.get("/api/ai/actions")
def ai_actions_list(): return q_all("ai_actions")[::-1][:100]

@app.post("/api/ai/actions/{aid}/approve")
def ai_action_approve(aid: int, body: dict = {}):
    with db() as s:
        a = s.query(AIAction).filter_by(id=aid).first()
        if a: a.status = "approved"; a.approved_by = body.get("approved_by", "coordinator")
    bump(); return {"ok": True}

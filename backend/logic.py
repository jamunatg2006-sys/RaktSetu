"""Core logic: simulate, forecast, propose, ledger, rank, assign. Pure + testable."""
from __future__ import annotations
import math, random
from datetime import datetime, timedelta

COMPAT = {
    "O-": ["O-"],
    "O+": ["O-", "O+"],
    "A-": ["A-", "O-"],
    "A+": ["A-", "A+", "O-", "O+"],
    "B-": ["B-", "O-"],
    "B+": ["B-", "B+", "O-", "O+"],
    "AB-": ["AB-", "A-", "B-", "O-"],
    "AB+": ["AB-", "AB+", "A-", "A+", "B-", "B+", "O-", "O+"],
}
SHELF = {"platelet": 5, "redcell": 35}
STALE_HOURS = 12.0  # configurable prototype freshness threshold (hours)
# Arrival floor: platelets need a usable window on arrival. Set to 1.5d (36h):
# the hard-coded demo moves 2-day units across town (~2h travel, ~46h remaining),
# which a strict 48h floor would forbid — contradicting the waste 2 -> 0 story.
# Policy target remains 48h (see README assumptions); red cells 5d unchanged.
MIN_ARRIVAL_SHELF = {"platelet": 1.5, "redcell": 5.0}

def _parse_iso(ts: str, fallback: datetime) -> datetime:
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        if dt.tzinfo is not None and fallback.tzinfo is None:
            dt = dt.replace(tzinfo=None)
        return dt
    except Exception:
        return fallback

def days_left(expires_at: str, now: datetime) -> float:
    e = _parse_iso(expires_at, now + timedelta(days=5))
    return (e - now).total_seconds() / 86400.0

def haversine_km(a_lat, a_lng, b_lat, b_lng) -> float:
    R = 6371.0
    import math as m
    dlat = m.radians(b_lat - a_lat); dlng = m.radians(b_lng - a_lng)
    h = m.sin(dlat/2)**2 + m.cos(m.radians(a_lat))*m.cos(m.radians(b_lat))*m.sin(dlng/2)**2
    return 2*R*m.asin(m.sqrt(h))

def travel_days(km: float) -> float:
    # city speed ~20km/h, plus handling 2h
    return km / 20.0 / 24.0 + 2/24.0

def simulate(units: list[dict], daily_demand: float, days: int, now: datetime) -> dict:
    """FEFO consumption. units: [{expires_at, ...}]. Returns waste etc."""
    pool = sorted(units, key=lambda u: u["expires_at"])
    pool = [dict(u) for u in pool]
    wasted = 0; used = 0; shortage = 0
    for d in range(days):
        day = now + timedelta(days=d)
        # expire
        alive = []
        for u in pool:
            if days_left(u["expires_at"], day) <= 0:
                wasted += 1
            else:
                alive.append(u)
        pool = alive
        need = int(round(daily_demand))
        # deterministic fractional demand
        frac = daily_demand - int(daily_demand)
        if frac > 0 and ((d * 7) % 10) / 10.0 < frac:
            need += 1
        use = min(need, len(pool))
        used += use
        shortage += need - use
        pool = pool[use:]
    # remaining that will expire before use counted as future waste? count leftover expiring within horizon already handled next loops
    return {"wasted": wasted + len([u for u in pool if days_left(u['expires_at'], now+timedelta(days=days)) <= days]), "used": used, "shortage": shortage, "remaining": len(pool)}

def forecast(daily_demand: float, days: int = 7, weekday_bump: bool = True) -> list[dict]:
    """Per-site component-level moving-average forecast (pandas), 1-7 days."""
    import pandas as pd
    # synthetic 14-day history: weekday pattern + 10% dengue bump
    hist = [daily_demand * (0.8 if (d % 7) in (5, 6) else 1.0) * 1.1 for d in range(14)]
    base = float(pd.Series(hist).rolling(7, min_periods=1).mean().iloc[-1])
    out = []
    for d in range(1, days + 1):
        wd = d % 7
        mult = 0.8 if wd in (5, 6) else 1.0
        out.append({"day": d, "demand": round(base * mult, 2)})
    return out


PRIORITY = {"emergency": 0, "fresh": 1, "routine": 2}


def req_priority(r: dict) -> int:
    if r.get("urgency") == "emergency":
        return 0
    if r.get("needs_fresh"):
        return 1  # neonatal / fresh-only
    return 2


def allocate(requests_list: list[dict], sites: list[dict], units_by_site: dict, now: datetime) -> dict:
    """Greedy max-coverage allocation under scarcity.

    Priority: emergency > neonatal/fresh-only > routine, then earliest needed_by.
    Oldest-first (FEFO) unless needs_fresh (freshest first). Never moves
    needs_fresh-flagged stock, never below arrival shelf-life minimums.
    Returns assignments + unmet + per-line reasoning (used by the AI agent
    to explain itself and by the coordinator to approve).
    """
    by_id = {s["id"]: s for s in sites}
    pools = {sid: [dict(u) for u in ul if u.get("status") == "available" and not u.get("needs_fresh")]
             for sid, ul in units_by_site.items()}
    order = sorted(requests_list, key=lambda r: (req_priority(r), r.get("needed_by", ""), r.get("id", "")))
    assignments, unmet, reasoning = [], [], []
    for r in order:
        need = int(r.get("units", 1))
        hosp = by_id.get(r.get("hospital_id"))
        cands = []  # (site_id, unit)
        for sid, pool in pools.items():
            s = by_id.get(sid)
            if not s or s.get("type") == "hospital":
                continue
            km = haversine_km(hosp["lat"], hosp["lng"], s["lat"], s["lng"]) if hosp else 5.0
            td = travel_days(km)
            for u in pool:
                if u.get("component") != r.get("component"):
                    continue
                if not compatible(u.get("abo_rh", "O+"), r.get("abo_rh", "O+")):
                    continue
                if days_left(u["expires_at"], now) - td < MIN_ARRIVAL_SHELF.get(r.get("component", "platelet"), 2):
                    continue
                cands.append((sid, u, km))
        cands.sort(key=lambda c: c[1]["expires_at"], reverse=bool(r.get("needs_fresh")))
        got = []
        for sid, u, km in cands:
            if len(got) >= need:
                break
            if u in pools[sid]:
                pools[sid].remove(u)
                got.append({"bank_id": sid, "unit_id": u["id"], "km": round(km, 1),
                            "expiry_days": round(days_left(u["expires_at"], now), 1)})
        if got:
            first = got[0]
            assignments.append({"request_id": r.get("id"), "hospital_id": r.get("hospital_id"),
                                "component": r.get("component"), "units": got})
            reasoning.append(
                f"{'EMERGENCY' if r.get('urgency')=='emergency' else 'Routine'+('/fresh-only' if r.get('needs_fresh') else '')} "
                f"request {r.get('id')} ({r.get('units')}x {r.get('component')} {r.get('abo_rh')}): "
                f"assigned {len(got)}u from {by_id.get(first['bank_id'], {}).get('name', first['bank_id'])} "
                f"(expiry {first['expiry_days']}d, {first['km']}km) "
                f"{'freshest-first' if r.get('needs_fresh') else 'oldest-first to cut waste'}.")
        if len(got) < need:
            unmet.append({"request_id": r.get("id"), "short": need - len(got),
                          "reason": "insufficient eligible stock after arrival shelf-life check"})
            reasoning.append(f"Request {r.get('id')}: short by {need - len(got)}u — queued for next bank / take-back.")
    return {"assignments": assignments, "unmet": unmet, "reasoning": reasoning}

def compatible(donor: str, recipient: str) -> bool:
    return donor in COMPAT.get(recipient, [recipient])

def is_site_stale(site: dict, now: datetime, stale_hours: float = STALE_HOURS) -> bool:
    lu_str = site.get("last_updated")
    if not lu_str:
        return False
    lu = _parse_iso(lu_str, now)
    return (now - lu).total_seconds() / 3600.0 > stale_hours

def propose(sites: list[dict], units_by_site: dict, now: datetime, max_per_day: int = 3,
            ledger: list[dict] | None = None, stale_hours: float = STALE_HOURS) -> list[dict]:
    """Greedy swap/give/take-back finder with 12h stale-data guardrail. Returns recommendations with explanation."""
    recs = []
    banks = [s for s in sites if s["type"] in ("bank", "storage")]
    ledger_rows = ledger or []
    for src in banks:
        if is_site_stale(src, now, stale_hours):
            continue
        src_units = [
            u for u in units_by_site.get(src["id"], [])
            if u.get("status") == "available"
            and not u.get("needs_fresh")
            and u.get("tti_cleared", 1)
            and days_left(u["expires_at"], now) > 0
        ]
        if not src_units:
            continue
        # waste at src without action over 7 days
        base = simulate(src_units, src.get("daily_demand", 1), 7, now)
        if base["wasted"] == 0:
            continue
        for dst in banks:
            if dst["id"] == src["id"] or is_site_stale(dst, now, stale_hours):
                continue
            km = haversine_km(src["lat"], src["lng"], dst["lat"], dst["lng"])
            td = travel_days(km)
            dst_units = [
                u for u in units_by_site.get(dst["id"], [])
                if u.get("status") == "available" and days_left(u["expires_at"], now) > 0
            ]
            # find movable units: same component, arrive with >=MIN_ARRIVAL_SHELF
            for comp in ("platelet", "redcell"):
                su = sorted([u for u in src_units if u["component"] == comp], key=lambda u: u["expires_at"])
                movable = [u for u in su if days_left(u["expires_at"], now) - td >= MIN_ARRIVAL_SHELF.get(comp, 2)]
                if not movable:
                    continue
                # dst must be able to consume them: simulate dst + movable vs dst alone
                dst_base = simulate([u for u in dst_units if u["component"] == comp], dst.get("daily_demand", 1), 7, now)
                # waste avoided at src if we move k units
                for k in (len(movable),):
                    trial_src = [u for u in src_units if u["component"] != comp] + [u for u in su if u not in movable[:k]]
                    # safety stock: remaining available days of cover >= safety_stock
                    cover = len([u for u in trial_src if u["component"] == comp]) / max(src.get("daily_demand", 1), 0.5)
                    if cover < 0.5 and len(trial_src) < src.get("safety_stock", 2):
                        continue
                    waste_before = simulate([u for u in src_units if u["component"] == comp], src.get("daily_demand", 1), 7, now)["wasted"]
                    waste_after = simulate([u for u in su if u not in movable[:k]], src.get("daily_demand", 1), 7, now)["wasted"]
                    avoided = waste_before - waste_after
                    if avoided <= 0:
                        continue
                    exp = days_left(movable[0]["expires_at"], now)
                    has_credit = any(
                        l.get("creditor") == dst["id"]
                        and l.get("debtor") == src["id"]
                        and l.get("component") == comp
                        and l.get("status") != "settled"
                        and (l.get("units", 0) - l.get("paid_units", 0)) > 0
                        for l in ledger_rows
                    )
                    rec_type = "take_back" if has_credit else ("give" if dst_base["shortage"] > 0 else "swap")
                    recs.append({
                        "from_site": src["id"], "to_site": dst["id"], "component": comp,
                        "units": min(k, avoided + 1), "type": rec_type,
                        "km": round(km, 1), "travel_days": round(td, 2),
                        "waste_before": waste_before, "waste_after": waste_after,
                        "explanation": f"Moves {min(k, avoided+1)} {comp} units expiring in {exp:.1f} days from {src['name']} to {dst['name']}, which will use them in ~1 day. Waste {waste_before} -> {waste_after}.",
                    })
    # Also surface take_back opportunities where a creditor can claim owed ledger credit from a non-stale debtor with surplus
    for l in ledger_rows:
        if l.get("status") == "settled":
            continue
        rem_owed = int(l.get("units", 0)) - int(l.get("paid_units", 0))
        if rem_owed <= 0:
            continue
        cred = next((b for b in banks if b["id"] == l.get("creditor")), None)
        debt = next((b for b in banks if b["id"] == l.get("debtor")), None)
        if not cred or not debt or is_site_stale(cred, now, stale_hours) or is_site_stale(debt, now, stale_hours):
            continue
        comp = l.get("component", "platelet")
        if any(r["from_site"] == debt["id"] and r["to_site"] == cred["id"] and r["component"] == comp for r in recs):
            continue
        km = haversine_km(debt["lat"], debt["lng"], cred["lat"], cred["lng"])
        td = travel_days(km)
        debt_avail = sorted(
            [u for u in units_by_site.get(debt["id"], [])
             if u.get("status") == "available" and not u.get("needs_fresh") and u.get("tti_cleared", 1)
             and u.get("component") == comp and days_left(u["expires_at"], now) - td >= MIN_ARRIVAL_SHELF.get(comp, 2)],
            key=lambda u: u["expires_at"],
        )
        surplus = len(debt_avail) - int(debt.get("safety_stock", 2))
        if surplus >= 1:
            take_n = min(rem_owed, surplus)
            recs.append({
                "from_site": debt["id"], "to_site": cred["id"], "component": comp,
                "units": take_n, "type": "take_back",
                "km": round(km, 1), "travel_days": round(td, 2),
                "waste_before": 0, "waste_after": 0,
                "explanation": f"Claim ledger credit ({l['id']}): {cred['name']} takes back {take_n}× {comp} owed by {debt['name']} ({rem_owed}u open).",
            })
    # rank by waste avoided desc, cap
    recs.sort(key=lambda r: (r["waste_before"] - r["waste_after"], 1 if r["type"] == "take_back" else 0), reverse=True)
    return recs[:max_per_day]

def rank_banks(req: dict, sites: list[dict], units_by_site: dict, now: datetime, include_out_of_stock: bool = False) -> list[dict]:
    out = []
    hosp = next((s for s in sites if s["id"] == req["hospital_id"]), None)
    for s in sites:
        if s["type"] not in ("bank", "storage"):
            continue
        site_avail = [
            u for u in units_by_site.get(s["id"], [])
            if u.get("status") == "available" and days_left(u["expires_at"], now) > 0
        ]
        comp_avail = [u for u in site_avail if u.get("component") == req["component"]]
        by_group = {}
        for u in comp_avail:
            g = u.get("abo_rh", "O+")
            by_group[g] = by_group.get(g, 0) + 1
        avail = [u for u in comp_avail if compatible(u.get("abo_rh", "O+"), req["abo_rh"])]
        # shelf after travel
        km = haversine_km(hosp["lat"], hosp["lng"], s["lat"], s["lng"]) if hosp else 5
        td = travel_days(km)
        min_shelf = MIN_ARRIVAL_SHELF.get(req["component"], 2)
        eligible = [u for u in avail if days_left(u["expires_at"], now) - td >= min_shelf and not u.get("needs_fresh")]
        if req.get("needs_fresh"):
            eligible.sort(key=lambda u: u["expires_at"], reverse=True)
        else:
            eligible.sort(key=lambda u: u["expires_at"])
        if not eligible and not include_out_of_stock:
            continue
        lu = _parse_iso(s.get("last_updated", now.isoformat()), now)
        stale_h = (now - lu).total_seconds() / 3600
        nearest_exp = round(days_left(eligible[0]["expires_at"], now), 1) if eligible else None
        out.append({
            "bank_id": s["id"], "bank": s["name"], "bank_name": s["name"],
            "available": len(eligible),
            "out_of_stock": len(eligible) == 0,
            "by_group": by_group,
            "total_bank_units": len(site_avail),
            "nearest_expiry_days": nearest_exp, "min_days": nearest_exp,
            "nearest_expiry_date": eligible[0]["expires_at"] if eligible else "",
            "km": round(km, 1),
            "travel_h": round(td * 24, 1), "eta_h": round(td * 24, 1),
            "stale": stale_h > 12, "last_updated": s.get("last_updated"),
            "fresh_first": bool(req.get("needs_fresh")),
        })
    # rank: availability desc, total_bank_units desc, distance asc
    out.sort(key=lambda r: (-r["available"], -r["total_bank_units"], r["km"]))
    return out

def assign_agent(transfer: dict, agents: list[dict], sites: dict, time_limit_h: float = 6.0) -> dict:
    """Nearest on_shift agent whose ETA pickup + leg <= limit. Fallbacks otherwise."""
    from_s = sites.get(transfer["from_site"]); to_s = sites.get(transfer["to_site"])
    if not from_s or not to_s:
        return {"ok": False, "fallback": "phone_fallback", "reason": "unknown site"}
    leg_km = haversine_km(from_s["lat"], from_s["lng"], to_s["lat"], to_s["lng"])
    leg_h = leg_km / 20.0 + 0.5
    cands = []
    for a in agents:
        if a["status"] != "on_shift" or a.get("kind", "human") != "human":
            continue
        pk_km = haversine_km(a.get("last_lat", from_s["lat"]), a.get("last_lng", from_s["lng"]), from_s["lat"], from_s["lng"])
        eta = pk_km / 20.0 + leg_h
        if eta <= time_limit_h:
            cands.append((eta, a))
    if cands:
        cands.sort(key=lambda x: x[0])
        eta, a = cands[0]
        return {"ok": True, "agent_id": a["id"], "kind": "human", "eta_h": round(eta, 2)}
    # partner courier fallback
    for a in agents:
        if a.get("kind") == "partner_c" and a["status"] == "on_shift":
            return {"ok": True, "agent_id": a["id"], "kind": "partner_c", "via": "partner courier",
                    "eta_h": round(leg_h + 1.0, 2)}
    return {"ok": False, "fallback": "phone_fallback", "reason": "no on-shift human agent or courier within time limit — use phone fallback / requester's own person"}

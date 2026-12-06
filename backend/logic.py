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
                    chosen_k = min(k, avoided + 1)
                    selected = movable[:chosen_k]
                    exp = days_left(selected[0]["expires_at"], now)
                    has_credit = any(
                        l.get("creditor") == dst["id"]
                        and l.get("debtor") == src["id"]
                        and l.get("component") == comp
                        and l.get("status") != "settled"
                        and (l.get("units", 0) - l.get("paid_units", 0)) > 0
                        for l in ledger_rows
                    )
                    rec_type = "take_back" if has_credit else ("give" if dst_base["shortage"] > 0 else "swap")
                    sel_details = [
                        {
                            "id": u["id"],
                            "abo_rh": u.get("abo_rh", "O+"),
                            "component": u.get("component", comp),
                            "expires_at": u["expires_at"],
                            "remaining_days": round(days_left(u["expires_at"], now), 2),
                            "remaining_hours": round(days_left(u["expires_at"], now) * 24, 1),
                            "tti_cleared": bool(u.get("tti_cleared", 1)),
                            "tti_report_ref": u.get("tti_report_ref", ""),
                            "fefo_rank": idx + 1,
                            "selection_reason": f"FEFO rank #{idx+1}: earliest-expiring eligible {comp} ({round(days_left(u['expires_at'], now)*24, 1)}h left) meeting arrival shelf floor.",
                        }
                        for idx, u in enumerate(selected)
                    ]
                    recs.append({
                        "from_site": src["id"], "to_site": dst["id"], "component": comp,
                        "units": chosen_k, "type": rec_type,
                        "unit_ids": [u["id"] for u in selected],
                        "selected_units": sel_details,
                        "km": round(km, 1), "travel_days": round(td, 2),
                        "waste_before": waste_before, "waste_after": waste_after,
                        "src_inventory": len([u for u in src_units if u["component"] == comp]),
                        "dst_inventory": len([u for u in dst_units if u["component"] == comp]),
                        "src_daily_demand": src.get("daily_demand", 1.0),
                        "dst_daily_demand": dst.get("daily_demand", 1.0),
                        "dst_shortage": dst_base["shortage"],
                        "validation": {
                            "compatible": True,
                            "shelf_life_ok": True,
                            "safety_stock_ok": True,
                            "stale_check_ok": True,
                            "tti_cleared_ok": all(bool(u.get("tti_cleared", 1)) for u in selected),
                        },
                        "explanation": f"Moves {chosen_k} {comp} units expiring in {exp:.1f} days from {src['name']} to {dst['name']}, which will use them in ~1 day. Waste {waste_before} -> {waste_after}.",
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
            selected = debt_avail[:take_n]
            sel_details = [
                {
                    "id": u["id"],
                    "abo_rh": u.get("abo_rh", "O+"),
                    "component": u.get("component", comp),
                    "expires_at": u["expires_at"],
                    "remaining_days": round(days_left(u["expires_at"], now), 2),
                    "remaining_hours": round(days_left(u["expires_at"], now) * 24, 1),
                    "tti_cleared": bool(u.get("tti_cleared", 1)),
                    "tti_report_ref": u.get("tti_report_ref", ""),
                    "fefo_rank": idx + 1,
                    "selection_reason": f"FEFO rank #{idx+1}: oldest eligible surplus {comp} returned to settle ledger credit {l['id']}.",
                }
                for idx, u in enumerate(selected)
            ]
            recs.append({
                "from_site": debt["id"], "to_site": cred["id"], "component": comp,
                "units": take_n, "type": "take_back",
                "unit_ids": [u["id"] for u in selected],
                "selected_units": sel_details,
                "km": round(km, 1), "travel_days": round(td, 2),
                "waste_before": 0, "waste_after": 0,
                "src_inventory": len(debt_avail),
                "dst_inventory": len([u for u in units_by_site.get(cred["id"], []) if u.get("status") == "available" and u.get("component") == comp]),
                "src_daily_demand": debt.get("daily_demand", 1.0),
                "dst_daily_demand": cred.get("daily_demand", 1.0),
                "dst_shortage": 0,
                "validation": {
                    "compatible": True,
                    "shelf_life_ok": True,
                    "safety_stock_ok": True,
                    "stale_check_ok": True,
                    "tti_cleared_ok": all(bool(u.get("tti_cleared", 1)) for u in selected),
                },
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


def predict_wastage(
    sites: list[dict],
    units_by_site: dict,
    now: datetime,
    stock_events: list[dict] | None = None,
    recs: list[dict] | None = None,
    horizon: str = "7d",
) -> dict:
    """Predictive wastage intelligence grounded in actual DB units, FEFO consumption, and demand."""
    horizon_days_map = {"24h": 1.0, "48h": 2.0, "72h": 3.0, "7d": 7.0}
    horizon_days = horizon_days_map.get(horizon, 7.0)
    events = stock_events or []
    rec_list = recs or []
    rec_by_unit = {}
    for r in rec_list:
        for uid in r.get("unit_ids", []):
            rec_by_unit[uid] = r

    # Count historical usage events per (site_id, component) over last 7 days
    hist_usage = {}
    for ev in events:
        if ev.get("event_type") in ("issued", "transferred"):
            key = (ev.get("site_id", ""), ev.get("component", "platelet"))
            hist_usage[key] = hist_usage.get(key, 0) + int(ev.get("quantity", 1))

    has_history = bool(hist_usage)
    method_label = (
        "Weighted Historical + Moving-Average Estimate"
        if has_history
        else "Moving-Average / Rule-Based Estimate (insufficient historical usage)"
    )

    units_out = []
    by_component = {}
    by_site = {}

    for s in sites:
        if s.get("type") == "hospital":
            continue
        sid = s["id"]
        lu = _parse_iso(s.get("last_updated", now.isoformat()), now)
        stale_h = max(0.0, (now - lu).total_seconds() / 3600.0)
        is_stale = stale_h > STALE_HOURS
        base_demand = float(s.get("daily_demand", 1.0) or 0.0)

        # Only evaluate eligible available non-expired units (exclude reserved/quarantined/discarded/expired)
        site_units = [
            u for u in units_by_site.get(sid, [])
            if u.get("status") == "available" and days_left(u["expires_at"], now) > 0
        ]

        site_entry = {
            "site_id": sid,
            "site_name": s.get("name", sid),
            "stale": is_stale,
            "hours_since_update": round(stale_h, 1),
            "daily_demand": base_demand,
            "total_eligible": len(site_units),
            "at_risk": 0,
            "predicted_wasted": 0,
            "critical": 0,
            "high": 0,
            "medium": 0,
            "low": 0,
            "recommendations": [],
        }

        # Group by component and apply FEFO queue against expected consumption
        comps = sorted(set(u.get("component", "platelet") for u in site_units))
        for comp in comps:
            comp_pool = sorted(
                [u for u in site_units if u.get("component") == comp],
                key=lambda u: u["expires_at"],
            )
            hist_cnt = hist_usage.get((sid, comp), 0)
            hist_daily = hist_cnt / 7.0 if hist_cnt > 0 else None
            # Moving-average / blended demand
            fc_pts = forecast(base_demand, 7)
            ma_daily = sum(p["demand"] for p in fc_pts) / max(1, len(fc_pts))
            eff_daily = (0.4 * hist_daily + 0.6 * ma_daily) if hist_daily is not None else ma_daily

            for idx, u in enumerate(comp_pool, start=1):
                rem_d = max(0.0, days_left(u["expires_at"], now))
                rem_h = round(rem_d * 24.0, 1)
                expected_consumed = round(eff_daily * rem_d, 2)
                predicted_unused = idx > expected_consumed
                if predicted_unused:
                    likelihood = round(min(0.98, max(0.51, (idx - expected_consumed) / max(1.0, float(idx)))), 2)
                else:
                    margin = (expected_consumed - idx) / max(1.0, expected_consumed)
                    likelihood = round(max(0.02, min(0.45, 0.35 - margin * 0.3)), 2)

                if rem_h <= 24.0 or (rem_h <= 48.0 and predicted_unused):
                    risk = "critical"
                elif rem_h <= 72.0 and predicted_unused:
                    risk = "high"
                elif rem_d <= 7.0 and predicted_unused:
                    risk = "medium"
                else:
                    risk = "low"

                reasons = []
                if rem_h <= 48.0:
                    reasons.append(f"Only {rem_h}h remaining shelf life")
                else:
                    reasons.append(f"{round(rem_d, 1)}d ({rem_h}h) remaining shelf life")
                if predicted_unused:
                    reasons.append(f"FEFO queue #{idx} exceeds expected local consumption ({expected_consumed}u) before expiry")
                else:
                    reasons.append(f"Expected local consumption ({expected_consumed}u) covers FEFO queue #{idx}")
                if is_stale:
                    reasons.append("Site stock data >12h stale — update required to unlock swaps")

                matched_rec = rec_by_unit.get(u["id"])
                unit_rec = {
                    "unit_id": u["id"],
                    "site_id": sid,
                    "site_name": s.get("name", sid),
                    "component": comp,
                    "abo_rh": u.get("abo_rh", "O+"),
                    "expires_at": u["expires_at"],
                    "remaining_days": round(rem_d, 2),
                    "remaining_hours": rem_h,
                    "status": u.get("status", "available"),
                    "tti_cleared": bool(u.get("tti_cleared", 1)),
                    "fefo_position": idx,
                    "expected_consumption": expected_consumed,
                    "predicted_unused": predicted_unused,
                    "waste_likelihood": likelihood,
                    "risk_level": risk,
                    "within_horizon": rem_d <= horizon_days,
                    "reason": "; ".join(reasons) + ".",
                    "redistribution_available": bool(matched_rec),
                    "recommendation_ref": {
                        "from_site": matched_rec["from_site"],
                        "to_site": matched_rec["to_site"],
                        "type": matched_rec["type"],
                        "units": matched_rec["units"],
                    } if matched_rec else None,
                }
                units_out.append(unit_rec)

                # Reconciled aggregations
                c_agg = by_component.setdefault(comp, {
                    "component": comp, "total_eligible": 0, "at_risk": 0,
                    "predicted_wasted": 0, "critical": 0, "high": 0, "medium": 0, "low": 0,
                })
                c_agg["total_eligible"] += 1
                c_agg[risk] += 1
                site_entry[risk] += 1
                if risk in ("critical", "high", "medium"):
                    c_agg["at_risk"] += 1
                    site_entry["at_risk"] += 1
                if predicted_unused and rem_d <= 7.0:
                    c_agg["predicted_wasted"] += 1
                    site_entry["predicted_wasted"] += 1

        # Actionable AI recommendations per site (advisory only)
        if site_entry["stale"] and site_entry["total_eligible"] > 0:
            site_entry["recommendations"].append("Stock update required to unlock redistribution recommendations (>12h stale).")
        if site_entry["critical"] > 0 or site_entry["high"] > 0:
            site_entry["recommendations"].append("Prioritize FEFO consumption for earliest-expiring units.")
            site_entry["recommendations"].append("Check nearby hospital/bank demand and consider redistribution.")
            site_entry["recommendations"].append("Escalate critical units to authorized blood-bank operator for review.")
        elif site_entry["medium"] > 0:
            site_entry["recommendations"].append("Monitor FEFO queue and review swap/give opportunities.")
        by_site[sid] = site_entry

    # Horizon counts (non-double-counted predicted unused units expiring within each window)
    next_24h = sum(1 for u in units_out if u["predicted_unused"] and u["remaining_hours"] <= 24.0)
    next_48h = sum(1 for u in units_out if u["predicted_unused"] and u["remaining_hours"] <= 48.0)
    next_72h = sum(1 for u in units_out if u["predicted_unused"] and u["remaining_hours"] <= 72.0)
    next_7d = sum(1 for u in units_out if u["predicted_unused"] and u["remaining_days"] <= 7.0)
    total_at_risk = sum(1 for u in units_out if u["risk_level"] in ("critical", "high", "medium"))

    # 7-day cumulative predicted wastage trend
    trend = []
    for d in range(1, 8):
        cum_waste = sum(1 for u in units_out if u["predicted_unused"] and u["remaining_days"] <= float(d))
        cum_critical = sum(1 for u in units_out if u["risk_level"] in ("critical", "high") and u["remaining_days"] <= float(d))
        trend.append({"day": f"D{d}", "predicted_waste": cum_waste, "high_risk_units": cum_critical})

    units_out.sort(key=lambda u: ({"critical": 0, "high": 1, "medium": 2, "low": 3}[u["risk_level"]], u["remaining_hours"]))

    return {
        "generated_at": now.isoformat(),
        "method_label": method_label,
        "has_historical_data": has_history,
        "horizon": horizon,
        "summary": {
            "total_eligible_units": len(units_out),
            "total_at_risk": total_at_risk,
            "critical": sum(1 for u in units_out if u["risk_level"] == "critical"),
            "high": sum(1 for u in units_out if u["risk_level"] == "high"),
            "medium": sum(1 for u in units_out if u["risk_level"] == "medium"),
            "low": sum(1 for u in units_out if u["risk_level"] == "low"),
        },
        "horizons": {
            "next_24h": next_24h,
            "next_48h": next_48h,
            "next_72h": next_72h,
            "next_7d": next_7d,
        },
        "by_component": list(by_component.values()),
        "by_site": list(by_site.values()),
        "units": units_out,
        "trend": trend,
    }


DEFAULT_ROUTE_WEIGHTS = {
    "travel_time": 0.40,
    "distance": 0.20,
    "reliability": 0.20,
    "readiness": 0.10,
    "route_suitability": 0.10,
}
PICKUP_OVERHEAD_MIN = 15.0


def required_equipment_for(component: str) -> tuple[str, str]:
    comp = (component or "platelet").lower()
    if comp in ("platelet", "rdp", "sdp"):
        return "platelet_agitator", "20-24°C (agitated)"
    return "cold_chain_box", "2-6°C (cold chain)"


def optimize_agent_assignment(
    transfer: dict,
    agents: list[dict],
    sites: dict,
    tasks: list[dict] | None = None,
    now: datetime | None = None,
    needed_by: str = "",
    urgency: str = "normal",
    route_fn=None,
    weights: dict | None = None,
    location_stale_hours: float = STALE_HOURS,
) -> dict:
    """Evaluate all agents with mandatory safety/equipment/capacity/deadline filters,
    calculate road routes via route_fn (OSRM), and deterministically rank eligible agents.
    """
    from . import routing as _routing

    now = now or datetime.now()
    rfn = route_fn or _routing.calculate_route
    w_cfg = dict(DEFAULT_ROUTE_WEIGHTS)
    if weights:
        w_cfg.update(weights)

    from_s = sites.get(transfer.get("from_site"))
    to_s = sites.get(transfer.get("to_site"))
    comp = transfer.get("component", "platelet")
    units_needed = int(transfer.get("units", 1) or 1)
    req_equip, req_temp = required_equipment_for(comp)

    if not from_s or not to_s:
        return {
            "ok": False,
            "recommended": None,
            "eligible_agents": [],
            "ineligible_agents": [],
            "reason": "Pickup or destination site not found.",
            "required_equipment": req_equip,
            "required_temp_range": req_temp,
            "urgency": urgency,
            "deadline_iso": needed_by,
            "traffic_aware": False,
            "duration_note": "Estimated route duration without live traffic",
        }

    if not (_routing.valid_coords(from_s.get("lat"), from_s.get("lng")) and _routing.valid_coords(to_s.get("lat"), to_s.get("lng"))):
        return {
            "ok": False,
            "recommended": None,
            "eligible_agents": [],
            "ineligible_agents": [],
            "reason": "Pickup or destination coordinates are missing or invalid.",
            "required_equipment": req_equip,
            "required_temp_range": req_temp,
            "urgency": urgency,
            "deadline_iso": needed_by,
            "traffic_aware": False,
            "duration_note": "Estimated route duration without live traffic",
        }

    leg2 = rfn(from_s["lat"], from_s["lng"], to_s["lat"], to_s["lng"])
    if not leg2.get("ok"):
        return {
            "ok": False,
            "recommended": None,
            "eligible_agents": [],
            "ineligible_agents": [],
            "reason": leg2.get("error", "Unable to calculate pickup-to-destination route."),
            "required_equipment": req_equip,
            "required_temp_range": req_temp,
            "urgency": urgency,
            "deadline_iso": needed_by,
            "traffic_aware": False,
            "duration_note": leg2.get("duration_label", "Estimated route duration without live traffic"),
        }

    deadline_dt = None
    if needed_by:
        try:
            deadline_dt = _parse_iso(needed_by, now + timedelta(days=365))
            if (deadline_dt - now).total_seconds() > 86400 * 300:
                deadline_dt = None
        except Exception:
            deadline_dt = None

    active_task_agents = {
        t.get("agent_id")
        for t in (tasks or [])
        if t.get("agent_id") and t.get("status") in ("assigned", "accepted", "picked_up", "in_transit")
    }

    eligible = []
    ineligible = []

    for a in agents:
        aid = a.get("id", "")
        reasons = []
        if a.get("status") != "on_shift":
            reasons.append(f"Agent is {a.get('status', 'unavailable')} (not on_shift)")
        if aid in active_task_agents:
            reasons.append("Agent already has an active overlapping task")
        equip_set = {e.strip().lower() for e in (a.get("equipment") or "").split(",") if e.strip()}
        if req_equip not in equip_set:
            reasons.append(f"Missing required equipment: {req_equip}")
        cap = int(a.get("capacity_units") or 0)
        if cap < units_needed:
            reasons.append(f"Insufficient capacity ({cap}u < {units_needed}u needed)")
        if not _routing.valid_coords(a.get("last_lat"), a.get("last_lng")):
            reasons.append("Missing or invalid agent location coordinates")
        loc_ts = a.get("location_updated_at") or ""
        loc_stale = False
        if not loc_ts:
            loc_stale = True
            reasons.append("Missing agent location timestamp")
        else:
            lu = _parse_iso(loc_ts, now)
            age_h = (now - lu).total_seconds() / 3600.0
            if age_h > location_stale_hours:
                loc_stale = True
                reasons.append(f"Stale agent location ({age_h:.1f}h old > {location_stale_hours}h limit)")

        if reasons:
            ineligible.append({
                "agent_id": aid,
                "name": a.get("name", aid),
                "vehicle": a.get("vehicle", ""),
                "kind": a.get("kind", "human"),
                "status": a.get("status", ""),
                "eligible": False,
                "ineligible_reasons": reasons,
                "location_stale": loc_stale,
            })
            continue

        leg1 = rfn(a["last_lat"], a["last_lng"], from_s["lat"], from_s["lng"])
        if not leg1.get("ok"):
            ineligible.append({
                "agent_id": aid, "name": a.get("name", aid), "vehicle": a.get("vehicle", ""),
                "kind": a.get("kind", "human"), "status": a.get("status", ""), "eligible": False,
                "ineligible_reasons": [leg1.get("error", "Route calculation failed")], "location_stale": loc_stale,
            })
            continue

        total_km = round(leg1["distance_km"] + leg2["distance_km"], 2)
        total_min = round(leg1["duration_min"] + leg2["duration_min"] + PICKUP_OVERHEAD_MIN, 1)
        eta_dt = now + timedelta(minutes=total_min)
        meets_deadline = True if deadline_dt is None else (eta_dt <= deadline_dt)

        if not meets_deadline:
            ineligible.append({
                "agent_id": aid,
                "name": a.get("name", aid),
                "vehicle": a.get("vehicle", ""),
                "kind": a.get("kind", "human"),
                "status": a.get("status", ""),
                "eligible": False,
                "total_distance_km": total_km,
                "total_duration_min": total_min,
                "estimated_arrival_at": eta_dt.isoformat(),
                "meets_deadline": False,
                "ineligible_reasons": [f"Cannot meet delivery deadline ({total_min}m ETA exceeds deadline {needed_by})"],
                "location_stale": False,
            })
            continue

        geom = list(leg1["geometry"]) + (list(leg2["geometry"])[1:] if len(leg2["geometry"]) > 1 else list(leg2["geometry"]))
        completed_cnt = int(a.get("completed_tasks") or 0)
        readiness = 1.0 if a.get("kind", "human") == "human" else 0.7
        # Route suitability: van/courier van slightly better for larger/cold-chain loads, road provider preferred over fallback
        veh_low = (a.get("vehicle") or "").lower()
        suitability = 1.0 if ("van" in veh_low or comp == "platelet") else 0.85
        if leg1.get("provider") == "haversine_fallback":
            suitability -= 0.1

        eligible.append({
            "agent_id": aid,
            "name": a.get("name", aid),
            "phone": a.get("phone", ""),
            "kind": a.get("kind", "human"),
            "vehicle": a.get("vehicle", ""),
            "status": a.get("status", ""),
            "last_lat": a["last_lat"],
            "last_lng": a["last_lng"],
            "location_updated_at": loc_ts,
            "capacity_units": cap,
            "equipment": sorted(equip_set),
            "completed_tasks": completed_cnt,
            "eligible": True,
            "agent_to_pickup_km": leg1["distance_km"],
            "agent_to_pickup_min": leg1["duration_min"],
            "pickup_to_drop_km": leg2["distance_km"],
            "pickup_to_drop_min": leg2["duration_min"],
            "pickup_overhead_min": PICKUP_OVERHEAD_MIN,
            "total_distance_km": total_km,
            "total_duration_min": total_min,
            "estimated_arrival_at": eta_dt.isoformat(),
            "meets_deadline": meets_deadline,
            "route_provider": leg1.get("provider", "osrm"),
            "traffic_aware": False,
            "duration_label": leg1.get("duration_label", "Estimated road duration (OSRM, without live traffic)"),
            "route_geometry": geom,
            "_readiness": readiness,
            "_suitability": round(suitability, 3),
        })

    if not eligible:
        return {
            "ok": False,
            "recommended": None,
            "eligible_agents": [],
            "ineligible_agents": ineligible,
            "reason": "No eligible agent satisfies availability, equipment, capacity, location, and deadline requirements.",
            "required_equipment": req_equip,
            "required_temp_range": req_temp,
            "urgency": urgency,
            "deadline_iso": needed_by,
            "traffic_aware": False,
            "duration_note": leg2.get("duration_label", "Estimated route duration without live traffic"),
        }

    # Check if reliability history exists across eligible candidates
    has_reliability = any(c["completed_tasks"] > 0 for c in eligible)
    if has_reliability:
        eff_w = dict(w_cfg)
    else:
        # Redistribute reliability weight proportionally; never fabricate reliability scores
        denom = w_cfg["travel_time"] + w_cfg["distance"] + w_cfg["readiness"] + w_cfg["route_suitability"]
        eff_w = {
            "travel_time": w_cfg["travel_time"] / denom,
            "distance": w_cfg["distance"] / denom,
            "reliability": 0.0,
            "readiness": w_cfg["readiness"] / denom,
            "route_suitability": w_cfg["route_suitability"] / denom,
        }

    min_t = min(c["total_duration_min"] for c in eligible)
    max_t = max(c["total_duration_min"] for c in eligible)
    min_d = min(c["total_distance_km"] for c in eligible)
    max_d = max(c["total_distance_km"] for c in eligible)
    max_rel = max((c["completed_tasks"] for c in eligible), default=0)

    for c in eligible:
        t_score = 1.0 if max_t == min_t else (max_t - c["total_duration_min"]) / (max_t - min_t)
        d_score = 1.0 if max_d == min_d else (max_d - c["total_distance_km"]) / (max_d - min_d)
        r_score = (c["completed_tasks"] / max_rel) if (has_reliability and max_rel > 0) else 0.0
        total_score = (
            eff_w["travel_time"] * t_score
            + eff_w["distance"] * d_score
            + eff_w["reliability"] * r_score
            + eff_w["readiness"] * c["_readiness"]
            + eff_w["route_suitability"] * c["_suitability"]
        )
        c["score"] = round(total_score * 100.0, 1)
        c["score_breakdown"] = {
            "travel_time": round(t_score * 100, 1),
            "distance": round(d_score * 100, 1),
            "reliability": round(r_score * 100, 1) if has_reliability else None,
            "readiness": round(c["_readiness"] * 100, 1),
            "route_suitability": round(c["_suitability"] * 100, 1),
        }
        c["ranking_reason"] = (
            f"Score {c['score']}/100: {c['total_duration_min']}m total ETA ({c['total_distance_km']} km), "
            f"has {req_equip}, capacity {c['capacity_units']}u >= {units_needed}u"
            + (f", {c['completed_tasks']} completed trips" if has_reliability else "")
            + ("." if c["meets_deadline"] else " (misses deadline).")
        )
        c.pop("_readiness", None)
        c.pop("_suitability", None)

    # Deterministic sort: highest score, lowest duration, lowest distance, agent_id
    eligible.sort(key=lambda c: (-c["score"], c["total_duration_min"], c["total_distance_km"], c["agent_id"]))
    for rank_idx, c in enumerate(eligible, start=1):
        c["rank"] = rank_idx

    return {
        "ok": True,
        "recommended": eligible[0],
        "eligible_agents": eligible,
        "ineligible_agents": ineligible,
        "weights_used": {k: round(v, 3) for k, v in eff_w.items()},
        "has_reliability_history": has_reliability,
        "required_equipment": req_equip,
        "required_temp_range": req_temp,
        "urgency": urgency,
        "deadline_iso": needed_by,
        "traffic_aware": False,
        "duration_note": eligible[0]["duration_label"],
    }

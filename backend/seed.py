"""Seed demo + random scenarios. Real Bengaluru coordinates."""
import random
from datetime import datetime, timedelta
from .store import init, db, engine, Base, Site, Unit, User, Agent, Transfer, Task, Manifest, TemperatureLog, Notification, Ledger, StockEvent  # engine kept for drop_all compat

BANKS = [
    ("bank-a", "Bank A · MG Road", 12.9716, 77.5946, 1.0, 2),
    ("bank-b", "Bank B · Koramangala", 12.9352, 77.6245, 2.0, 3),
    ("bank-c", "Bank C · Whitefield", 12.9698, 77.7499, 1.5, 2),
    ("bank-d", "Bank D · Yelahanka", 13.1007, 77.5963, 1.2, 2),
    ("bank-e", "Bank E · Jayanagar", 12.9250, 77.5938, 1.8, 3),
    ("bank-f", "Bank F · Peenya", 13.0285, 77.5185, 1.0, 2),
]
HOSPS = [
    ("hosp-1", "City Hospital · Koramangala", 12.9410, 77.6200, 2.5, 2),
    ("hosp-2", "St Mary Hospital · MG Road", 12.9750, 77.6000, 2.0, 2),
]
AGENTS = [
    ("agent-1", "Ravi Kumar", "+91-98000-00001", "human", 12.9500, 77.6100, "Bike", 6, "platelet_agitator,cold_chain_box", 12),
    ("agent-2", "Sana Sheikh", "+91-98000-00002", "human", 12.9300, 77.6300, "Bike", 4, "cold_chain_box", 8),
    ("agent-3", "Arun Das", "+91-98000-00003", "human", 12.9750, 77.5900, "Van", 20, "platelet_agitator,cold_chain_box", 15),
    ("courier-1", "Partner Courier · Dunzo-style", "+91-98000-00999", "partner_c", 12.9600, 77.6100, "Courier van", 15, "platelet_agitator,cold_chain_box", 5),
]


def seed(scenario="demo"):
    saved_users = []
    try:
        with db() as s:
            for u in s.query(User).all():
                if u.id not in ("u-bank", "u-hosp", "u-coord") and getattr(u, "email", ""):
                    saved_users.append({
                        "id": u.id, "email": u.email, "password_hash": u.password_hash,
                        "site_id": u.site_id, "role": u.role, "language": u.language,
                    })
    except Exception:
        pass
    # Drop first: an older app.db (pre-SQLAlchemy schema) would otherwise lack
    # new columns (agents.kind, transfers.proposed_by, requests.source, …).
    try:
        Base.metadata.drop_all(engine)
    except Exception:
        pass
    init()
    with db() as s:
        for M in ("stock_events", "notifications", "temperature_logs", "manifests", "ai_actions", "audit_log", "ledger", "tasks", "transfers", "requests", "units", "users", "agents", "sites"):
            try:
                s.execute(__import__("sqlalchemy").text(f"DELETE FROM {M}"))
            except Exception:
                pass
        now = datetime.now()
        rng = random.Random(42 if scenario == "random" else 7)
        for sid, name, lat, lng, dem, safe in BANKS + HOSPS:
            typ = "hospital" if sid.startswith("hosp") else "bank"
            hrs_ago = 14 if (scenario == "demo" and sid == "bank-f") else rng.choice([1, 2, 3, 8])
            s.add(Site(id=sid, name=name, type=typ, lat=lat, lng=lng,
                       daily_demand=dem, safety_stock=safe,
                       last_updated=(now - timedelta(hours=hrs_ago)).isoformat()))
        for aid, name, phone, kind, lat, lng, veh, cap, equip, comp_cnt in AGENTS:
            s.add(Agent(id=aid, name=name, phone=phone, kind=kind, status="on_shift",
                        last_lat=lat, last_lng=lng, vehicle=veh, capacity_units=cap,
                        equipment=equip, location_updated_at=now.isoformat(), completed_tasks=comp_cnt))
        # demo users (with password 'demo123' hashed via pbkdf2_hmac)
        import hashlib
        def _pw(p):
            return hashlib.pbkdf2_hmac("sha256", p.encode(), b"raktsetu-salt", 10000).hex()
        s.add(User(id="u-bank", email="bank@raktsetu.demo", password_hash=_pw("demo123"), site_id="bank-a", role="bank", language="en"))
        s.add(User(id="u-hosp", email="hospital@raktsetu.demo", password_hash=_pw("demo123"), site_id="hosp-1", role="hospital", language="en"))
        s.add(User(id="u-coord", email="admin@raktsetu.demo", password_hash=_pw("demo123"), site_id="bank-a", role="admin", language="en"))
        for su in saved_users:
            s.add(User(**su))
        uid = [0]

        def add(site, comp, abo, days_left, needs_fresh=0, status="available"):
            uid[0] += 1
            unit_id = f"u-{uid[0]}"
            added_iso = (now - timedelta(days=1)).isoformat()
            s.add(Unit(id=unit_id, site_id=site, origin_site_id=site, component=comp, abo_rh=abo,
                       added_at=added_iso, expires_at=(now + timedelta(days=days_left)).isoformat(),
                       status=status, needs_fresh=needs_fresh,
                       tti_cleared=1, tti_report_ref=f"TTI-SIM-{uid[0]:04d}"))
            s.add(StockEvent(site_id=site, unit_id=unit_id, event_type="added", component=comp,
                             abo_rh=abo, quantity=1, detail="Initial synthetic seed", ts=added_iso))

        if scenario == "demo":
            for _ in range(4):
                add("bank-a", "platelet", "O+", 2.0)
            for _ in range(3):
                add("bank-a", "redcell", "O+", 20)
            add("bank-a", "redcell", "A+", 25)
            add("bank-a", "redcell", "A-", 18)
            add("bank-a", "redcell", "B-", 22)
            add("bank-a", "redcell", "AB+", 28)
            add("bank-a", "redcell", "O-", 15)
            add("bank-a", "redcell", "B+", -1.0, status="expired")
            s.add(Ledger(
                id="l-demo-1", creditor="bank-a", debtor="bank-b", component="platelet",
                units=5, paid_units=2, transfer_id="tr-demo-prev",
                due_by=(now + timedelta(days=20)).isoformat(), status="partially_settled",
            ))
            s.add(Ledger(
                id="l-demo-2", creditor="bank-c", debtor="bank-a", component="redcell",
                units=3, paid_units=0, transfer_id="tr-demo-prev-2",
                due_by=(now + timedelta(days=15)).isoformat(), status="open",
            ))
            for _ in range(6):
                add("bank-b", "platelet", "O+", 5.0)
            add("bank-b", "platelet", "A+", 4.5)
            add("bank-b", "platelet", "B+", 4.0)
            for _ in range(2):
                add("bank-b", "redcell", "O+", 30)
            add("bank-b", "redcell", "A-", 26)
            add("bank-b", "redcell", "AB-", 24)
            add("bank-b", "redcell", "B+", 19)
            for _ in range(3):
                add("bank-c", "platelet", "A+", 2.2)
            add("bank-c", "platelet", "O+", 3.4)
            add("bank-c", "platelet", "O-", 4.1)
            add("bank-c", "platelet", "B+", 3.1)
            add("bank-c", "platelet", "AB+", 3.8)
            add("bank-c", "redcell", "O+", 24)
            add("bank-c", "redcell", "A+", 28)
            add("bank-c", "redcell", "A-", 21)
            add("bank-c", "redcell", "B-", 19)
            add("bank-c", "redcell", "AB+", 30)
            for sid, *_ in [BANKS[3], BANKS[4], BANKS[5]]:
                for _ in range(4):
                    add(sid, "platelet", rng.choice(["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"]), round(rng.uniform(1.8, 5), 1))
                for _ in range(3):
                    add(sid, "redcell", rng.choice(["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"]), round(rng.uniform(10, 35), 1))
            add("hosp-2", "platelet", "O+", 3.5)
            add("hosp-2", "platelet", "O+", 3.0)
            add("hosp-1", "platelet", "O+", 3.5)
            add("hosp-1", "platelet", "O+", 3.0)
            add("hosp-1", "redcell", "O+", 20)
            # Pending partner swap for Bank A to verify dual-bank approval
            s.add(Transfer(
                id="tr-swap-pending", from_site="bank-c", to_site="bank-a", units=2,
                return_units=2, type="swap", requested_by="bank-c", approved_by="bank-c",
                partner_approved=0, status="pending_partner_approval", agent_id="",
                fee=400, component="platelet", proposed_by="human",
            ))
            # Settled bank-to-bank swap history entry
            s.add(Transfer(
                id="tr-swap-settled", from_site="bank-b", to_site="bank-e", units=3,
                return_units=3, type="swap", requested_by="bank-b", approved_by="bank-b",
                partner_approved=1, status="settled", agent_id="",
                fee=400, component="platelet", proposed_by="human",
            ))
            # Sample active transfer + task + temperature log + manifest for immediate UI preview
            s.add(Transfer(
                id="tr-demo-1", from_site="bank-b", to_site="hosp-1", units=2,
                type="hospital_request", requested_by="hosp-1", approved_by="bank-b",
                status="in_transit", agent_id="agent-1", fee=400, component="platelet",
                proposed_by="human", manifest_id="MAN-DEMO-01",
                sbtc_intimation_status="simulated_recorded", sbtc_reference="SBTC-SIM-2026-01",
            ))
            s.add(Task(
                id="task-demo-1", transfer_id="tr-demo-1", agent_id="agent-1",
                requested_by="hosp-1", pickup_site="bank-b", drop_site="hosp-1",
                status="in_transit", assigned_at=(now - timedelta(minutes=25)).isoformat(),
                picked_at=(now - timedelta(minutes=12)).isoformat(),
                otp="4829", time_limit=2.0, qr_confirmed=1, progress=0.65,
                temp_ok=1, temperature_log_ref="TLOG-DEMO-01",
            ))
            s.add(TemperatureLog(
                id="TLOG-DEMO-01", task_id="task-demo-1", component="platelet",
                reading_c=22.1, required_range="20-24°C (agitated)", temp_ok=1,
                recorded_at=(now - timedelta(minutes=10)).isoformat(),
                note="Simulated cold-chain/platelet agitator reading",
            ))
            s.add(Manifest(
                id="MAN-DEMO-01", transfer_id="tr-demo-1", from_site="bank-b", to_site="hosp-1",
                component="platelet", abo_rh="O+", unit_ids_json='["u-7","u-8"]',
                tti_verified=1, tti_report_ref="TTI-SIM-0007",
                required_temp_range="20-24°C (agitated)",
                actual_temp_log="TLOG-DEMO-01: 22.1°C (Simulated OK)",
                agent_details="Ravi Kumar (agent-1) · Bike",
                handover_status="In Transit (OTP 4829 Simulated)",
                created_at=(now - timedelta(minutes=25)).isoformat(),
            ))
            s.add(Notification(
                id="NOTIF-DEMO-01", transfer_id="tr-demo-1",
                authority="SBTC (Simulated)", status="simulated_recorded",
                submitted_at=(now - timedelta(minutes=24)).isoformat(),
                reference_no="SBTC-SIM-2026-01",
                acknowledgement="Simulated SBTC record only — not a live regulatory submission",
            ))
        else:
            for sid, *_ in BANKS:
                for _ in range(rng.randint(3, 9)):
                    comp = "platelet" if rng.random() < 0.6 else "redcell"
                    dl = round(rng.uniform(0.5, 5), 1) if comp == "platelet" else round(rng.uniform(5, 35), 1)
                    add(sid, comp, rng.choice(["O+", "A+", "B+", "O-"]),
                        dl, needs_fresh=1 if rng.random() < 0.1 else 0)
            add("hosp-2", "platelet", "O+", 3.5)
            add("hosp-2", "platelet", "A+", 3.0)
            add("hosp-1", "platelet", "O+", 3.5)
            add("hosp-1", "redcell", "O+", 20)
        s.execute(__import__("sqlalchemy").text("DELETE FROM meta WHERE k='scenario'"))
        s.execute(__import__("sqlalchemy").text("INSERT INTO meta(k,v) VALUES('scenario', :v)"), {"v": scenario})
    return scenario


if __name__ == "__main__":
    print(seed("demo"))

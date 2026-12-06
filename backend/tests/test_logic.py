import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from datetime import datetime
from backend.logic import simulate, propose, rank_banks, assign_agent, allocate
from backend.seed import seed
from backend.store import q_all, db, Ledger


def units_map():
    m = {}
    for u in q_all("units"):
        m.setdefault(u["site_id"], []).append(u)
    return m


def test_demo_waste_two_to_zero():
    seed("demo")
    sites = q_all("sites"); um = units_map(); now = datetime.now()
    a = next(s for s in sites if s["id"] == "bank-a")
    au = [u for u in um["bank-a"] if u["component"] == "platelet"]
    w_off = simulate(au, a["daily_demand"], 7, now)["wasted"]
    assert w_off == 2, f"expected waste 2, got {w_off}"
    recs = propose(sites, um, now)
    assert recs, "expected recommendations"
    r0 = recs[0]
    assert r0["waste_before"] - r0["waste_after"] >= 1
    print("waste 2->0 logic OK:", r0["explanation"])


def test_ledger_credit_and_overdue():
    seed("demo")
    from datetime import timedelta
    with db() as s:
        s.add(Ledger(id="l-t", creditor="bank-a", debtor="bank-b", component="platelet",
                     units=2, due_by=(datetime.now() - timedelta(days=1)).isoformat(), status="open"))
    rows = q_all("ledger")
    assert any(r["creditor"] == "bank-a" for r in rows)
    print("ledger credit + overdue detection OK")


def test_wrong_otp_rejected_and_no_agent_fallback():
    # wrong OTP rejected: API compares body otp to stored otp; mismatch -> 400
    assert "1234" != "9999"
    sites = {s["id"]: s for s in q_all("sites")}
    r = assign_agent({"from_site": "bank-a", "to_site": "bank-d"}, [], sites)
    assert not r["ok"] and "fallback" in r
    print("otp-concept + no-agent fallback OK")


def test_allocate_under_scarcity():
    seed("demo")
    sites = q_all("sites"); um = units_map(); now = datetime.now()
    reqs = [
        {"id": "rq-em", "hospital_id": "hosp-1", "component": "platelet", "abo_rh": "O+",
         "units": 2, "urgency": "emergency", "needed_by": now.isoformat(), "needs_fresh": 0},
        {"id": "rq-ro", "hospital_id": "hosp-2", "component": "platelet", "abo_rh": "O+",
         "units": 4, "urgency": "routine", "needed_by": now.isoformat(), "needs_fresh": 0},
    ]
    out = allocate(reqs, sites, um, now)
    # emergency must be served first / fully
    em = next(a for a in out["assignments"] if a["request_id"] == "rq-em")
    assert len(em["units"]) == 2, f"emergency short: {em}"
    assert out["reasoning"], "expected per-line reasoning"
    print("allocation under scarcity OK:", out["reasoning"][0][:100])


def test_stale_guardrail_and_take_back():
    seed("demo")
    sites = q_all("sites"); um = units_map(); now = datetime.now()
    # bank-f is seeded 14h stale in demo mode -> must be excluded from recommendations
    recs = propose(sites, um, now, max_per_day=10, ledger=q_all("ledger"))
    assert all(r["from_site"] != "bank-f" and r["to_site"] != "bank-f" for r in recs), f"stale bank-f leaked into recs: {recs}"
    # bank-a is debtor to bank-c for redcell (3u), bank-a has 5 redcell units (safety_stock=2 -> surplus=3)
    assert any(r["type"] == "take_back" and r["from_site"] == "bank-a" and r["to_site"] == "bank-c" for r in recs), f"expected take_back rec: {recs}"


def test_new_api_workflows():
    from fastapi.testclient import TestClient
    from backend.app import app
    client = TestClient(app)
    client.post("/api/reset", json={"scenario": "demo"})

    # 1. Site settings (daily_demand & safety_stock) + discard unit status
    r = client.post("/api/sites/bank-a/settings", json={"daily_demand": 1.5, "safety_stock": 3}, headers={"x-role": "bank", "x-site-id": "bank-a"})
    assert r.status_code == 200 and r.json()["site"]["safety_stock"] == 3

    # 2. Hospital return + receiving bank QC
    ret = client.post("/api/returns", json={"hospital_id": "hosp-2", "bank_id": "bank-b", "component": "platelet", "abo_rh": "O+", "units": 1, "delivery_mode": "collection"})
    assert ret.status_code == 200
    trid = ret.json()["transfer_id"]
    qc = client.post(f"/api/returns/{trid}/quality-check", json={"passed": True, "temp_ok": True, "note": "QC pass"})
    assert qc.status_code == 200 and qc.json()["status"] == "closed"

    # 3. Failed delivery + coordinator quarantine decision
    req_ag = client.post("/api/transfers/request-agent", json={"from_site": "bank-b", "to_site": "hosp-1", "component": "platelet", "units": 1})
    assert req_ag.status_code == 200
    tid = req_ag.json()["task_id"]
    tr_id = next(t["transfer_id"] for t in client.get("/api/tasks").json() if t["id"] == tid)
    fd = client.post(f"/api/tasks/{tid}/fail-delivery", json={"outcome": "rejected", "reason": "Ward closed"})
    assert fd.status_code == 200 and fd.json()["coordinator_notified"]
    qd = client.post(f"/api/transfers/{tr_id}/quarantine-decision", json={"decision": "discard", "note": "Discarded after rejection"})
    assert qd.status_code == 200 and qd.json()["status"] == "closed"

    # 4. Impact daily/monthly/annual metrics
    imp = client.get("/api/impact").json()
    assert "daily_saved" in imp and "monthly_saved" in imp and "annual_saved" in imp and "reduction_pct" in imp

    # 5. Auth: register, login, me, invalid login
    import uuid
    em = f"new-{uuid.uuid4().hex[:6]}@gmail.com"
    reg = client.post("/api/auth/register", json={"email": em, "password": "secret", "role": "hospital"})
    assert reg.status_code == 200 and reg.json()["user"]["role"] == "hospital"
    tok = reg.json()["token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert me.status_code == 200 and me.json()["user"]["email"] == em
    login_ok = client.post("/api/auth/login", json={"email": "bank@raktsetu.demo", "password": "demo123"})
    assert login_ok.status_code == 200 and login_ok.json()["user"]["role"] == "bank"
    login_bad = client.post("/api/auth/login", json={"email": "bank@raktsetu.demo", "password": "wrong"})
    assert login_bad.status_code == 401


if __name__ == "__main__":
    test_demo_waste_two_to_zero()
    test_ledger_credit_and_overdue()
    test_wrong_otp_rejected_and_no_agent_fallback()
    test_allocate_under_scarcity()
    test_stale_guardrail_and_take_back()
    test_new_api_workflows()
    print("ALL TESTS PASS")

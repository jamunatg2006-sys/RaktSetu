"""Tests for AI Transport Route Optimization & Intelligent Agent Assignment."""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from backend import logic, routing, ai_service


def _sites():
    return {
        "b1": {"id": "b1", "name": "Bank 1", "type": "bank", "lat": 12.9716, "lng": 77.5946},
        "h1": {"id": "h1", "name": "Hosp 1", "type": "hospital", "lat": 12.9410, "lng": 77.6200},
    }


def _agent(aid, name, status="on_shift", equip="platelet_agitator,cold_chain_box", cap=10,
           lat=12.96, lng=77.60, hrs_ago=0.5, completed=5, veh="Van"):
    now = datetime.now()
    return {
        "id": aid, "name": name, "phone": "+91-90000", "kind": "human", "status": status,
        "last_lat": lat, "last_lng": lng, "vehicle": veh, "capacity_units": cap,
        "equipment": equip,
        "location_updated_at": (now - timedelta(hours=hrs_ago)).isoformat() if hrs_ago is not None else "",
        "completed_tasks": completed,
    }


def _fake_route(lat1, lng1, lat2, lng2):
    km = round(logic.haversine_km(lat1, lng1, lat2, lng2) * 1.2, 2)
    return {
        "ok": True, "provider": "osrm", "traffic_aware": False,
        "duration_label": "Estimated road duration (OSRM, without live traffic)",
        "distance_km": km, "duration_min": round(km * 2.5, 1),
        "geometry": [[lat1, lng1], [lat2, lng2]],
    }


def test_agent_eligibility_hard_filters():
    now = datetime.now()
    sites = _sites()
    tr = {"from_site": "b1", "to_site": "h1", "component": "platelet", "units": 4}
    agents = [
        _agent("a-ok", "Eligible Agent", cap=6),
        _agent("a-off", "Off Shift", status="off_shift"),
        _agent("a-noeq", "No Agitator", equip="cold_chain_box", lat=12.9715, lng=77.5947),
        _agent("a-small", "Low Capacity", cap=2),
        _agent("a-busy", "Conflicting Task"),
        _agent("a-noloc", "No Location", lat=None, lng=None),
        _agent("a-stale", "Stale Location", hrs_ago=15),
    ]
    tasks = [{"id": "t-1", "agent_id": "a-busy", "status": "in_transit"}]
    res = logic.optimize_agent_assignment(tr, agents, sites, tasks=tasks, now=now, route_fn=_fake_route)
    assert res["ok"] is True
    assert res["recommended"]["agent_id"] == "a-ok"
    inel = {x["agent_id"] for x in res["ineligible_agents"]}
    assert inel == {"a-off", "a-noeq", "a-small", "a-busy", "a-noloc", "a-stale"}


def test_deadline_enforcement_and_determinism():
    now = datetime.now()
    sites = _sites()
    tr = {"from_site": "b1", "to_site": "h1", "component": "platelet", "units": 2}
    agents = [
        _agent("a-1", "Near Agent", lat=12.97, lng=77.595, completed=0),
        _agent("a-2", "Far Agent", lat=13.10, lng=77.59, completed=0),
    ]
    # Tight deadline 5 minutes from now -> neither can meet it
    tight = (now + timedelta(minutes=5)).isoformat()
    res_tight = logic.optimize_agent_assignment(tr, agents, sites, now=now, needed_by=tight, urgency="critical", route_fn=_fake_route)
    assert res_tight["ok"] is False
    assert res_tight["recommended"] is None

    # Generous deadline -> deterministic ranking, reliability=None when no history
    ok_dl = (now + timedelta(hours=3)).isoformat()
    r1 = logic.optimize_agent_assignment(tr, agents, sites, now=now, needed_by=ok_dl, route_fn=_fake_route)
    r2 = logic.optimize_agent_assignment(tr, agents, sites, now=now, needed_by=ok_dl, route_fn=_fake_route)
    assert r1["recommended"]["agent_id"] == "a-1"
    assert r1["recommended"]["score"] == r2["recommended"]["score"]
    assert r1["has_reliability_history"] is False
    assert r1["recommended"]["score_breakdown"]["reliability"] is None
    assert r1["traffic_aware"] is False


def test_routing_invalid_coords_and_fallback(monkeypatch):
    bad = routing.calculate_route(None, 77.59, 12.94, 77.62)
    assert bad["ok"] is False

    # Simulate OSRM failure -> must fall back cleanly without crashing
    monkeypatch.setattr(routing, "ROUTING_PROVIDER", "osrm")
    def _fail(*a, **kw):
        raise RuntimeError("OSRM down")
    monkeypatch.setattr(routing.httpx, "Client", _fail)
    routing._ROUTE_CACHE.clear()
    fb = routing.calculate_route(12.9716, 77.5946, 12.9410, 77.6200)
    assert fb["ok"] is True
    assert fb["provider"] == "haversine_fallback"
    assert fb["traffic_aware"] is False
    assert "without live traffic" in fb["duration_label"]


def test_groq_route_explanation_fallback(monkeypatch):
    now = datetime.now()
    sites = _sites()
    tr = {"id": "tr-x", "from_site": "b1", "to_site": "h1", "component": "platelet", "units": 2}
    opt = logic.optimize_agent_assignment(tr, [_agent("a-1", "Ravi")], sites, now=now, route_fn=_fake_route)

    monkeypatch.setattr(ai_service, "AI_MODE", "live")
    monkeypatch.setattr(ai_service, "GROQ_API_KEY", "fake")
    monkeypatch.setattr(ai_service, "_client", lambda: (_ for _ in ()).throw(RuntimeError("timeout")))

    exp = ai_service.explain_route_assignment(opt, tr)
    assert exp["llm_used"] is False
    assert "Ravi" in exp["summary"]
    assert exp["advisory_only"] is True


def test_route_optimize_and_assign_api_on_test_db(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from backend import store, app as app_mod

    test_db = tmp_path / "test_route.db"
    eng = create_engine(f"sqlite:///{test_db}", connect_args={"check_same_thread": False}, future=True)
    monkeypatch.setattr(store, "engine", eng)
    monkeypatch.setattr(store, "SessionLocal", sessionmaker(bind=eng, autoflush=False, autocommit=False, future=True))
    monkeypatch.setattr(app_mod, "engine", eng)
    monkeypatch.setattr(routing, "calculate_route", _fake_route)

    from backend.seed import seed
    seed("demo")

    client = TestClient(app_mod.app)
    # Approve a give transfer (no agent yet)
    ap = client.post("/api/recommendations/approve", json={
        "from_site": "bank-a", "to_site": "bank-b", "component": "platelet", "units": 2, "type": "give", "return_units": 0
    })
    assert ap.status_code == 200
    trid = ap.json()["transfer_id"]

    # Optimize route & rank agents
    opt_res = client.get(f"/api/transfers/{trid}/route-optimize")
    assert opt_res.status_code == 200
    oj = opt_res.json()
    assert oj["optimization"]["ok"] is True
    rec_aid = oj["optimization"]["recommended"]["agent_id"]

    # Manual selection of ineligible agent (agent-2 lacks platelet_agitator) must be rejected
    bad_assign = client.post(f"/api/transfers/{trid}/assign-agent", json={"agent_id": "agent-2"})
    assert bad_assign.status_code == 400

    # Confirm valid assignment
    good_assign = client.post(f"/api/transfers/{trid}/assign-agent", json={"agent_id": rec_aid})
    assert good_assign.status_code == 200
    tid = good_assign.json()["task_id"]
    otp = good_assign.json()["otp"]

    # Duplicate assignment must be rejected
    dup = client.post(f"/api/transfers/{trid}/assign-agent", json={"agent_id": rec_aid})
    assert dup.status_code == 409

    # Existing QR, Temp, OTP workflow still completes cleanly
    assert client.post(f"/api/tasks/{tid}/accept").status_code == 200
    assert client.post(f"/api/tasks/{tid}/qr-confirm").status_code == 200
    assert client.post(f"/api/tasks/{tid}/temperature", json={"reading_c": 22.0}).status_code == 200
    assert client.post(f"/api/tasks/{tid}/otp-confirm", json={"otp": otp}).status_code == 200

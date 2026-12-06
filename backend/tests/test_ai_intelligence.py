"""Tests for Feature 1 (Predictive Wastage Intelligence) & Feature 2 (Explainable AI Redistribution)."""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from backend import logic, ai_service


def _site(sid, name, demand=1.0, hrs_ago=1, lat=12.97, lng=77.59, safety=2):
    now = datetime.now()
    return {
        "id": sid, "name": name, "type": "bank", "lat": lat, "lng": lng,
        "daily_demand": demand, "safety_stock": safety,
        "last_updated": (now - timedelta(hours=hrs_ago)).isoformat(),
    }


def _unit(uid, sid, comp="platelet", abo="O+", hours_left=48.0, status="available", tti=1):
    now = datetime.now()
    return {
        "id": uid, "site_id": sid, "origin_site_id": sid, "component": comp, "abo_rh": abo,
        "added_at": (now - timedelta(days=1)).isoformat(),
        "expires_at": (now + timedelta(hours=hours_left)).isoformat(),
        "status": status, "needs_fresh": 0, "tti_cleared": tti, "tti_report_ref": f"TTI-{uid}",
    }


def test_wastage_empty_inventory():
    now = datetime.now()
    sites = [_site("b1", "Bank 1")]
    res = logic.predict_wastage(sites, {"b1": []}, now)
    assert res["summary"]["total_eligible_units"] == 0
    assert res["summary"]["total_at_risk"] == 0
    assert res["horizons"] == {"next_24h": 0, "next_48h": 0, "next_72h": 0, "next_7d": 0}
    assert "Rule-Based" in res["method_label"]


def test_wastage_excludes_expired_reserved_quarantined_and_reconciles():
    now = datetime.now()
    sites = [_site("b1", "Bank 1", demand=1.0)]
    units = [
        _unit("u-exp", "b1", hours_left=-5.0, status="available"),      # already expired -> excluded
        _unit("u-res", "b1", hours_left=20.0, status="reserved"),       # reserved -> excluded
        _unit("u-quar", "b1", hours_left=20.0, status="quarantined"),   # quarantined -> excluded
        _unit("u-ok1", "b1", comp="redcell", hours_left=240.0, status="available"),  # 10d shelf, 1/d -> low risk
        _unit("u-crit1", "b1", comp="platelet", hours_left=20.0, status="available"),  # <24h -> critical
        _unit("u-crit2", "b1", comp="platelet", hours_left=40.0, status="available"),  # FEFO #2 > 1.67u -> critical
    ]
    res = logic.predict_wastage(sites, {"b1": units}, now)
    ids = [u["unit_id"] for u in res["units"]]
    assert len(ids) == len(set(ids)) == 3  # no double counting, only 3 eligible
    assert "u-exp" not in ids and "u-res" not in ids and "u-quar" not in ids
    by_id = {u["unit_id"]: u for u in res["units"]}
    assert by_id["u-ok1"]["risk_level"] == "low"
    assert by_id["u-crit1"]["risk_level"] == "critical"
    assert by_id["u-crit2"]["risk_level"] == "critical"
    # Reconcile component & site totals with unit-level records
    comp_total = sum(c["total_eligible"] for c in res["by_component"])
    site_total = sum(s["total_eligible"] for s in res["by_site"])
    assert comp_total == site_total == res["summary"]["total_eligible_units"] == 3


def test_wastage_updates_when_inventory_changes():
    now = datetime.now()
    sites = [_site("b1", "Bank 1", demand=1.0)]
    u1 = [_unit("u-1", "b1", hours_left=20.0)]
    r1 = logic.predict_wastage(sites, {"b1": u1}, now)
    u2 = [_unit("u-1", "b1", hours_left=20.0), _unit("u-2", "b1", hours_left=22.0), _unit("u-3", "b1", hours_left=23.0)]
    r2 = logic.predict_wastage(sites, {"b1": u2}, now)
    assert r2["summary"]["total_eligible_units"] > r1["summary"]["total_eligible_units"]
    assert r2["horizons"]["next_24h"] > r1["horizons"]["next_24h"]


def test_explainable_ai_grounded_ids_stale_guard_and_fallback(monkeypatch):
    now = datetime.now()
    sites = [
        _site("b1", "Bank 1", demand=1.0, hrs_ago=1),
        _site("b2", "Bank 2", demand=3.0, hrs_ago=1, lat=12.95, lng=77.61),
        _site("b-stale", "Bank Stale", demand=5.0, hrs_ago=15, lat=12.96, lng=77.60),
    ]
    um = {
        "b1": [
            _unit("u-p1", "b1", hours_left=48.0),
            _unit("u-p2", "b1", hours_left=48.0),
            _unit("u-p3", "b1", hours_left=48.0),
            _unit("u-p4", "b1", hours_left=48.0),
            _unit("u-r1", "b1", comp="redcell", hours_left=480.0),
            _unit("u-r2", "b1", comp="redcell", hours_left=480.0),
            _unit("u-q1", "b1", hours_left=36.0, status="quarantined"),
        ],
        "b2": [],
        "b-stale": [],
    }
    recs = logic.propose(sites, um, now, max_per_day=5)
    assert recs, "expected recommendation from b1 to b2"
    assert all(r["from_site"] != "b-stale" and r["to_site"] != "b-stale" for r in recs)
    r0 = recs[0]
    assert "u-q1" not in r0["unit_ids"]
    assert r0["unit_ids"], "optimizer must return exact selected unit IDs"

    # Simulate Groq error -> must gracefully fall back to deterministic explanation
    monkeypatch.setattr(ai_service, "AI_MODE", "live")
    monkeypatch.setattr(ai_service, "GROQ_API_KEY", "fake-key")
    def _boom():
        raise RuntimeError("Simulated Groq timeout")
    monkeypatch.setattr(ai_service, "_client", _boom)

    exp = ai_service.explain_redistribution(r0, {"stale_sites": ["Bank Stale"]})
    assert exp["llm_used"] is False
    assert exp["advisory_only"] is True
    assert exp["selected_unit_ids"] == r0["unit_ids"]
    assert exp["recommendation_type"] == r0["type"].upper().replace("_", " ")

    # DO NOTHING explanation
    dn = ai_service.explain_redistribution(None, {"stale_sites": ["Bank Stale"]})
    assert dn["recommendation_type"] == "DO NOTHING"
    assert "Bank Stale" in " ".join(dn["why_recommended"])


def test_wastage_and_explain_api_on_test_db(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from backend import store, app as app_mod

    test_db = tmp_path / "test_ai.db"
    eng = create_engine(f"sqlite:///{test_db}", connect_args={"check_same_thread": False}, future=True)
    monkeypatch.setattr(store, "engine", eng)
    monkeypatch.setattr(store, "SessionLocal", sessionmaker(bind=eng, autoflush=False, autocommit=False, future=True))
    monkeypatch.setattr(app_mod, "engine", eng)

    from backend.seed import seed
    seed("demo")

    client = TestClient(app_mod.app)
    w = client.get("/api/wastage/predict?horizon=7d")
    assert w.status_code == 200
    wj = w.json()
    assert wj["summary"]["total_eligible_units"] > 0
    assert len(wj["trend"]) == 7

    # Explain recommendation endpoint must not create any Transfer
    trs_before = len(client.get("/api/transfers").json())
    ex = client.post("/api/recommendations/explain", json={})
    assert ex.status_code == 200
    exj = ex.json()
    assert exj["advisory_only"] is True
    trs_after = len(client.get("/api/transfers").json())
    assert trs_before == trs_after

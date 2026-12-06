"""Configurable road routing service (OSRM + Haversine fallback).

Uses OpenStreetMap / OSRM by default (no paid API required).
OSRM durations are estimated road travel times WITHOUT live traffic.
"""
from __future__ import annotations
import os
import time
import math
import httpx

ROUTING_PROVIDER = os.environ.get("ROUTING_PROVIDER", "osrm").strip().lower()
OSRM_BASE_URL = os.environ.get("OSRM_BASE_URL", "https://router.project-osrm.org").rstrip("/")
try:
    ROUTING_TIMEOUT = float(os.environ.get("ROUTING_TIMEOUT_SECONDS", "4.0"))
except ValueError:
    ROUTING_TIMEOUT = 4.0

_ROUTE_CACHE: dict[tuple, tuple[float, dict]] = {}
_CACHE_TTL_S = 300.0


def valid_coords(lat, lng) -> bool:
    try:
        la, lo = float(lat), float(lng)
        if math.isnan(la) or math.isnan(lo):
            return False
        if not (-90.0 <= la <= 90.0 and -180.0 <= lo <= 180.0):
            return False
        if la == 0.0 and lo == 0.0:
            return False
        return True
    except (TypeError, ValueError):
        return False


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    h = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def _fallback_route(lat1: float, lng1: float, lat2: float, lng2: float, reason: str) -> dict:
    km = round(_haversine_km(lat1, lng1, lat2, lng2) * 1.25, 2)
    dur_min = round((km / 22.0) * 60.0, 1)
    return {
        "ok": True,
        "provider": "haversine_fallback",
        "traffic_aware": False,
        "duration_label": f"Estimated fallback duration ({reason}, without live traffic)",
        "distance_km": km,
        "duration_min": dur_min,
        "geometry": [[lat1, lng1], [lat2, lng2]],
    }


def calculate_route(lat1: float, lng1: float, lat2: float, lng2: float) -> dict:
    """Calculate road route from (lat1, lng1) to (lat2, lng2). Returns distance_km, duration_min, geometry."""
    if not (valid_coords(lat1, lng1) and valid_coords(lat2, lng2)):
        return {
            "ok": False,
            "provider": ROUTING_PROVIDER,
            "traffic_aware": False,
            "duration_label": "Invalid or missing coordinates",
            "distance_km": 0.0,
            "duration_min": 0.0,
            "geometry": [],
            "error": "Invalid or missing coordinates",
        }

    la1, lo1, la2, lo2 = float(lat1), float(lng1), float(lat2), float(lng2)
    if abs(la1 - la2) < 1e-5 and abs(lo1 - lo2) < 1e-5:
        return {
            "ok": True,
            "provider": ROUTING_PROVIDER,
            "traffic_aware": False,
            "duration_label": "At pickup/destination (0 min)",
            "distance_km": 0.0,
            "duration_min": 0.0,
            "geometry": [[la1, lo1]],
        }

    key = (ROUTING_PROVIDER, round(la1, 4), round(lo1, 4), round(la2, 4), round(lo2, 4))
    cached = _ROUTE_CACHE.get(key)
    if cached and (time.time() - cached[0]) < _CACHE_TTL_S:
        return dict(cached[1])

    if ROUTING_PROVIDER != "osrm" or not OSRM_BASE_URL:
        res = _fallback_route(la1, lo1, la2, lo2, "routing provider not configured")
        _ROUTE_CACHE[key] = (time.time(), res)
        return dict(res)

    url = f"{OSRM_BASE_URL}/route/v1/driving/{lo1},{la1};{lo2},{la2}"
    try:
        with httpx.Client(timeout=ROUTING_TIMEOUT) as client:
            resp = client.get(url, params={"overview": "full", "geometries": "geojson"})
            resp.raise_for_status()
            data = resp.json()
        routes = data.get("routes") or []
        if data.get("code") != "Ok" or not routes:
            raise ValueError("OSRM returned no route")
        r0 = routes[0]
        coords = r0.get("geometry", {}).get("coordinates") or []
        # GeoJSON is [lng, lat] -> convert to Leaflet [lat, lng]
        geom = [[c[1], c[0]] for c in coords if len(c) >= 2] or [[la1, lo1], [la2, lo2]]
        res = {
            "ok": True,
            "provider": "osrm",
            "traffic_aware": False,
            "duration_label": "Estimated road duration (OSRM, without live traffic)",
            "distance_km": round(float(r0.get("distance", 0.0)) / 1000.0, 2),
            "duration_min": round(float(r0.get("duration", 0.0)) / 60.0, 1),
            "geometry": geom,
        }
    except Exception:
        res = _fallback_route(la1, lo1, la2, lo2, "OSRM unavailable")

    _ROUTE_CACHE[key] = (time.time(), res)
    return dict(res)

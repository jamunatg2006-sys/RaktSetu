"""SQLAlchemy store: models + session helpers. SQLite file DB."""
import os
from contextlib import contextmanager
from datetime import datetime
from sqlalchemy import create_engine, Column, String, Float, Integer, Text
from sqlalchemy.orm import declarative_base, sessionmaker

DB = os.path.join(os.path.dirname(__file__), "app.db")
engine = create_engine(f"sqlite:///{DB}", connect_args={"check_same_thread": False}, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
Base = declarative_base()


class Site(Base):
    __tablename__ = "sites"
    id = Column(String, primary_key=True)
    name = Column(String)
    type = Column(String)  # bank|hospital|storage
    lat = Column(Float)
    lng = Column(Float)
    daily_demand = Column(Float)
    safety_stock = Column(Integer)
    last_updated = Column(String)


class Unit(Base):
    __tablename__ = "units"
    id = Column(String, primary_key=True)
    site_id = Column(String)
    origin_site_id = Column(String, default="")
    component = Column(String)
    abo_rh = Column(String)
    added_at = Column(String, default="")
    expires_at = Column(String)
    status = Column(String)
    needs_fresh = Column(Integer, default=0)
    tti_cleared = Column(Integer, default=1)
    tti_report_ref = Column(String, default="")


class User(Base):
    __tablename__ = "users"
    id = Column(String, primary_key=True)
    email = Column(String, unique=True, default="")
    password_hash = Column(String, default="")
    site_id = Column(String)
    role = Column(String)  # hospital|bank|admin|coordinator|agent
    language = Column(String, default="en")


class Request(Base):
    __tablename__ = "requests"
    id = Column(String, primary_key=True)
    hospital_id = Column(String)
    bank_id = Column(String)
    component = Column(String)
    abo_rh = Column(String)
    units = Column(Integer)
    urgency = Column(String)
    needed_by = Column(String)
    delivery_mode = Column(String)
    status = Column(String)
    needs_fresh = Column(Integer, default=0)
    source = Column(String, default="form")  # text|voice|chat|form
    created_at = Column(String, default="")


class Transfer(Base):
    __tablename__ = "transfers"
    id = Column(String, primary_key=True)
    request_id = Column(String, default="")
    from_site = Column(String)
    to_site = Column(String)
    units = Column(Integer)
    return_units = Column(Integer, default=0)
    type = Column(String)
    requested_by = Column(String)
    approved_by = Column(String)
    partner_approved = Column(Integer, default=0)
    status = Column(String)
    agent_id = Column(String)
    fee = Column(Integer)
    component = Column(String, default="platelet")
    proposed_by = Column(String, default="human")  # human|ai
    manifest_id = Column(String, default="")
    sbtc_intimation_status = Column(String, default="simulated_pending")
    sbtc_reference = Column(String, default="")


class Agent(Base):
    __tablename__ = "agents"
    id = Column(String, primary_key=True)
    name = Column(String)
    phone = Column(String)
    kind = Column(String, default="human")  # human|partner_courier
    status = Column(String)
    last_lat = Column(Float)
    last_lng = Column(Float)
    vehicle = Column(String)
    capacity_units = Column(Integer, default=10)
    equipment = Column(String, default="")
    location_updated_at = Column(String, default="")
    completed_tasks = Column(Integer, default=0)


class Task(Base):
    __tablename__ = "tasks"
    id = Column(String, primary_key=True)
    transfer_id = Column(String)
    agent_id = Column(String)
    requested_by = Column(String)
    pickup_site = Column(String)
    drop_site = Column(String)
    status = Column(String)
    assigned_at = Column(String)
    picked_at = Column(String)
    delivered_at = Column(String)
    otp = Column(String)
    time_limit = Column(Float)
    qr_confirmed = Column(Integer, default=0)
    progress = Column(Float, default=0)
    temp_ok = Column(Integer, default=1)
    temperature_log_ref = Column(String, default="")


class Ledger(Base):
    __tablename__ = "ledger"
    id = Column(String, primary_key=True)
    creditor = Column(String)
    debtor = Column(String)
    component = Column(String)
    units = Column(Integer)
    paid_units = Column(Integer, default=0)
    transfer_id = Column(String, default="")
    due_by = Column(String)
    status = Column(String)


class AIAction(Base):
    __tablename__ = "ai_actions"
    id = Column(Integer, primary_key=True, autoincrement=True)
    agent_name = Column(String)
    input = Column(Text)
    tool_calls_json = Column(Text)
    proposal_json = Column(Text)
    status = Column(String, default="proposed")  # proposed|approved|rejected|executed
    approved_by = Column(String, default="")
    language = Column(String, default="en")
    created_at = Column(String)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id = Column(Integer, primary_key=True, autoincrement=True)
    ts = Column(String)
    actor = Column(String)
    action = Column(String)
    entity = Column(String, default="")
    detail = Column(String, default="")


class Manifest(Base):
    __tablename__ = "manifests"
    id = Column(String, primary_key=True)
    transfer_id = Column(String)
    from_site = Column(String)
    to_site = Column(String)
    component = Column(String)
    abo_rh = Column(String, default="O+")
    unit_ids_json = Column(Text, default="[]")
    tti_verified = Column(Integer, default=1)
    tti_report_ref = Column(String, default="")
    required_temp_range = Column(String, default="20-24°C (agitated)")
    actual_temp_log = Column(String, default="")
    agent_details = Column(String, default="")
    handover_status = Column(String, default="Pending OTP")
    created_at = Column(String)


class TemperatureLog(Base):
    __tablename__ = "temperature_logs"
    id = Column(String, primary_key=True)
    task_id = Column(String)
    component = Column(String)
    reading_c = Column(Float)
    required_range = Column(String)
    temp_ok = Column(Integer, default=1)
    recorded_at = Column(String)
    note = Column(String, default="Simulated reading")


class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String, primary_key=True)
    transfer_id = Column(String)
    authority = Column(String, default="SBTC (Simulated)")
    status = Column(String, default="simulated_recorded")
    submitted_at = Column(String)
    reference_no = Column(String)
    acknowledgement = Column(String, default="Simulated acknowledgement — not a live regulatory filing")


class StockEvent(Base):
    __tablename__ = "stock_events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    site_id = Column(String)
    unit_id = Column(String)
    event_type = Column(String)  # added|updated|issued|expired|reserved|transferred
    component = Column(String)
    abo_rh = Column(String)
    quantity = Column(Integer, default=1)
    detail = Column(String, default="")
    ts = Column(String)


TABLES = {
    "sites": Site, "units": Unit, "users": User, "requests": Request,
    "transfers": Transfer, "agents": Agent, "tasks": Task,
    "ledger": Ledger, "ai_actions": AIAction, "audit_log": AuditLog,
    "manifests": Manifest, "temperature_logs": TemperatureLog,
    "notifications": Notification, "stock_events": StockEvent, "meta": None,
}


def init():
    Base.metadata.create_all(engine)
    # Safe additive migrations for existing SQLite DBs without resetting data
    with engine.begin() as c:
        c.exec_driver_sql("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)")
        cols = {r[1] for r in c.exec_driver_sql("PRAGMA table_info(agents)").fetchall()}
        if "capacity_units" not in cols:
            c.exec_driver_sql("ALTER TABLE agents ADD COLUMN capacity_units INTEGER DEFAULT 10")
        if "equipment" not in cols:
            c.exec_driver_sql("ALTER TABLE agents ADD COLUMN equipment TEXT DEFAULT ''")
        if "location_updated_at" not in cols:
            c.exec_driver_sql("ALTER TABLE agents ADD COLUMN location_updated_at TEXT DEFAULT ''")
        if "completed_tasks" not in cols:
            c.exec_driver_sql("ALTER TABLE agents ADD COLUMN completed_tasks INTEGER DEFAULT 0")
        now_iso = datetime.now().isoformat()
        c.exec_driver_sql("UPDATE agents SET location_updated_at = :ts WHERE location_updated_at IS NULL OR location_updated_at = ''", {"ts": now_iso})
        c.exec_driver_sql("UPDATE agents SET equipment = 'platelet_agitator,cold_chain_box', capacity_units = 6 WHERE id = 'agent-1' AND (equipment IS NULL OR equipment = '')")
        c.exec_driver_sql("UPDATE agents SET equipment = 'cold_chain_box', capacity_units = 4 WHERE id = 'agent-2' AND (equipment IS NULL OR equipment = '')")
        c.exec_driver_sql("UPDATE agents SET equipment = 'platelet_agitator,cold_chain_box', capacity_units = 20 WHERE id = 'agent-3' AND (equipment IS NULL OR equipment = '')")
        c.exec_driver_sql("UPDATE agents SET equipment = 'platelet_agitator,cold_chain_box', capacity_units = 15 WHERE id = 'courier-1' AND (equipment IS NULL OR equipment = '')")


def to_dict(obj):
    return {c.name: getattr(obj, c.name) for c in obj.__table__.columns}


@contextmanager
def db():
    s = SessionLocal()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


def q_all(table):
    if table == "meta":
        with engine.connect() as c:
            return [dict(r._mapping) for r in c.exec_driver_sql("SELECT * FROM meta")]
    M = TABLES[table]
    s = SessionLocal()
    try:
        return [to_dict(r) for r in s.query(M).all()]
    finally:
        s.close()


def audit(actor, action, detail="", entity=""):
    with db() as s:
        s.add(AuditLog(ts=datetime.now().isoformat(), actor=actor, action=action, entity=entity, detail=detail))

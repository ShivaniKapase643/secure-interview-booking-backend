import os
import json
import threading
import time
import psycopg
from fastapi import FastAPI

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://prasunova:change-me@localhost:5432/prasunova")
app = FastAPI(title="PrasuNova Waitlist Service")


def connect():
    return psycopg.connect(DATABASE_URL)


@app.get("/health")
def health():
    return {"success": True, "data": {"status": "ok"}}


@app.get("/ready")
def ready():
    try:
        with connect() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
        return {"success": True, "data": {"ready": True}}
    except Exception:
        return {"success": False, "data": {"ready": False}}


@app.get("/api/waitlist/health")
def waitlist_health():
    return {"success": True, "data": {"worker": "running"}}


def process_event(conn, event_id, payload):
    assigned_candidate_id = None
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM processed_events WHERE event_id=%s", (event_id,))
            if cur.fetchone():
                cur.execute("UPDATE outbox_events SET status='COMPLETED',processed_at=NOW() WHERE id=%s", (event_id,))
                return

            if isinstance(payload, str):
                payload = json.loads(payload)
            slot_id = payload.get("slotId")
            cur.execute("SELECT id,status FROM interview_slots WHERE id=%s FOR UPDATE", (slot_id,))
            slot = cur.fetchone()
            if not slot:
                raise RuntimeError("Released slot missing")

            assigned = False
            while True:
                cur.execute("SELECT id,candidate_id FROM waitlist_entries WHERE status='WAITING' ORDER BY created_at ASC,id ASC LIMIT 1 FOR UPDATE SKIP LOCKED")
                waiting = cur.fetchone()
                if not waiting:
                    break
                waitlist_id, candidate_id = waiting
                cur.execute("SELECT id FROM bookings WHERE candidate_id=%s AND status='CONFIRMED'", (candidate_id,))
                if cur.fetchone():
                    cur.execute("UPDATE waitlist_entries SET status='CANCELLED' WHERE id=%s", (waitlist_id,))
                    continue
                cur.execute("INSERT INTO bookings(slot_id,candidate_id,status) VALUES(%s,%s,'CONFIRMED') RETURNING id", (slot_id, candidate_id))
                booking_id = cur.fetchone()[0]
                cur.execute("UPDATE waitlist_entries SET status='ASSIGNED',assigned_booking_id=%s,assigned_at=NOW() WHERE id=%s", (booking_id, waitlist_id))
                cur.execute("UPDATE interview_slots SET status='CLOSED',updated_at=NOW() WHERE id=%s", (slot_id,))
                assigned_candidate_id = candidate_id
                assigned = True
                break
            if not assigned:
                cur.execute("UPDATE interview_slots SET status='AVAILABLE',updated_at=NOW() WHERE id=%s", (slot_id,))

            cur.execute("INSERT INTO processed_events(event_id,processed_at) VALUES(%s,NOW()) ON CONFLICT(event_id) DO NOTHING", (event_id,))
            cur.execute("UPDATE outbox_events SET status='COMPLETED',processed_at=NOW() WHERE id=%s", (event_id,))
    if assigned_candidate_id:
        print(f"[WAITLIST] event {event_id} assigned slot {slot_id} to candidate {assigned_candidate_id}")


def worker_loop():
    while True:
        try:
            with connect() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT id,payload,attempts FROM outbox_events WHERE status='PENDING' OR (status='FAILED' AND attempts<5) OR (status='PROCESSING' AND available_at<NOW()-INTERVAL '5 minutes') ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED")
                    event = cur.fetchone()
                    if event:
                        cur.execute("UPDATE outbox_events SET status='PROCESSING',attempts=attempts+1,available_at=NOW()+INTERVAL '5 minutes' WHERE id=%s", (event[0],))
                if event:
                    conn.commit()
                if event:
                    try:
                        with connect() as event_conn:
                            process_event(event_conn, event[0], event[1])
                    except Exception as exc:
                        with connect() as retry_conn:
                            with retry_conn.cursor() as cur:
                                cur.execute("UPDATE outbox_events SET status=CASE WHEN attempts>=5 THEN 'FAILED' ELSE 'PENDING' END WHERE id=%s", (event[0],))
                            retry_conn.commit()
                        print(f"Outbox event {event[0]} failed: {exc}")
        except Exception as exc:
            print(f"Worker temporary database error: {exc}")
        time.sleep(2)


@app.on_event("startup")
def startup():
    threading.Thread(target=worker_loop, daemon=True).start()

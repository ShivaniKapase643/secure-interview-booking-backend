import os
import uuid
import pytest
from psycopg.types.json import Jsonb
from app.main import connect, process_event

DATABASE_URL = os.getenv('DATABASE_URL')
pytestmark = pytest.mark.skipif(not DATABASE_URL, reason='Set DATABASE_URL to run PostgreSQL integration tests')


def fixture_ids():
    suffix = str(uuid.uuid4())
    return suffix, f'wait-{suffix}@example.com', f'wait-next-{suffix}@example.com', f'wait-int-{suffix}@example.com'


def test_fifo_event_assignment_is_idempotent_and_recovers_persisted_event():
    suffix, first_email, second_email, interviewer_email = fixture_ids()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO users(full_name,email,password_hash,role) VALUES('FIFO first',%s,'x','CANDIDATE'),('FIFO second',%s,'x','CANDIDATE') RETURNING id,email", (first_email, second_email))
            users = {row[1]: row[0] for row in cur.fetchall()}
            cur.execute("INSERT INTO interviewers(name,email) VALUES('Waitlist test',%s) RETURNING id", (interviewer_email,))
            interviewer_id = cur.fetchone()[0]
            cur.execute("INSERT INTO interview_slots(interviewer_id,start_at,end_at,status) VALUES(%s,NOW()+INTERVAL '2 days',NOW()+INTERVAL '2 days 30 minutes','WAITLIST_PENDING') RETURNING id", (interviewer_id,))
            slot_id = cur.fetchone()[0]
            cur.execute("INSERT INTO waitlist_entries(candidate_id,status,created_at) VALUES(%s,'WAITING',NOW()-INTERVAL '2 minutes'),(%s,'WAITING',NOW()-INTERVAL '1 minute')", (users[first_email], users[second_email]))
            cur.execute("INSERT INTO outbox_events(event_type,aggregate_id,payload,status) VALUES('SLOT_CANCELLED',%s,%s,'PENDING') RETURNING id", (slot_id, Jsonb({'slotId': str(slot_id)})))
            event_id = cur.fetchone()[0]
        conn.commit()

        # The persisted event is still available after service downtime; processing is deferred until here.
        process_event(conn, event_id, {'slotId': str(slot_id)})
        process_event(conn, event_id, {'slotId': str(slot_id)})

        with conn.cursor() as cur:
            cur.execute('SELECT status,assigned_booking_id FROM waitlist_entries WHERE candidate_id=%s', (users[first_email],))
            first_entry = cur.fetchone()
            cur.execute('SELECT status FROM waitlist_entries WHERE candidate_id=%s', (users[second_email],))
            second_entry = cur.fetchone()
            cur.execute("SELECT COUNT(*) FROM bookings WHERE slot_id=%s AND status='CONFIRMED'", (slot_id,))
            booking_count = cur.fetchone()[0]
            cur.execute('SELECT status FROM outbox_events WHERE id=%s', (event_id,))
            event_status = cur.fetchone()[0]
        assert first_entry[0] == 'ASSIGNED'
        assert second_entry[0] == 'WAITING'
        assert booking_count == 1
        assert event_status == 'COMPLETED'
    finally:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM waitlist_entries WHERE candidate_id IN (SELECT id FROM users WHERE email IN (%s,%s))', (first_email, second_email))
            cur.execute('DELETE FROM bookings WHERE candidate_id IN (SELECT id FROM users WHERE email IN (%s,%s))', (first_email, second_email))
            cur.execute('DELETE FROM processed_events WHERE event_id IN (SELECT id FROM outbox_events WHERE aggregate_id IN (SELECT id FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s)))', (interviewer_email,))
            cur.execute('DELETE FROM outbox_events WHERE aggregate_id IN (SELECT id FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s))', (interviewer_email,))
            cur.execute('DELETE FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s)', (interviewer_email,))
            cur.execute('DELETE FROM users WHERE email IN (%s,%s)', (first_email, second_email))
            cur.execute('DELETE FROM interviewers WHERE email=%s', (interviewer_email,))
        conn.commit()
        conn.close()


def test_health_endpoint():
    from app.main import health
    assert health()['data']['status'] == 'ok'


def test_worker_skips_candidate_with_active_booking_and_assigns_next_waiter():
    suffix, first_email, second_email, interviewer_email = fixture_ids()
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO users(full_name,email,password_hash,role) VALUES('Already booked',%s,'x','CANDIDATE'),('Next in queue',%s,'x','CANDIDATE') RETURNING id,email", (first_email, second_email))
            users = {row[1]: row[0] for row in cur.fetchall()}
            cur.execute("INSERT INTO interviewers(name,email) VALUES('Queue skip test',%s) RETURNING id", (interviewer_email,))
            interviewer_id = cur.fetchone()[0]
            cur.execute("INSERT INTO interview_slots(interviewer_id,start_at,end_at,status) VALUES(%s,NOW()+INTERVAL '2 days',NOW()+INTERVAL '2 days 30 minutes','WAITLIST_PENDING') RETURNING id", (interviewer_id,))
            target_slot = cur.fetchone()[0]
            cur.execute("INSERT INTO interview_slots(interviewer_id,start_at,end_at,status) VALUES(%s,NOW()+INTERVAL '3 days',NOW()+INTERVAL '3 days 30 minutes','CLOSED') RETURNING id", (interviewer_id,))
            existing_slot = cur.fetchone()[0]
            cur.execute("INSERT INTO bookings(slot_id,candidate_id,status) VALUES(%s,%s,'CONFIRMED')", (existing_slot, users[first_email]))
            cur.execute("INSERT INTO waitlist_entries(candidate_id,status,created_at) VALUES(%s,'WAITING',NOW()-INTERVAL '2 minutes'),(%s,'WAITING',NOW()-INTERVAL '1 minute')", (users[first_email], users[second_email]))
            cur.execute("INSERT INTO outbox_events(event_type,aggregate_id,payload,status) VALUES('SLOT_CANCELLED',%s,%s,'PENDING') RETURNING id", (target_slot, Jsonb({'slotId': str(target_slot)})))
            event_id = cur.fetchone()[0]
        conn.commit()

        process_event(conn, event_id, {'slotId': str(target_slot)})

        with conn.cursor() as cur:
            cur.execute('SELECT status FROM waitlist_entries WHERE candidate_id=%s', (users[first_email],))
            assert cur.fetchone()[0] == 'CANCELLED'
            cur.execute('SELECT status FROM waitlist_entries WHERE candidate_id=%s', (users[second_email],))
            assert cur.fetchone()[0] == 'ASSIGNED'
            cur.execute("SELECT candidate_id FROM bookings WHERE slot_id=%s AND status='CONFIRMED'", (target_slot,))
            assert cur.fetchone()[0] == users[second_email]
    finally:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM processed_events WHERE event_id IN (SELECT id FROM outbox_events WHERE aggregate_id IN (SELECT id FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s)))', (interviewer_email,))
            cur.execute('DELETE FROM outbox_events WHERE aggregate_id IN (SELECT id FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s))', (interviewer_email,))
            cur.execute('DELETE FROM waitlist_entries WHERE candidate_id IN (SELECT id FROM users WHERE email IN (%s,%s))', (first_email, second_email))
            cur.execute('DELETE FROM bookings WHERE candidate_id IN (SELECT id FROM users WHERE email IN (%s,%s))', (first_email, second_email))
            cur.execute('DELETE FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=%s)', (interviewer_email,))
            cur.execute('DELETE FROM users WHERE email IN (%s,%s)', (first_email, second_email))
            cur.execute('DELETE FROM interviewers WHERE email=%s', (interviewer_email,))
        conn.commit()
        conn.close()

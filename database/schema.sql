CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$ BEGIN CREATE TYPE user_role AS ENUM ('ADMIN','CANDIDATE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE slot_status AS ENUM ('AVAILABLE','WAITLIST_PENDING','CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE booking_status AS ENUM ('CONFIRMED','CANCELLED','RESCHEDULED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE waitlist_status AS ENUM ('WAITING','ASSIGNED','CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE event_status AS ENUM ('PENDING','PROCESSING','COMPLETED','FAILED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text NOT NULL, email text UNIQUE NOT NULL, password_hash text NOT NULL, role user_role NOT NULL DEFAULT 'CANDIDATE', is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS password_reset_tokens(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz);
CREATE TABLE IF NOT EXISTS interviewers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text UNIQUE NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS interview_slots(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), interviewer_id uuid NOT NULL REFERENCES interviewers(id), start_at timestamptz NOT NULL, end_at timestamptz NOT NULL, status slot_status NOT NULL DEFAULT 'AVAILABLE', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(start_at < end_at));
CREATE TABLE IF NOT EXISTS bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slot_id uuid NOT NULL REFERENCES interview_slots(id), candidate_id uuid NOT NULL REFERENCES users(id), status booking_status NOT NULL DEFAULT 'CONFIRMED', booked_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS waitlist_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), candidate_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), status waitlist_status NOT NULL DEFAULT 'WAITING', assigned_booking_id uuid REFERENCES bookings(id), assigned_at timestamptz);
CREATE TABLE IF NOT EXISTS outbox_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_type text NOT NULL, aggregate_id uuid, payload jsonb NOT NULL, status event_status NOT NULL DEFAULT 'PENDING', attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS processed_events(event_id uuid PRIMARY KEY REFERENCES outbox_events(id), processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS revoked_access_tokens(jti text PRIMARY KEY, expires_at timestamptz NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_candidate_booking ON bookings(candidate_id) WHERE status='CONFIRMED';
CREATE UNIQUE INDEX IF NOT EXISTS one_active_slot_booking ON bookings(slot_id) WHERE status='CONFIRMED';
CREATE INDEX IF NOT EXISTS slots_available_idx ON interview_slots(status,start_at);
CREATE INDEX IF NOT EXISTS waitlist_fifo_idx ON waitlist_entries(status,created_at);
CREATE INDEX IF NOT EXISTS outbox_pending_idx ON outbox_events(status,available_at);

DO $$ BEGIN
  ALTER TABLE interview_slots ADD CONSTRAINT interviewer_no_overlap
  EXCLUDE USING gist (interviewer_id WITH =, tstzrange(start_at,end_at,'[)') WITH &&);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

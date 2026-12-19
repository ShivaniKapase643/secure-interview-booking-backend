# Database setup

From the repository root in PowerShell, initialize the configured database with `psql $env:DATABASE_URL -f database\schema.sql`. Then, from `backend`, run `npm run db:seed` to create the local admin with a bcrypt-hashed password.

The schema contains users, password-reset tokens, interviewers, slots, bookings, waitlist entries, outbox events, processed events, and revoked JWT IDs. Timestamps use `TIMESTAMPTZ`. Partial unique indexes enforce one confirmed booking per candidate and slot; a `btree_gist` exclusion constraint prevents overlapping slots for the same interviewer.

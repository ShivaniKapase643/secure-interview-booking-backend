# Submission notes — draft to personalize

Rewrite this in your own words before submitting. Be prepared to explain and change the code live.

## Design

The TypeScript API verifies bcrypt password hashes and issues 15-minute JWTs. Public sign-up always creates a candidate. Logout revokes the token ID in PostgreSQL. Password-reset tokens are random, stored as SHA-256 hashes, valid for 30 minutes, and written to the API log instead of being emailed.

PostgreSQL transactions and row locks protect booking changes. Partial unique indexes enforce one confirmed booking per candidate and per slot. A PostgreSQL exclusion constraint prevents overlapping slots for one interviewer. Booking routes compare the booking owner with the authenticated JWT subject.

When a booking is cancelled, the API writes an outbox event in the same PostgreSQL transaction. The Python worker polls and claims durable events, assigns the earliest eligible waiting candidate, and stores a processed-event ID. PostgreSQL is the communication channel; direct HTTP delivery was rejected because it cannot queue work while the Python service is offline.

## The three failure scenarios

- **Simultaneous booking:** lock the slot row, check availability in a transaction, and rely on unique indexes as a database backstop. The Jest integration test sends simultaneous authenticated HTTP requests and checks one 201, one 409, and one confirmed booking.
- **Booking ID changed by another candidate:** each read/reschedule/cancel operation checks the booking's owner against the JWT subject. The PostgreSQL test checks 403 responses and confirms the booking remains unchanged.
- **Python service offline:** cancellation and the outbox event commit together. The worker processes persisted events after restart. Tests cover idempotency; a local live check stopped/restarted the worker around a real cancellation event.

## Limits and AI use

The worker is a single polling thread at a two-second interval, and the system has not been load-tested with 10,000 candidates. Measure query contention, database connections, and worker throughput before scaling. Email delivery and production deployment are outside this assignment.

AI coding assistance was used to inspect and edit code and run tests. An initially suggested outbox flow kept the claim transaction open while processing the event on another connection. Live PostgreSQL verification exposed the lock conflict; the claim is committed before processing. Review and explain this change in your own words.

## Verification evidence

Latest local run: Jest 2 suites / 10 tests passed (`npm test -- --forceExit`); backend TypeScript build passed; Pytest 3 passed; frontend Vite production build passed. Jest emitted an open-handle warning; FastAPI emitted `on_event` deprecation warnings.

Still to do personally: record the required three-minute screen capture, publish the repository, submit the form, and manually inspect the browser/DevTools flow. No live URL or recording is included here.

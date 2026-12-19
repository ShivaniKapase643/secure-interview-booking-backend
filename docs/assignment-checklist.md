# Assignment checklist

| Requirement | Implementation | Verification |
|---|---|---|
| Sign-up, login, logout, reset | `backend/src/app-pg.ts` | PostgreSQL Jest tests cover signup role, login/logout, and logged reset token/password replacement. |
| Admin/candidate roles | JWT role and API middleware | Candidate self-registration cannot set admin; admin routes reject candidate requests. |
| Interviewer slots / overlap | API validation and PostgreSQL exclusion constraint | PostgreSQL integration test confirms overlapping same-interviewer slot is rejected. |
| One active booking / ownership | Booking transactions and partial unique indexes | PostgreSQL integration tests exercise booking and reject other-candidate read, reschedule, and cancel. |
| Simultaneous last-slot requests | Row lock, serializable transaction, unique indexes | Integration test sends concurrent HTTP requests; asserts one 201 and one 409, and one confirmed row. |
| Waitlist FIFO / idempotency | PostgreSQL outbox and Python worker | Pytest checks assignment, duplicate event processing, ineligible candidate skipping, and persistence. |
| Worker offline recovery | Durable event remains in PostgreSQL | Live local check stopped worker, cancelled a booked slot, restarted worker, then observed `COMPLETED` event and assigned confirmed booking. |
| Simple screen | React login, admin scheduling, candidate booking screen | Frontend production build passes. Manual browser/DevTools verification remains outstanding. |
| API docs / database diagram | Swagger and README Mermaid ER diagram | API served at `/docs`; documentation in `docs/api.md`. |

## Latest checks run

- Backend PostgreSQL tests: 2 suites, 10 tests passed with `npm test -- --forceExit`.
- Backend TypeScript compile: `npm run build` passed.
- Waitlist PostgreSQL tests: 3 passed; FastAPI reports the existing `on_event` deprecation warning.
- Frontend production build: `npm run build` passed.
- Live HTTP workflow: admin sign-in and interviewer/slot creation; candidate sign-up/sign-in, slot listing, booking, reschedule and cancellation; waitlist join/assignment; another candidate's cancel request returned 403.

Jest still reports an open-handle warning, which is why the test command used `--forceExit`. Manual browser testing, screen recording, repository publication, and submission form remain the submitter's tasks.

## Recording outline (record yourself)

Show login, admin interviewer/slot creation, candidate booking, waitlist handoff, the simultaneous-booking test, ownership test, and Swagger. Keep the final recording within the assignment's three-minute limit.

# API reference

Swagger UI: `http://localhost:3000/docs`  
Swagger document: `http://localhost:3000/api/docs.json`

Protected routes require `Authorization: Bearer <access-token>`. Successful responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "message": "..." } }`.

## Authentication

| Method and path | Access | Request body / result |
|---|---|---|
| `POST /api/auth/register` | Public | `{ fullName, email, password }`; always creates a candidate. Password must be at least 10 characters. |
| `POST /api/auth/login` | Public, rate-limited | `{ email, password }`; returns a 15-minute JWT and user role. |
| `POST /api/auth/logout` | Authenticated | Revokes the current access token. |
| `POST /api/auth/forgot-password` | Public, rate-limited | `{ email }`; logs a single-use reset token to the API log (no email sent). |
| `POST /api/auth/reset-password` | Public | `{ token, password }`; token expires after 30 minutes. |
| `GET /api/auth/me` | Authenticated | Returns the current account. |

## Admin

| Method and path | Request body / result |
|---|---|
| `POST /api/admin/interviewers` | `{ name, email }` |
| `GET /api/admin/interviewers` | Lists interviewers. |
| `POST /api/admin/slots` | `{ interviewerId, startAt, endAt }` with ISO-8601 timestamps. Rejects past, invalid, or overlapping slots. |
| `GET /api/admin/slots` | Lists slots; accepts `limit` (maximum 100) and `offset`. |
| `PATCH /api/admin/slots/:id` | `{ status: "AVAILABLE" | "CLOSED" | "WAITLIST_PENDING" }`. |
| `GET /api/admin/bookings` | Lists booking history, including candidate and interviewer details. |
| `GET /api/admin/waitlist` | Lists waitlist history. |
| `GET /api/admin/dashboard` | Counts interviewers, available slots, confirmed bookings, and waiting candidates. |

## Candidate booking and waitlist

| Method and path | Request body / result |
|---|---|
| `GET /api/slots/available` | Lists future available slots; optional `date=YYYY-MM-DD`. |
| `POST /api/bookings` | `{ slotId }`; creates a confirmed booking if available and candidate has no other active booking. |
| `GET /api/bookings/me` | Lists the authenticated candidate's confirmed booking(s). |
| `GET /api/bookings/:id` | Returns a booking only to its owner or an admin. |
| `POST /api/bookings/:id/reschedule` | `{ slotId }`; changes the candidate's own confirmed booking to an available slot. |
| `POST /api/bookings/:id/cancel` | Cancels the candidate's own confirmed booking. A released slot is sent to the durable waitlist outbox. |
| `POST /api/waitlist/join` | Adds the candidate to the FIFO waitlist only when no future available slots exist. |
| `GET /api/waitlist/me` | Returns current waitlist status and position, or `null` if not currently queued. |
| `DELETE /api/waitlist/me` | Cancels the candidate's waiting entry. |

## Service checks

| Method and path | Result |
|---|---|
| `GET /health` | Express liveness. |
| `GET /health` on port 8000 | Python service liveness. |
| `GET /ready` on port 8000 | Python service and PostgreSQL readiness. |

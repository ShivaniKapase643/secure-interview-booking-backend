# Interview booking backend

Assignment implementation using TypeScript/Express, PostgreSQL, Python/FastAPI, and a small React screen.

## Run locally (Windows PowerShell)

Requirements: Node.js 20+, Python 3.11+, PostgreSQL 16, and `psql` on PATH.

1. In PowerShell, create the local role and databases (skip role/database creation if they already exist):

```powershell
psql -U postgres -c "CREATE USER prasunova WITH PASSWORD 'change-me';"
psql -U postgres -c "CREATE DATABASE prasunova OWNER prasunova;"
psql -U postgres -c "CREATE DATABASE prasunova_test OWNER prasunova;"
```

2. From the repository root, copy the example settings to the backend working directory and apply the schema:

```powershell
Copy-Item .env.example backend\.env
$env:DATABASE_URL = "postgresql://prasunova:change-me@localhost:5432/prasunova"
psql $env:DATABASE_URL -f database\schema.sql
```

Use a private, ignored `.env` and a long random `JWT_SECRET` outside local practice. The example admin password is for local use only.

3. Start the API in Terminal 1:

```powershell
cd backend
npm install
npm run db:seed
npm run dev
```

4. Start the Python waitlist worker in Terminal 2:

```powershell
cd waitlist
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL = "postgresql://prasunova:change-me@localhost:5432/prasunova"
uvicorn app.main:app --reload --port 8000
```

5. Start the screen in Terminal 3:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Local admin: `admin@localhost` / `ChangeMe123!`. API reference: `http://localhost:3000/docs`; endpoint list: [docs/api.md](docs/api.md). The waitlist worker health endpoint is `http://localhost:8000/ready`.

## Tests

Initialize the test database from the repository root:

```powershell
$env:TEST_DATABASE_URL = "postgresql://prasunova:change-me@localhost:5432/prasunova_test"
psql $env:TEST_DATABASE_URL -f database\schema.sql
cd backend
$env:DATABASE_URL = $env:TEST_DATABASE_URL
```

Then run the tests and builds:

```powershell
npm test -- --forceExit
npm run build

cd ..\waitlist
$env:DATABASE_URL = "postgresql://prasunova:change-me@localhost:5432/prasunova_test"
..\.venv\Scripts\python.exe -m pytest -q

cd ..\frontend
npm run build
```

Integration tests create their own isolated test records. `--forceExit` works around the current Jest open-handle warning.

## Design and database diagram

The TypeScript API writes a cancellation event to PostgreSQL in the same transaction as the cancellation. The Python worker claims persisted events and uses processed-event IDs to make retries safe. Both services use PostgreSQL; no separate message broker is required.

```mermaid
erDiagram
  USERS ||--o{ BOOKINGS : makes
  USERS ||--o| WAITLIST_ENTRIES : joins
  INTERVIEWERS ||--o{ INTERVIEW_SLOTS : owns
  INTERVIEW_SLOTS ||--o{ BOOKINGS : has
  INTERVIEW_SLOTS ||--o{ OUTBOX_EVENTS : releases
  OUTBOX_EVENTS ||--o| PROCESSED_EVENTS : records
  USERS ||--o{ PASSWORD_RESET_TOKENS : requests
```

PostgreSQL partial unique indexes enforce one confirmed booking per candidate and slot. A `btree_gist` exclusion constraint rejects overlapping slots for the same interviewer. Full schema: [database/schema.sql](database/schema.sql).

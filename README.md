# WashQ — Phase 5: Back-End Implementation

**Course:** SWE 363-01 · Software Engineering · Term 261
**Team:** 18
**Milestone:** 5 — Back-End Implementation

This folder contains the complete Node.js / Express / MongoDB back end for
**WashQ**, the KFUPM dormitory laundry management system. It implements the
server-side logic behind the Phase 4 React prototype for all three roles:
student, laundry staff and administrator.

---

## What is in this folder

```text
WashQ/
├── README.md                    # this file
└── Backend Server/              # the API (deployable)
    ├── src/                     # application code
    ├── tests/api.test.js        # 26 API tests
    ├── docs/                    # Postman collection + smoke script
    ├── Dockerfile
    ├── .env.example
    └── README.md                # full setup + API reference
```

The full technical documentation lives in
**[`Backend Server/README.md`](Backend%20Server/README.md)**. It covers environment variables,
the complete endpoint reference, database design, business rules, testing,
deployment and front-end integration.

## Quick start

```bash
cd "Backend Server"
cp .env.example .env      # add MONGODB_URI and a strong JWT_SECRET
npm ci
npm run seed              # populate a new local demo database
npm run dev               # http://localhost:5000
```

Health check:

```bash
curl http://localhost:5000/api/health
```

Run the test suite (in-memory MongoDB, no Atlas access required):

```bash
npm test
```

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Student | `s202312345@kfupm.edu.sa` | `student123` |
| Staff | `ahmed.k@kfupm.edu.sa` | `staff123` |
| Admin | `admin@kfupm.edu.sa` | `admin123` |

These are placeholders for the course demo. Rotate them before any real
deployment.

## Implemented scope

- **Authentication & accounts** — registration with activation, JWT login,
  password change/reset, profile update, staff/admin account management,
  suspension and strikes.
- **Buildings & machines** — CRUD, opening hours, configurable rules and
  penalties, machine status, QR codes, maintenance blocks, repair log.
- **Bookings** — slot generation, opening-hours/horizon/cap checks, conflicts,
  reschedule, cancel, QR check-in, no-show handling, staff release/extend.
- **Live queues** — join/leave, positions, scheduler-driven offers, claim
  window, expiry and strikes.
- **Fault reports** — student reports, staff triage, resolution, repair history
  and inventory consumption.
- **Announcements** — building notices, optional room-closure blocking.
- **Inventory** — parts, low-stock detection, stock receipts.
- **Unattended laundry** — student flag, staff resolution, automatic escalation.
- **Notifications & audit feed** — in-app notifications and activity log.
- **Statistics & reports** — staff/admin dashboards, usage metrics, daily /
  weekly / monthly / faults / penalties reports, CSV downloads.
- **Background scheduler** — completed cycles, no-shows, claim expiry,
  announcement status and flag escalation.
- **Demo controls** — guarded `/api/demo/*` helpers for the course
  demonstration.

## Verification

- 26 automated API tests pass (`npm test`).
- The API suite runs against an isolated MongoDB process.
- All 30 requests in the staff cURL suite pass against a seeded MongoDB instance.
- The React production build succeeds.
- Health, login, booking, queue, report, staff, admin, stats and CSV endpoints
  were smoke-tested with the seeded data.
- Input validation, role boundaries, building scoping and error envelopes are
  covered by the tests.

## Front-end integration

Start the backend on port 5000, then run `npm ci` and `npm run dev` from the
repository root. The Vite server sends relative `/api` requests to Express.
For split hosting, set `VITE_API_URL` to the backend URL ending in `/api` and add
the frontend origin to `CORS_ORIGINS`.

Staff forms wait for the backend response. Maintenance and room closures cancel
overlapping upcoming bookings. The activity feed preserves the API’s pagination
envelope.

## Security and submission notes

- `Backend Server/.env` is git-ignored. Only `.env.example` with placeholders is
  committed. Never commit the Atlas URI, database password, Atlas API keys or
  JWT secret.
- Set `ENABLE_DEMO=false` and `SEED_ON_START=false` in a real deployment.
- Restrict Atlas network access to the deployment host.
- The demo passwords above must be changed before production use.

## AI usage

AI assistance for this milestone is declared in the project's `AI_USAGE.md`
under **“Phase 5 – Back-End”**. The declaration records the tools, dates,
purposes, files touched and verification steps. It does not contain database
credentials, API keys or `.env` contents.

---

© 2026 · KFUPM · SWE 363 · Team 18

## Phase 6 – Deployment

The [deployment guide](docs/phase6-deployment.md) covers the one-service Render
setup, the Atlas database, demo accounts, and the live acceptance checks.
Express serves the built React app and the API from the same HTTPS origin.

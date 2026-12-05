# WashQ — Back-End API

Node.js + Express + MongoDB back end for **WashQ**, the KFUPM dormitory laundry
management system. This service implements the server-side behaviour behind the
Phase 4 React prototype: authentication, buildings, machines, bookings, live
queues, fault reports, repairs, maintenance, announcements, inventory,
unattended-laundry flags, notifications, statistics and report exports.

Built for **SWE 363-01 (Term 261) · Team 18 · Phase 5**.

---

## Contents

- [Highlights](#highlights)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Demo accounts](#demo-accounts)
- [API conventions](#api-conventions)
- [API reference](#api-reference)
- [Database design](#database-design)
- [Business rules](#business-rules)
- [Testing](#testing)
- [Front-end integration](#front-end-integration)
- [Deployment](#deployment)
- [Security notes](#security-notes)
- [AI usage](#ai-usage)
- [Troubleshooting](#troubleshooting)

---

## Highlights

- **Complete REST API** for all three roles — student, laundry staff, admin — with
  role-based access control and building-level scoping.
- **JWT authentication** with bcrypt password hashing, account activation,
  password reset, suspension and strike handling.
- **MongoDB / Mongoose** data model with 17 collections, compound indexes,
  partial unique indexes for queue/claim integrity and a seeded demo dataset.
- **Booking engine** that enforces opening hours, booking horizon, active booking
  caps, maintenance blocks, room-closure announcements, slot conflicts and the
  check-in grace window.
- **Queue engine** that offers finished machines to the next waiting student,
  expires unclaimed turns, records no-show strikes and creates the booking when
  the turn is claimed.
- **Background scheduler** for finished cycles, no-shows, claim expiry,
  announcement status, flag escalation and notifications.
- **Input validation on every write** with zod, consistent HTTP status codes and
  a single JSON error envelope.
- **26 automated API tests** (Node test runner + Supertest + in-memory MongoDB).
- **Deployment assets**: Dockerfile, environment template, seed script, health
  endpoint and CORS configuration.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js 18+ (tested on Node 26) |
| Framework | Express 4 |
| Database | MongoDB Atlas or local MongoDB, via Mongoose 8 |
| Authentication | JSON Web Tokens (`jsonwebtoken`) + `bcryptjs` |
| Validation | `zod` schemas applied by a shared middleware |
| Security | `helmet`, `cors`, `express-rate-limit`, account lockout by role |
| Logging | `morgan` + structured console logs |
| Date/time | `luxon` with the `Asia/Riyadh` timezone |
| Tests | `node:test`, `supertest`, `mongodb-memory-server` |

## Project structure

```text
Backend Server/
├── src/
│   ├── app.js                 # Express app (middleware, CORS, routes)
│   ├── server.js              # HTTP server, DB connection, scheduler, shutdown
│   ├── config/                # env validation and Mongoose connection
│   ├── controllers/           # request handlers (thin, one per resource)
│   ├── middleware/            # auth, roles, validation, rate limits, errors
│   ├── models/                # Mongoose schemas and indexes
│   ├── routes/                # /api route definitions
│   ├── seed/                  # demo dataset + CLI runner
│   ├── services/              # booking, queue, scheduler, stats, time, activity
│   ├── utils/                 # ApiError, async wrapper, ID counters
│   └── validators/            # zod request schemas
├── tests/api.test.js          # 26 end-to-end API tests
├── docs/                      # Postman collection + cURL examples
├── Dockerfile
├── .env.example
└── package.json
```

## Quick start

Requirements: **Node.js 18+**, npm, and a MongoDB connection string
(MongoDB Atlas free tier works).

```bash
cd "Backend Server"
cp .env.example .env          # then fill in MONGODB_URI and JWT_SECRET
npm install
npm run seed:reset            # optional: create the demo dataset
npm run dev                   # http://localhost:5000
```

Production-style start:

```bash
npm start
```

The health check is `GET http://localhost:5000/api/health`.

> `npm run seed:reset` deletes the seeded collections before inserting a fresh
> demo dataset. Without `--reset`, the seed script skips a database that already
> has users. Never run it against a database that contains real data.

### Useful scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start with nodemon and reload on changes |
| `npm start` | Start the API |
| `npm run seed` | Seed an empty database |
| `npm run seed:reset` | Replace the demo dataset |
| `npm test` | Run the 26 API tests against an in-memory MongoDB |
| `npm run test:watch` | Re-run tests on change |

## Environment variables

Copy `.env.example` to `.env`. `.env` is ignored by Git and must never be
committed.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |
| `PORT` | no | `5000` | HTTP port |
| `MONGODB_URI` | **yes** | — | Atlas or local connection string, including the database name |
| `JWT_SECRET` | **yes** | — | At least 32 random characters (e.g. `openssl rand -hex 32`) |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime |
| `CORS_ORIGINS` | no | `http://localhost:5173,http://localhost:4173` | Comma-separated browser origins |
| `APP_TIMEZONE` | no | `Asia/Riyadh` | Timezone used for opening hours and reports |
| `TICK_MS` | no | `15000` | Scheduler interval in milliseconds |
| `ENABLE_DEMO` | no | `false` | Enables `/api/demo/*` helper endpoints |
| `SEED_ON_START` | no | `false` | Seed automatically when the database is empty |
| `BCRYPT_ROUNDS` | no | `10` | bcrypt cost factor |

Example (values redacted):

```dotenv
NODE_ENV=development
PORT=5000
MONGODB_URI=[REDACTED]
JWT_SECRET=[REDACTED]
CORS_ORIGINS=http://localhost:5173
APP_TIMEZONE=Asia/Riyadh
ENABLE_DEMO=true
```

Generate a strong secret:

```bash
openssl rand -hex 32
```

## Demo accounts

The seed script creates one account per role. These are placeholders for the
course demo — **change or remove them before a real deployment**.

| Role | Email | Password |
| --- | --- | --- |
| Student | `s202312345@kfupm.edu.sa` | `student123` |
| Staff | `ahmed.k@kfupm.edu.sa` | `staff123` |
| Admin | `admin@kfupm.edu.sa` | `admin123` |

Additional seeded students (`s202303310@…`, `s202302981@…`, etc.) all use
`student123`. Staff accounts are scoped to buildings 812/815 (Ahmed) and 818
(Omar).

## API conventions

- **Base URL:** `http://localhost:5000/api`
- **Authentication:** `Authorization: Bearer <token>`
- **JSON only:** request bodies are `application/json`.
- **Response envelope:** `{ "data": … }`; list endpoints also return
  `"pagination": { "page", "limit", "total", "pages" }`.
- **Pagination query:** `?page=1&limit=20` (limit ≤ 100).
- **Dates:** ISO-8601 strings; date-only filters use `YYYY-MM-DD`.
- **Validation errors:** `422` with `error.details` keyed by field.
- **Errors:** consistent shape:

```json
{
  "error": {
    "code": "BOOKING_LIMIT",
    "message": "You can hold at most 3 active booking(s)",
    "details": { "max": 3 }
  }
}
```

### Common status codes

| Code | Meaning |
| --- | --- |
| 200 | OK |
| 201 | Created |
| 204 | No content |
| 400 | Bad request / invalid state |
| 401 | Missing or invalid token |
| 403 | Authenticated but not allowed |
| 404 | Not found |
| 409 | Conflict (slot taken, duplicate, limit reached) |
| 422 | Validation error |
| 429 | Rate limited |
| 500 | Unexpected server error |

### Common error codes

`VALIDATION_ERROR`, `INVALID_CREDENTIALS`, `ACCOUNT_PENDING`,
`ACCOUNT_DISABLED`, `TOKEN_EXPIRED`, `SUSPENDED`, `STUDENT_ONLY`,
`BUILDING_FORBIDDEN`, `MACHINE_FORBIDDEN`, `MACHINE_UNAVAILABLE`,
`SLOT_TAKEN`, `SLOT_IN_PAST`, `OUTSIDE_HOURS`, `HORIZON_EXCEEDED`,
`BOOKING_LIMIT`, `MAINTENANCE_CONFLICT`, `ROOM_CLOSED`, `BOOKING_STATE`,
`TOO_EARLY`, `TOO_LATE`, `WRONG_CODE`, `NO_CLAIM`, `CLAIM_EXPIRED`,
`ALREADY_QUEUED`, `ALREADY_CLAIMING`, `REPORT_STATE`, `PART_NOT_FOUND`,
`FLAG_RESOLVED`, `RATE_LIMITED`.

## API reference

### Health and docs

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Liveness + database state |
| GET | `/api/docs` | Public | Small discovery document |
| GET | `/` | Public | Service metadata |

### Authentication

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Student sign-up (creates a `pending` account) |
| POST | `/api/auth/login` | Public | Email + password → JWT |
| POST | `/api/auth/logout` | Authenticated | Stateless logout acknowledgement |
| GET | `/api/auth/me` | Authenticated | Current user |
| PATCH | `/api/auth/me` | Authenticated | Update name, room, building, notification channels |
| PATCH | `/api/auth/me/password` | Authenticated | Change password |
| POST | `/api/auth/forgot-password` | Public | Create a reset token (returned only outside production) |
| POST | `/api/auth/reset-password` | Public | Consume a reset token |
| POST | `/api/auth/activate` | Public | Activate an account with its e-mail token |

<details>
<summary><strong>Example — sign in</strong></summary>

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"s202312345@kfupm.edu.sa","password":"student123"}'
```

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs…",
    "user": {
      "id": "u-faisal",
      "fullName": "Faisal Alharbi",
      "name": "Faisal A.",
      "email": "s202312345@kfupm.edu.sa",
      "role": "student",
      "studentId": "202312345",
      "buildingId": "812",
      "room": "214",
      "status": "active",
      "strikes": 1
    },
    "suspended": false
  }
}
```

</details>

### Users (admin)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/users?role=&status=&buildingId=&search=&page=&limit=` | List accounts |
| POST | `/api/users` | Create a staff/admin/student account (temporary password returned in development) |
| GET | `/api/users/:id` | Account details |
| PATCH | `/api/users/:id` | Update name, role, status, building assignment |
| DELETE | `/api/users/:id` | Disable an account |
| POST | `/api/users/:id/reset-password` | Reset a password |
| PATCH | `/api/users/:id/status` | `active`, `disabled` or `suspended` (+ `days`, `reason`) |
| PUT | `/api/users/:id/buildings` | Assign staff buildings |

### Buildings

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/buildings` | Public | Active buildings (used by sign-up) |
| GET | `/api/buildings/:id` | Public | Building, machines and staff |
| GET | `/api/buildings/:id/staff` | Public | Staff assigned to the building |
| POST | `/api/buildings` | Admin | Create a building |
| PATCH | `/api/buildings/:id` | Admin | Update details/hours/staff |
| DELETE | `/api/buildings/:id` | Admin | Deactivate an empty building |
| PATCH | `/api/buildings/:id/rules` | Admin | Grace, claim window, max active bookings, horizon, hours |
| PATCH | `/api/buildings/:id/penalties` | Admin | Strike threshold, suspension days, reset policy |

### Machines

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/machines?buildingId=&type=&status=` | Authenticated | List machines in scope |
| GET | `/api/machines/:id` | Authenticated | Machine, building and recent history |
| GET | `/api/machines/:id/slots?date=YYYY-MM-DD` | Authenticated | Bookable slots with `taken`/`reason` |
| GET | `/api/machines/:id/history?type=&days=` | Staff/Admin | Repair/report/maintenance history |
| POST | `/api/machines` | Admin | Add a machine |
| PATCH | `/api/machines/:id` | Staff/Admin | Edit model, cycle, QR, label |
| PATCH | `/api/machines/:id/status` | Staff/Admin | Set available/maintenance/out-of-order |
| POST | `/api/machines/:id/repairs` | Staff/Admin | Log repair, consume parts, resolve reports |
| POST | `/api/machines/:id/maintenance` | Staff/Admin | Schedule maintenance on this machine |
| POST | `/api/machines/:id/flag` | Student | Flag an uncollected finished load |
| DELETE | `/api/machines/:id` | Admin | Retire a machine |

<details>
<summary><strong>Example — find and book a slot</strong></summary>

```bash
TOKEN="<student token>"
curl "http://localhost:5000/api/machines/812-W1/slots?date=2026-12-04" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": {
    "machine": { "id": "812-W1", "label": "W1", "type": "washer", "cycle": 45 },
    "date": "2026-12-04",
    "slots": [
      { "start": "2026-12-04T03:00:00.000Z", "end": "2026-12-04T03:45:00.000Z", "taken": false, "reason": "Free" },
      { "start": "2026-12-04T03:45:00.000Z", "end": "2026-12-04T04:30:00.000Z", "taken": true, "reason": "Booked" }
    ],
    "freeCount": 15
  }
}
```

```bash
curl -X POST http://localhost:5000/api/bookings \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"machineId":"812-W1","start":"2026-12-04T03:00:00.000Z"}'
```

</details>

### Bookings

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/bookings?scope=mine|all&status=&buildingId=&machineId=&from=&to=&page=&limit=` | Authenticated | Student own bookings; staff/admin scoped |
| GET | `/api/bookings/today` | Authenticated | Today's bookings in scope |
| GET | `/api/bookings/:id` | Owner/Staff/Admin | Booking details |
| POST | `/api/bookings` | Student | Create a booking |
| PATCH | `/api/bookings/:id` | Owner | Reschedule |
| POST | `/api/bookings/:id/cancel` | Owner/Admin | Cancel an upcoming booking |
| POST | `/api/bookings/:id/check-in` | Owner | Check in with `{ "code": "812-W1-7Q4K" }` |
| POST | `/api/bookings/:id/release` | Staff/Admin | Release a booking with a reason |
| POST | `/api/bookings/:id/extend` | Staff/Admin | Extend by `minutes` with a reason |

Booking response fields: `id`, `userId`, `machineId`, `buildingId`, `start`,
`end`, `status` (`upcoming`, `checked-in`, `completed`, `cancelled`, `no-show`),
`source` (`booking`, `queue`, `staff`), `checkedInAt`, `graceUntil`,
`cancelReason`, plus populated `machine` and `student` objects on list endpoints.

### Queues and claims

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/queues/mine` | Student | Queue positions + active claim |
| POST | `/api/queues/join` | Student | `{ "type": "washer" | "dryer" }` |
| POST | `/api/queues/leave` | Student | Leave a waiting queue |
| POST | `/api/queues/claim` | Student | Turn the offered claim into a booking |
| POST | `/api/queues/skip` | Student | Pass the turn without a strike |
| GET | `/api/queues?buildingId=&type=` | Staff/Admin | Queue board with positions and active claims |
| DELETE | `/api/queues/:id` | Staff/Admin | Remove an entry |

### Fault reports

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/reports?status=&category=&machineId=&search=&mine=&page=&limit=` | Authenticated | Student own reports; staff building scope |
| POST | `/api/reports` | Student/Staff | Report a fault (machine, category, description) |
| GET | `/api/reports/:id` | Owner/Staff/Admin | Report details + recent repairs |
| PATCH | `/api/reports/:id/confirm` | Staff/Admin | Confirm with priority + note |
| PATCH | `/api/reports/:id/dismiss` | Staff/Admin | Dismiss with a reason |
| PATCH | `/api/reports/:id/status` | Staff/Admin | `in-repair` or `resolved` |

Categories: `Not draining`, `Not heating`, `Leaking`, `Door stuck`,
`Does not start`, `Unusual noise`, `Other`.

### Maintenance

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/maintenance?buildingId=&machineId=&from=&to=&status=` | Staff/Admin | Maintenance blocks |
| POST | `/api/maintenance` | Staff/Admin | Schedule a block and cancel conflicting bookings |
| GET | `/api/maintenance/:id` | Staff/Admin | Details |
| PATCH | `/api/maintenance/:id` | Staff/Admin | Move / update / mark status |
| DELETE | `/api/maintenance/:id` | Staff/Admin | Cancel a block |

Example using an assigned staff account and a future timestamp:

```bash
curl -X POST http://localhost:5000/api/maintenance \
  -H "Authorization: Bearer $STAFF_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"machineId":"812-D4","start":"2026-12-07T14:00:00+03:00","duration":60,"note":"Filter check"}'
```

```json
{
  "data": {
    "maintenance": {
      "id": "m-<id>",
      "machineId": "812-D4",
      "buildingId": "812",
      "start": "2026-12-07T11:00:00.000Z",
      "duration": 60,
      "status": "scheduled"
    },
    "cancelledBookings": 0,
    "movedBookings": 0
  }
}
```

Writes validate timestamps and the 15–480 minute duration. Overlapping active
blocks return `409 MAINTENANCE_OVERLAP`. Adjacent windows are allowed.
Cancellation changes the block status to `cancelled`.

### Announcements

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/announcements?buildingId=&status=&active=` | Authenticated | Scoped announcements |
| POST | `/api/announcements` | Staff/Admin | Publish; `blockBookings` cancels overlapping bookings |
| GET | `/api/announcements/:id` | Authenticated | Details |
| PATCH | `/api/announcements/:id/end` | Staff/Admin | End now |
| DELETE | `/api/announcements/:id` | Admin | Delete |

Announcement creation takes `title`, `message`, `buildingIds`, ISO timestamps
`start` and `end`, and optional `blockBookings`. The response is
`{ data: { announcement, cancelledBookings } }`. Ending a closure releases its
booking block. Students see active announcements for their own building.

### Inventory

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/inventory?search=&lowStock=` | Staff/Admin | Parts list (includes `lowStock`) |
| POST | `/api/inventory` | Staff/Admin | Add a part |
| GET | `/api/inventory/:id` | Staff/Admin | Part details |
| PATCH | `/api/inventory/:id` | Staff/Admin | Edit a part |
| POST | `/api/inventory/:id/stock` | Staff/Admin | Receive `{ "quantity": 3 }` |
| DELETE | `/api/inventory/:id` | Staff/Admin | Soft-delete a part |

### Unattended-laundry flags

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/flags?buildingId=&status=` | Staff/Admin | Flag list |
| GET | `/api/flags/:id` | Staff/Admin | Flag details |
| PATCH | `/api/flags/:id/resolve` | Staff/Admin | Resolve with a reason + note |

Flags escalate after 15 minutes and notify building staff. Resolve with
`{"reason":"Moved to holding shelf","note":"Shelf A"}`. The save returns
`{"data":{"flag":{...}}}` with the resolver and resolution time. Repeated
resolution returns `409 FLAG_STATE`.

### Notifications

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/notifications?unread=true&kind=&page=&limit=` | Current user's notifications + `unreadCount` |
| PATCH | `/api/notifications/read-all` | Mark all read |
| PATCH | `/api/notifications/:id/read` | Mark one read |
| DELETE | `/api/notifications/:id` | Delete one |

### Statistics and reports (staff/admin)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/stats/overview?buildingId=` | KPI cards, open reports, low stock, today's maintenance |
| GET | `/api/stats/usage?buildingId=&from=&to=` | Bookings, utilisation, peak hours, faults, no-show rate |
| GET | `/api/stats/report?type=monthly&buildingId=&month=YYYY-MM&format=csv` | Admin report in JSON or CSV |
| GET | `/api/stats/activity?buildingId=&page=&limit=` | Audit feed |

Usage `from` and `to` use `YYYY-MM-DD` in the application's time zone, with an
inclusive `to` day. Usage responds with `{ data: { totals, peak, machines, faults,
monthly } }`. Activity responds with `{ data: [...], pagination: { page, limit,
total, pages } }`, newest first. Report types are `daily`, `weekly`, `monthly`,
`faults`, and `penalties`.

<details>
<summary><strong>Example — download a monthly CSV</strong></summary>

```bash
ADMIN_TOKEN="<admin token>"
curl -L "http://localhost:5000/api/stats/report?type=monthly&format=csv" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -o washq-monthly.csv
```

The CSV starts with report metadata (`Report, Period, Scope, Generated`), then
summary rows and a booking table. The same endpoint with `format=json` returns
`summary`, `sections`, `meta` and a `period` label for the admin reporting UI.

</details>

### Demo helpers (development only)

These are enabled when `ENABLE_DEMO=true` and are intended for the course demo.

| Method | Path | Effect |
| --- | --- | --- |
| POST | `/api/demo/finish-machine` | Finish a machine in the student's building |
| POST | `/api/demo/advance-queue` | Move the student to the front of their queue |
| POST | `/api/demo/expire-claim` | Expire the current claim (records a strike) |
| POST | `/api/demo/expire-check-in` | Move an upcoming booking into the no-show window |
| POST | `/api/demo/suspend-me` | Suspend the current student for 7 days |
| POST | `/api/demo/force-slot-conflict` | Make the next booking attempt return `SLOT_TAKEN` |
| POST | `/api/demo/tick` | Run one scheduler tick (useful in tests/demos) |
| POST | `/api/demo/reset` | Admin-only: reseed the demo dataset |

## Database design

Database name: `washq` (or the name in `MONGODB_URI`). Collections:

| Collection | Purpose | Key fields / indexes |
| --- | --- | --- |
| `users` | Students, staff, admins | `email` unique, `studentId` unique sparse, role/status, strikes, channels |
| `buildings` | Laundry rooms | `_id` is the building code; hours, rules, penalties, staffIds |
| `machines` | Washers and dryers | `_id` = `building-label`; `qr` unique; buildingId+type+status; buildingId+label unique |
| `bookings` | Reservations | userId, machineId, buildingId, start/end, status; unique `(machineId, start)` for `upcoming`; status+end |
| `queueentries` | Waiting list | buildingId+type+userId unique among `waiting`; ordered by joinedAt |
| `claims` | Offered turn | one `active` claim per `queueKey` (partial unique); endsAt |
| `faultreports` | Student fault reports | reportNo unique; building+status; machineId; reporter |
| `maintenances` | Maintenance blocks | machineId+start, buildingId+start, duration, status |
| `machinehistories` | Repair/report timeline | machineId+date |
| `announcements` | Room notices | buildingIds, start/end, blockBookings, status |
| `inventoryparts` | Spare parts | qty, reorder, models |
| `unattendedflags` | Uncollected laundry | building+status+escalated; escalatedAt |
| `notifications` | In-app inbox | userId+read+createdAt |
| `activitylogs` | Staff/admin audit feed | at, buildingId, actor |
| `buildingstats` | Historical KPIs | per building: peak array, machine utilisation, monthly summary |
| `counters` | Human-readable IDs | booking, report, flag counters |
| `settings` | Runtime switches | demo.forceSlotConflict |

The API exposes `id` instead of MongoDB's `_id`; most core identifiers are
human-readable strings (for example `812-W1`, `b-2501`, `R-1046`).

### Entity relationships

```text
User (student) ──< Booking >── Machine >── Building
User (student) ──< QueueEntry >── Building      │
User (student) ──< Claim ───────── Machine      │
User (student) ──< FaultReport >── Machine      │
Staff/Admin ─────< Maintenance >── Machine      │
Staff/Admin ─────< Announcement >─ Building     │
Staff/Admin ─────< InventoryPart               │
User ────────────< Notification                 │
User ────────────< ActivityLog                  │
Building ────────< BuildingStats                │
```

## Business rules

| Rule | Where enforced |
| --- | --- |
| Room opening hours (`opens`–`closes`, `24:00` supported) | `bookingService.assertBookable` |
| Booking horizon (1–7 days) | same |
| Active booking cap per student (1–3) | same |
| No overlapping active bookings on a machine | query + partial unique index |
| No booking over scheduled maintenance | overlap query |
| No booking while a `blockBookings` announcement is live | overlap query |
| Check-in only from the slot start until `grace` minutes after | `bookingService.checkIn` |
| QR code must match the machine | same |
| Late check-in → `no-show` + strike; threshold → suspension | `releaseNoShows` |
| Queue claim window `claim` minutes; expiry → strike and pass turn | `expireClaims` |
| One waiting entry per student per building/type | partial unique index |
| One active claim per queue | partial unique index |
| Staff can only act on assigned buildings | `roles.assertBuildingAccess`, controllers |
| Students only see their own building/bookings/reports | controllers |

Defaults come from each building: grace 10 min, claim 10 min, maxActive 1,
horizon 2 days, 3 strikes → 7-day suspension.

## Testing

`npm test` starts an isolated MongoDB process and exercises the Express app.
For the staff HTTP smoke test, start the API on a disposable seeded database and
provide `WASHQ_STAFF_TOKEN`, `WASHQ_STUDENT_TOKEN` and `WASHQ_ADMIN_TOKEN` through
your shell. Run `bash docs/staff-smoke.sh` from this directory with cURL, jq and
Node.js. `WASHQ_API_URL` defaults to `http://localhost:5000/api`.


```bash
npm test
```

The suite starts an in-memory MongoDB, seeds the demo dataset and exercises the
HTTP API with Supertest. It covers:

- health, unknown routes and validation envelopes;
- login, bad credentials, registration, activation, reset password and duplicate e-mail;
- machine scoping, slot generation, booking creation, conflict, reschedule, cancel and active-booking cap;
- check-in with the machine QR, cycle completion and notifications;
- queue join, duplicate prevention, claim → booking, leave;
- fault reporting, staff triage, repair with inventory decrement and cross-building denial;
- maintenance scheduling cancelling conflicting bookings;
- room-closure announcements blocking bookings;
- staff overview, queue board, admin JSON/CSV reports, building/machine/staff CRUD;
- role boundaries, suspension/reactivation, notification reads and demo helpers.

Current result: **26 passing tests**.

Manual checks (cURL or Postman):

```bash
curl http://localhost:5000/api/health
curl -X POST http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"s202312345@kfupm.edu.sa","password":"student123"}'
```

A ready-to-import Postman collection is in [`docs/WashQ.postman_collection.json`](docs/WashQ.postman_collection.json)
and a shell smoke script is in [`docs/smoke.sh`](docs/smoke.sh).

## Front-end integration

The Phase 4 React prototype is intentionally local-first (its store persists to
`localStorage`). The back end is ready to replace that layer:

1. **Start both services** — API on `:5000`, Vite on `:5173`.
2. **Allow the origin** — `CORS_ORIGINS` already includes
   `http://localhost:5173`.
3. **Proxy `/api` in development** (optional). Add to `vite.config.js`:

```js
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5000', changeOrigin: true },
    },
  },
})
```

4. **Sign in** with `POST /api/auth/login`, keep the returned JWT in memory or
   `localStorage`, and send `Authorization: Bearer <token>` on every request.
5. **Map the store state to the API**:

| Front-end concern | Back end |
| --- | --- |
| `signIn`, `register`, `activateAccount` | `/api/auth/*` |
| demo accounts / session | `/api/auth/me` |
| machines and board | `GET /api/machines`, `GET /api/bookings/today`, `/api/queues` |
| booking modal slots and `bookSlot` | `GET /api/machines/:id/slots`, `POST /api/bookings` |
| check-in modal | `POST /api/bookings/:id/check-in` |
| queue card and claim | `/api/queues/mine`, `/api/queues/claim`, `/api/queues/skip` |
| reports and repair | `/api/reports`, `/api/machines/:id/repairs` |
| staff live board | `/api/queues`, `/api/bookings?scope=all`, `/api/flags` |
| inventory | `/api/inventory` |
| announcements | `/api/announcements` |
| rules/penalties | `/api/buildings/:id/rules`, `/api/buildings/:id/penalties` |
| admin stats/reports | `/api/stats/overview`, `/api/stats/report` |
| notification bell | `/api/notifications` |

A ready-to-copy client with methods for every major flow is in
[`docs/frontend-api.js`](docs/frontend-api.js). It uses the Vite proxy by default
and stores the JWT under `washq-token`. A minimal version:

```js
const API = import.meta.env.VITE_API_URL || '/api'

export async function api(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(json.error?.message || 'Request failed'), {
    status: response.status,
    code: json.error?.code,
    details: json.error?.details,
  })
  return json.data
}
```

Set `VITE_API_URL=http://localhost:5000/api` for a deployed API, or leave it
unset when using the Vite proxy.

## Deployment

### MongoDB Atlas

1. Create a free cluster (or use an existing one).
2. Create a database user with **readWrite** on the `washq` database.
3. Add the deployment host's IP under **Network Access** (or `0.0.0.0/0` for a
   short-lived demo; restrict it afterwards).
4. Copy the driver connection string and append the database name:
   `[REDACTED]`.

### Render / Railway / Fly.io

| Setting | Value |
| --- | --- |
| Root directory | `Backend Server` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check | `/api/health` |
| Node version | 18+ (22 LTS recommended) |

Environment variables: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`,
`CORS_ORIGINS=https://your-frontend.example`, `APP_TIMEZONE=Asia/Riyadh`,
`ENABLE_DEMO=false`, `SEED_ON_START=false`.

Seed once from a shell:

```bash
npm run seed:reset
```

### Docker

```bash
docker build -t washq-api .
docker run --rm -p 5000:5000 --env-file .env washq-api
```

The image runs as a non-root user and exposes a container health check.

### Production checklist

- [ ] `NODE_ENV=production`
- [ ] Strong `JWT_SECRET` (not the development value)
- [ ] `CORS_ORIGINS` limited to the real front-end origin
- [ ] `ENABLE_DEMO=false`
- [ ] `SEED_ON_START=false`
- [ ] Atlas IP allowlist restricted
- [ ] Demo accounts disabled or passwords rotated
- [ ] `.env` not committed (`git status` clean of secrets)
- [ ] HTTPS terminated by the platform/proxy
- [ ] Logs and metrics enabled
- [ ] Backups enabled on Atlas

## Security notes

- Passwords are hashed with bcrypt; hashes are never serialized.
- JWTs are signed with `JWT_SECRET`; tokens expire (`JWT_EXPIRES_IN`).
- Authentication and role checks run in middleware; building-level ownership is
  re-checked in each controller/service.
- Every write is validated with zod, and Mongoose schemas enforce types, ranges,
  enums and lengths.
- Helmet sets security headers; CORS is allow-listed in production; authentication routes use
  a shared limit of 50 requests per 15 minutes.
- Activation/reset tokens are stored as SHA-256 hashes and expire (24 h / 1 h).
- `.env` and `node_modules/` are ignored; only `.env.example` is committed.
- The repository never contains the real MongoDB URI, API keys or passwords.
  If credentials were ever shared outside the ignored `.env`, rotate them.

## AI usage

AI assistance for this milestone is declared in the project's `AI_USAGE.md`
under **“Phase 5 – Back-End”**. No database credentials, API keys or `.env`
contents are included in the declaration, this README, the tests or any tracked
file. See the Phase 5 declaration PDF/evidence bundle for full conversations.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `MONGODB_URI is required` | Create `.env` from `.env.example` and set the URI |
| `JWT_SECRET must be at least 32 characters` | Run `openssl rand -hex 32` |
| `Server selection timed out` | Check the Atlas IP allowlist, user password and cluster status |
| `E11000 duplicate key` | The demo dataset already exists; use `npm run seed:reset` (never on real data) |
| `CORS` error in the browser | Add the front-end origin to `CORS_ORIGINS` |
| Slots all show `Outside hours` | Check the building hours and `APP_TIMEZONE` |
| Demo endpoints return 404 | Set `ENABLE_DEMO=true` |
| Tests cannot download MongoDB | The first run downloads a test binary; allow network access or set `MONGOMS_SYSTEM_BINARY` |

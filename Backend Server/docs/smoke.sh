#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# WashQ API smoke test
# Usage: ./docs/smoke.sh [base-url]
# Requires: curl, jq
# Note: this creates a booking, a queue entry and a fault report. Run it
#       against the demo dataset, not real data.
# ---------------------------------------------------------------------------
set -euo pipefail

BASE="${1:-http://localhost:5000/api}"
STUDENT_EMAIL="${STUDENT_EMAIL:-s202312345@kfupm.edu.sa}"
STAFF_EMAIL="${STAFF_EMAIL:-ahmed.k@kfupm.edu.sa}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@kfupm.edu.sa}"
STUDENT_PASSWORD="${STUDENT_PASSWORD:-student123}"
STAFF_PASSWORD="${STAFF_PASSWORD:-staff123}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-admin123}"

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
ok()  { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
fail(){ printf '  \033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null || fail "missing required command: $1"; }
need curl
need jq

say "Health"
curl -fsS "$BASE/health" | jq -e '.data.status == "ok" and .data.database == "connected"' >/dev/null \
  && ok "API and database are up" || fail "health check failed"

login() {
  curl -fsS -X POST "$BASE/auth/login" \
    -H 'Content-Type: application/json' \
    -d "$(jq -nc --arg email "$1" --arg password "$2" '{email:$email,password:$password}')" \
    | jq -r '.data.token'
}

say "Authentication"
STUDENT_TOKEN="$(login "$STUDENT_EMAIL" "$STUDENT_PASSWORD")"
STAFF_TOKEN="$(login "$STAFF_EMAIL" "$STAFF_PASSWORD")"
ADMIN_TOKEN="$(login "$ADMIN_EMAIL" "$ADMIN_PASSWORD")"
[ -n "$STUDENT_TOKEN" ] && [ "$STUDENT_TOKEN" != "null" ] || fail "student login failed"
ok "student, staff and admin tokens issued"

curl -fsS "$BASE/auth/me" -H "Authorization: Bearer $STUDENT_TOKEN" \
  | jq -e '.data.user.role == "student"' >/dev/null \
  && ok "GET /auth/me" || fail "GET /auth/me failed"

say "Student flow"
MACHINES="$(curl -fsS "$BASE/machines" -H "Authorization: Bearer $STUDENT_TOKEN")"
MACHINE_ID="$(jq -r '.data[] | select(.status == "available") | .id' <<<"$MACHINES" | head -n1)"
[ -n "$MACHINE_ID" ] || fail "no available machine"
ok "found available machine: $MACHINE_ID"

SLOTS="$(curl -fsS "$BASE/machines/$MACHINE_ID/slots" -H "Authorization: Bearer $STUDENT_TOKEN")"
SLOT_START="$(jq -r '.data.slots[] | select(.taken == false) | .start' <<<"$SLOTS" | head -n1)"
[ -n "$SLOT_START" ] || fail "no free slot"
ok "found free slot: $SLOT_START"

BOOKING="$(curl -fsS -X POST "$BASE/bookings" \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "$(jq -nc --arg machineId "$MACHINE_ID" --arg start "$SLOT_START" '{machineId:$machineId,start:$start}')")"
BOOKING_ID="$(jq -r '.data.booking.id' <<<"$BOOKING")"
[ -n "$BOOKING_ID" ] && [ "$BOOKING_ID" != "null" ] || fail "booking failed"
ok "created booking $BOOKING_ID"

curl -fsS "$BASE/queues/mine" -H "Authorization: Bearer $STUDENT_TOKEN" \
  | jq -e '.data.queues' >/dev/null \
  && ok "GET /queues/mine" || fail "queue lookup failed"

curl -fsS "$BASE/notifications" -H "Authorization: Bearer $STUDENT_TOKEN" \
  | jq -e '.unreadCount >= 0' >/dev/null \
  && ok "GET /notifications" || fail "notifications failed"

say "Staff flow"
curl -fsS "$BASE/stats/overview" -H "Authorization: Bearer $STAFF_TOKEN" \
  | jq -e '.data.kpis' >/dev/null \
  && ok "GET /stats/overview" || fail "staff overview failed"

curl -fsS "$BASE/queues" -H "Authorization: Bearer $STAFF_TOKEN" \
  | jq -e '.data' >/dev/null \
  && ok "GET /queues" || fail "staff queue board failed"

curl -fsS "$BASE/reports?status=open" -H "Authorization: Bearer $STAFF_TOKEN" \
  | jq -e '.data | type == "array"' >/dev/null \
  && ok "GET /reports?status=open" || fail "reports failed"

curl -fsS "$BASE/inventory" -H "Authorization: Bearer $STAFF_TOKEN" \
  | jq -e '.data | type == "array"' >/dev/null \
  && ok "GET /inventory" || fail "inventory failed"

say "Admin flow"
curl -fsS "$BASE/users" -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq -e '.pagination.total >= 1' >/dev/null \
  && ok "GET /users" || fail "users failed"

curl -fsS "$BASE/stats/usage" -H "Authorization: Bearer $ADMIN_TOKEN" \
  | jq -e '.data' >/dev/null \
  && ok "GET /stats/usage" || fail "usage stats failed"

CSV_HEADER="$(curl -fsS "$BASE/stats/report?type=monthly&format=csv" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | head -n1)"
grep -qi "report" <<<"$CSV_HEADER" \
  && ok "CSV report export" || fail "CSV export failed"

# Clean up the booking created by this smoke test.
curl -fsS -X POST "$BASE/bookings/$BOOKING_ID/cancel" \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"reason":"smoke test cleanup"}' >/dev/null \
  && ok "cancelled test booking $BOOKING_ID" || true

say "Smoke test passed"

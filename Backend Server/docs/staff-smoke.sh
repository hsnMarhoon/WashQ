#!/usr/bin/env bash
set -euo pipefail

# Use a disposable seeded database. These requests modify fixture records.
: "${WASHQ_STAFF_TOKEN:?Set a staff token}"
: "${WASHQ_ADMIN_TOKEN:?Set an admin token}"
: "${WASHQ_STUDENT_TOKEN:?Set a student token}"
base=${WASHQ_API_URL:-http://localhost:5000/api}
response=$(mktemp)
trap 'rm -f "$response"' EXIT

check() {
  local method=$1 path=$2 expected=$3 token=$4 status
  local -a args=(-sS --max-time 10 -o "$response" -w '%{http_code}' -X "$method")
  if [[ -n $token ]]; then args+=(-H "Authorization: Bearer $token"); fi
  if [[ $# -eq 5 ]]; then args+=(-H 'Content-Type: application/json' -d "$5"); fi
  status=$(curl "${args[@]}" "$base$path")
  printf '%-6s %-56s %s\n' "$method" "$path" "$status"
  if [[ $status != "$expected" ]]; then
    jq -r '.error.code // "Unexpected response"' "$response" >&2
    return 1
  fi
}

window=$(node -e 'const start=Date.now()+2*864e5; console.log(JSON.stringify({start:new Date(start).toISOString(),end:new Date(start+36e5).toISOString()}))')
check GET /health 200 ''
check GET /maintenance 401 ''
check GET /maintenance 403 "$WASHQ_STUDENT_TOKEN"
check GET '/maintenance?buildingId=818' 403 "$WASHQ_STAFF_TOKEN"
check POST /maintenance 422 "$WASHQ_STAFF_TOKEN" '{}'
maintenance=$(jq -c '{machineId:"812-D4",duration:60,note:"Smoke test",start}' <<< "$window")
check POST /maintenance 201 "$WASHQ_STAFF_TOKEN" "$maintenance"
maintenance_id=$(jq -er '.data.maintenance.id' "$response")
check POST /maintenance 409 "$WASHQ_STAFF_TOKEN" "$maintenance"
check GET "/maintenance/$maintenance_id" 200 "$WASHQ_STAFF_TOKEN"
check GET '/maintenance?buildingId=812&status=scheduled' 200 "$WASHQ_STAFF_TOKEN"
check PATCH "/maintenance/$maintenance_id" 200 "$WASHQ_STAFF_TOKEN" '{"note":"Filter check"}'
check DELETE "/maintenance/$maintenance_id" 200 "$WASHQ_STAFF_TOKEN"
jq -e '.data.maintenance.status == "cancelled"' "$response" >/dev/null

notice=$(jq -c '. + {title:"Inspection",message:"Room closed for inspection",buildingIds:["812"],blockBookings:true}' <<< "$window")
check POST /announcements 201 "$WASHQ_STAFF_TOKEN" "$notice"
notice_id=$(jq -er '.data.announcement.id' "$response")
check GET /announcements 200 "$WASHQ_STUDENT_TOKEN"
check GET "/announcements/$notice_id" 404 "$WASHQ_STUDENT_TOKEN"
check GET "/announcements/$notice_id" 200 "$WASHQ_STAFF_TOKEN"
check PATCH "/announcements/$notice_id/end" 200 "$WASHQ_STAFF_TOKEN"
check DELETE "/announcements/$notice_id" 403 "$WASHQ_STAFF_TOKEN"
check DELETE "/announcements/$notice_id" 200 "$WASHQ_ADMIN_TOKEN"

check GET /flags 200 "$WASHQ_STAFF_TOKEN"
check GET /flags/f-1 200 "$WASHQ_STAFF_TOKEN"
check PATCH /flags/f-1/resolve 422 "$WASHQ_STAFF_TOKEN" '{"reason":" "}'
check PATCH /flags/f-1/resolve 200 "$WASHQ_STAFF_TOKEN" '{"reason":"Moved to holding shelf"}'
check PATCH /flags/f-1/resolve 409 "$WASHQ_STAFF_TOKEN" '{"reason":"Already collected"}'
check GET /notifications 200 "$WASHQ_STUDENT_TOKEN"
check GET '/stats/overview?buildingId=812' 200 "$WASHQ_STAFF_TOKEN"
check GET '/stats/usage?buildingId=812' 200 "$WASHQ_STAFF_TOKEN"
jq -e '.data.peak | length == 18' "$response" >/dev/null
check GET '/stats/usage?from=2026-12-10&to=2026-12-04' 422 "$WASHQ_STAFF_TOKEN"
check GET '/stats/activity?buildingId=812&limit=1' 200 "$WASHQ_STAFF_TOKEN"
jq -e '.data[0].type == "flag" and .pagination.limit == 1' "$response" >/dev/null
check GET '/stats/report?type=monthly' 200 "$WASHQ_ADMIN_TOKEN"
check GET '/stats/report?format=csv' 200 "$WASHQ_ADMIN_TOKEN"
grep -q 'Monthly performance' "$response"

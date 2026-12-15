#!/usr/bin/env bash
# Contract test for the PROD notification runner (AUDIT LX-02): party-outbox
# is scheduled, and an unhealthy delivery state fails the run with an ALERT.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RUNNER="$ROOT/scripts/deploy/run-prod-notification-jobs.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cat > "$TMP/docker" <<'STUB'
#!/usr/bin/env bash
# docker exec <container> sh -lc '<script with endpoint>'
script="${*: -1}"
echo "$script" | grep -o '/api/cron/[a-z-]*' >> "$CALLS"
if echo "$script" | grep -q '/api/cron/party-outbox'; then
  [ "${PARTY_FAIL:-0}" = 1 ] && exit 22
  printf '{"ok":true,"processed":0,"deliveryHealth":{"exhaustedOutbox":0,"stalePendingOutbox":%s,"requiresAttention":%s}}' "${STALE:-0}" "${ATTENTION:-false}"
fi
exit 0
STUB
chmod +x "$TMP/docker"

run() { CALLS="$TMP/calls" PATH="$TMP:$PATH" MAMAGO_APP_CONTAINER=prod-app-test bash "$RUNNER" >"$TMP/out" 2>&1; }

: > "$TMP/calls"
run
grep -qx '/api/cron/party-outbox' "$TMP/calls" || { echo "FAIL: party-outbox not scheduled"; exit 1; }
grep -qx '/api/cron/standard-booking-expiry' "$TMP/calls" || { echo "FAIL: existing jobs dropped"; exit 1; }

: > "$TMP/calls"
if ATTENTION=true STALE=3 run; then echo "FAIL: unhealthy party delivery must fail the run"; exit 1; fi
grep -q 'ALERT party-outbox' "$TMP/out" || { echo "FAIL: no ALERT line"; cat "$TMP/out"; exit 1; }
grep -q '"stalePendingOutbox":3' "$TMP/out" || { echo "FAIL: ALERT must carry the counts"; exit 1; }
grep -qx '/api/cron/identity-retention-purge' "$TMP/calls" || { echo "FAIL: later jobs must still run"; exit 1; }

if PARTY_FAIL=1 run; then echo "FAIL: party-outbox HTTP failure must fail the run"; exit 1; fi
grep -q 'party-outbox failed' "$TMP/out" || { echo "FAIL: no failure line"; exit 1; }

# Pre-existing jobs: an HTTP failure must fail the run too (errexit is off inside `if !`).
cat > "$TMP/docker" <<'STUB'
#!/usr/bin/env bash
script="${*: -1}"
echo "$script" | grep -q '/api/cron/plan-event-reminders' && exit 22
exit 0
STUB
chmod +x "$TMP/docker"
if run; then echo "FAIL: a failing existing job must fail the run"; exit 1; fi
grep -q 'plan-event-reminders failed' "$TMP/out" || { echo "FAIL: no failure line for existing job"; exit 1; }

echo "run-prod-notification-jobs.test.sh: OK"

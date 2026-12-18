#!/usr/bin/env bash
set -euo pipefail

APP_CONTAINER="${MAMAGO_APP_CONTAINER:-}"

if [[ -z "$APP_CONTAINER" ]]; then
  APP_CONTAINER="$(docker ps --filter 'name=prod-app-' --format '{{.Names}}' | head -n 1)"
fi

if [[ -z "$APP_CONTAINER" ]]; then
  echo "[mamago-notifications] no running prod-app-* container found" >&2
  exit 1
fi

run_job() {
  local endpoint="$1"
  local label="$2"

  echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') start $label container=$APP_CONTAINER"

  docker exec "$APP_CONTAINER" sh -lc '
    set -eu
    if [ -z "${CRON_SECRET:-}" ]; then
      echo "CRON_SECRET is missing" >&2
      exit 2
    fi
    curl -fsS --max-time 240 -o /dev/null \
      -H "Authorization: Bearer $CRON_SECRET" \
      "http://127.0.0.1:3000'"$endpoint"'"
  ' || {
    # errexit is suspended inside `if ! run_job`, so propagate explicitly.
    local status=$?
    echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') error $label status=$status" >&2
    return "$status"
  }

  echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') finish $label"
}

# Like run_job, but keeps the JSON body (counts only, no personal data) so the
# runner can alert when party deliveries need manual reconciliation.
run_job_with_body() {
  local endpoint="$1"
  local label="$2"

  echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') start $label container=$APP_CONTAINER" >&2

  docker exec "$APP_CONTAINER" sh -lc '
    set -eu
    if [ -z "${CRON_SECRET:-}" ]; then
      echo "CRON_SECRET is missing" >&2
      exit 2
    fi
    curl -fsS --max-time 240 \
      -H "Authorization: Bearer $CRON_SECRET" \
      "http://127.0.0.1:3000'"$endpoint"'"
  ' || {
    local status=$?
    echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') error $label status=$status" >&2
    return "$status"
  }

  echo "[mamago-notifications] $(date -u +'%Y-%m-%dT%H:%M:%SZ') finish $label" >&2
}

overall_status=0
runner_minute="$(date -u +%M)"

if ! run_job "/api/cron/plan-event-reminders" "plan-event-reminders"; then
  echo "[mamago-notifications] plan-event-reminders failed" >&2
  overall_status=1
fi

if ! run_job "/api/cron/plan-tomorrow-digests" "plan-tomorrow-digests"; then
  echo "[mamago-notifications] plan-tomorrow-digests failed" >&2
  overall_status=1
fi

# Paid Boost monitoring: keep before non-time-critical maintenance.
if ! run_job "/api/cron/boost-fulfillment" "boost-fulfillment"; then
  echo "[mamago-notifications] boost-fulfillment failed" >&2
  overall_status=1
fi

# Daily Telegram-channel import digest for admins: the route sends once a day after 09:00 Minsk.
if ! run_job "/api/cron/import-channels-digest" "import-channels-digest"; then
  echo "[mamago-notifications] import-channels-digest failed" >&2
  overall_status=1
fi

# Business assistant only sends in its weekday Minsk window and when explicitly enabled.
if ! run_job "/api/cron/business-content-assistant" "business-content-assistant"; then
  echo "[mamago-notifications] business-content-assistant failed" >&2
  overall_status=1
fi

# Forward-to-plan inbox maintenance runs last so a slow recovery can never delay reminders/digests.
if ! run_job "/api/cron/inbox-recover" "inbox-recover"; then
  echo "[mamago-notifications] inbox-recover failed" >&2
  overall_status=1
fi

if ! run_job "/api/cron/inbox-purge" "inbox-purge"; then
  echo "[mamago-notifications] inbox-purge failed" >&2
  overall_status=1
fi

# Wishlists: archive lists 7 days after their event (no-op while WISHLIST_ENABLED is off).
if ! run_job "/api/cron/wishlist-archive" "wishlist-archive"; then
  echo "[mamago-notifications] wishlist-archive failed" >&2
  overall_status=1
fi

# STANDARD booking requests: unanswered past responseDueAt -> EXPIRED + client notification (idempotent, retried).
if ! run_job "/api/cron/standard-booking-expiry" "standard-booking-expiry"; then
  echo "[mamago-notifications] standard-booking-expiry failed" >&2
  overall_status=1
fi

# «Праздники» (AUDIT LX-02): expiry of requests/quotes, candidate waves, outbox
# delivery with retries (row-claimed, MAX_ATTEMPTS) and delivery health. The
# whole runner is serialized by flock in install-prod-notification-cron.sh.
if party_body="$(run_job_with_body "/api/cron/party-outbox" "party-outbox")"; then
  if printf '%s' "$party_body" | grep -q '"requiresAttention":true'; then
    echo "[mamago-notifications] ALERT party-outbox: deliveries require reconciliation $(printf '%s' "$party_body" | grep -o '"deliveryHealth":{[^}]*}')" >&2
    overall_status=1
  fi
else
  echo "[mamago-notifications] party-outbox failed" >&2
  overall_status=1
fi

# Identity retention (постановление № 850): drop sealed identification data one year after account deletion.
if ! run_job "/api/cron/identity-retention-purge" "identity-retention-purge"; then
  echo "[mamago-notifications] identity-retention-purge failed" >&2
  overall_status=1
fi

# Routine notification retention: once per hour, after time-critical jobs.
if [[ "$runner_minute" == "00" ]]; then
  if ! run_job "/api/cron/notifications-archive" "notifications-archive"; then
    echo "[mamago-notifications] notifications-archive failed" >&2
    overall_status=1
  fi
fi

exit "$overall_status"

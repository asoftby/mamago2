# «Праздники»: PROD scheduler for `party-outbox` (AUDIT LX-02)

`GET /api/cron/party-outbox` (CRON_SECRET Bearer) runs, in order:
expiry of requests and quotes → candidate waves → outbox dispatch → stale
delivery reconciliation → delivery health. It is now part of
`scripts/deploy/run-prod-notification-jobs.sh`, installed by
`install-prod-notification-cron.sh` as `*/5 * * * *` under
`flock -n /run/mamago-notification-jobs.lock` (no overlapping runs).

## Guarantees
- Each outbox row is claimed atomically with a lease (`processOne`), retried
  with backoff up to `MAX_ATTEMPTS`, deduplicated by `dedupeKey`; parallel or
  repeated runs cannot send twice. Expiry locks each item `FOR UPDATE`.
- An event that no longer matches the request (for example «Новая заявка» after the
  request expired or was cancelled) is closed without a notification. Business events
  are no longer withheld behind an environment flag.
- Lifecycle rules are unchanged; the runner only schedules the existing route.

## Monitoring
The route returns counts only. The runner fails the run (exit 1) and logs
`ALERT party-outbox: …` when `deliveryHealth.requiresAttention` is true:
- `exhaustedOutbox` — outbox rows that used all attempts in the last 24 h;
- `failedChannels` (last 24 h), `stalePendingChannels` — Telegram/e-mail deliveries to reconcile manually (never auto-resent);
- `stalePendingOutbox` — events not dispatched for 15 min (scheduler missing or failing).

Before this change any job failure inside the runner was swallowed
(`errexit` is suspended inside `if ! run_job`); failures now fail the run.

## Before enabling «Праздники» on PROD (owner, read-only checks)
```bash
ssh mamago-prod 'cat /etc/cron.d/mamago-notifications; grep -c party-outbox /usr/local/sbin/mamago-notification-jobs'
ssh mamago-prod 'tail -50 /var/log/mamago-notification-jobs.log'
```
Reinstall the runner after merge: `sudo bash scripts/deploy/install-prod-notification-cron.sh`
(separate owner approval). Required env: `CRON_SECRET`,
`PARTY_CONFIRMATION_ENABLED=true`, `TELEGRAM_BUSINESS_DELIVERY_ENABLED` as decided.
DEV frequency is not visible from the repository; compare with the DEV host crontab.

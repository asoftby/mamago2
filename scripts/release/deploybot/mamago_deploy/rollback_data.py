"""Allowlisted data steps that a release may require before its application is rolled back.

The SQL lives only here, in reviewed code. A release manifest can only name a step
by id together with the exact source SHA of the application the step prepares the
data for, so the bot never runs SQL taken from a manifest, a message or a host file.

Each step runs as ONE transaction (psql --single-transaction, ON_ERROR_STOP) after
the newer app and worker are stopped and before the older image is started. Any
error rolls the whole step back and blocks the application rollback.
"""
from __future__ import annotations

from .common import COMMIT

NOTIFICATION_TYPES_V1 = "notification-types-to-system-info-v1"

# NotificationType values added by prod-1354 (8ea8455a) that the prod-1124
# Prisma client (0a8828f82) cannot decode: reading such a row makes
# notification lists fail with "Value '<X>' not found in enum 'NotificationType'".
NEW_NOTIFICATION_TYPES = (
    "BOOKING_SUBMITTED",
    "DIRECT_CLIENT_WAITING",
    "DIRECT_COMPLAINT_OPENED",
    "DIRECT_COMPLAINT_RESOLVED",
    "PLACE_IMPROVEMENT_REQUESTED",
)
_TYPES = ", ".join(f"'{t}'" for t in NEW_NOTIFICATION_TYPES)

# Read-only, used by rollback preflight to show the owner what will change.
NOTIFICATION_COUNT_SQL = f'SELECT count(*) FROM "Notification" WHERE type::text IN ({_TYPES})'

# psql variables: op_id, from_build, to_build (quoted by psql as literals).
# Original types are kept in mamago_ops (outside the Prisma-managed public schema)
# for audit and for restoring them after a later re-upgrade.
NOTIFICATION_APPLY_SQL = f"""
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
CREATE SCHEMA IF NOT EXISTS mamago_ops;
CREATE TABLE IF NOT EXISTS mamago_ops.notification_type_rollback_audit (
  rollback_op_id   text        NOT NULL,
  notification_id  text        NOT NULL,
  original_type    text        NOT NULL,
  replacement_type text        NOT NULL,
  from_build       text,
  to_build         text,
  remapped_at      timestamptz NOT NULL DEFAULT now(),
  restored_at      timestamptz,
  PRIMARY KEY (rollback_op_id, notification_id)
);
-- Nothing else may add or change notifications while the step runs.
LOCK TABLE "Notification" IN SHARE ROW EXCLUSIVE MODE;
WITH saved AS (
  INSERT INTO mamago_ops.notification_type_rollback_audit
    (rollback_op_id, notification_id, original_type, replacement_type, from_build, to_build)
  SELECT :'op_id', id, type::text, 'SYSTEM_INFO', :'from_build', :'to_build'
  FROM "Notification" WHERE type::text IN ({_TYPES})
  RETURNING notification_id
)
UPDATE "Notification" n SET type = 'SYSTEM_INFO'
FROM saved WHERE n.id = saved.notification_id;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Notification" WHERE type::text IN ({_TYPES})) THEN
    RAISE EXCEPTION 'notification remap incomplete: rows with new types remain';
  END IF;
END $$;
SELECT 'REMAPPED ' || original_type || '=' || count(*)
FROM mamago_ops.notification_type_rollback_audit
WHERE rollback_op_id = :'op_id' GROUP BY original_type ORDER BY original_type;
SELECT 'REMAPPED_TOTAL=' || count(*)
FROM mamago_ops.notification_type_rollback_audit WHERE rollback_op_id = :'op_id';
"""

# Manual and optional: after the newer release runs again, restores the original
# types of one rollback operation (psql -v op_id=<id> --single-transaction -f -).
NOTIFICATION_RESTORE_SQL = """
WITH restored AS (
  UPDATE "Notification" n SET type = a.original_type::"NotificationType"
  FROM mamago_ops.notification_type_rollback_audit a
  WHERE a.rollback_op_id = :'op_id' AND a.restored_at IS NULL
    AND n.id = a.notification_id AND n.type = 'SYSTEM_INFO'
  RETURNING n.id
)
UPDATE mamago_ops.notification_type_rollback_audit a SET restored_at = now()
FROM restored WHERE a.rollback_op_id = :'op_id' AND a.notification_id = restored.id;
"""


# The prod-1356 Prisma client cannot decode BUSINESS_CONTENT_ASSISTANT.
# Keep the existing v1 step unchanged: it targets a different rollback.
ASSISTANT_V1 = "business-content-assistant-rollback-v1"
ASSISTANT_TARGET_SHA = "a5531a16c9e131b1d49f35ae2803a5f77bfb8ebd"
ASSISTANT_COUNT_SQL = """
SELECT (SELECT count(*) FROM "Notification" WHERE type::text = 'BUSINESS_CONTENT_ASSISTANT')
     + (SELECT count(*) FROM "UserNotificationPreference" WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT')
     + (SELECT count(*) FROM "NotificationPolicy" WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT')
"""

# Preserve full preferences/policies separately rather than remapping into
# existing unique (userId, notificationType) or policy keys.
ASSISTANT_APPLY_SQL = """
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
LOCK TABLE "Notification", "UserNotificationPreference", "NotificationPolicy" IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA IF NOT EXISTS mamago_ops;
CREATE TABLE IF NOT EXISTS mamago_ops.assistant_rollback_audit (
  rollback_op_id text NOT NULL,
  source_table text NOT NULL CHECK (source_table IN ('Notification', 'UserNotificationPreference', 'NotificationPolicy')),
  row_id text NOT NULL,
  original_row jsonb NOT NULL,
  from_build text NOT NULL,
  to_build text NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  restored_at timestamptz,
  PRIMARY KEY (rollback_op_id, source_table, row_id)
);
SELECT set_config('mamago.rollback_op_id', :'op_id', true);
DO $$
DECLARE pending_ops text;
BEGIN
  SELECT string_agg(DISTINCT rollback_op_id, ', ' ORDER BY rollback_op_id)
    INTO pending_ops FROM mamago_ops.assistant_rollback_audit
    WHERE restored_at IS NULL;
  IF pending_ops IS NOT NULL THEN
    RAISE EXCEPTION 'assistant rollback blocked: outstanding archive operation(s): %', pending_ops;
  END IF;
  IF EXISTS (SELECT 1 FROM mamago_ops.assistant_rollback_audit
             WHERE rollback_op_id = current_setting('mamago.rollback_op_id')) THEN
    RAISE EXCEPTION 'assistant rollback operation id already used';
  END IF;
END $$;
INSERT INTO mamago_ops.assistant_rollback_audit
  (rollback_op_id, source_table, row_id, original_row, from_build, to_build)
SELECT :'op_id', 'Notification', n.id, to_jsonb(n), :'from_build', :'to_build'
FROM "Notification" n WHERE type::text = 'BUSINESS_CONTENT_ASSISTANT';
UPDATE "Notification" SET type = 'SYSTEM_INFO' WHERE type::text = 'BUSINESS_CONTENT_ASSISTANT';
WITH moved AS (
  DELETE FROM "UserNotificationPreference"
  WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT' RETURNING *
)
INSERT INTO mamago_ops.assistant_rollback_audit
  (rollback_op_id, source_table, row_id, original_row, from_build, to_build)
SELECT :'op_id', 'UserNotificationPreference', id, to_jsonb(moved), :'from_build', :'to_build' FROM moved;
WITH moved AS (
  DELETE FROM "NotificationPolicy"
  WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT' RETURNING *
)
INSERT INTO mamago_ops.assistant_rollback_audit
  (rollback_op_id, source_table, row_id, original_row, from_build, to_build)
SELECT :'op_id', 'NotificationPolicy', id, to_jsonb(moved), :'from_build', :'to_build' FROM moved;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Notification" WHERE type::text = 'BUSINESS_CONTENT_ASSISTANT')
     OR EXISTS (SELECT 1 FROM "UserNotificationPreference" WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT')
     OR EXISTS (SELECT 1 FROM "NotificationPolicy" WHERE "notificationType"::text = 'BUSINESS_CONTENT_ASSISTANT') THEN
    RAISE EXCEPTION 'assistant rollback incomplete';
  END IF;
END $$;
SELECT 'REMAPPED ' || source_table || '=' || count(*)
FROM mamago_ops.assistant_rollback_audit WHERE rollback_op_id = :'op_id' GROUP BY source_table ORDER BY source_table;
SELECT 'REMAPPED_TOTAL=' || count(*) FROM mamago_ops.assistant_rollback_audit WHERE rollback_op_id = :'op_id';
"""

# Explicit, reviewed recovery after switching back to a compatible newer image.
# Do not resurrect deleted users or overwrite preferences/policies created since
# rollback. Leave conflicts archived and visible to the operator.
ASSISTANT_RESTORE_SQL = r"""
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
LOCK TABLE "Notification", "UserNotificationPreference", "NotificationPolicy" IN SHARE ROW EXCLUSIVE MODE;
SELECT to_regclass('mamago_ops.assistant_rollback_audit') IS NOT NULL AS assistant_audit_present \gset
\if :assistant_audit_present
SELECT set_config('mamago.rollback_op_id', :'op_id', true);
DO $$
DECLARE pending_ops text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM mamago_ops.assistant_rollback_audit
                 WHERE rollback_op_id = current_setting('mamago.rollback_op_id')) THEN
    SELECT string_agg(DISTINCT rollback_op_id, ', ' ORDER BY rollback_op_id)
      INTO pending_ops FROM mamago_ops.assistant_rollback_audit WHERE restored_at IS NULL;
    IF pending_ops IS NOT NULL THEN
      RAISE EXCEPTION 'wrong restore operation id; outstanding archive operation(s): %', pending_ops;
    END IF;
  END IF;
END $$;
WITH restored AS (
  UPDATE "Notification" n SET type = 'BUSINESS_CONTENT_ASSISTANT'
  FROM mamago_ops.assistant_rollback_audit a
  WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'Notification' AND a.restored_at IS NULL
    AND n.id = a.row_id AND n.type = 'SYSTEM_INFO'
  RETURNING n.id
)
UPDATE mamago_ops.assistant_rollback_audit a SET restored_at = now()
FROM restored r WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'Notification' AND a.row_id = r.id;
WITH restored AS (
  INSERT INTO "UserNotificationPreference"
  SELECT (jsonb_populate_record(NULL::"UserNotificationPreference", a.original_row)).*
  FROM mamago_ops.assistant_rollback_audit a
  JOIN "User" u ON u.id = a.original_row->>'userId'
  WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'UserNotificationPreference' AND a.restored_at IS NULL
  ON CONFLICT DO NOTHING RETURNING id
)
UPDATE mamago_ops.assistant_rollback_audit a SET restored_at = now()
FROM restored r WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'UserNotificationPreference' AND a.row_id = r.id;
WITH restored AS (
  INSERT INTO "NotificationPolicy"
  SELECT (jsonb_populate_record(NULL::"NotificationPolicy", a.original_row)).*
  FROM mamago_ops.assistant_rollback_audit a
  WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'NotificationPolicy' AND a.restored_at IS NULL
  ON CONFLICT DO NOTHING RETURNING id
)
UPDATE mamago_ops.assistant_rollback_audit a SET restored_at = now()
FROM restored r WHERE a.rollback_op_id = :'op_id' AND a.source_table = 'NotificationPolicy' AND a.row_id = r.id;
SELECT 'UNRESTORED ' || source_table || '=' || count(*)
FROM mamago_ops.assistant_rollback_audit WHERE rollback_op_id = :'op_id' AND restored_at IS NULL GROUP BY source_table;
SELECT 'UNRESTORED_TOTAL=' || count(*) FROM mamago_ops.assistant_rollback_audit
WHERE rollback_op_id = :'op_id' AND restored_at IS NULL;
\else
SELECT 'UNRESTORED_TOTAL=0';
\endif
"""

STEPS = {
    ASSISTANT_V1: {
        "count_sql": ASSISTANT_COUNT_SQL,
        "apply_sql": ASSISTANT_APPLY_SQL,
        "restore_sql": ASSISTANT_RESTORE_SQL,
        "label": "Помощник mamaGo: уведомления → SYSTEM_INFO, настройки и политики в mamago_ops",
    },
    NOTIFICATION_TYPES_V1: {
        "count_sql": NOTIFICATION_COUNT_SQL,
        "apply_sql": NOTIFICATION_APPLY_SQL,
        "label": "уведомления новых типов → SYSTEM_INFO (исходные типы в mamago_ops)",
    },
}


def valid_steps(value) -> bool:
    """Manifest validator: [{"id": <known step>, "to_source_sha": <40-hex>}], no duplicates."""
    if not isinstance(value, list) or not value:
        return False
    seen = set()
    for item in value:
        if (not isinstance(item, dict) or set(item) != {"id", "to_source_sha"}
                or item["id"] not in STEPS or not isinstance(item["to_source_sha"], str)
                or not COMMIT.fullmatch(item["to_source_sha"]) or item["id"] in seen):
            return False
        if item["id"] == ASSISTANT_V1 and item["to_source_sha"] != ASSISTANT_TARGET_SHA:
            return False
        seen.add(item["id"])
    return True

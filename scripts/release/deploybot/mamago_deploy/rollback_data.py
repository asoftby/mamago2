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

STEPS = {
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
        seen.add(item["id"])
    return True

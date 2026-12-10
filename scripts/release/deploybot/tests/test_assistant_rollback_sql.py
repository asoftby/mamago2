"""Real PostgreSQL rehearsal; only a disposable isolated container is used."""
import os
import subprocess
import sys
import time
import unittest
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mamago_deploy.rollback_data import (
    ASSISTANT_APPLY_SQL, ASSISTANT_COUNT_SQL, ASSISTANT_RESTORE_SQL,
    ASSISTANT_TARGET_SHA, ASSISTANT_V1, valid_steps,
)


class AssistantValidation(unittest.TestCase):
    def test_exact_target(self):
        self.assertTrue(valid_steps([{"id": ASSISTANT_V1, "to_source_sha": ASSISTANT_TARGET_SHA}]))
        self.assertFalse(valid_steps([{"id": ASSISTANT_V1, "to_source_sha": "0" * 40}]))


@unittest.skipUnless(os.environ.get("TEST_ASSISTANT_POSTGRES") == "1", "opt-in disposable PostgreSQL")
class AssistantPostgres(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.name = "mamago-assistant-rollback-test-" + uuid.uuid4().hex[:12]
        subprocess.run(["docker", "run", "-d", "--network", "none", "--name", cls.name,
                        "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:16-alpine"], check=True, stdout=subprocess.DEVNULL)
        cls.addClassCleanup(subprocess.run, ["docker", "rm", "-f", "-v", cls.name], check=True, stdout=subprocess.DEVNULL)
        for _ in range(60):
            if subprocess.run(["docker", "exec", cls.name, "pg_isready", "-U", "postgres"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                return
            time.sleep(1)
        raise RuntimeError("test database did not start")

    def sql(self, sql, op="test-1", check=True):
        return subprocess.run(["docker", "exec", "-i", self.name, "psql", "-X", "-qAt",
                               "-U", "postgres", "-v", "ON_ERROR_STOP=1",
                               "-v", "op_id=" + op, "-v", "from_build=dev-1413",
                               "-v", "to_build=dev-1356", "--single-transaction", "-f", "-"],
                              input=sql, text=True, capture_output=True, check=check)

    def setUp(self):
        self.sql("""
DROP SCHEMA IF EXISTS mamago_ops CASCADE;
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
CREATE TYPE "NotificationType" AS ENUM ('SYSTEM_INFO', 'BUSINESS_CONTENT_ASSISTANT');
CREATE TABLE "User" (id text PRIMARY KEY);
INSERT INTO "User" VALUES ('u'), ('deleted');
CREATE TABLE "Notification" (id text PRIMARY KEY, type "NotificationType", body text);
CREATE TABLE "UserNotificationPreference" (id text PRIMARY KEY, "userId" text REFERENCES "User"(id) ON DELETE CASCADE,
  "notificationType" "NotificationType", enabled bool, UNIQUE ("userId", "notificationType"));
CREATE TABLE "NotificationPolicy" (id text PRIMARY KEY, key text UNIQUE, "notificationType" "NotificationType", enabled bool);
INSERT INTO "Notification" VALUES ('n', 'BUSINESS_CONTENT_ASSISTANT', 'history'), ('old', 'SYSTEM_INFO', 'old');
INSERT INTO "UserNotificationPreference" VALUES ('p', 'u', 'BUSINESS_CONTENT_ASSISTANT', false),
  ('existing', 'u', 'SYSTEM_INFO', true), ('p2', 'deleted', 'BUSINESS_CONTENT_ASSISTANT', false);
INSERT INTO "NotificationPolicy" VALUES ('pol', 'assistant', 'BUSINESS_CONTENT_ASSISTANT', false),
  ('oldpol', 'old', 'SYSTEM_INFO', true);
""")

    def scalar(self, sql):
        return self.sql(sql).stdout.strip()

    def test_roundtrip_and_conflicts(self):
        self.assertEqual(self.scalar(ASSISTANT_COUNT_SQL), "4")
        self.assertIn("REMAPPED_TOTAL=4", self.sql(ASSISTANT_APPLY_SQL).stdout)
        self.assertEqual(self.scalar(ASSISTANT_COUNT_SQL), "0")
        self.assertEqual(self.scalar("""SELECT body FROM "Notification" WHERE id='n'"""), "history")
        self.assertEqual(self.scalar("""SELECT enabled FROM "UserNotificationPreference" WHERE id='existing'"""), "t")
        self.sql("""DELETE FROM "User" WHERE id='deleted';
INSERT INTO "NotificationPolicy" VALUES ('newpol','assistant','BUSINESS_CONTENT_ASSISTANT',true);""")
        out = self.sql(ASSISTANT_RESTORE_SQL).stdout
        self.assertIn("UNRESTORED UserNotificationPreference=1", out)
        self.assertIn("UNRESTORED NotificationPolicy=1", out)
        self.assertEqual(self.scalar("""SELECT enabled FROM "UserNotificationPreference" WHERE id='p'"""), "f")
        self.assertEqual(self.scalar("""SELECT enabled FROM "NotificationPolicy" WHERE id='newpol'"""), "t")
        self.assertEqual(self.scalar("""SELECT type FROM "Notification" WHERE id='n'"""), "BUSINESS_CONTENT_ASSISTANT")
        self.assertEqual(self.scalar("""SELECT count(*) FROM mamago_ops.assistant_rollback_audit WHERE restored_at IS NULL"""), "2")
        self.sql(ASSISTANT_RESTORE_SQL)  # safe retry

    def test_transaction_aborts_without_partial_changes(self):
        self.sql("""ALTER TABLE "NotificationPolicy" ADD CONSTRAINT block_delete UNIQUE (id);
CREATE TABLE dependent (id text REFERENCES "NotificationPolicy"(id));
INSERT INTO dependent VALUES ('pol');""")
        failure = self.sql(ASSISTANT_APPLY_SQL, check=False)
        self.assertNotEqual(failure.returncode, 0)
        self.assertIn("foreign key constraint", failure.stderr)
        self.assertEqual(self.scalar(ASSISTANT_COUNT_SQL), "4")
        self.assertEqual(self.scalar("SELECT to_regclass('mamago_ops.assistant_rollback_audit') IS NULL"), "t")


if __name__ == "__main__":
    unittest.main()

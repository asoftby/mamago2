"""Scheduled recovery proof: synthetic data only, no real DB or host access."""
import datetime as dt
import hashlib
import gzip
import tarfile
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
import tempfile

from hostfixture import Host, MIGRATIONS, RELEASE, OLD_SHA
from mamago_deploy.backup_policy import NAMESPACE, check_scheduled_backup
from mamago_deploy.config import load_release
from mamago_deploy.common import Refused
from mamago_deploy.executor import Report


class ScheduledBackupTests(TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.host = Host(self.root)
        self.host.environments["prod"]["scheduled_backup_max_age_hours"] = 24
        self.host.environments["prod"]["backup_max_age_hours"] = 6
        self.host.write_config()
        self.release = {
            **RELEASE, "id": "prod-7", "environments": ["prod"], "mode": "standard",
            "image_tag": "prod-7", "backup_policy": "scheduled", "rollback_base_sha": OLD_SHA,
            "expected_pending": [], "seed": False, "rollback_compatible": True,
            "require_attestation": True, "forbidden_true_env": [], "required_nonempty_env": [],
        }
        self.host.write_release(self.release)
        self.host.state["applied"] = sorted(MIGRATIONS)
        self.snapshot = hashlib.sha256(
            ("\n".join(sorted(MIGRATIONS)) + "\nfailed=0").encode()
        ).hexdigest()
        self.target = {
            **self.release, "migration_snapshot": self.snapshot,
            "migration_stats": {"pending": [], "broken": 0, "total": len(MIGRATIONS), "applied": len(MIGRATIONS)},
        }
        self.health = {"status": "ok", "gitSha": OLD_SHA}
        self.env = SimpleNamespace(
            name="prod", cfg=self.host.environments["prod"],
            host=SimpleNamespace(host_id=self.host.host_id),
            inspect=lambda *_: self.host.state["containers"]["prod-db-1"]["Id"],
        )
        self.directory = self.root / "prod-attestation"
        self.directory.mkdir(exist_ok=True)
        self.path = self.directory / "scheduled-backup.manifest"
        self.sig = self.directory / "scheduled-backup.manifest.sig"

    def sign(self, *, namespace=NAMESPACE, extra="", **overrides):
        fields = {
            "scope": "scheduled-v1", "db_sha256": "1" * 64, "db_bytes": "10",
            "media_sha256": "2" * 64, "media_bytes": "20",
            "created_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "restore_check": "PASS", "environment": "prod", "host_id": self.host.host_id,
            "db_container_id": self.env.inspect(), "migration_snapshot": self.snapshot,
            **overrides,
        }
        self.path.write_text("".join(f"{key}={value}\n" for key, value in fields.items()) + extra)
        self.path.chmod(0o600)
        self.sig.unlink(missing_ok=True)
        subprocess.run(["ssh-keygen", "-Y", "sign", "-f", str(self.host.signer), "-n", namespace, str(self.path)],
                       capture_output=True, check=True)
        self.sig.chmod(0o600)

    def verify(self, **overrides):
        target = {**self.target, **overrides}
        report = Report()
        check_scheduled_backup(self.env, report, target, self.health)
        return report, target

    def assert_rejected(self, **overrides):
        report, target = self.verify(**overrides)
        self.assertGreater(report.failures, 0, report.lines)
        self.assertNotIn("scheduled_backup_proof", target)

    def test_signing_helper_round_trip_with_synthetic_archives(self):
        folder = self.root / "synthetic-archives"
        folder.mkdir()
        db = folder / "test.sql.gz"
        with gzip.open(db, "wb") as stream:
            stream.write(b"-- PostgreSQL database dump complete\n")
        media = folder / "media.tar.gz"
        file = folder / "synthetic.txt"
        file.write_text("test data only")
        with tarfile.open(media, "w:gz") as archive:
            archive.add(file, arcname="synthetic.txt")
        migrations = folder / "restored.migrations"
        migrations.write_text("\n".join(sorted(MIGRATIONS)) + "\n")
        script = Path(__file__).resolve().parents[1] / "make-scheduled-backup-attestation.sh"
        args = ["bash", str(script), str(db), str(media), str(migrations), str(self.host.signer),
                self.env.inspect(), self.host.host_id, "--restore-check-passed"]
        done = subprocess.run(args, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        (folder / self.path.name).rename(self.path)
        (folder / self.sig.name).rename(self.sig)
        report, target = self.verify()
        self.assertEqual(report.failures, 0, report.lines)
        self.assertIn("scheduled_backup_proof", target)

    def test_signed_recovery_point_can_be_reused_across_release_digests(self):
        self.sign()
        report, first = self.verify()
        self.assertEqual(report.failures, 0, report.lines)
        report, second = self.verify(image_digest="sha256:" + "8" * 64)
        self.assertEqual(report.failures, 0, report.lines)
        self.assertEqual(first["scheduled_backup_proof"], second["scheduled_backup_proof"])

    def test_missing_and_old_style_attestation_do_not_authorize_scheduled_policy(self):
        self.assert_rejected()
        self.host.attest("prod", release=self.release)
        self.assert_rejected()

    def test_invalid_identity_age_restore_and_schema_rejected(self):
        old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=25)).strftime("%Y-%m-%dT%H:%M:%SZ")
        future = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        for field in [
            {"created_utc": old}, {"created_utc": future}, {"restore_check": "FAIL"},
            {"environment": "dev"}, {"host_id": "other"}, {"db_container_id": "9" * 64},
            {"migration_snapshot": "7" * 64}, {"db_sha256": "not-a-hash"}, {"media_bytes": "0"},
            {"scope": "release"},
        ]:
            with self.subTest(field=field):
                self.sign(**field)
                self.assert_rejected()

    def test_signature_tamper_wrong_namespace_duplicate_fields_and_permissions(self):
        self.sign()
        self.path.write_text(self.path.read_text().replace("db_bytes=10", "db_bytes=11"))
        self.assert_rejected()
        self.sign(namespace="mamago-uat-backup")
        self.assert_rejected()
        self.sign(extra="scope=scheduled-v1\n")
        self.assert_rejected()
        self.sign()
        self.path.chmod(0o666)
        self.assert_rejected()

    def test_risky_or_unknown_release_never_uses_scheduled_proof(self):
        self.sign()
        for overrides in [
            {"seed": True}, {"expected_pending": ["20261204000000_example"]},
            {"migration_stats": {"pending": ["x"], "broken": 0, "total": 2, "applied": 1}},
            {"migration_stats": {"pending": [], "broken": 1, "total": 2, "applied": 2}},
            {"migration_stats": {"pending": [], "broken": 0, "total": 2, "applied": 1}},
            {"migration_stats": None}, {"rollback_compatible": False},
            {"rollback_data_steps": [{"id": "anything"}]}, {"rollback_base_sha": "8" * 40},
            {"require_attestation": False}, {"mode": "uat"}, {"migration_snapshot": None},
        ]:
            with self.subTest(overrides=overrides):
                self.assert_rejected(**overrides)
        for field, value in [("local_dump", False), ("require_attestation", False),
                             ("scheduled_backup_max_age_hours", None)]:
            old = self.env.cfg[field]
            self.env.cfg[field] = value
            self.assert_rejected()
            self.env.cfg[field] = old

    def test_manifest_validation_rejects_risk_flags(self):
        for overrides in [{"seed": True}, {"expected_pending": ["20261204000000_example"]},
                          {"rollback_base_sha": None}, {"require_attestation": False},
                          {"environments": ["dev", "prod"]}]:
            with self.subTest(overrides=overrides):
                self.host.write_release({**self.release, **overrides})
                with self.assertRaises(Refused):
                    load_release(self.host.releases, self.release["id"])

    def test_preflight_binds_verified_proof_and_rejects_pending_migrations(self):
        self.sign()
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertEqual(code, 0, result)
        self.assertIn("verified scheduled off-host backup", result["facts"]["backup"])
        fingerprint = result["fingerprint"]
        self.sign(db_bytes="11")
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertEqual(code, 0, result)
        self.assertNotEqual(fingerprint, result["fingerprint"])
        self.host.state["applied"] = sorted(MIGRATIONS)[:-1]
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0, result)
        self.assertFalse(result.get("fingerprint"))
        self.assertEqual(self.host.mutations(), [])

    def test_deploy_requires_local_dump_and_preserves_dev(self):
        self.sign()
        result = self.host.deploy("rel:prod-7", environment="prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        dumps = list((self.host.state_dir / "prod" / "backups").glob("*.sql.gz"))
        self.assertEqual(len(dumps), 1)
        self.assertEqual(self.host.image("dev-app-1"), self.host.state["rollback_id"])
        self.assertEqual(self.host.image("prod-app-1"), RELEASE["image_digest"])
        self.assertFalse(any("migrate" in c and "run" in c for c in self.host.mutations()))

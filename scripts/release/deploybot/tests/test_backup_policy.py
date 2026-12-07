"""Scheduled recovery proof: synthetic data only, no real DB or host access."""
import datetime as dt
import hashlib
import gzip
import json
import os
import sys
import tarfile
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
import tempfile

from hostfixture import Host, MIGRATIONS, RELEASE, OLD_SHA
from mamago_deploy.backup_policy import NAMESPACE, check_scheduled_backup
from mamago_deploy.config import HostConfig, load_release
from mamago_deploy.common import Refused
from mamago_deploy.executor import Report
from mamago_deploy import executor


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
        self.host.state["containers"]["prod-worker-1"]["Id"] = "1b".ljust(64, "0")
        self.host.state["compose"]["worker"]["command"] = ["node", "dist/worker/index.js"]
        for service in ("app", "worker"):
            self.host.state["compose"][service]["environment"]["DATABASE_URL"] = "postgresql://prod:synthetic_only@db:5432/prod"
        self.logical_db = hashlib.sha256(json.dumps(["prod", "16384", "123456789"], separators=(",", ":")).encode()).hexdigest()
        self.snapshot = hashlib.sha256(
            ("\n".join(sorted(MIGRATIONS)) + "\nfailed=0").encode()
        ).hexdigest()
        self.target = {
            **self.release, "migration_snapshot": self.snapshot, "logical_db": self.logical_db,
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
            "db_container_id": self.env.inspect(), "migration_snapshot": self.snapshot, "logical_db": self.logical_db,
            "media_reference_snapshot": "3" * 64, "media_reference_count": "1",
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

    def synthetic_capture(self):
        folder = self.root / "synthetic-archives"
        folder.mkdir()
        source_db = folder / "source.sql.gz"
        with gzip.open(source_db, "wb") as stream:
            stream.write(b"-- PostgreSQL database dump complete\n")
        source_media = folder / "source.tar.gz"
        file = folder / "synthetic.txt"
        file.write_text("test data only")
        with tarfile.open(source_media, "w:gz") as archive:
            archive.add(file, arcname="uploads/synthetic.txt")
        db, media = folder / "test.sql.gz", folder / "media.tar.gz"
        wrapper = Path(__file__).resolve().parents[1] / "capture-recovery-artifact.py"
        for kind, source, destination in (("db", source_db, db), ("media", source_media, media)):
            header = json.dumps({"kind": kind, "environment": "prod", "host_id": self.host.host_id,
                                 "db_container_id": self.env.inspect(), "logical_db": self.logical_db}) + "\n"
            done = subprocess.run([sys.executable, str(wrapper), kind, str(destination),
                                   sys.executable, "-c", "import pathlib,sys; sys.stdout.buffer.write(sys.argv[2].encode()+pathlib.Path(sys.argv[1]).read_bytes())",
                                   str(source), header], capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr)
        migrations = folder / "restored.migrations"
        migrations.write_text("\n".join(sorted(MIGRATIONS)) + "\n")
        script = Path(__file__).resolve().parents[1] / "make-scheduled-backup-attestation.sh"
        references = folder / "restored-media-references.json"
        references.write_text(json.dumps(["/api/media/file/synthetic.txt"]))
        args = ["bash", str(script), str(db), str(media), str(migrations), str(references), str(self.host.signer),
                self.env.inspect(), self.host.host_id, "--restore-check-passed"]
        return folder, db, media, args

    def test_signing_helper_round_trip_with_synthetic_archives(self):
        folder, db, media, args = self.synthetic_capture()
        # Copying archives can alter mtime. The signed age uses capture receipts.
        os.utime(db, (1000000000, 1000000000))
        done = subprocess.run(args, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        (folder / self.path.name).rename(self.path)
        (folder / self.sig.name).rename(self.sig)
        report, target = self.verify()
        self.assertEqual(report.failures, 0, report.lines)
        self.assertIn("scheduled_backup_proof", target)

    def test_signing_helper_rejects_stale_capture_and_hash_mismatch(self):
        folder, db, media, args = self.synthetic_capture()
        receipt = Path(str(db) + ".capture.json")
        original = json.loads(receipt.read_text())
        old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=25)).strftime("%Y-%m-%dT%H:%M:%SZ")
        receipt.write_text(json.dumps({**original, "capture_started_utc": old}))
        os.utime(db, None)
        done = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("capture started outside", done.stderr)
        receipt.write_text(json.dumps({**original, "sha256": "0" * 64}))
        done = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("receipt does not match", done.stderr)
        receipt.unlink()
        self.assertNotEqual(subprocess.run(args, capture_output=True).returncode, 0)

    def test_signing_rejects_relabelled_database_or_mixed_source_archives(self):
        folder, db, media, args = self.synthetic_capture()
        wrong_db = list(args)
        wrong_db[7] = "9" * 64
        result = subprocess.run(wrong_db, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("source identity differs", result.stderr)
        receipt = Path(str(media) + ".capture.json")
        data = json.loads(receipt.read_text())
        receipt.write_text(json.dumps({**data, "host_id": "different-host"}))
        result = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("source identity differs", result.stderr)
        self.assertFalse((folder / "scheduled-backup.manifest").exists())

    def test_signing_rejects_captures_from_different_logical_databases(self):
        folder, db, media, args = self.synthetic_capture()
        receipt = Path(str(media) + ".capture.json")
        data = json.loads(receipt.read_text())
        receipt.write_text(json.dumps({**data, "logical_db": "9" * 64}))
        result = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("logical database identities differ", result.stderr)
        self.assertFalse((folder / "scheduled-backup.manifest").exists())

    def test_signing_rejects_missing_db_referenced_media(self):
        folder, db, media, args = self.synthetic_capture()
        references = folder / "restored-media-references.json"
        references.write_text(json.dumps(["/api/media/file/synthetic.txt", "/api/media/file/missing.jpg"]))
        result = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("1 missing canonical media files", result.stderr)
        self.assertFalse((folder / "scheduled-backup.manifest").exists())

    def test_signer_refuses_noncanonical_reference_inventory(self):
        folder, db, media, args = self.synthetic_capture()
        references = folder / "restored-media-references.json"
        references.write_text(json.dumps(["https://example.test/?ref=/api/media/file/synthetic.txt"]))
        result = subprocess.run(args, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("invalid canonical media reference", result.stderr)
        self.assertFalse((folder / "scheduled-backup.manifest").exists())

    def test_scheduled_rejects_changed_media_layout(self):
        self.sign()
        for case in ("live_root", "live_volume", "candidate_volume", "candidate_root",
                     "live_read_only", "live_subpath", "live_mount_source", "candidate_read_only", "candidate_subpath"):
            with self.subTest(case=case):
                self.host.state.pop("wrong_live_media_root", None)
                self.host.state.pop("live_media_mounts", None)
                self.host.state.pop("live_host_mounts", None)
                self.host.state.pop("candidate_media_mounts", None)
                self.host.state["compose"]["app"]["environment"].pop("MEDIA_STORAGE_ROOT", None)
                if case == "live_root":
                    self.host.state["wrong_live_media_root"] = True
                elif case == "live_volume":
                    self.host.state["live_media_mounts"] = [{"Type": "volume", "Name": "other", "Destination": "/app/storage"}]
                elif case == "candidate_volume":
                    self.host.state["candidate_media_mounts"] = []
                elif case == "candidate_root":
                    self.host.state["compose"]["app"]["environment"]["MEDIA_STORAGE_ROOT"] = "/app/other"
                elif case in ("live_read_only", "live_mount_source"):
                    mount = {"Type": "volume", "Name": "prod_mamago2_storage", "Destination": "/app/storage",
                             "RW": case != "live_read_only", "Source": "/var/lib/docker/volumes/prod_mamago2_storage/_data"}
                    if case == "live_mount_source":
                        mount["Source"] += "/subdir"
                    self.host.state["live_media_mounts"] = [mount]
                elif case == "live_subpath":
                    self.host.state["live_host_mounts"] = [{"Type": "volume", "Target": "/app/storage", "VolumeOptions": {"Subpath": "subdir"}}]
                else:
                    mount = {"type": "volume", "source": "mamago2_storage", "target": "/app/storage"}
                    if case == "candidate_read_only":
                        mount["read_only"] = True
                    else:
                        mount["volume"] = {"subpath": "subdir"}
                    self.host.state["candidate_media_mounts"] = [mount]
                code, result = self.host.run("preflight", "prod", "rel:prod-7")
                self.assertNotEqual(code, 0)
                self.assertIn("media storage differs", "\n".join(result["report"]))
                self.assertFalse(result.get("fingerprint"))
                self.assertEqual(self.host.mutations(), [])

    def test_logical_database_and_routing_drift_block_scheduled_policy(self):
        for case in ("live_app", "live_worker", "candidate", "wrong_dns", "other_db_oid", "candidate_extra_hosts", "candidate_schema"):
            with self.subTest(case=case):
                self.sign()
                state = self.host.state
                for service in ("app", "worker"):
                    state["compose"][service]["environment"]["DATABASE_URL"] = "postgresql://prod:synthetic_only@db:5432/prod"
                    state["compose"][service].pop("extra_hosts", None)
                for key in ("logical_db_identity", "live_database_urls", "wrong_db_dns"):
                    state.pop(key, None)
                if case in ("live_app", "live_worker"):
                    container = state["containers"]["prod-" + case.split("_")[1] + "-1"]
                    state["live_database_urls"] = {container["Id"]: "postgresql://prod:synthetic_only@db:5432/other"}
                elif case == "candidate":
                    state["compose"]["app"]["environment"]["DATABASE_URL"] = "postgresql://prod:synthetic_only@db:5432/other"
                elif case == "wrong_dns":
                    state["wrong_db_dns"] = True
                elif case == "other_db_oid":
                    state["logical_db_identity"] = ["prod", "99999", "123456789"]
                elif case == "candidate_extra_hosts":
                    state["compose"]["app"]["extra_hosts"] = {"db": "172.20.0.99"}
                else:
                    state["compose"]["worker"]["environment"]["DATABASE_URL"] += "?schema=other"
                code, result = self.host.run("preflight", "prod", "rel:prod-7")
                self.assertNotEqual(code, 0)
                self.assertFalse(result.get("fingerprint"))
                self.assertEqual(self.host.mutations(), [])
                self.assertNotIn("synthetic_only", "\n".join(result["report"]))

    def test_tmpfs_and_other_mount_sources_cannot_cover_media(self):
        for key, value in (("tmpfs", ["/app/storage/uploads:rw"]), ("tmpfs", "/app/storage"),
                           ("configs", [{"source": "other", "target": "/app/storage/uploads/file"}]),
                           ("secrets", [{"source": "other", "target": "/app/storage/uploads/file"}]),
                           ("volumes_from", ["other:rw"])):
            with self.subTest(key=key, value=value):
                self.sign()
                self.host.state["compose"]["app"][key] = value
                code, result = self.host.run("preflight", "prod", "rel:prod-7")
                self.assertNotEqual(code, 0)
                self.assertIn("media storage differs", "\n".join(result["report"]))
                self.host.state["compose"]["app"].pop(key)
                self.assertEqual(self.host.mutations(), [])
        self.host.state["live_tmpfs"] = {"/app/storage/uploads": "rw"}
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0)
        self.assertIn("media storage differs", "\n".join(result["report"]))

    def test_rollback_image_seed_default_blocks_and_later_drift_rechecked(self):
        self.sign()
        self.host.state["rollback_image_defaults"] = {"MAMAGO_RUN_SYSTEM_SEED_ON_START": "true"}
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0)
        self.assertIn("rollback startup system seed not proven disabled", "\n".join(result["report"]))
        for service in ("app", "worker"):
            self.host.state["compose"][service]["environment"]["MAMAGO_RUN_SYSTEM_SEED_ON_START"] = "false"
        result = self.host.deploy("rel:prod-7", "prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        for service in ("app", "worker"):
            self.host.state["compose"][service]["environment"].pop("MAMAGO_RUN_SYSTEM_SEED_ON_START")
        code, result = self.host.run("rollback-preflight", "prod")
        self.assertNotEqual(code, 0)
        self.assertIn("scheduled rollback database or startup seed not proven safe", "\n".join(result["report"]))

    def test_candidate_resolver_mounts_block_both_services(self):
        for service in ("app", "worker"):
            for kind, setting in (("configs", [{"source": "hosts", "target": "/etc/hosts"}]),
                                  ("tmpfs", ["/etc/resolv.conf"]),
                                  ("secrets", [{"source": "hosts", "target": "/etc/hosts"}])):
                with self.subTest(service=service, kind=kind):
                    self.sign()
                    self.host.state["compose"][service][kind] = setting
                    code, result = self.host.run("preflight", "prod", "rel:prod-7")
                    self.assertNotEqual(code, 0)
                    self.assertIn("logical database identity", "\n".join(result["report"]))
                    self.host.state["compose"][service].pop(kind)
                    self.assertEqual(self.host.mutations(), [])

    def test_scheduled_rollback_media_drift_blocks_and_healthy_rollback_succeeds(self):
        self.sign()
        result = self.host.deploy("rel:prod-7", "prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        for case in ("tmpfs", "root", "wrong_volume"):
            with self.subTest(case=case):
                service = self.host.state["compose"]["app"]
                if case == "tmpfs":
                    service["tmpfs"] = ["/app/storage/uploads"]
                elif case == "root":
                    service["environment"]["MEDIA_STORAGE_ROOT"] = "/app/elsewhere"
                else:
                    self.host.state["candidate_media_mounts"] = []
                code, result = self.host.run("rollback-preflight", "prod")
                self.assertNotEqual(code, 0)
                self.assertIn("rollback media storage differs", "\n".join(result["report"]))
                self.host.state["compose"]["app"].pop("tmpfs", None)
                self.host.state["compose"]["app"]["environment"].pop("MEDIA_STORAGE_ROOT", None)
                self.host.state.pop("candidate_media_mounts", None)
        confirmed = self.host.fingerprint("rollback-preflight", "prod")
        self.host.state["compose"]["app"]["environment"]["UNRELATED_SETTING"] = "changed"
        result = self.host.rollback("prod", confirm=confirmed)
        self.assertNotEqual(result["state"], "succeeded", result)
        self.assertEqual(self.host.image("prod-app-1"), RELEASE["image_digest"])
        result = self.host.rollback("prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        self.assertIn("running fleet database and media storage verified", "\n".join(result["report"]))
        self.assertEqual(self.host.image("prod-app-1"), self.host.state["rollback_id"])

    def test_effective_config_changed_during_dump_blocks_switch(self):
        self.sign()
        confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        original_dump = executor.local_dump
        def changed_dump(*args):
            result = original_dump(*args)
            self.host.reload()
            self.host.state["compose"]["app"]["environment"]["UNRELATED_SETTING"] = "changed"
            self.host.save()
            return result
        env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
        report = Report()
        with patch.dict(os.environ, self.host.env_vars()), patch.object(executor, "local_dump", changed_dump):
            executor.run_deploy(env, "rel:prod-7", confirmed, "e" * 32, report)
        self.host.reload()
        self.assertGreater(report.failures, 0, report.lines)
        self.assertEqual(self.host.mutations(), [])

    def test_reviewed_startup_contract_and_hostname(self):
        for service, key, value in (
            ("app", "command", ["sh", "-c", "pnpm db:seed:system && node server.js"]),
            ("worker", "command", ["pnpm", "db:seed:system"]),
            ("app", "entrypoint", ["sh", "-c", "node server.js"]),
            ("worker", "hostname", "DB"),
            ("app", "hostname", "db.example.test"),
            ("app", "working_dir", "/other"),
        ):
            with self.subTest(service=service, key=key):
                self.sign()
                settings = self.host.state["compose"][service]
                before = settings.get(key)
                settings[key] = value
                if key == "working_dir":
                    settings["environment"]["MEDIA_STORAGE_ROOT"] = "/app/storage"
                code, result = self.host.run("preflight", "prod", "rel:prod-7")
                self.assertNotEqual(code, 0)
                self.assertFalse(result.get("fingerprint"))
                self.assertEqual(self.host.mutations(), [])
                settings = self.host.state["compose"][service]
                if before is None:
                    settings.pop(key, None)
                else:
                    settings[key] = before
                settings["environment"].pop("MEDIA_STORAGE_ROOT", None)
        self.sign()
        for key in ("image_startup", "rollback_startup"):
            self.host.state[key] = {"Cmd": ["pnpm", "db:seed:system"]}
            code, result = self.host.run("preflight", "prod", "rel:prod-7")
            self.assertNotEqual(code, 0)
            self.assertIn("startup command or layout not supported", "\n".join(result["report"]))
            self.host.state.pop(key)
        self.assertEqual(self.host.mutations(), [])

    def test_rollback_rejects_startup_override(self):
        self.sign()
        result = self.host.deploy("rel:prod-7", "prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        self.host.state["compose"]["worker"]["command"] = ["pnpm", "db:seed:system"]
        code, result = self.host.run("rollback-preflight", "prod")
        self.assertNotEqual(code, 0)
        self.assertIn("rollback startup command or layout not supported", "\n".join(result["report"]))

    def test_scheduled_migration_queries_use_public_schema(self):
        self.sign()
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertEqual(code, 0, result["report"])
        queries = [c[-1] for c in self.host.calls() if c[0] == "exec" and '"_prisma_migrations"' in c[-1]]
        self.assertGreaterEqual(len(queries), 2)
        self.assertTrue(all('public."_prisma_migrations"' in q for q in queries), queries)

    def test_image_defaults_and_compose_overrides_are_checked(self):
        self.release["forbidden_true_env"] = ["ENABLE_PUBLIC_CLASSES"]
        self.release["required_nonempty_env"] = ["BOOST_PRICE_1D_BYN"]
        self.host.write_release(self.release)
        self.sign()
        self.host.state["image_defaults"] = {"ENABLE_PUBLIC_CLASSES": "true", "BOOST_PRICE_1D_BYN": "1"}
        for service in ("app", "worker"):
            self.host.state["compose"][service]["environment"].pop("ENABLE_PUBLIC_CLASSES", None)
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0)
        self.assertIn("ENABLE_PUBLIC_CLASSES is enabled", "\n".join(result["report"]))
        for service in ("app", "worker"):
            self.host.state["compose"][service]["environment"]["ENABLE_PUBLIC_CLASSES"] = "false"
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertEqual(code, 0, result["report"])
        self.host.state["compose"]["worker"]["environment"]["ENABLE_PUBLIC_CLASSES"] = None
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0)
        self.assertIn("ENABLE_PUBLIC_CLASSES has an unresolved value", "\n".join(result["report"]))
        self.assertEqual(self.host.mutations(), [])

    def test_pinned_image_default_changed_during_dump_blocks_switch(self):
        self.release["forbidden_true_env"] = ["ENABLE_PUBLIC_CLASSES"]
        self.host.write_release(self.release)
        self.sign()
        confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        original_dump = executor.local_dump
        def changed_dump(*args):
            result = original_dump(*args)
            self.host.reload()
            self.host.state["image_defaults"] = {"ENABLE_PUBLIC_CLASSES": "true"}
            self.host.save()
            return result
        env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
        report = Report()
        with patch.dict(os.environ, self.host.env_vars()), patch.object(executor, "local_dump", changed_dump):
            executor.run_deploy(env, "rel:prod-7", confirmed, "e" * 32, report)
        self.host.reload()
        self.assertGreater(report.failures, 0, report.lines)
        self.assertIn("ENABLE_PUBLIC_CLASSES is enabled", "\n".join(report.lines))
        self.assertEqual(self.host.mutations(), [])

    def test_forbidden_env_changed_during_dump_blocks_switch(self):
        self.release["forbidden_true_env"] = ["ENABLE_PUBLIC_CLASSES"]
        self.host.write_release(self.release)
        self.sign()
        confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        original_dump = executor.local_dump
        def changed_dump(*args):
            result = original_dump(*args)
            self.host.reload()
            self.host.state["compose"]["app"]["environment"]["ENABLE_PUBLIC_CLASSES"] = "true"
            self.host.save()
            return result
        env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
        report = Report()
        with patch.dict(os.environ, self.host.env_vars()), patch.object(executor, "local_dump", changed_dump):
            executor.run_deploy(env, "rel:prod-7", confirmed, "e" * 32, report)
        self.host.reload()
        self.assertGreater(report.failures, 0, report.lines)
        self.assertIn("ENABLE_PUBLIC_CLASSES is enabled", "\n".join(report.lines))
        self.assertEqual(self.host.mutations(), [])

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
            {"migration_snapshot": "7" * 64}, {"logical_db": "9" * 64}, {"db_sha256": "not-a-hash"}, {"media_bytes": "0"},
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

    def test_unused_strict_proof_does_not_change_scheduled_fingerprint(self):
        self.sign()
        before = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        self.host.attest("prod", release=self.release)
        self.assertEqual(before, self.host.fingerprint("preflight", "prod", "rel:prod-7"))

    def test_failed_proof_is_not_reported_as_verified(self):
        code, result = self.host.run("preflight", "prod", "rel:prod-7")
        self.assertNotEqual(code, 0)
        self.assertIn("NOT VERIFIED", result["facts"]["backup"])

    def test_proof_expires_during_local_dump_and_neither_container_switches(self):
        instant = dt.datetime.now(dt.timezone.utc)
        self.sign(created_utc=(instant - dt.timedelta(hours=23, minutes=59)).strftime("%Y-%m-%dT%H:%M:%SZ"))
        confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        current_clock = dt.datetime
        class Clock(current_clock):
            time = instant
            @classmethod
            def now(cls, tz=None):
                return cls.time if tz else cls.time.replace(tzinfo=None)
        original_dump = executor.local_dump
        def advancing_dump(*args):
            result = original_dump(*args)
            Clock.time = instant + dt.timedelta(minutes=2)
            return result
        env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
        report = Report()
        with patch.dict(os.environ, self.host.env_vars()), patch.object(dt, "datetime", Clock), patch.object(executor, "local_dump", advancing_dump):
            executor.run_deploy(env, "rel:prod-7", confirmed, "a" * 32, report)
        self.host.reload()
        self.assertGreater(report.failures, 0, report.lines)
        self.assertIn("were NOT switched", "\n".join(report.lines))
        self.assertEqual(self.host.mutations(), [])
        self.assertEqual(self.host.image("prod-app-1"), self.host.state["rollback_id"])
        self.assertEqual(self.host.image("prod-worker-1"), self.host.state["rollback_id"])

    def test_release_approval_or_inventory_changed_during_dump_blocks_switch(self):
        for change in ("withdraw", "strict", "inventory"):
            with self.subTest(change=change):
                self.host.write_release(self.release)
                inventory = self.host.releases / self.release["migrations_file"]
                inventory.write_text("\n".join(sorted(MIGRATIONS)) + "\n")
                self.sign()
                confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
                original_dump = executor.local_dump
                def changed_dump(*args):
                    result = original_dump(*args)
                    if change == "withdraw":
                        (self.host.releases / "prod-7.json").unlink()
                    elif change == "strict":
                        release = {**self.release, "backup_policy": "release"}
                        release.pop("rollback_base_sha")
                        self.host.write_release(release)
                    else:
                        inventory.write_text("\n".join(sorted(MIGRATIONS)[:-1]) + "\n")
                    return result
                env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
                report = Report()
                with patch.dict(os.environ, self.host.env_vars()), patch.object(executor, "local_dump", changed_dump):
                    executor.run_deploy(env, "rel:prod-7", confirmed, {"withdraw": "b", "strict": "c", "inventory": "d"}[change] * 32, report)
                self.host.reload()
                self.assertGreater(report.failures, 0, report.lines)
                self.assertIn("release approval changed", "\n".join(report.lines))
                self.assertEqual(self.host.mutations(), [])
                self.assertEqual(self.host.image("prod-app-1"), self.host.state["rollback_id"])

    def test_startup_seed_and_false_health_revision_never_authorize_switch(self):
        for case in ("compose_seed", "image_seed", "wrong_revision"):
            with self.subTest(case=case):
                self.host.state["compose"]["app"]["environment"].pop("MAMAGO_RUN_SYSTEM_SEED_ON_START", None)
                self.host.state.pop("image_startup_seed", None)
                self.host.state.pop("rollback_revision", None)
                if case == "compose_seed":
                    self.host.state["compose"]["app"]["environment"]["MAMAGO_RUN_SYSTEM_SEED_ON_START"] = "true"
                elif case == "image_seed":
                    self.host.state["image_startup_seed"] = "true"
                else:
                    self.host.state["rollback_revision"] = "9" * 40
                self.sign()
                code, result = self.host.run("preflight", "prod", "rel:prod-7")
                self.assertNotEqual(code, 0, result)
                self.assertIn("running image revision differs" if case == "wrong_revision" else "startup system seed not proven disabled",
                              "\n".join(result["report"]))
                self.assertFalse(result.get("fingerprint"))
                self.assertEqual(self.host.mutations(), [])
                self.assertEqual(self.host.image("prod-app-1"), self.host.state["rollback_id"])

    def test_startup_seed_changed_during_dump_blocks_switch(self):
        self.sign()
        confirmed = self.host.fingerprint("preflight", "prod", "rel:prod-7")
        original_dump = executor.local_dump
        def changed_dump(*args):
            result = original_dump(*args)
            self.host.reload()
            self.host.state["compose"]["app"]["environment"]["MAMAGO_RUN_SYSTEM_SEED_ON_START"] = "true"
            self.host.save()
            return result
        env = executor.Environment(HostConfig.load(self.host.config_path), "prod")
        report = Report()
        with patch.dict(os.environ, self.host.env_vars()), patch.object(executor, "local_dump", changed_dump):
            executor.run_deploy(env, "rel:prod-7", confirmed, "e" * 32, report)
        self.host.reload()
        self.assertGreater(report.failures, 0, report.lines)
        self.assertIn("startup system seed not proven disabled", "\n".join(report.lines))
        self.assertEqual(self.host.mutations(), [])
        self.assertEqual(self.host.image("prod-app-1"), self.host.state["rollback_id"])

    def test_capture_deadline_covers_header_and_stream_and_cleans_partial(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("capture_helper", Path(__file__).resolve().parents[1] / "capture-recovery-artifact.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        header = json.dumps({"kind": "db", "environment": "prod", "host_id": self.host.host_id,
                             "db_container_id": self.env.inspect(), "logical_db": self.logical_db}) + "\n"
        for stage in ("header", "stream", "exit"):
            with self.subTest(stage=stage):
                prefix = "" if stage == "header" else "import sys; sys.stdout.write(sys.argv[1]); sys.stdout.flush(); "
                if stage == "stream":
                    prefix += "sys.stdout.write('partial'); sys.stdout.flush(); "
                elif stage == "exit":
                    prefix += "import os; os.close(1); "
                command = [sys.executable, "-c", prefix + "import time; time.sleep(20)", header]
                archive = self.root / (stage + ".sql.gz")
                with self.assertRaises(TimeoutError):
                    module.capture("db", archive, command, timeout=0.25)
                self.assertFalse(archive.exists())
                self.assertFalse(Path(str(archive) + ".capture.json").exists())
                self.assertFalse(list(self.root.glob(".capture-*")))

    def test_deploy_requires_local_dump_and_preserves_dev(self):
        self.sign()
        result = self.host.deploy("rel:prod-7", environment="prod")
        self.assertEqual(result["state"], "succeeded", result["report"])
        dumps = list((self.host.state_dir / "prod" / "backups").glob("*.sql.gz"))
        self.assertEqual(len(dumps), 1)
        self.assertEqual(self.host.image("dev-app-1"), self.host.state["rollback_id"])
        self.assertEqual(self.host.image("prod-app-1"), RELEASE["image_digest"])
        self.assertFalse(any("migrate" in c and "run" in c for c in self.host.mutations()))

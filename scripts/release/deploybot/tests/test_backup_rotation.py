import datetime as dt
import hashlib
import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("rotation", Path(__file__).resolve().parents[1] / "rotate-prod-backup.py")
rotation = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rotation)
DIGEST = "sha256:" + "a" * 64


class RotationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        home = Path(self.temp.name)
        self.root = home / "managed"
        self.root.mkdir(mode=0o700)
        self.key = home / "signing-key"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(self.key)], check=True)
        self.signers = home / "allowed_signers"
        self.signers.write_text("uat-backup " + self.key.with_suffix(".pub").read_text())

    def backup(self, name, minutes, environment="prod"):
        path = self.root / name
        path.mkdir(mode=0o700)
        data = {"created_utc": (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "environment": environment, "host_id": "hoster", "restore_check": "PASS",
                "release_digest": DIGEST, "db_container_id": "b" * 64}
        for prefix, filename in (("db", "db.sql.gz"), ("media", "media.tar.gz")):
            content = (name + prefix).encode()
            (path / filename).write_bytes(content)
            data[prefix + "_bytes"] = str(len(content))
            data[prefix + "_sha256"] = hashlib.sha256(content).hexdigest()
        manifest = path / "backup.manifest"
        manifest.write_text("".join(f"{key}={value}\n" for key, value in data.items()))
        subprocess.run(["ssh-keygen", "-Y", "sign", "-f", str(self.key), "-n", "mamago-uat-backup", str(manifest)], check=True, capture_output=True)
        for file in path.iterdir():
            file.chmod(0o600)
        return path

    def promote(self, path, digest=DIGEST):
        return rotation.rotate(self.root, path.name, self.signers, digest)

    def test_replace_and_ignore_pending_and_legacy(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        pending = self.root / "pending-20261210T081000Z"
        pending.mkdir()
        legacy = self.root / "legacy"
        legacy.mkdir()
        second = self.promote(self.backup("pending-20261210T090000Z", 5))
        self.assertFalse(first.exists())
        self.assertTrue(second.exists())
        self.assertEqual((self.root / "current").read_text().strip(), second.name)
        self.assertTrue(pending.exists())
        self.assertTrue(legacy.exists())
        self.assertEqual(self.promote(second), second)

    def test_bad_candidates_keep_previous(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        (candidate / "db.sql.gz").write_bytes(b"corrupt")
        with self.assertRaises(ValueError):
            self.promote(candidate)
        with self.assertRaises(ValueError):
            self.promote(self.backup("pending-20261210T091000Z", 4, "dev"))
        with self.assertRaises(ValueError):
            self.promote(self.backup("pending-20261210T092000Z", 400))
        with self.assertRaises(ValueError):
            self.promote(self.backup("pending-20261210T093000Z", 3), "sha256:" + "c" * 64)
        self.assertTrue(first.exists())
        self.assertEqual((self.root / "current").read_text().strip(), first.name)

    def test_older_or_symlink_candidate_cannot_replace(self):
        first = self.promote(self.backup("pending-20261210T090000Z", 5))
        with self.assertRaises(ValueError):
            self.promote(self.backup("pending-20261210T080000Z", 10))
        link = self.root / "pending-20261210T091000Z"
        link.symlink_to(first, target_is_directory=True)
        with self.assertRaises(ValueError):
            self.promote(link)
        self.assertTrue(first.exists())

    def test_tampered_signature_keeps_previous(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        (candidate / "backup.manifest").write_text("environment=prod\n")
        with self.assertRaises(ValueError):
            self.promote(candidate)
        self.assertTrue(first.exists())


if __name__ == "__main__":
    unittest.main()

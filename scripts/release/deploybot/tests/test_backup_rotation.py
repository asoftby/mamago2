import datetime as dt
import hashlib
import importlib.util
import fcntl
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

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

    def test_interrupted_cleanup_resumes(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        unlink = os.unlink
        failed = False

        def interrupt(name, *args, **kwargs):
            nonlocal failed
            unlink(name, *args, **kwargs)
            if not failed and name == "backup.manifest" and kwargs.get("dir_fd") is not None:
                failed = True
                raise OSError("simulated interrupted cleanup")

        with patch.object(rotation.os, "unlink", side_effect=interrupt):
            with self.assertRaises(OSError):
                self.promote(candidate)
        current = self.root / ("verified-" + candidate.name.removeprefix("pending-"))
        self.assertEqual((self.root / "current").read_text().strip(), current.name)
        self.assertFalse(first.exists())
        cleanup = self.root / (".cleanup-" + first.name)
        self.assertTrue(cleanup.exists())
        self.assertEqual(self.promote(current), current)
        self.assertFalse(cleanup.exists())

    def test_replaced_cleanup_directory_never_follows_symlink(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        outside = self.root.parent / "outside"
        outside.mkdir(mode=0o700)
        protected = outside / "db.sql.gz"
        protected.write_bytes(b"must remain")
        original = rotation.remove_cleanup

        def replace(parent, name, expected=None):
            path = self.root / name
            path.rename(self.root / "saved-old")
            path.symlink_to(outside, target_is_directory=True)
            return original(parent, name, expected)

        with patch.object(rotation, "remove_cleanup", side_effect=replace):
            with self.assertRaises((ValueError, OSError)):
                self.promote(candidate)
        self.assertEqual(protected.read_bytes(), b"must remain")
        self.assertFalse(first.exists())

    def test_unauthorized_cleanup_directory_is_not_deleted(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        rogue = self.root / ".cleanup-verified-20261209T080000Z"
        rogue.mkdir(mode=0o700)
        (rogue / "db.sql.gz").write_bytes(b"keep")
        (rogue / "db.sql.gz").chmod(0o600)
        with self.assertRaises((ValueError, OSError)):
            self.promote(first)
        self.assertEqual((rogue / "db.sql.gz").read_bytes(), b"keep")

    def test_recover_after_pending_rename_before_pointer(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        with patch.object(rotation, "write_current", side_effect=OSError("interrupted")):
            with self.assertRaises(OSError):
                self.promote(candidate)
        self.assertTrue(first.exists())
        verified = self.root / ("verified-" + candidate.name.removeprefix("pending-"))
        self.assertEqual(self.promote(verified), verified)
        self.assertFalse(first.exists())

    def test_lock_and_private_files(self):
        candidate = self.backup("pending-20261210T090000Z", 5)
        lock = self.root / ".rotation.lock"
        fd = os.open(lock, os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with self.assertRaises(BlockingIOError):
                self.promote(candidate)
        finally:
            os.close(fd)
        archive = candidate / "db.sql.gz"
        archive.chmod(0o644)
        with self.assertRaises(ValueError):
            self.promote(candidate)
        archive.chmod(0o600)
        alias = self.root.parent / "alias"
        os.link(archive, alias)
        with self.assertRaises(ValueError):
            self.promote(candidate)
        alias.unlink()
        self.assertEqual(self.promote(candidate).name, "verified-20261210T090000Z")

    def test_signers_and_pointer_cannot_be_unsafe(self):
        first = self.promote(self.backup("pending-20261210T080000Z", 20))
        candidate = self.backup("pending-20261210T090000Z", 5)
        link = self.root.parent / "signers-link"
        link.symlink_to(self.signers)
        with self.assertRaises(OSError):
            rotation.rotate(self.root, candidate.name, link, DIGEST)
        (self.root / "current").chmod(0o644)
        with self.assertRaises(ValueError):
            self.promote(candidate)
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

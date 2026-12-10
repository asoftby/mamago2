#!/usr/bin/env python3
"""Retain the newest verified PROD backup; run on the off-host backup Mac."""
import argparse
import datetime as dt
import fcntl
import hashlib
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile

NAME = re.compile(r"(pending|verified)-[0-9]{8}T[0-9]{6}Z(?:-[a-zA-Z0-9]+)?")
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
REQUIRED = {"db.sql.gz", "media.tar.gz", "backup.manifest", "backup.manifest.sig"}
OPTIONAL = {"db.sql.gz.sha256", "media.tar.gz.sha256"}


def require_private_directory(path):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError(f"Not a private owned directory: {path.name}")


def check_set(path):
    require_private_directory(path)
    files = {item.name for item in path.iterdir()}
    if not REQUIRED <= files or files - REQUIRED - OPTIONAL:
        raise ValueError(f"Unexpected or missing backup files: {path.name}")
    for item in path.iterdir():
        info = item.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise ValueError(f"Unsafe backup file: {item.name}")


def manifest(path, signers):
    check_set(path)
    body = (path / "backup.manifest").read_bytes()
    if len(body) > 65536:
        raise ValueError("Oversized attestation")
    result = subprocess.run(
        ["ssh-keygen", "-Y", "verify", "-f", str(signers), "-I", "uat-backup",
         "-n", "mamago-uat-backup", "-s", str(path / "backup.manifest.sig")],
        input=body, capture_output=True, timeout=30, check=False,
    )
    if result.returncode:
        raise ValueError(f"Invalid attestation signature: {path.name}")
    data = {}
    for line in body.decode("utf-8").splitlines():
        key, value = line.split("=", 1)
        if key in data:
            raise ValueError("Duplicate manifest field")
        data[key] = value
    if (data.get("environment"), data.get("host_id"), data.get("restore_check")) != ("prod", "hoster", "PASS"):
        raise ValueError("Attestation is not a verified PROD hoster backup")
    if not DIGEST.fullmatch(data.get("release_digest", "")):
        raise ValueError("Invalid release digest")
    if not re.fullmatch(r"[0-9a-f]{64}", data.get("db_container_id", "")):
        raise ValueError("Invalid database identity")
    created = dt.datetime.strptime(data["created_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    return data, created


def check_archives(path, data):
    for prefix, filename in (("db", "db.sql.gz"), ("media", "media.tar.gz")):
        archive = path / filename
        if archive.stat().st_size != int(data[prefix + "_bytes"]) or archive.stat().st_size <= 0:
            raise ValueError(f"Archive size mismatch: {filename}")
        digest = hashlib.sha256()
        with archive.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != data[prefix + "_sha256"]:
            raise ValueError(f"Archive checksum mismatch: {filename}")


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def rotate(root, name, signers, expected_digest):
    if not NAME.fullmatch(name) or not DIGEST.fullmatch(expected_digest):
        raise ValueError("Invalid candidate name or expected digest")
    require_private_directory(root)
    root = root.resolve()
    lock = os.open(root / ".rotation.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        candidate = root / name
        data, created = manifest(candidate, signers)
        age = dt.datetime.now(dt.timezone.utc) - created
        if not dt.timedelta(minutes=-6) <= age <= dt.timedelta(hours=6):
            raise ValueError("Candidate attestation is not fresh")
        if data["release_digest"] != expected_digest:
            raise ValueError("Candidate belongs to another release")
        check_archives(candidate, data)
        current = root / "current"
        if current.exists() or current.is_symlink():
            info = current.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
                raise ValueError("Unsafe current pointer")
            pointed = current.read_text().strip()
            if not NAME.fullmatch(pointed) or not pointed.startswith("verified-"):
                raise ValueError("Invalid current pointer")
            if not (root / pointed).exists():
                raise ValueError("Current backup missing")
        old = []
        for path in root.iterdir():
            if path == candidate or not path.name.startswith("verified-"):
                continue
            if not NAME.fullmatch(path.name):
                raise ValueError("Unknown verified backup name")
            _, previous_created = manifest(path, signers)
            if previous_created >= created:
                raise ValueError("An equally recent or newer verified backup exists")
            old.append(path)
        if name.startswith("pending-"):
            final = root / ("verified-" + name.removeprefix("pending-"))
            if final.exists() or final.is_symlink():
                raise ValueError("Destination backup already exists")
            candidate.rename(final)
            candidate = final
        # The pointer must be durable before removing any earlier copy.
        with tempfile.NamedTemporaryFile(mode="w", dir=root, prefix=".current-", delete=False) as pointer:
            temporary = Path(pointer.name)
            pointer.write(candidate.name + "\n")
            pointer.flush()
            os.fsync(pointer.fileno())
        try:
            os.replace(temporary, current)
            sync_directory(root)
        finally:
            temporary.unlink(missing_ok=True)
        for previous in old:
            shutil.rmtree(previous)
        sync_directory(root)
        return candidate
    finally:
        os.close(lock)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--candidate", required=True, help="Direct child pending-/verified- name")
    parser.add_argument("--allowed-signers", type=Path, required=True)
    parser.add_argument("--expected-digest", required=True)
    args = parser.parse_args()
    try:
        print(rotate(args.root, args.candidate, args.allowed_signers, args.expected_digest))
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Rotation stopped: {error}\n")


if __name__ == "__main__":
    main()

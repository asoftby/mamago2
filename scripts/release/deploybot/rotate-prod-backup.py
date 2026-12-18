#!/usr/bin/env python3
"""Retain the newest verified PROD backup; run on the off-host backup Mac."""
import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import tempfile

NAME = re.compile(r"(pending|verified)-[0-9]{8}T[0-9]{6}Z(?:-[a-zA-Z0-9]+)?")
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
REQUIRED = {"db.sql.gz", "media.tar.gz", "backup.manifest", "backup.manifest.sig"}
OPTIONAL = {"db.sql.gz.sha256", "media.tar.gz.sha256"}


def identity(info):
    return info.st_dev, info.st_ino


def fingerprint(info):
    return (*identity(info), info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_mode, info.st_nlink)


def require_directory(info, name):
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError(f"Not a private owned directory: {name}")


def require_regular(info, name, *, public=False):
    owners = (0, os.getuid()) if public else (os.getuid(),)
    forbidden = 0o022 if public else 0o077
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid not in owners or info.st_mode & forbidden:
        raise ValueError(f"Unsafe file: {name}")


def exists_at(fd, name):
    try:
        os.stat(name, dir_fd=fd, follow_symlinks=False)
        return True
    except FileNotFoundError:
        return False


@contextlib.contextmanager
def directory(name, parent=None):
    before = os.stat(name, dir_fd=parent, follow_symlinks=False)
    require_directory(before, name)
    fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        require_directory(os.fstat(fd), name)
        if identity(before) != identity(os.fstat(fd)):
            raise ValueError(f"Directory was replaced: {name}")
        yield fd
    finally:
        os.close(fd)


def assert_named_directory(parent, name, fd):
    if identity(os.stat(name, dir_fd=parent, follow_symlinks=False)) != identity(os.fstat(fd)):
        raise ValueError(f"Directory was replaced: {name}")


def set_snapshot(fd, name, *, partial=False):
    require_directory(os.fstat(fd), name)
    names = set(os.listdir(fd))
    if (not partial and not REQUIRED <= names) or names - REQUIRED - OPTIONAL:
        raise ValueError(f"Unexpected or missing backup files: {name}")
    files = {}
    for entry in names:
        info = os.stat(entry, dir_fd=fd, follow_symlinks=False)
        require_regular(info, entry)
        files[entry] = fingerprint(info)
    return identity(os.fstat(fd)), files


@contextlib.contextmanager
def regular_file(name, parent=None, *, public=False):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    try:
        info = os.fstat(fd)
        require_regular(info, name, public=public)
        yield fd, info
        if fingerprint(os.fstat(fd)) != fingerprint(info) or fingerprint(
            os.stat(name, dir_fd=parent, follow_symlinks=False)
        ) != fingerprint(info):
            raise ValueError(f"File changed while reading: {name}")
    finally:
        os.close(fd)


def read_small(name, parent=None, *, public=False):
    with regular_file(name, parent, public=public) as (fd, info):
        if info.st_size > 65536:
            raise ValueError(f"Oversized file: {name}")
        with os.fdopen(os.dup(fd), "rb") as stream:
            body = stream.read(65537)
        if len(body) > 65536:
            raise ValueError(f"Oversized file: {name}")
        return body


def manifest(fd, name, signers):
    body = read_small("backup.manifest", fd)
    signature = read_small("backup.manifest.sig", fd)
    # Verify copies of the opened files: ssh-keygen must not reopen a pathname
    # that another process could have replaced during the signature check.
    with tempfile.TemporaryDirectory(prefix="mamago-verify-") as directory_name:
        directory_path = Path(directory_name)
        signer_copy = directory_path / "signers"
        signature_copy = directory_path / "signature"
        signer_copy.write_bytes(signers)
        signature_copy.write_bytes(signature)
        result = subprocess.run(
            ["ssh-keygen", "-Y", "verify", "-f", str(signer_copy), "-I", "uat-backup",
             "-n", "mamago-uat-backup", "-s", str(signature_copy)],
            input=body, capture_output=True, timeout=30, check=False,
        )
    if result.returncode:
        raise ValueError(f"Invalid attestation signature: {name}")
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


def check_archives(fd, data):
    for prefix, filename in (("db", "db.sql.gz"), ("media", "media.tar.gz")):
        with regular_file(filename, fd) as (archive, info):
            if info.st_size != int(data[prefix + "_bytes"]) or info.st_size <= 0:
                raise ValueError(f"Archive size mismatch: {filename}")
            digest = hashlib.sha256()
            with os.fdopen(os.dup(archive), "rb") as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
            if digest.hexdigest() != data[prefix + "_sha256"]:
                raise ValueError(f"Archive checksum mismatch: {filename}")


def verify_set(parent, name, signers, *, archives=False):
    with directory(name, parent) as fd:
        snapshot = set_snapshot(fd, name)
        data, created = manifest(fd, name, signers)
        if archives:
            check_archives(fd, data)
        if set_snapshot(fd, name) != snapshot:
            raise ValueError(f"Backup changed during verification: {name}")
        assert_named_directory(parent, name, fd)
        return data, created, snapshot


def assert_snapshot(parent, name, snapshot):
    with directory(name, parent) as fd:
        if set_snapshot(fd, name) != snapshot:
            raise ValueError(f"Backup changed after verification: {name}")
        assert_named_directory(parent, name, fd)


def write_current(parent, name):
    temp = ".current-" + secrets.token_hex(16)
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=parent)
    try:
        with os.fdopen(fd, "w") as pointer:
            pointer.write(name + "\n")
            pointer.flush()
            os.fsync(pointer.fileno())
        os.replace(temp, "current", src_dir_fd=parent, dst_dir_fd=parent)
        os.fsync(parent)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temp, dir_fd=parent)


def cleanup_name(name):
    return ".cleanup-" + name


def is_cleanup(name):
    return name.startswith(".cleanup-verified-") and NAME.fullmatch(name.removeprefix(".cleanup-")) is not None


def journal_name(name):
    return name + ".json"


def journal_data(snapshot):
    return {"directory": list(snapshot[0]), "files": {k: list(v) for k, v in snapshot[1].items()}}


def read_journal(parent, name):
    record = json.loads(read_small(journal_name(name), parent))
    if (not isinstance(record, dict) or set(record) != {"directory", "files"} or
        not isinstance(record["directory"], list) or len(record["directory"]) != 2 or
        any(type(v) is not int for v in record["directory"]) or
        not isinstance(record["files"], dict) or not REQUIRED <= set(record["files"]) or
        set(record["files"]) - REQUIRED - OPTIONAL or
        any(not isinstance(v, list) or len(v) != 7 or any(type(n) is not int for n in v)
            for v in record["files"].values())):
        raise ValueError(f"Invalid cleanup journal: {name}")
    return record


def ensure_journal(parent, name, snapshot):
    record = journal_data(snapshot)
    dest = journal_name(name)
    if not exists_at(parent, dest):
        temp = ".journal-" + secrets.token_hex(16)
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=parent)
        try:
            with os.fdopen(fd, "w") as stream:
                json.dump(record, stream, sort_keys=True)
                stream.flush()
                os.fsync(stream.fileno())
            # No overwrite of an existing authorization.
            os.link(temp, dest, src_dir_fd=parent, dst_dir_fd=parent, follow_symlinks=False)
        finally:
            os.unlink(temp, dir_fd=parent)
        os.fsync(parent)
    if read_journal(parent, name) != record:
        raise ValueError(f"Cleanup authorization no longer matches backup: {name}")


def remove_cleanup(parent, name, expected=None):
    """Delete only the exact allowed regular files via a pinned directory FD.

    No recursive traversal and no symlink following. A partial cleanup can be
    resumed from its private, dedicated namespace after a current backup has
    been validated again.
    """
    if not is_cleanup(name):
        raise ValueError("Not a cleanup backup")
    record = read_journal(parent, name)
    with directory(name, parent) as fd:
        snapshot = set_snapshot(fd, name, partial=True)
        observed = journal_data(snapshot)
        if (observed["directory"] != record["directory"] or
            any(record["files"].get(k) != v for k, v in observed["files"].items()) or
            (expected is not None and snapshot != expected)):
            raise ValueError(f"Cleanup backup changed: {name}")
        for entry, info in sorted(snapshot[1].items()):
            assert_named_directory(parent, name, fd)
            if fingerprint(os.stat(entry, dir_fd=fd, follow_symlinks=False)) != info:
                raise ValueError(f"Cleanup file changed: {entry}")
            os.unlink(entry, dir_fd=fd)
        os.fsync(fd)
        assert_named_directory(parent, name, fd)
        if os.listdir(fd):
            raise ValueError(f"Unexpected files during cleanup: {name}")
        os.rmdir(name, dir_fd=parent)
    os.fsync(parent)
    os.unlink(journal_name(name), dir_fd=parent)
    os.fsync(parent)


def rotate(root, name, signers, expected_digest):
    if not NAME.fullmatch(name) or not DIGEST.fullmatch(expected_digest):
        raise ValueError("Invalid candidate name or expected digest")
    signer_bytes = read_small(signers, public=True)
    with directory(root) as parent:
        lock = os.open(".rotation.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600, dir_fd=parent)
        try:
            require_regular(os.fstat(lock), ".rotation.lock")
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            data, created, candidate_snapshot = verify_set(parent, name, signer_bytes, archives=True)
            age = dt.datetime.now(dt.timezone.utc) - created
            if not dt.timedelta(minutes=-6) <= age <= dt.timedelta(hours=6):
                raise ValueError("Candidate attestation is not fresh")
            if data["release_digest"] != expected_digest:
                raise ValueError("Candidate belongs to another release")
            if exists_at(parent, "current"):
                pointed = read_small("current", parent).decode("utf-8").strip()
                if not NAME.fullmatch(pointed) or not pointed.startswith("verified-"):
                    raise ValueError("Invalid current pointer")
                with directory(pointed, parent):
                    pass
            old = []
            for entry in os.listdir(parent):
                if entry == name or not entry.startswith("verified-"):
                    continue
                if not NAME.fullmatch(entry):
                    raise ValueError("Unknown verified backup name")
                _, previous_created, snapshot = verify_set(parent, entry, signer_bytes)
                if previous_created >= created:
                    raise ValueError("An equally recent or newer verified backup exists")
                old.append((entry, snapshot))
            assert_snapshot(parent, name, candidate_snapshot)
            if name.startswith("pending-"):
                final = "verified-" + name.removeprefix("pending-")
                if exists_at(parent, final):
                    raise ValueError("Destination backup already exists")
                os.rename(name, final, src_dir_fd=parent, dst_dir_fd=parent)
                name = final
                os.fsync(parent)
            assert_snapshot(parent, name, candidate_snapshot)
            write_current(parent, name)
            # Move validated obsolete sets out of the verified namespace only
            # after the current pointer is durable. Interrupted deletion cannot
            # poison later verification of complete verified sets.
            for previous, snapshot in old:
                assert_snapshot(parent, name, candidate_snapshot)
                assert_snapshot(parent, previous, snapshot)
                cleanup = cleanup_name(previous)
                if exists_at(parent, cleanup):
                    raise ValueError("Cleanup destination already exists")
                ensure_journal(parent, cleanup, snapshot)
                os.rename(previous, cleanup, src_dir_fd=parent, dst_dir_fd=parent)
                os.fsync(parent)
                remove_cleanup(parent, cleanup, snapshot)
            for entry in os.listdir(parent):
                if is_cleanup(entry):
                    assert_snapshot(parent, name, candidate_snapshot)
                    remove_cleanup(parent, entry)
            # If a crash occurred after rmdir but before deleting its journal,
            # only remove the now-obsolete authorization, not any backup.
            for entry in os.listdir(parent):
                if entry.endswith(".json") and is_cleanup(entry[:-5]):
                    cleanup = entry[:-5]
                    original = cleanup.removeprefix(".cleanup-")
                    if not exists_at(parent, cleanup) and not exists_at(parent, original):
                        read_journal(parent, cleanup)
                        os.unlink(entry, dir_fd=parent)
                        os.fsync(parent)
            return root / name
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

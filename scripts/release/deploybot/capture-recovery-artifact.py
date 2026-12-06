#!/usr/bin/env python3
"""Run an off-host archive producer and bind capture start time to output bytes.

The operator runs this on the backup machine, not on the application host.
The reviewed source producer writes a JSON identity header followed by the
compressed archive, and fails if source identity changes.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import signal
import threading
import contextlib
from pathlib import Path
import subprocess
import tempfile


CAPTURE_TIMEOUT = 2100

def capture(kind: str, archive: Path, producer: list, timeout: float = CAPTURE_TIMEOUT) -> None:
    receipt = Path(str(archive) + ".capture.json")
    if archive.exists() or receipt.exists():
        raise FileExistsError("use a new backup directory")
    # Use one private, operator-controlled directory per capture.
    with tempfile.TemporaryDirectory(prefix=".capture-", dir=archive.parent) as tmp:
        staged = Path(tmp) / "archive"
        proof = Path(tmp) / "receipt"
        with staged.open("xb") as output:
            started = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            with subprocess.Popen(producer, stdout=subprocess.PIPE, start_new_session=True) as process:
                expired = threading.Event()
                def kill():
                    with contextlib.suppress(ProcessLookupError, PermissionError):
                        os.killpg(process.pid, signal.SIGKILL)
                def expire():
                    expired.set()
                    kill()
                timer = threading.Timer(timeout, expire)
                timer.start()
                try:
                    header = process.stdout.readline(4097)
                    identity = json.loads(header)
                    if (len(header) > 4096 or not header.endswith(b"\n")
                            or set(identity) != {"kind", "environment", "host_id", "db_container_id", "logical_db"}
                            or identity["kind"] != kind or identity["environment"] != "prod"
                            or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,30}", identity["host_id"])
                            or not re.fullmatch(r"[0-9a-f]{64}", identity["db_container_id"])
                            or not re.fullmatch(r"[0-9a-f]{64}", identity["logical_db"])):
                        raise ValueError("invalid source identity header")
                    shutil.copyfileobj(process.stdout, output, length=1024 * 1024)
                    if process.wait():
                        raise subprocess.CalledProcessError(process.returncode, producer)
                except BaseException:
                    kill()
                    process.wait()
                    if expired.is_set():
                        raise TimeoutError("off-host capture deadline exceeded") from None
                    raise
                finally:
                    timer.cancel()
                    timer.join()
                if expired.is_set():
                    raise TimeoutError("off-host capture deadline exceeded")
            output.flush()
            os.fsync(output.fileno())
        size = staged.stat().st_size
        if not size:
            raise ValueError("empty capture")
        digest = hashlib.sha256()
        with staged.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        proof.write_text(json.dumps({
            **identity, "capture_started_utc": started,
            "sha256": digest.hexdigest(), "bytes": size,
        }) + "\n", encoding="utf-8")
        # Hard links fail if any other process already claimed these paths.
        os.link(staged, archive)
        try:
            os.link(proof, receipt)
        except OSError:
            archive.unlink()
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=("db", "media"))
    parser.add_argument("archive", type=Path)
    parser.add_argument("producer", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    producer = args.producer
    if not producer:
        parser.error("archive producer command required")
    os.umask(0o077)
    capture(args.kind, args.archive, producer)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Run an off-host archive producer and bind capture start time to output bytes.

The operator runs this on the backup machine, not on the application host.
The producer must write the compressed archive to stdout and fail on errors.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile


def capture(kind: str, archive: Path, producer: list) -> None:
    receipt = Path(str(archive) + ".capture.json")
    if archive.exists() or receipt.exists():
        raise FileExistsError("use a new backup directory")
    # Use one private, operator-controlled directory per capture.
    with tempfile.TemporaryDirectory(prefix=".capture-", dir=archive.parent) as tmp:
        staged = Path(tmp) / "archive"
        proof = Path(tmp) / "receipt"
        with staged.open("xb") as output:
            started = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            subprocess.run(producer, stdout=output, check=True)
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
            "kind": kind, "capture_started_utc": started,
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

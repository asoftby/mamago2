#!/usr/bin/env python3
"""Stage a deterministic PROD manifest from verified release preparation inputs.

No deployment, SSH, credentials, signing, or writes to protected release directories.
The input JSON is a handoff from trusted release preparation, NOT proof of CI/review.
The publisher and the existing executor must verify the evidence independently.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
from pathlib import Path

from mamago_deploy.config import load_release
from mamago_deploy.common import COMMIT, DIGEST
from mamago_deploy.rollback_data import valid_steps

TAG = re.compile(r"dev-([0-9]{1,9})")
MIGRATION = re.compile(r"[0-9]{14}_[a-z0-9_]+")
INVENTORY_FIELDS = {"target_inventory_sha256", "applied_inventory_sha256"}
FIELDS = {"dev_tag", "source_sha", "image_digest", "previous_prod_sha", "rollback_evidence"} | INVENTORY_FIELDS
EVIDENCE_FIELDS = {"source_sha", "previous_prod_sha", "image_digest", "compatible", "data_steps"} | INVENTORY_FIELDS
FORBIDDEN_FLAGS = ["ENABLE_PUBLIC_CLASSES", "ENABLE_PUBLIC_BIRTHDAY", "ENABLE_PUBLIC_PLACES_CATALOG"]
REQUIRED_ENV = ["BOOST_PRICE_1D_BYN", "BOOST_PRICE_3D_BYN", "BOOST_PRICE_7D_BYN"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inventory(raw, *, allow_empty=False):
    names = raw.splitlines()
    require((allow_empty or bool(names)) and all(MIGRATION.fullmatch(n) for n in names), "invalid or empty migration inventory")
    require(len(names) == len(set(names)), "duplicate migration name")
    return set(names)


def inventory_bytes(names):
    require(isinstance(names, set) and all(isinstance(n, str) and MIGRATION.fullmatch(n) for n in names),
            "invalid migration set")
    return "".join(n + "\n" for n in sorted(names)).encode("utf-8")


def inventory_hash(names):
    return hashlib.sha256(inventory_bytes(names)).hexdigest()


def prepare(metadata, target, applied):
    require(isinstance(metadata, dict) and set(metadata) == FIELDS, "invalid metadata fields")
    tag = metadata["dev_tag"]
    require(isinstance(tag, str) and TAG.fullmatch(tag), "invalid DEV tag")
    for key in ("source_sha", "previous_prod_sha"):
        require(isinstance(metadata[key], str) and COMMIT.fullmatch(metadata[key]), "invalid " + key)
    digest = metadata["image_digest"]
    require(isinstance(digest, str) and DIGEST.fullmatch(digest), "invalid image digest")
    evidence = metadata["rollback_evidence"]
    require(isinstance(evidence, dict) and set(evidence) == EVIDENCE_FIELDS, "missing or invalid rollback evidence")
    require(all(evidence[k] == metadata[k] for k in {"source_sha", "previous_prod_sha", "image_digest"} | INVENTORY_FIELDS),
            "rollback evidence is for a different candidate or baseline")
    require(bool(target), "empty target migration inventory")
    require(metadata["target_inventory_sha256"] == inventory_hash(target) and
            metadata["applied_inventory_sha256"] == inventory_hash(applied), "migration inventory digest mismatch")
    require(evidence["compatible"] is True, "rollback not verified")
    steps = evidence["data_steps"]
    require(isinstance(steps, list) and all(isinstance(s, dict) and
            set(s) == {"id", "to_source_sha"} and isinstance(s["id"], str) and bool(s["id"])
            and s["to_source_sha"] == metadata["previous_prod_sha"]
            for s in steps), "invalid rollback steps or baseline")
    require(not steps or valid_steps(steps), "unknown or duplicate rollback data step")
    require(applied <= target, "PROD contains migrations absent from candidate")
    rid = "prod-" + TAG.fullmatch(tag).group(1)
    result = {
        "id": rid, "environments": ["prod"], "mode": "standard",
        "image_tag": rid, "image_digest": digest, "source_sha": metadata["source_sha"],
        "build_id": tag, "migrations_file": rid + ".migrations",
        "expected_pending": sorted(target - applied), "seed": False,
        "rollback_compatible": True, "require_attestation": True,
        "forbidden_true_env": FORBIDDEN_FLAGS, "required_nonempty_env": REQUIRED_ENV,
    }
    if steps:
        result["rollback_data_steps"] = steps
    return result


def stage(metadata, target, applied, output):
    result = prepare(metadata, target, applied)
    # The caller supplies a private staging parent. Concurrent generators cannot
    # replace a successful (nonempty) directory; no existing path is reused.
    parent = output.parent
    info = parent.stat()
    require(info.st_uid == os.geteuid() and not info.st_mode & (stat.S_IWGRP | stat.S_IWOTH),
            "staging parent must be owned and not group/world writable")
    if os.path.lexists(output):
        raise FileExistsError(output)
    rid = result["id"]
    temp = Path(tempfile.mkdtemp(prefix=".release-stage-", dir=parent))
    try:
        for path, content in (
            (temp / result["migrations_file"], inventory_bytes(target).decode("utf-8")),
            (temp / (rid + ".json"), json.dumps(result, indent=2, ensure_ascii=False) + "\n"),
        ):
            with path.open("x", encoding="utf-8") as stream:
                os.fchmod(stream.fileno(), 0o600)
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
        # Validate before exposing the final directory name.
        load_release(temp, rid)
        if os.path.lexists(output):
            raise FileExistsError(output)
        os.rename(temp, output)
    finally:
        if temp.exists():
            shutil.rmtree(temp)
    return rid


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--target-migrations", type=Path, required=True)
    parser.add_argument("--applied-migrations", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="new private staging directory")
    args = parser.parse_args()
    rid = stage(json.loads(args.metadata.read_text()), inventory(args.target_migrations.read_text()),
                inventory(args.applied_migrations.read_text(), allow_empty=True), args.output)
    print(f"STAGED {rid}; NOT authorized or installed; independent release checks required")


if __name__ == "__main__":
    main()

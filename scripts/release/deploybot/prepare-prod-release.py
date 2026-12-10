#!/usr/bin/env python3
"""Stage a deterministic PROD manifest from verified release preparation inputs.

No deployment, SSH, credentials, signing, or writes to protected release directories.
The input JSON is a handoff from trusted release preparation, NOT proof of CI/review.
The publisher and the existing executor must verify the evidence independently.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from mamago_deploy.config import load_release
from mamago_deploy.common import COMMIT, DIGEST

TAG = re.compile(r"dev-([0-9]{1,9})")
MIGRATION = re.compile(r"[0-9]{14}_[a-z0-9_]+")
FIELDS = {"dev_tag", "source_sha", "image_digest", "previous_prod_sha", "rollback_evidence"}
EVIDENCE_FIELDS = {"source_sha", "previous_prod_sha", "image_digest", "compatible", "data_steps"}
FORBIDDEN_FLAGS = ["ENABLE_PUBLIC_CLASSES", "ENABLE_PUBLIC_BIRTHDAY", "ENABLE_PUBLIC_PLACES_CATALOG"]
REQUIRED_ENV = ["BOOST_PRICE_1D_BYN", "BOOST_PRICE_3D_BYN", "BOOST_PRICE_7D_BYN"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def inventory(raw):
    names = raw.splitlines()
    require(bool(names) and all(MIGRATION.fullmatch(n) for n in names), "invalid or empty migration inventory")
    require(len(names) == len(set(names)), "duplicate migration name")
    return set(names)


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
    require(all(evidence[k] == metadata[k] for k in ("source_sha", "previous_prod_sha", "image_digest")),
            "rollback evidence is for a different candidate or baseline")
    require(evidence["compatible"] is True, "rollback not verified")
    steps = evidence["data_steps"]
    require(isinstance(steps, list) and all(isinstance(s, dict) and
            set(s) == {"id", "to_source_sha"} and s["to_source_sha"] == metadata["previous_prod_sha"]
            for s in steps), "invalid rollback steps or baseline")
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
    # Only a new staging directory. Never modify any existing manifest.
    output.mkdir(mode=0o700, parents=False, exist_ok=False)
    rid = result["id"]
    for path, content in (
        (output / result["migrations_file"], "\n".join(sorted(target)) + "\n"),
        (output / (rid + ".json"), json.dumps(result, indent=2, ensure_ascii=False) + "\n"),
    ):
        with path.open("x", encoding="utf-8") as stream:
            stream.write(content)
        path.chmod(0o600)
    # Validate exactly the same schema the executor uses.
    load_release(output, rid)
    return rid


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--target-migrations", type=Path, required=True)
    parser.add_argument("--applied-migrations", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="new private staging directory")
    args = parser.parse_args()
    rid = stage(json.loads(args.metadata.read_text()), inventory(args.target_migrations.read_text()),
                inventory(args.applied_migrations.read_text()), args.output)
    print(f"STAGED {rid}; NOT authorized or installed; independent release checks required")


if __name__ == "__main__":
    main()

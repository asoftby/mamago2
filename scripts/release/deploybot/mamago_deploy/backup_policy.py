"""Opt-in recovery-point policy for explicitly reviewed application-only releases.

Default release-specific attestation remains unchanged. This module cannot
authorize deployments, create backups, change data, or bypass a failed preflight.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import re
import subprocess
from pathlib import Path

from .config import require_protected
from .common import Refused

NAMESPACE = "mamago-scheduled-recovery-v1"
FIELDS = {
    "scope", "db_sha256", "db_bytes", "media_sha256", "media_bytes",
    "created_utc", "restore_check", "environment", "host_id",
    "db_container_id", "logical_db", "migration_snapshot", "media_reference_snapshot", "media_reference_count",
}


def check_scheduled_backup(env, report, target: dict, health: dict) -> None:
    """Fail closed unless a fresh, independently verified recovery point exists."""
    target.pop("scheduled_backup_proof", None)
    max_age = env.cfg.get("scheduled_backup_max_age_hours")
    stats = target.get("migration_stats")
    if (env.name != "prod" or not max_age or not env.cfg["require_attestation"]
            or not env.cfg["local_dump"] or report.failures
            or target.get("require_attestation") is not True
            or target.get("mode") != "standard" or target.get("expected_pending") != []
            or target.get("seed") is not False or target.get("rollback_compatible") is not True
            or target.get("rollback_data_steps")
            or health.get("status") != "ok"
            or not target.get("rollback_base_sha")
            or target["rollback_base_sha"] != health.get("gitSha")
            or not stats or stats["pending"] or stats["broken"]
            or stats["total"] != stats["applied"] or not target.get("migration_snapshot")):
        report.fail("scheduled backup policy not eligible; strict release-specific backup required")
        return

    directory = Path(env.cfg.get("attestation_dir", "/nonexistent"))
    manifest = directory / "scheduled-backup.manifest"
    signature = directory / "scheduled-backup.manifest.sig"
    signers = Path(env.cfg.get("allowed_signers", "/nonexistent"))
    try:
        for path in (manifest, signature, signers):
            require_protected(path)
        with manifest.open("rb") as stream:
            body = stream.read(65537)
        if not body or len(body) > 65536:
            raise ValueError("invalid recovery manifest length")
        verified = subprocess.run(
            ["ssh-keygen", "-Y", "verify", "-f", str(signers), "-I", "uat-backup",
             "-n", NAMESPACE, "-s", str(signature)],
            input=body, capture_output=True, timeout=30,
        )
        if verified.returncode:
            report.fail("scheduled backup signature is invalid")
            return
        data = {}
        for line in body.decode("utf-8").splitlines():
            key, value = line.split("=", 1)
            if key in data:
                raise ValueError("duplicate recovery field")
            data[key] = value
        if set(data) != FIELDS:
            raise ValueError("invalid recovery fields")
        created = dt.datetime.strptime(data["created_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
        age = (dt.datetime.now(dt.timezone.utc) - created).total_seconds() / 3600
        valid = (
            data["scope"] == "scheduled-v1"
            and data["restore_check"] == "PASS"
            and data["environment"] == env.name
            and data["host_id"] == env.host.host_id
            and data["db_container_id"] == env.inspect(env.cfg["db_container"], "{{.Id}}")
            and data["migration_snapshot"] == target["migration_snapshot"]
            and re.fullmatch(r"[0-9a-f]{64}", data["logical_db"])
            and data["logical_db"] == target.get("logical_db")
            and all(re.fullmatch(r"[0-9a-f]{64}", data[key]) for key in ("db_sha256", "media_sha256", "media_reference_snapshot"))
            and re.fullmatch(r"0|[1-9][0-9]{0,19}", data["media_reference_count"])
            and all(re.fullmatch(r"[1-9][0-9]{0,19}", data[key]) for key in ("db_bytes", "media_bytes"))
            and -0.1 <= age <= max_age
        )
    except (OSError, ValueError, UnicodeError, Refused, subprocess.TimeoutExpired):
        report.fail("scheduled backup proof missing, malformed or untrusted")
        return
    if not valid:
        report.fail("scheduled backup proof rejected: age, scope, restore or database identity mismatch")
        return
    # Bind confirmation to the exact verified bytes; do not re-read mutable proof
    # data between signature verification and confirmation construction.
    target["scheduled_backup_proof"] = hashlib.sha256(body).hexdigest()
    report.ok(f"verified scheduled off-host backup ({max(age, 0):.1f} h old, limit {max_age} h)")
    report.ok("application-only release; local dump remains mandatory")

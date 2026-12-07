#!/usr/bin/env bash
# Run only on the off-host backup machine, after a real isolated restore check.
# The restored migration inventory must come from that restored copy.
set -euo pipefail
umask 077

fail() { echo "ABORT: $*" >&2; exit 1; }
[[ $# -eq 8 && "$8" == --restore-check-passed ]] || fail "usage: $0 <db.sql.gz> <media.tar.gz> <restored-migrations> <restored-media-references.json> <signing-key> <db-container-id> <host-id> --restore-check-passed"
db="$1" media="$2" inventory="$3" references="$4" key="$5" db_id="$6" host="$7"
[[ -s "$db" && -s "$media" && -s "$inventory" && -s "$references" && -r "$key" ]] || fail "missing or empty backup inputs"
[[ "$db_id" =~ ^[0-9a-f]{64}$ && "$host" =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || fail "invalid host or database identity"
out="$(dirname "$db")/scheduled-backup.manifest"
[[ ! -e "$out" && ! -e "$out.sig" ]] || fail "use a fresh backup directory; existing evidence will not be overwritten"
gzip -t "$db" || fail "database dump corrupt"
gzip -dc "$db" | tail -n 20 | grep -q 'PostgreSQL database dump complete' || fail "database dump incomplete"
tar -tzf "$media" >/dev/null || fail "media archive corrupt"
tmp="$(mktemp -d "$(dirname "$db")/.recovery-proof.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
python3 - "$db" "$media" "$inventory" "$references" "$db_id" "$host" "$tmp/scheduled-backup.manifest" <<'PY'
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys
import tarfile
from urllib.parse import unquote
db, media, inventory, references, out = map(pathlib.Path, (sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[7]))
db_id, host = sys.argv[5:7]
names = inventory.read_text(encoding="utf-8").splitlines()
if not names or len(names) != len(set(names)) or len(names) > 5000 or any(not re.fullmatch(r"[0-9]{14}_[a-z0-9_]+", n) for n in names):
    raise SystemExit("invalid restored migration inventory")
snapshot = hashlib.sha256(("\n".join(sorted(names)) + "\nfailed=0").encode()).hexdigest()
def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def verified_capture(path, kind):
    receipt = json.loads(pathlib.Path(str(path) + ".capture.json").read_text(encoding="utf-8"))
    digest = sha(path)
    size = path.stat().st_size
    if (set(receipt) != {"kind", "capture_started_utc", "sha256", "bytes", "environment", "host_id", "db_container_id", "logical_db"}
            or receipt["kind"] != kind or receipt["sha256"] != digest or receipt["bytes"] != size):
        raise SystemExit("capture receipt does not match archive")
    if (receipt["environment"] != "prod" or receipt["host_id"] != host
            or receipt["db_container_id"] != db_id
            or not re.fullmatch(r"[0-9a-f]{64}", receipt["logical_db"])):
        raise SystemExit("capture source identity differs from expected production database")
    started = dt.datetime.strptime(receipt["capture_started_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    return started, digest, size, receipt["logical_db"]

db_date, db_sha, db_size, logical_db = verified_capture(db, "db")
media_date, media_sha, media_size, media_logical_db = verified_capture(media, "media")
if logical_db != media_logical_db:
    raise SystemExit("capture logical database identities differ")
dates = (db_date, media_date)
now = dt.datetime.now(dt.timezone.utc)
if any(not -0.1 <= (now - date).total_seconds() / 3600 <= 24 for date in dates):
    raise SystemExit("backup capture started outside the 24-hour recovery window")

# Validate the DB-derived canonical upload paths against the actual signed
# archive, not against an operator-supplied count or a different media tree.
urls = json.loads(references.read_text(encoding="utf-8"))
if not isinstance(urls, list) or any(not isinstance(url, str) for url in urls):
    raise SystemExit("invalid restored media reference inventory")
required = set()
for url in urls:
    marker = "/api/media/file/"
    if not url.startswith(marker):
        raise SystemExit("invalid canonical media reference")
    encoded = re.split(r"[?#]", url[len(marker):], maxsplit=1)[0]
    decoded = unquote(encoded, errors="strict").replace(chr(92), "/")
    segments = decoded.split("/")
    if not decoded or chr(0) in decoded or any(part in ("", ".", "..") for part in segments):
        raise SystemExit("invalid canonical media reference path")
    required.add("uploads/" + decoded)
with tarfile.open(media, "r|gz") as archive:
    members = set()
    for entry in archive:
        if entry.isfile() or entry.islnk():
            name = entry.name.removeprefix("./")
            if name in required:
                members.add(name)
missing = required - members
if missing:
    raise SystemExit(f"restored database references {len(missing)} missing canonical media files")
reference_snapshot = hashlib.sha256(json.dumps(sorted(required), ensure_ascii=True, separators=(",", ":")).encode()).hexdigest()

fields = {
    "scope": "scheduled-v1",
    "db_sha256": db_sha, "db_bytes": db_size,
    "media_sha256": media_sha, "media_bytes": media_size,
    "created_utc": min(dates).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "restore_check": "PASS", "environment": "prod", "host_id": host,
    "db_container_id": db_id, "logical_db": logical_db, "migration_snapshot": snapshot,
    "media_reference_snapshot": reference_snapshot, "media_reference_count": str(len(required)),
}
out.write_text("".join(f"{key}={value}\n" for key, value in fields.items()), encoding="utf-8")
PY
ssh-keygen -Y sign -f "$key" -n mamago-scheduled-recovery-v1 "$tmp/scheduled-backup.manifest" >/dev/null 2>&1 || fail "signing failed"
mv "$tmp/scheduled-backup.manifest" "$out"
mv "$tmp/scheduled-backup.manifest.sig" "$out.sig"
echo "Scheduled recovery proof created (not deployed): $out"

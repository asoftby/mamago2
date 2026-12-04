#!/usr/bin/env bash
# Run only on the off-host backup machine, after a real isolated restore check.
# The restored migration inventory must come from that restored copy.
set -euo pipefail
umask 077

fail() { echo "ABORT: $*" >&2; exit 1; }
[[ $# -eq 7 && "$7" == --restore-check-passed ]] || fail "usage: $0 <db.sql.gz> <media.tar.gz> <restored-migrations> <signing-key> <db-container-id> <host-id> --restore-check-passed"
db="$1" media="$2" inventory="$3" key="$4" db_id="$5" host="$6"
[[ -s "$db" && -s "$media" && -s "$inventory" && -r "$key" ]] || fail "missing or empty backup inputs"
[[ "$db_id" =~ ^[0-9a-f]{64}$ && "$host" =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || fail "invalid host or database identity"
out="$(dirname "$db")/scheduled-backup.manifest"
[[ ! -e "$out" && ! -e "$out.sig" ]] || fail "use a fresh backup directory; existing evidence will not be overwritten"
gzip -t "$db" || fail "database dump corrupt"
gzip -dc "$db" | tail -n 20 | grep -q 'PostgreSQL database dump complete' || fail "database dump incomplete"
tar -tzf "$media" >/dev/null || fail "media archive corrupt"
tmp="$(mktemp -d "$(dirname "$db")/.recovery-proof.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
python3 - "$db" "$media" "$inventory" "$db_id" "$host" "$tmp/scheduled-backup.manifest" <<'PY'
import datetime as dt
import hashlib
import pathlib
import re
import sys
db, media, inventory, out = map(pathlib.Path, (sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[6]))
db_id, host = sys.argv[4:6]
names = inventory.read_text(encoding="utf-8").splitlines()
if not names or len(names) != len(set(names)) or len(names) > 5000 or any(not re.fullmatch(r"[0-9]{14}_[a-z0-9_]+", n) for n in names):
    raise SystemExit("invalid restored migration inventory")
snapshot = hashlib.sha256(("\n".join(sorted(names)) + "\nfailed=0").encode()).hexdigest()
dates = [dt.datetime.fromtimestamp(p.stat().st_mtime, dt.timezone.utc) for p in (db, media)]
now = dt.datetime.now(dt.timezone.utc)
if any(not -0.1 <= (now - date).total_seconds() / 3600 <= 24 for date in dates):
    raise SystemExit("backup is outside the 24-hour recovery window")

def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

fields = {
    "scope": "scheduled-v1",
    "db_sha256": sha(db), "db_bytes": db.stat().st_size,
    "media_sha256": sha(media), "media_bytes": media.stat().st_size,
    "created_utc": min(dates).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "restore_check": "PASS", "environment": "prod", "host_id": host,
    "db_container_id": db_id, "migration_snapshot": snapshot,
}
out.write_text("".join(f"{key}={value}\n" for key, value in fields.items()), encoding="utf-8")
PY
ssh-keygen -Y sign -f "$key" -n mamago-scheduled-recovery-v1 "$tmp/scheduled-backup.manifest" >/dev/null 2>&1 || fail "signing failed"
mv "$tmp/scheduled-backup.manifest" "$out"
mv "$tmp/scheduled-backup.manifest.sig" "$out.sig"
echo "Scheduled recovery proof created (not deployed): $out"

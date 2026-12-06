#!/usr/bin/env bash
# Read-only producer on the source host. Header is emitted by the source, not
# assigned by the signer. Use a reviewed copy and an authenticated SSH channel.
set -euo pipefail
[[ $# -eq 1 && ( "$1" == db || "$1" == media ) ]] || exit 2
kind="$1"
# Fixed host configuration and project; do not accept source identity from caller.
read -r host project db < <(python3 - <<'PY'
import json, re
from pathlib import Path
p=Path("/etc/mamago-deploy/host.json")
s=p.stat()
if s.st_uid != 0 or s.st_mode & 0o022:
    raise SystemExit("unprotected source host configuration")
c=json.loads(p.read_text())
h, e=c["host_id"], c["environments"]["prod"]
if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,30}", h) or e["project"] != "prod" or e["db_container"] != "prod-db-1":
    raise SystemExit("unexpected production source configuration")
print(h, e["project"], e["db_container"])
PY
)
db_id="$(docker inspect --type container --format '{{.Id}}' "$db")"
[[ "$db_id" =~ ^[0-9a-f]{64}$ ]]
[[ "$(docker inspect --type container --format '{{index .Config.Labels "com.docker.compose.project"}}' "$db_id")" == "$project" ]]
[[ "$(docker inspect --type container --format '{{index .Config.Labels "com.docker.compose.service"}}' "$db_id")" == db ]]
[[ "$(docker inspect --type container --format '{{.State.Running}}' "$db_id")" == true ]]
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
logical_db="$(python3 -I "$script_dir/mamago_deploy/recovery_identity.py" "$db" "$project")"
[[ "$logical_db" =~ ^[0-9a-f]{64}$ ]]
app_id=""
if [[ "$kind" == media ]]; then
    app_id="$(docker inspect --type container --format '{{.Id}}' prod-app-1)"
    [[ "$app_id" =~ ^[0-9a-f]{64}$ ]]
    [[ "$(docker inspect --type container --format '{{index .Config.Labels "com.docker.compose.project"}}' "$app_id")" == "$project" ]]
    [[ "$(docker inspect --type container --format '{{index .Config.Labels "com.docker.compose.service"}}' "$app_id")" == app ]]
    # Inspect only mount metadata and a constant-result storage-root probe.
    # Do not print application environment values or Docker's full inspect.
    [[ "$(docker inspect --type container --format '{{.State.Running}}' "$app_id")" == true ]]
    [[ "$(docker inspect --type container --format '{{.Config.WorkingDir}}' "$app_id")" == /app ]]
    docker exec "$app_id" node -e '
      const path = require("node:path"), fs = require("node:fs");
      const configured = process.env.MEDIA_STORAGE_ROOT?.trim();
      const root = configured ? path.resolve(configured) : path.join(process.cwd(), "storage");
      if (root !== "/app/storage" || fs.realpathSync(root) !== root
          || !fs.statSync(root).isDirectory()) process.exit(1);
      fs.accessSync(root, fs.constants.W_OK);
    '
    volume_root="$(docker volume inspect --format '{{.Mountpoint}}' prod_mamago2_storage)"
    mount_options="$(docker inspect --type container --format '{{json .HostConfig.Mounts}}' "$app_id")"
    tmpfs_options="$(docker inspect --type container --format '{{json .HostConfig.Tmpfs}}' "$app_id")"
    docker inspect --type container --format '{{json .Mounts}}' "$app_id" | python3 -c '
import json, posixpath, sys
mounts = json.load(sys.stdin)
root = "/app/storage"
def overlaps(path):
    if not isinstance(path, str) or not path.startswith("/"):
        return False
    path = posixpath.normpath(path)
    return path == root or path.startswith(root + "/") or path == "/" or root.startswith(path.rstrip("/") + "/")
at_or_below = [m for m in mounts if overlaps(m["Destination"])]
configured = [m for m in (json.loads(sys.argv[2]) or []) if overlaps(m.get("Target"))]
if (len(at_or_below) != 1 or at_or_below[0].get("Type") != "volume"
        or at_or_below[0].get("Name") != "prod_mamago2_storage"
        or at_or_below[0]["Destination"] != root
        or at_or_below[0].get("RW") is not True
        or not sys.argv[1] or at_or_below[0].get("Source") != sys.argv[1]
        or any(overlaps(path) for path in (json.loads(sys.argv[3]) or {}))
        or any(m.get("ReadOnly") or (m.get("VolumeOptions") or {}).get("Subpath") for m in configured)):
    raise SystemExit("unapproved PROD media mount")
' "$volume_root" "$mount_options" "$tmpfs_options"
    [[ "$(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}}' prod_mamago2_storage)" == prod ]]
    [[ "$(docker volume inspect --format '{{index .Labels "com.docker.compose.volume"}}' prod_mamago2_storage)" == mamago2_storage ]]
fi
printf '{"kind":"%s","environment":"prod","host_id":"%s","db_container_id":"%s","logical_db":"%s"}\n' "$kind" "$host" "$db_id" "$logical_db"
if [[ "$kind" == db ]]; then
    docker exec "$db_id" sh -c 'unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE; exec timeout 1800 pg_dump -h /var/run/postgresql -p 5432 --lock-wait-timeout=60000 --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip -c
else
    docker exec "$app_id" timeout 1800 tar -C /app/storage -czf - .
    [[ "$(docker inspect --type container --format '{{.Id}}' prod-app-1)" == "$app_id" ]]
fi
[[ "$(docker inspect --type container --format '{{.Id}}' "$db")" == "$db_id" ]]
[[ "$(python3 -I "$script_dir/mamago_deploy/recovery_identity.py" "$db" "$project")" == "$logical_db" ]]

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
    python3 -I "$script_dir/mamago_deploy/recovery_identity.py" media
    [[ "$(docker inspect --type container --format '{{.Id}}' prod-app-1)" == "$app_id" ]]
fi
printf '{"kind":"%s","environment":"prod","host_id":"%s","db_container_id":"%s","logical_db":"%s"}\n' "$kind" "$host" "$db_id" "$logical_db"
if [[ "$kind" == db ]]; then
    python3 -I "$script_dir/mamago_deploy/recovery_identity.py" dump "$db_id" | gzip -c
else
    docker exec "$app_id" timeout 1800 tar -C /app/storage -czf - .
    python3 -I "$script_dir/mamago_deploy/recovery_identity.py" media
    [[ "$(docker inspect --type container --format '{{.Id}}' prod-app-1)" == "$app_id" ]]
fi
[[ "$(docker inspect --type container --format '{{.Id}}' "$db")" == "$db_id" ]]
[[ "$(python3 -I "$script_dir/mamago_deploy/recovery_identity.py" "$db" "$project")" == "$logical_db" ]]

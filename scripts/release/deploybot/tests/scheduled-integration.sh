#!/usr/bin/env bash
# Synthetic data ONLY. Called after the real DEV SSH regression rehearsal.
set -euo pipefail
[[ "${CI:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
src="$1" root="$2" keys="$3" repo="$4" old_sha="$5"
dev="$root/dev" prod="$root/prod"
python3 - "$dev" "$prod" <<'PYCONFIG'
from pathlib import Path
import sys
dev, prod = map(Path, sys.argv[1:])
env = (dev / ".env").read_text()
# DEV rollback may have left a different APP_VERSION; use the known base image.
lines = env.splitlines()
lines = ["APP_VERSION=dev-1" if line.startswith("APP_VERSION=") else line for line in lines]
env = "\n".join(lines) + "\n"
env = env.replace("APP_ENV=dev", "APP_ENV=prod").replace("POSTGRES_USER=dev", "POSTGRES_USER=prod").replace("POSTGRES_DB=dev", "POSTGRES_DB=prod").replace("postgresql://dev:", "postgresql://prod:").replace("@db:5432/dev", "@db:5432/prod")
(prod / ".env").write_text(env)
compose = (dev / "docker-compose.yml").read_text().replace("db_dev_data", "db_prod_data")
compose = compose.replace("  worker:\n", "    volumes: [mamago2_storage:/app/storage]\n  worker:\n")
compose += "  mamago2_storage:\n"
(prod / "docker-compose.yml").write_text(compose)
PYCONFIG
(cd "$prod" && docker compose up -d db >/dev/null 2>&1)
for _ in $(seq 1 60); do [[ "$(docker inspect --format '{{.State.Health.Status}}' prod-db-1)" == healthy ]] && break; sleep 2; done
[[ "$(docker inspect --format '{{.State.Health.Status}}' prod-db-1)" == healthy ]]
{
  echo 'create table "_prisma_migrations"(migration_name text, finished_at timestamptz, rolled_back_at timestamptz);'
  sed "s/.*/insert into \"_prisma_migrations\"(migration_name, finished_at) values ('&', now());/" "$src/releases/rc3-uat.migrations"
  echo "create table recovery_canary(value text); insert into recovery_canary values ('synthetic-prod-canary');"
  echo 'create table "MediaAsset" ("storageKey" text, "publicUrl" text, "deletedAt" timestamptz, "status" text);'
  echo "insert into \"MediaAsset\" values ('/api/media/file/recovery.txt', '/api/media/file/recovery.txt', null, 'ACTIVE');"
  echo "insert into \"MediaAsset\" values ('https://cdn.example.test/api/media/file/not-local.jpg', 'https://example.test/?next=/api/media/file/not-local2.jpg', null, 'ACTIVE');"
  echo "insert into \"MediaAsset\" values ('https://MAMAGO.BY/api/media/file/recovery.txt', 'https://mamago.by/?next=/api/media/file/not-local3.jpg', null, 'ACTIVE');"
} | docker exec -i prod-db-1 psql -q -v ON_ERROR_STOP=1 -U prod -d prod
(cd "$prod" && docker compose up -d --no-deps app worker >/dev/null 2>&1)
# Reject wrong root, missing mount and wrong volume before writing any archive.
# Recreate only the disposable app with each incorrect layout; source DB stays put.
correct_compose="$root/prod-correct.yml"
cp "$prod/docker-compose.yml" "$correct_compose"
for invalid in wrong-root missing-volume wrong-volume read-only tmpfs wrong-db; do
  python3 - "$correct_compose" "$prod/docker-compose.yml" "$invalid" <<'PYBAD'
from pathlib import Path
import sys
src, dst, kind = sys.argv[1:]
s = Path(src).read_text()
if kind == "wrong-root":
    s = s.replace("    volumes: [mamago2_storage:/app/storage]", "    environment: {MEDIA_STORAGE_ROOT: /app/other-storage}\n    volumes: [mamago2_storage:/app/storage]")
elif kind == "missing-volume":
    s = s.replace("    volumes: [mamago2_storage:/app/storage]\n", "")
elif kind == "read-only":
    s = s.replace("mamago2_storage:/app/storage]", "mamago2_storage:/app/storage:ro]")
elif kind == "tmpfs":
    s = s.replace("    volumes: [mamago2_storage:/app/storage]", "    tmpfs: [/app/storage/uploads]\n    volumes: [mamago2_storage:/app/storage]")
elif kind == "wrong-db":
    s = s.replace("    volumes: [mamago2_storage:/app/storage]", "    environment: {DATABASE_URL: 'postgresql://prod:synthetic_only@db:5432/other'}\n    volumes: [mamago2_storage:/app/storage]")
else:
    s = s.replace("mamago2_storage", "wrong_storage")
Path(dst).write_text(s)
PYBAD
  (cd "$prod" && docker compose up -d --no-deps app >/dev/null 2>&1)
  if python3 "$src/capture-recovery-artifact.py" media "$root/rejected-$invalid.tar.gz" bash "$src/capture-recovery-source.sh" media; then
    echo "invalid media layout accepted: $invalid" >&2; exit 1
  fi
  [[ ! -e "$root/rejected-$invalid.tar.gz" && ! -e "$root/rejected-$invalid.tar.gz.capture.json" ]]
  if [[ "$invalid" == wrong-db ]]; then
    if python3 "$src/capture-recovery-artifact.py" db "$root/rejected-wrong-db.sql.gz" bash "$src/capture-recovery-source.sh" db; then
      echo "invalid logical database accepted" >&2; exit 1
    fi
    [[ ! -e "$root/rejected-wrong-db.sql.gz" && ! -e "$root/rejected-wrong-db.sql.gz.capture.json" ]]
  fi
done
cp "$correct_compose" "$prod/docker-compose.yml"
(cd "$prod" && docker compose up -d --no-deps app >/dev/null 2>&1)
docker exec prod-app-1 sh -c 'mkdir -p /app/storage/uploads; printf synthetic-media-canary > /app/storage/uploads/recovery.txt'
for _ in $(seq 1 30); do
  if docker exec prod-app-1 node -e 'fetch("http://127.0.0.1:3000/api/health").then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))' >/dev/null 2>&1; then break; fi
  sleep 1
done
# This image deliberately fails if its migration executable is invoked.
sha="$(printf 'e%.0s' {1..40})"
digest="$(docker buildx imagetools inspect "$repo:prod-7" --format '{{json .Manifest.Digest}}' | tr -d '"')"
config="$(docker buildx imagetools inspect --raw "$repo:prod-7" | python3 -c 'import json,sys; print(json.load(sys.stdin)["config"]["digest"])')"
python3 - "$src/releases/rc3-uat.json" "$sha" "$old_sha" "$digest" "$config" <<'PYRELEASE' | sudo tee /etc/mamago-deploy/releases/prod-7.json >/dev/null
import json, sys
template, sha, old, digest, config = sys.argv[1:]
data = json.load(open(template))
data.update(id="prod-7", environments=["prod"], mode="standard", image_tag="prod-7", build_id="prod-7",
            source_sha=sha, image_digest=digest, config_digest=config, expected_pending=[], seed=False,
            backup_policy="scheduled", rollback_base_sha=old, require_attestation=True, rollback_compatible=True)
print(json.dumps(data))
PYRELEASE
work="$root/prod-attestation"
mkdir -m 700 "$work"
python3 "$src/capture-recovery-artifact.py" db "$work/db.sql.gz" bash "$src/capture-recovery-source.sh" db
python3 "$src/capture-recovery-artifact.py" media "$work/media.tar.gz" bash "$src/capture-recovery-source.sh" media
restore="$(docker run --rm -d --network none -e POSTGRES_USER=restore -e POSTGRES_DB=restore -e POSTGRES_PASSWORD=synthetic_only postgres:16-alpine)"
trap 'docker rm -f "$restore" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 60); do if docker exec "$restore" pg_isready -h 127.0.0.1 -U restore -d restore >/dev/null 2>&1; then break; fi; sleep 1; done
docker exec "$restore" pg_isready -h 127.0.0.1 -U restore -d restore >/dev/null
gzip -dc "$work/db.sql.gz" | docker exec -i "$restore" psql -X -q -v ON_ERROR_STOP=1 -U restore -d restore
[[ "$(docker exec "$restore" psql -X -At -U restore -d restore -c 'select value from recovery_canary')" == synthetic-prod-canary ]]
[[ "$(docker exec "$restore" psql -X -At -U restore -d restore -c 'select count(*) from public."_prisma_migrations" where finished_at is null and rolled_back_at is null')" == 0 ]]
docker exec "$restore" psql -X -At -U restore -d restore -c 'select migration_name from public."_prisma_migrations" where finished_at is not null and rolled_back_at is null order by migration_name' > "$work/restored.migrations"
diff -u <(sort "$src/releases/rc3-uat.migrations") <(sort "$work/restored.migrations")
mkdir "$work/restore-media"
tar -xzf "$work/media.tar.gz" -C "$work/restore-media"
[[ "$(cat "$work/restore-media/uploads/recovery.txt")" == synthetic-media-canary ]]
db_id="$(docker inspect --format '{{.Id}}' prod-db-1)"
# Query the actual isolated restore, deliberately introduce one missing
# canonical reference, then remove it before the successful proof.
docker exec "$restore" psql -X -q -v ON_ERROR_STOP=1 -U restore -d restore -c "insert into \"MediaAsset\" values ('/api/media/file/missing.txt', 'https://example.test/other.jpg', null, 'ACTIVE');"
docker exec -i "$restore" psql -X -At -v ON_ERROR_STOP=1 -U restore -d restore < "$src/restored-media-references.sql" > "$work/restored-media-references.json"
python3 - "$work/restored-media-references.json" <<'PYREF'
import json, sys
refs = json.load(open(sys.argv[1]))
assert refs.count("/api/media/file/recovery.txt") == 1 and not any("not-local" in r for r in refs), refs
PYREF
if bash "$src/make-scheduled-backup-attestation.sh" "$work/db.sql.gz" "$work/media.tar.gz" "$work/restored.migrations" "$work/restored-media-references.json" "$keys/signer" "$db_id" ci-host --restore-check-passed; then
  echo "missing media reference accepted" >&2; exit 1
fi
[[ ! -e "$work/scheduled-backup.manifest" ]]
docker exec "$restore" psql -X -q -v ON_ERROR_STOP=1 -U restore -d restore -c "delete from \"MediaAsset\" where \"storageKey\" = '/api/media/file/missing.txt';"
docker exec -i "$restore" psql -X -At -v ON_ERROR_STOP=1 -U restore -d restore < "$src/restored-media-references.sql" > "$work/restored-media-references.json"
python3 - "$work/restored-media-references.json" <<'PYREF'
import json, sys
refs = json.load(open(sys.argv[1]))
assert refs.count("/api/media/file/recovery.txt") == 1 and not any("not-local" in r for r in refs), refs
PYREF
bash "$src/make-scheduled-backup-attestation.sh" "$work/db.sql.gz" "$work/media.tar.gz" "$work/restored.migrations" "$work/restored-media-references.json" "$keys/signer" "$db_id" ci-host --restore-check-passed
before="$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' prod-db-1 dev-db-1 dev-app-1 dev-worker-1)"
prod_ssh() {
  ssh -p 2222 -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$keys/known_hosts" -i "$keys/prod" "$USER@127.0.0.1" "$*"
}
# A complete shadow migration history must not mask a missing public migration.
docker exec prod-db-1 psql -X -q -v ON_ERROR_STOP=1 -U prod -d prod -c 'CREATE SCHEMA shadow; CREATE TABLE shadow."_prisma_migrations" AS TABLE public."_prisma_migrations"; ALTER ROLE prod SET search_path TO shadow,public; DELETE FROM public."_prisma_migrations" WHERE migration_name=(SELECT min(migration_name) FROM public."_prisma_migrations");'
if prod_ssh preflight rel:prod-7 > "$work/rejected-shadow-schema.json"; then
  echo "shadow migration history accepted" >&2; exit 1
fi
python3 - "$work/rejected-shadow-schema.json" <<'PYSHADOW'
import json, sys
r = json.load(open(sys.argv[1]))
assert not r["ok"] and not r.get("fingerprint"), r
assert any("scheduled backup policy not eligible" in line for line in r["report"]), r
PYSHADOW
docker exec prod-db-1 psql -X -q -v ON_ERROR_STOP=1 -U prod -d prod -c 'INSERT INTO public."_prisma_migrations" SELECT * FROM shadow."_prisma_migrations" s WHERE NOT EXISTS (SELECT 1 FROM public."_prisma_migrations" p WHERE p.migration_name=s.migration_name); ALTER ROLE prod RESET search_path; DROP SCHEMA shadow CASCADE;'
for invalid in tmpfs wrong-db resolver hostname startup workdir; do
  python3 - "$correct_compose" "$prod/docker-compose.yml" "$invalid" <<'PYBAD'
from pathlib import Path
import sys
src, dst, kind = sys.argv[1:]
s = Path(src).read_text()
if kind == "resolver":
    s = s.replace("volumes: [mamago2_storage:/app/storage]", "volumes: [mamago2_storage:/app/storage, /etc/hosts:/etc/hosts:ro]")
elif kind in ("hostname", "startup", "workdir"):
    value = {"hostname": "    hostname: db",
             "startup": "    command: [sh, -c, 'echo unexpected-startup; exec node server.js']",
             "workdir": "    working_dir: /other\n    environment: {MEDIA_STORAGE_ROOT: /app/storage}"}[kind]
    s = s.replace("    volumes: [mamago2_storage:/app/storage]", value + "\n    volumes: [mamago2_storage:/app/storage]")
else:
    insertion = ("    tmpfs: [/app/storage/uploads]\n" if kind == "tmpfs" else
                 "    environment: {DATABASE_URL: 'postgresql://prod:synthetic_only@db:5432/other'}\n")
    s = s.replace("    volumes: [mamago2_storage:/app/storage]", insertion + "    volumes: [mamago2_storage:/app/storage]")
Path(dst).write_text(s)
PYBAD
  if prod_ssh preflight rel:prod-7 > "$work/rejected-candidate-$invalid.json"; then
    echo "invalid candidate $invalid accepted" >&2; exit 1
  fi
  python3 - "$work/rejected-candidate-$invalid.json" <<'PYREJECT'
import json, sys
r = json.load(open(sys.argv[1]))
assert not r["ok"] and not r.get("fingerprint"), r
PYREJECT
done
cp "$correct_compose" "$prod/docker-compose.yml"
preflight="$(prod_ssh preflight rel:prod-7)"
echo "$preflight" | python3 -c 'import json,sys; r=json.load(sys.stdin); assert r["ok"],r; assert "verified scheduled off-host backup" in r["facts"]["backup"],r'
fingerprint="$(echo "$preflight" | python3 -c 'import json,sys; print(json.load(sys.stdin)["fingerprint"])')"
opid="$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
prod_ssh submit-deploy rel:prod-7 "$fingerprint" "$opid" manual >/dev/null
result=""
for _ in $(seq 1 120); do
  result="$(prod_ssh result "$opid")"
  state="$(echo "$result" | python3 -c 'import json,sys; print(json.load(sys.stdin)["state"])')"
  [[ "$state" == running ]] || break
  sleep 1
done
echo "$result" | python3 -c 'import json,sys; r=json.load(sys.stdin); print("\n".join(r["report"])); assert r["state"]=="succeeded",r; assert any("migration job not started" in line for line in r["report"]),r'
[[ "$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' prod-db-1 dev-db-1 dev-app-1 dev-worker-1)" == "$before" ]]
[[ "$(docker inspect --format '{{.Config.Image}}' prod-app-1)" == "$repo@$digest" ]]
[[ "$(docker inspect --format '{{.Config.Image}}' prod-worker-1)" == "$repo@$digest" ]]
[[ "$(docker exec prod-db-1 psql -X -At -U prod -d prod -c 'select value from recovery_canary')" == synthetic-prod-canary ]]
[[ "$(docker exec prod-app-1 cat /app/storage/uploads/recovery.txt)" == synthetic-media-canary ]]
# With the new image running, verify rollback refuses a changed storage layout.
python3 - "$correct_compose" "$prod/docker-compose.yml" <<'PYROLL'
from pathlib import Path
import sys
s = Path(sys.argv[1]).read_text().replace("    volumes: [mamago2_storage:/app/storage]",
    "    tmpfs: [/app/storage/uploads]\n    volumes: [mamago2_storage:/app/storage]")
Path(sys.argv[2]).write_text(s)
PYROLL
if prod_ssh rollback-preflight > "$work/rejected-rollback.json"; then
  echo "unsafe scheduled rollback accepted" >&2; exit 1
fi
python3 - "$work/rejected-rollback.json" <<'PYROLL'
import json, sys
r = json.load(open(sys.argv[1]))
assert not r["ok"] and not r.get("fingerprint"), r
assert any("rollback media storage differs" in line for line in r["report"]), r
PYROLL
cp "$correct_compose" "$prod/docker-compose.yml"
preflight="$(prod_ssh rollback-preflight)"
fingerprint="$(echo "$preflight" | python3 -c 'import json,sys; r=json.load(sys.stdin); assert r["ok"],r; print(r["fingerprint"])')"
opid="$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
prod_ssh submit-rollback "$fingerprint" "$opid" manual >/dev/null
for _ in $(seq 1 120); do
  result="$(prod_ssh result "$opid")"
  state="$(echo "$result" | python3 -c 'import json,sys; print(json.load(sys.stdin)["state"])')"
  [[ "$state" == running ]] || break
  sleep 1
done
echo "$result" | python3 -c 'import json,sys; r=json.load(sys.stdin); print("\n".join(r["report"])); assert r["state"]=="succeeded",r; assert any("running fleet database and media storage verified" in line for line in r["report"]),r'
[[ "$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' prod-db-1 dev-db-1 dev-app-1 dev-worker-1)" == "$before" ]]
[[ "$(docker inspect --format '{{.Image}}' prod-app-1)" == "$(docker image inspect --format '{{.Id}}' "$repo:dev-1")" ]]
[[ "$(docker inspect --format '{{.Image}}' prod-worker-1)" == "$(docker image inspect --format '{{.Id}}' "$repo:dev-1")" ]]
[[ "$(docker exec prod-db-1 psql -X -At -U prod -d prod -c 'select value from recovery_canary')" == synthetic-prod-canary ]]
[[ "$(docker exec prod-app-1 cat /app/storage/uploads/recovery.txt)" == synthetic-media-canary ]]
echo "SCHEDULED INTEGRATION PASS: real source identity, PostgreSQL and media restore, signed proof, exact PROD-only deploy and rollback"

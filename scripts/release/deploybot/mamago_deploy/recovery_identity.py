"""Strict, read-only identity checks for the supported Compose PostgreSQL topology.

Only non-secret identity digests leave this module. Unsupported routing fails
closed to the existing release-specific policy. No application connection
strings are emitted in diagnostics or passed as command arguments.
"""
from __future__ import annotations

import hashlib
import json
import posixpath
import re
import subprocess
import sys
from urllib.parse import parse_qsl, unquote, urlsplit

DATABASE_SQL = """SELECT json_build_array(current_database(),
    (SELECT oid::text FROM pg_database WHERE datname=current_database()),
    (SELECT system_identifier::text FROM pg_control_system()))"""
# libpq treats -d as a connection string when it contains "=" or a URI.
# Reject anything except a plain supported database name BEFORE any client runs.
DB_GUARD = ('export LC_ALL=C; case "$POSTGRES_DB" in '
            '\'\'|[!A-Za-z0-9_]*|*[!A-Za-z0-9_.-]*) exit 42;; esac; '
            '[ "${#POSTGRES_DB}" -le 63 ] || exit 42; '
            'unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE; ')
DB_SOCKET = "-h /var/run/postgresql -p 5432"
DB_SCRIPT = (DB_GUARD +
             'exec psql -X ' + DB_SOCKET + ' -v ON_ERROR_STOP=1 '
             '-U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "$1"')
# Supported Prisma parameters cannot redirect the connection to another host,
# database or schema. Unknown options require the strict policy.
URL_OPTIONS = {"schema", "connection_limit", "pool_timeout", "connect_timeout",
               "socket_timeout", "sslmode", "statement_cache_size", "pgbouncer",
               "application_name", "sslaccept"}
ROUTING_KEYS = ("network_mode", "extra_hosts", "links", "external_links", "dns", "dns_search", "dns_opt")

def env_map(config):
    return dict(item.split("=", 1) for item in (config.get("Env") or []))

def db_url_matches(value, name):
    try:
        if not isinstance(value, str) or any(c.isspace() for c in value):
            return False
        url = urlsplit(value)
        if (url.scheme not in ("postgresql", "postgres") or url.hostname != "db"
                or url.port not in (None, 5432) or not url.username or url.fragment
                or unquote(url.path, errors="strict") != "/" + name):
            return False
        pairs = parse_qsl(url.query, keep_blank_values=True, strict_parsing=True) if url.query else []
        options = dict(pairs)
        return (len(options) == len(pairs) and set(options) <= URL_OPTIONS
                and options.get("schema", "public") == "public")
    except (ValueError, UnicodeError):
        return False

def source_identity(run, db, project, verify_live=True):
    """Return logical identity and prove live app/worker use the local DB."""
    def output(args):
        result = run(args, timeout=30)
        if result.returncode:
            raise ValueError("identity check failed")
        return result.stdout.strip()
    def inspect(container, fmt):
        return output(["docker", "inspect", "--type", "container", "--format", fmt, container])
    db_id = inspect(db, "{{.Id}}")
    if not re.fullmatch(r"[0-9a-f]{64}", db_id):
        raise ValueError("invalid source database container")
    ident = json.loads(output(["docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on",
                              db_id, "sh", "-c", DB_SCRIPT, "sh", DATABASE_SQL]))
    if (not isinstance(ident, list) or len(ident) != 3
            or not isinstance(ident[0], str) or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}", ident[0])
            or not all(isinstance(v, str) and re.fullmatch(r"[0-9]+", v) for v in ident[1:])):
        raise ValueError("invalid logical database identity")
    name = ident[0]
    network = project + "_default"
    db_networks = json.loads(inspect(db, "{{json .NetworkSettings.Networks}}"))
    if set(db_networks) != {network}:
        raise ValueError("unsupported database network")
    endpoint = db_networks[network]
    ip = endpoint.get("IPAddress")
    network_id = endpoint.get("NetworkID")
    if not ip or not network_id or "db" not in (endpoint.get("Aliases") or []):
        raise ValueError("database service alias unavailable")
    for service in (("app", "worker") if verify_live else ()):
        container = project + "-" + service + "-1"
        container_id = inspect(container, "{{.Id}}")
        if not re.fullmatch(r"[0-9a-f]{64}", container_id):
            raise ValueError("invalid source application identity")
        config = json.loads(inspect(container_id, "{{json .Config.Env}}"))
        if not db_url_matches(env_map({"Env": config}).get("DATABASE_URL"), name):
            raise ValueError("live application database differs")
        networks = json.loads(inspect(container_id, "{{json .NetworkSettings.Networks}}"))
        if set(networks) != {network} or networks[network].get("NetworkID") != network_id:
            raise ValueError("live application network differs")
        # Resolve inside the container, not from the host. Reject aliases
        # that also resolve to another endpoint (including /etc/hosts).
        output(["docker", "exec", container_id, "node", "-e",
                'require("node:dns").lookup("db",{all:true},(e,a)=>{if(e||!a.length||a.some(x=>x.address!==process.argv[1]))process.exit(1)})',
                ip])
        if inspect(container, "{{.Id}}") != container_id:
            raise ValueError("application replaced during identity check")
    if inspect(db, "{{.Id}}") != db_id:
        raise ValueError("database replaced during identity check")
    return name, hashlib.sha256(json.dumps(ident, separators=(",", ":")).encode()).hexdigest()

MEDIA_ROOT = "/app/storage"
MEDIA_VOLUME = "prod_mamago2_storage"
RESOLVER_PATHS = ("/etc/hosts", "/etc/resolv.conf", "/etc/nsswitch.conf",
                  "/etc/host.conf", "/etc/gai.conf", "/etc/ld.so.preload")

def overlaps(path, root):
    if not isinstance(path, str) or not path.startswith("/"):
        raise ValueError("unrecognized mount target")
    path = "/" + posixpath.normpath(path).lstrip("/")
    return path == root or path.startswith(root + "/") or path == "/" or root.startswith(path.rstrip("/") + "/")

def mount_targets(service, image_volumes):
    if service.get("volumes_from"):
        raise ValueError("unresolved volumes_from")
    targets = [m["target"] for m in service.get("volumes") or []]
    tmpfs = service.get("tmpfs") or []
    if isinstance(tmpfs, str):
        tmpfs = [tmpfs]
    targets += [m.split(":", 1)[0] for m in tmpfs]
    for key in ("configs", "secrets"):
        prefix = "/" if key == "configs" else "/run/secrets/"
        for m in service.get(key) or []:
            target = prefix + m if isinstance(m, str) else m.get("target") or prefix + m["source"]
            targets.append(target if target.startswith("/") else prefix + target)
    # Exact explicit Compose volumes replace the corresponding image VOLUME.
    explicit = {m["target"] for m in service.get("volumes") or []}
    targets += [path for path in image_volumes if path not in explicit]
    return targets

def live_media_matches(run, app="prod-app-1"):
    """Single read-only storage check used by capture, deploy and rollback."""
    def output(args):
        result = run(args, timeout=30)
        if result.returncode:
            raise ValueError("media probe failed")
        return result.stdout.strip()
    def inspect(container, fmt):
        return output(["docker", "inspect", "--type", "container", "--format", fmt, container])
    try:
        app_id = inspect(app, "{{.Id}}")
        if not re.fullmatch(r"[0-9a-f]{64}", app_id):
            return False
        if (inspect(app_id, '{{index .Config.Labels "com.docker.compose.project"}}') != "prod"
                or inspect(app_id, '{{index .Config.Labels "com.docker.compose.service"}}') != "app"
                or inspect(app_id, "{{.State.Status}}") != "running"
                or inspect(app_id, "{{.Config.WorkingDir}}") != "/app"):
            return False
        output(["docker", "exec", app_id, "node", "-e",
                'const p=require("node:path"),f=require("node:fs");'
                'const v=process.env.MEDIA_STORAGE_ROOT?.trim();'
                'const r=v?p.resolve(v):p.join(process.cwd(),"storage");'
                'if(r!=="/app/storage"||f.realpathSync(r)!==r||!f.statSync(r).isDirectory())process.exit(1);'
                'f.accessSync(r,f.constants.W_OK);'
                'const u=p.join(r,"uploads");try{const st=f.lstatSync(u);'
                'if(!st.isDirectory()||f.realpathSync(u)!==u)process.exit(1);'
                'f.accessSync(u,f.constants.W_OK)}catch(e){if(e.code!=="ENOENT")process.exit(1)}'])
        mounts = json.loads(inspect(app_id, "{{json .Mounts}}"))
        active = [m for m in mounts if overlaps(m["Destination"], MEDIA_ROOT)]
        host_mounts = json.loads(inspect(app_id, "{{json .HostConfig.Mounts}}")) or []
        configured = [m for m in host_mounts if overlaps(m["Target"], MEDIA_ROOT)]
        tmpfs = json.loads(inspect(app_id, "{{json .HostConfig.Tmpfs}}")) or {}
        def volume_info(fmt):
            return output(["docker", "volume", "inspect", "--format", fmt, MEDIA_VOLUME])
        source = volume_info("{{.Mountpoint}}")
        return (len(active) == 1 and active[0].get("Type") == "volume"
                and active[0].get("Name") == MEDIA_VOLUME and active[0].get("Destination") == MEDIA_ROOT
                and active[0].get("RW") is True and bool(source) and active[0].get("Source") == source
                and not any(overlaps(path, MEDIA_ROOT) for path in tmpfs)
                and all(not m.get("ReadOnly") and not (m.get("VolumeOptions") or {}).get("Subpath") for m in configured)
                and volume_info('{{index .Labels "com.docker.compose.project"}}') == "prod"
                and volume_info('{{index .Labels "com.docker.compose.volume"}}') == "mamago2_storage"
                and inspect(app, "{{.Id}}") == app_id)
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.TimeoutExpired):
        return False

def candidate_media_matches(config, defaults, working_dir, image_volumes):
    try:
        service = config["services"]["app"]
        values = service.get("environment") or {}
        configured = values.get("MEDIA_STORAGE_ROOT", defaults.get("MEDIA_STORAGE_ROOT"))
        cwd = service.get("working_dir") or working_dir
        effective = str(configured or "").strip() or (cwd.rstrip("/") + "/storage" if cwd else "")
        relevant = [m for m in service.get("volumes", []) if overlaps(m["target"], MEDIA_ROOT)]
        targets = [path for path in mount_targets(service, image_volumes) if overlaps(path, MEDIA_ROOT)]
        if len(relevant) != 1 or targets != [MEDIA_ROOT]:
            return False
        mount = relevant[0]
        declared = config["volumes"][mount["source"]]
        return (not ("MEDIA_STORAGE_ROOT" in values and configured is None)
                and cwd == "/app" and effective == MEDIA_ROOT and mount.get("type") == "volume"
                and mount.get("target") == MEDIA_ROOT and declared.get("name") == MEDIA_VOLUME
                and not mount.get("read_only") and not (mount.get("volume") or {}).get("subpath"))
    except (ValueError, KeyError, TypeError, AttributeError):
        return False

# Only the repository's reviewed web/worker startup contracts are supported.
# Trusted release images are still independently reviewed; this is not a
# sandbox for arbitrary images or arbitrary shell commands.
STARTUP_ENV_KEYS = {"NODE_OPTIONS", "NODE_PATH", "LD_PRELOAD", "LD_LIBRARY_PATH", "BASH_ENV", "ENV"}

def scheduled_startup_safe(config, image_cmd, image_entrypoint, working_dir, image_values, image_volumes):
    try:
        if image_entrypoint not in (None, [], ["docker-entrypoint.sh"], ["/usr/local/bin/docker-entrypoint.sh"]):
            return False
        for name in ("app", "worker"):
            service = config["services"][name]
            if service.get("entrypoint") is not None:
                return False
            if (service.get("working_dir") or working_dir) != "/app":
                return False
            command = service.get("command")
            if command is None:
                command = image_cmd
            allowed = (["./docker-entrypoint.sh"], ["node", "server.js"]) if name == "app" else (["node", "dist/worker/index.js"],)
            if command not in allowed:
                return False
            values = service.get("environment") or {}
            # Do not let an external loader or PATH override the reviewed startup.
            if "PATH" in values or any(values.get(key, image_values.get(key)) not in (None, "") for key in STARTUP_ENV_KEYS):
                return False
            # The only supported application mount is the approved data volume.
            # Do not allow code, executables, configuration or loader overlays.
            targets = mount_targets(service, image_volumes)
            if any(path != MEDIA_ROOT for path in targets) or (name == "worker" and targets):
                return False
        return True
    except (ValueError, KeyError, TypeError, AttributeError):
        return False

def candidate_db_matches(config, defaults, name, project, image_volumes=()):
    try:
        if config["name"] != project:
            return False
        services = config["services"]
        network = config["networks"]["default"]
        if network.get("name") != project + "_default" or network.get("external"):
            return False
        for service in ("db", "app", "worker"):
            current = services[service]
            if any(current.get(key) for key in ROUTING_KEYS):
                return False
            networks = current.get("networks") or {"default": None}
            if set(networks) != {"default"}:
                return False
            # A second service must not claim the database DNS alias, and
            # static addresses or network overrides are outside this policy.
            endpoint = networks.get("default") or {} if isinstance(networks, dict) else {}
            if (endpoint.get("ipv4_address") or endpoint.get("ipv6_address")
                    or (service != "db" and "db" in (endpoint.get("aliases") or []))):
                return False
            if service != "db":
                # Docker's own /etc/hosts can shadow db even without DNS overrides.
                hostname = current.get("hostname")
                if hostname is not None and (not isinstance(hostname, str)
                        or hostname.rstrip(".").lower().split(".", 1)[0] == "db"):
                    return False
                if any(overlaps(path, root) for path in mount_targets(current, image_volumes)
                       for root in RESOLVER_PATHS):
                    return False
                overrides = current.get("environment") or {}
                url = overrides.get("DATABASE_URL", defaults.get("DATABASE_URL"))
                if not db_url_matches(url, name):
                    return False
        return True
    except (ValueError, KeyError, TypeError, AttributeError):
        return False

def main():
    if sys.argv[1:] == ["media"]:
        def run(args, timeout):
            return subprocess.run(args, timeout=timeout, capture_output=True, text=True)
        return 0 if live_media_matches(run) else 1
    if len(sys.argv) == 3 and sys.argv[1] == "dump" and re.fullmatch(r"[0-9a-f]{64}", sys.argv[2]):
        # The producer has already authenticated the source; guard the name
        # again inside the exact container executing the dump.
        current = subprocess.run(["docker", "inspect", "--type", "container", "--format", "{{.Id}}", "prod-db-1"],
                                 timeout=30, capture_output=True, text=True)
        if current.returncode or current.stdout.strip() != sys.argv[2]:
            return 2
        script = DB_GUARD + f'exec timeout 1800 pg_dump {DB_SOCKET} --lock-wait-timeout=60000 --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
        return subprocess.run(["docker", "exec", sys.argv[2], "sh", "-c", script]).returncode
    if len(sys.argv) != 3 or sys.argv[1:] != ["prod-db-1", "prod"]:
        return 2
    try:
        def run(args, timeout):
            return subprocess.run(args, timeout=timeout, capture_output=True, text=True)
        _, digest = source_identity(run, sys.argv[1], sys.argv[2])
        print(digest)
        return 0
    except (ValueError, OSError, TypeError, KeyError, subprocess.TimeoutExpired):
        print("unverified PROD logical database identity", file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())

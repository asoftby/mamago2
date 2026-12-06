"""Strict, read-only identity checks for the supported Compose PostgreSQL topology.

Only non-secret identity digests leave this module. Unsupported routing fails
closed to the existing release-specific policy. No application connection
strings are emitted in diagnostics or passed as command arguments.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from urllib.parse import parse_qsl, unquote, urlsplit

DATABASE_SQL = """SELECT json_build_array(current_database(),
    (SELECT oid::text FROM pg_database WHERE datname=current_database()),
    (SELECT system_identifier::text FROM pg_control_system()))"""
DB_SCRIPT = ('unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE; '
             'exec psql -X -h /var/run/postgresql -p 5432 -v ON_ERROR_STOP=1 '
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
    ident = json.loads(output(["docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on",
                              db, "sh", "-c", DB_SCRIPT, "sh", DATABASE_SQL]))
    if (not isinstance(ident, list) or len(ident) != 3
            or not isinstance(ident[0], str) or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}", ident[0])
            or not all(isinstance(v, str) and re.fullmatch(r"[0-9]+", v) for v in ident[1:])):
        raise ValueError("invalid logical database identity")
    name = ident[0]
    db_id = inspect(db, "{{.Id}}")
    if not re.fullmatch(r"[0-9a-f]{64}", db_id):
        raise ValueError("invalid source database container")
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

def candidate_db_matches(config, defaults, name, project):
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
                overrides = current.get("environment") or {}
                url = overrides.get("DATABASE_URL", defaults.get("DATABASE_URL"))
                if not db_url_matches(url, name):
                    return False
        return True
    except (KeyError, TypeError, AttributeError):
        return False

def main():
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

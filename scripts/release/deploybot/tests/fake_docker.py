#!/usr/bin/env python3
"""Minimal docker stand-in for scenario tests; state in $FAKE_STATE, calls in $FAKE_STATE.log."""
import fcntl
import json
import os
import sys
import time

path = os.environ["FAKE_STATE"]
guard = open(path + ".guard", "a")
fcntl.flock(guard, fcntl.LOCK_EX)
state = json.load(open(path))
argv = sys.argv[1:]
with open(path + ".log", "a") as log:
    log.write(json.dumps(argv) + "\n")


def save():
    with open(path + ".tmp", "w") as stream:
        json.dump(state, stream)
    os.replace(path + ".tmp", path)


def option(name):
    return argv[argv.index(name) + 1] if name in argv else None


def container(name):
    found = state["containers"].get(name) or next((c for c in state["containers"].values() if c["Id"] == name), None)
    if found is None:
        sys.exit(1)
    return found


def switch(project, image_id, image_ref):
    for service in ("app", "worker"):
        state["containers"][f"{project}-{service}-1"].update(
            {"Image": image_id, "ImageRef": image_ref, "Status": "running", "RestartCount": 0})
    other = "prod" if project == "dev" else "dev"
    if state.get("worker_stays_old"):
        state["containers"][f"{project}-worker-1"]["Image"] = state["rollback_id"]
    if state.get("db_recreated_on_up"):
        state["containers"][f"{project}-db-1"]["Id"] = "e" * 64
    if state.get("other_env_changed_on_up"):
        state["containers"][f"{other}-app-1"]["StartedAt"] = "later"
    save()


if argv[:2] == ["volume", "inspect"]:
    print({"{{.Mountpoint}}": "/var/lib/docker/volumes/prod_mamago2_storage/_data",
           '{{index .Labels "com.docker.compose.project"}}': "prod",
           '{{index .Labels "com.docker.compose.volume"}}': "mamago2_storage"}[option("--format")])
elif argv[0] == "inspect":
    c = container(argv[-1])
    values = {
        "{{.Id}} {{.State.StartedAt}}": f"{c['Id']} {c['StartedAt']}",
        "{{.Id}}": c["Id"],
        "{{.Image}}": c.get("Image", ""),
        "{{json .Mounts}}": json.dumps(state.get("live_media_mounts", [{"Type": "volume", "Name": "prod_mamago2_storage", "Destination": "/app/storage", "RW": True, "Source": "/var/lib/docker/volumes/prod_mamago2_storage/_data"}])),
        "{{json .HostConfig.Mounts}}": json.dumps(state.get("live_host_mounts", [])),
        "{{json .HostConfig.Tmpfs}}": json.dumps(state.get("live_tmpfs", {})),
        "{{json .Config.Env}}": json.dumps(["DATABASE_URL=" + state.get("live_database_urls", {}).get(c["Id"], "postgresql://prod:synthetic_only@db:5432/prod")]),
        "{{json .NetworkSettings.Networks}}": json.dumps(state.get("live_networks", {}).get(c["Id"], {c["Project"] + "_default": {"NetworkID": "synthetic-network", "IPAddress": "172.20.0.2", "Aliases": ["db"]}})),

        "{{if .State.Health}}{{.State.Health.Status}}{{end}}": c.get("Health", ""),
        '{{index .Config.Labels "com.docker.compose.project"}}': c["Project"],
        '{{index .Config.Labels "com.docker.compose.service"}}': "app" if c["Id"] == state["containers"]["prod-app-1"]["Id"] else "worker",
        "{{.Config.WorkingDir}}": "/app",
        "{{.State.Status}}": c.get("Status", "running"),
        "{{.RestartCount}}": str(c.get("RestartCount", 0)),
        "{{.Config.Image}}": c.get("ImageRef", ""),
        "{{.Config.Image}} {{.State.Status}}": f"{c.get('ImageRef', '')} {c.get('Status', 'running')}",
        "{{.State.Health.Status}} since {{.State.StartedAt}}": f"{c.get('Health')} since {c['StartedAt']}",
    }
    print(values[option("--format")])
elif argv[:2] == ["image", "inspect"]:
    ref, fmt = argv[-1], option("--format")
    images = state["images"]
    if ref not in images and ref not in images.values():
        sys.exit(1)
    if fmt == "{{.Id}}":
        print(images.get(ref, ref))
    elif fmt == '{{index .Config.Labels "org.opencontainers.image.revision"}}':
        print(state.get("rollback_revision", "4" * 40) if ref == state["rollback_id"] else state["pulled_revision"])
    elif fmt == "{{json .Config}}":
        values = dict(state.get("rollback_image_defaults", {}) if ref == state["rollback_id"] else state.get("image_defaults", {}))
        if ref != state["rollback_id"] and "image_startup_seed" in state:
            values["MAMAGO_RUN_SYSTEM_SEED_ON_START"] = state["image_startup_seed"]
        startup = state.get("rollback_startup", {}) if ref == state["rollback_id"] else state.get("image_startup", {})
        print(json.dumps({"WorkingDir": "/app", "Cmd": ["./docker-entrypoint.sh"], "Entrypoint": ["docker-entrypoint.sh"],
                          "Env": [f"{k}={v}" for k, v in values.items()], **startup}))
    else:
        print(f"linux/amd64 {state['pulled_revision']} PATH=/bin\nBUILD_ID={state['pulled_build_id']}\n")
elif argv[0] == "ps":
    filters = [argv[i + 1] for i, a in enumerate(argv) if a == "--filter"]
    project = filters[0].split("=")[-1]
    if any("compose.oneoff=True" in f for f in filters):
        print("\n".join(state.get("oneoff", {}).get(project, [])))
    else:
        print("\n".join(c["Id"] for c in state["containers"].values() if c["Project"] == project))
elif argv[0] == "info":
    print("/")
elif argv[0] == "buildx":
    if state.get("registry_down"):
        sys.exit(1)
    ref = argv[-1] if "--raw" in argv else argv[3]
    if "--raw" in argv:
        print(json.dumps({"config": {"digest": state["registry_config"]}}))
    elif option("--format") == "{{json .Manifest.Digest}}":
        tag = ref.rsplit(":", 1)[-1]
        print(json.dumps(state.get("tags", {}).get(tag, state["registry_digest"])))
    else:
        print(json.dumps({"os": "linux", "architecture": "amd64", "config": {
            "Labels": {"org.opencontainers.image.revision": state["registry_revision"]}, "WorkingDir": "/app",
            "Cmd": ["./docker-entrypoint.sh"], "Entrypoint": ["docker-entrypoint.sh"],
            **state.get("image_startup", {}),
            "Env": [f"GIT_COMMIT_SHA={state['registry_revision']}", f"BUILD_ID={state['registry_build_id']}"] +
            (([f"{k}={v}" for k, v in state.get("image_defaults", {}).items()] + (["MAMAGO_RUN_SYSTEM_SEED_ON_START=" + state["image_startup_seed"]] if "image_startup_seed" in state else [])))}}))
elif argv[0] == "pull":
    if state.get("image_pull_fails"):
        sys.exit(1)
    state["images"][argv[1]] = state["pulled_id"]
    save()
elif argv[0] == "run":
    assert "--network" in argv and option("--network") == "none"
    assert "--read-only" in argv and "--cap-drop" in argv
    assert "--entrypoint" in argv and option("--entrypoint") == "/bin/sh"
    if state.get("inventory_read_fails"):
        sys.exit(1)
    print("\n".join(state.get("image_migrations", state["release_migrations"])))
elif argv[0] == "logs":
    print(state.get("worker_log", "[worker] started"))
elif argv[0] == "exec":
    if "node" in argv and any('require("node:dns").lookup' in a for a in argv):
        sys.exit(1 if state.get("wrong_db_dns") else 0)
    elif "pg_control_system()" in argv[-1]:
        print(json.dumps(state.get("logical_db_identity", ["prod", "16384", "123456789"])))
    elif "node" in argv and "realpathSync" in argv[-1]:
        sys.exit(1 if state.get("wrong_live_media_root") else 0)
    elif "node" in argv:
        project = argv[1].split("-")[0]
        image = state["containers"][f"{project}-app-1"]["Image"]
        print(json.dumps(state["health"].get(image, {"status": "error"})), end="")
    elif "pg_dump" in argv[-1]:
        if state.get("dump_hangs"):
            fcntl.flock(guard, fcntl.LOCK_UN)
            print("-- partial data", flush=True)
            time.sleep(state["dump_hangs"])
            sys.exit(0)
        print("partial" if state.get("dump_fails") else "-- data\n-- PostgreSQL database dump complete\n--")
    elif any("--single-transaction" in a for a in argv):
        # Allowlisted rollback data step: ["exec", db, "sh", "-c", script, "sh", sql, op, from, to]
        assert argv[1].endswith("-db-1") and "ON_ERROR_STOP=1" in argv[4]
        project = argv[1].split("-")[0]
        assert all(state["containers"][f"{project}-{s}-1"].get("Status") == "exited" for s in ("app", "worker")), \
            "data step must run only while app and worker are stopped"
        if state.get("data_step_fails"):
            sys.stderr.write("psql:<stdin>:22: ERROR:  canceling statement due to lock timeout\n")
            sys.exit(3)
        moved = state.get("new_type_notifications", 0)
        state.setdefault("data_steps", []).append({"op": argv[7], "from": argv[8], "to": argv[9], "moved": moved})
        state["new_type_notifications"] = 0
        save()
        print(f"REMAPPED BOOKING_SUBMITTED={moved}\nREMAPPED_TOTAL={moved}" if moved else "REMAPPED_TOTAL=0")
    else:
        if state.get("db_query_fails"):
            sys.exit(1)
        if '"Notification"' in argv[-1]:
            print(state.get("new_type_notifications", 0))
        else:
            print(state.get("broken_migrations", 0) if "count(*)" in argv[-1] else "\n".join(state["applied"]))
elif argv[0] == "compose":
    project = option("--project-name")
    assert project in ("dev", "prod")
    files = [argv[i + 1] for i, a in enumerate(argv) if a == "-f"]
    pinned = open(files[1]).read().split('image: "')[1].split('"')[0] if len(files) > 1 else None
    if "config" in argv:
        services = json.loads(json.dumps(state["compose"]))
        if pinned:
            for name in ("app", "worker", "migrate"):
                services[name]["image"] = pinned
            if state.get("override_touches_db"):
                services["db"]["image"] = "postgres:17"
        if project == "prod":
            services["app"]["volumes"] = state.get("candidate_media_mounts", [{"type": "volume", "source": "mamago2_storage", "target": "/app/storage"}])
        print(json.dumps({"name": project, "services": services, "volumes": {"mamago2_storage": {"name": "prod_mamago2_storage"}} if project == "prod" else {},
                          "networks": {"default": {"name": "prod_default"}} if project == "prod" else {}}))
    elif "logs" in argv:
        print("user a.person@example.by phone +375 29 123-45-67 DATABASE_URL=postgresql://u:topsecret@db/x ok")
    elif "run" in argv:
        assert "--no-deps" in argv
        if argv[-1] == "migrate":
            if state.get("migration_slow"):
                fcntl.flock(guard, fcntl.LOCK_UN)
                time.sleep(state["migration_slow"])
                sys.exit(0)
            if state.get("migration_fails"):
                sys.exit(1)
            state["applied"] = sorted(set(state["applied"]) | set(state["release_migrations"]))
            save()
        else:
            assert argv[-3:] == ["app", "pnpm", "db:seed:system"]
    elif "stop" in argv or "start" in argv:
        assert argv[-2:] == ["app", "worker"]
        verb = "stop" if "stop" in argv else "start"
        if state.get(f"{verb}_fails"):
            sys.exit(1)
        for service in ("app", "worker"):
            state["containers"][f"{project}-{service}-1"]["Status"] = "exited" if verb == "stop" else "running"
        save()
    elif "up" in argv:
        assert "--no-deps" in argv and argv[-2:] == ["app", "worker"]
        if state.get("up_fails"):
            sys.exit(1)
        ids = state["images"]
        image = ids.get(pinned, pinned if pinned in ids.values() else state["pulled_id"])
        if state.get("up_fail_count", 0) > 0:  # the next N switches fail
            state["up_fail_count"] -= 1
            if state.get("up_partial"):  # app already recreated with the new image, worker not
                state["containers"][f"{project}-app-1"].update({"Image": image, "ImageRef": pinned, "Status": "running"})
            save()
            sys.exit(1)
        switch(project, image, pinned)
    else:
        sys.exit(2)
else:
    sys.exit(2)

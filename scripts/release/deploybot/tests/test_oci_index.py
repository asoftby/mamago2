"""Regression tests for digest-pinned OCI indexes and classic Docker image IDs."""
import json
import subprocess
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mamago_deploy.executor import Report, check_registry, pinned_config_digest, resolve_target

INDEX = "sha256:" + "1" * 64
CHILD = "sha256:" + "2" * 64
CONFIG = "sha256:" + "3" * 64
WRONG = "sha256:" + "4" * 64
SHA = "a" * 40
REPO = "ghcr.io/asoftby/mamago2"


class OciIndexTests(unittest.TestCase):
    def setUp(self):
        self.env = SimpleNamespace(repo=REPO)
        self.parent = {
            "mediaType": "application/vnd.oci.image.index.v1+json",
            "manifests": [
                {"digest": CHILD, "platform": {"os": "linux", "architecture": "amd64"}},
                {"digest": WRONG, "platform": {"os": "unknown", "architecture": "unknown"}},
            ],
        }
        self.child = {"config": {"digest": CONFIG}}
        self.calls = []

    def sh(self, argv, **_kwargs):
        self.calls.append(argv)
        if "--raw" in argv:
            manifest = self.parent if argv[-1] == f"{REPO}@{INDEX}" else self.child if argv[-1] == f"{REPO}@{CHILD}" else {}
            return subprocess.CompletedProcess(argv, 0, json.dumps(manifest), "")
        template = argv[-1]
        if template == "{{json .Manifest.Digest}}":
            return subprocess.CompletedProcess(argv, 0, json.dumps(INDEX), "")
        if template == "{{json .Image}}":
            image = {
                "os": "linux", "architecture": "amd64",
                "config": {
                    "Labels": {"org.opencontainers.image.revision": SHA},
                    "Env": ["GIT_COMMIT_SHA=" + SHA, "BUILD_ID=dev-1340"],
                },
            }
            return subprocess.CompletedProcess(argv, 0, json.dumps(image), "")
        raise AssertionError(f"unexpected registry request: {argv}")

    def test_index_uses_only_amd64_child_at_pinned_digest(self):
        with patch("mamago_deploy.executor.sh", self.sh):
            self.assertEqual(pinned_config_digest(self.env, INDEX), CONFIG)
        self.assertEqual([a[-1] for a in self.calls if "--raw" in a],
                         [f"{REPO}@{INDEX}", f"{REPO}@{CHILD}"])

    def test_single_image_manifest_still_supported(self):
        self.parent = {"config": {"digest": CONFIG}}
        with patch("mamago_deploy.executor.sh", self.sh):
            self.assertEqual(pinned_config_digest(self.env, INDEX), CONFIG)
        self.assertEqual(len(self.calls), 1)

    def test_ambiguous_and_missing_platform_fail_closed(self):
        for manifests in (
            [],
            [{"digest": CHILD, "platform": {"os": "linux", "architecture": "arm64"}}],
            [self.parent["manifests"][0], self.parent["manifests"][0]],
            [{"digest": "not-a-digest", "platform": {"os": "linux", "architecture": "amd64"}}],
        ):
            with self.subTest(manifests=manifests):
                self.parent = {"manifests": manifests}
                with patch("mamago_deploy.executor.sh", self.sh):
                    self.assertEqual(pinned_config_digest(self.env, INDEX), "")

    def test_dev_tag_records_platform_config_digest(self):
        env = SimpleNamespace(repo=REPO, name="dev", cfg={"tag_deploy": True})
        with patch("mamago_deploy.executor.sh", self.sh):
            target = resolve_target(env, "tag:dev-1340")
        self.assertEqual(target["image_digest"], INDEX)
        self.assertEqual(target["config_digest"], CONFIG)

    def test_registry_accepts_exact_config_and_refuses_drift(self):
        target = {
            "image_digest": INDEX, "ref_tag": "dev-1340", "config_digest": CONFIG,
            "source_sha": SHA, "build_id": "dev-1340",
        }
        with patch("mamago_deploy.executor.sh", self.sh):
            report = Report()
            check_registry(self.env, report, target)
            self.assertEqual(report.failures, 0, report.lines)
            report = Report()
            check_registry(self.env, report, {**target, "config_digest": WRONG})
            self.assertGreater(report.failures, 0)
            self.assertTrue(any("mismatch" in line for line in report.lines))


if __name__ == "__main__":
    unittest.main()

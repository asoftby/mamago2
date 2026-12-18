import importlib.util
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
spec = importlib.util.spec_from_file_location("prepare_prod_release", ROOT / "prepare-prod-release.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

A = "20261201000000_first"
B = "20261202000000_second"


class PrepareReleaseTests(unittest.TestCase):
    def metadata(self, target=None, applied=None):
        target = {A} if target is None else target
        applied = {A} if applied is None else applied
        result = {"dev_tag": "dev-1413", "source_sha": "a" * 40,
                  "previous_prod_sha": "b" * 40, "image_digest": "sha256:" + "c" * 64,
                  "target_inventory_sha256": module.inventory_hash(target),
                  "applied_inventory_sha256": module.inventory_hash(applied)}
        result["rollback_evidence"] = {
            k: result[k] for k in {"source_sha", "previous_prod_sha", "image_digest"} | module.INVENTORY_FIELDS
        }
        result["rollback_evidence"].update(compatible=True, data_steps=[])
        return result

    def test_stage_validated_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as work:
            output = Path(work) / "candidate"
            self.assertEqual(module.stage(self.metadata({A, B}, {A}), {A, B}, {A}, output), "prod-1413")
            loaded = module.load_release(output, "prod-1413")
            self.assertEqual(loaded["expected_pending"], [B])
            self.assertEqual(loaded["migrations"], [A, B])
            self.assertTrue(loaded["require_attestation"])
            self.assertFalse(loaded["seed"])
            with self.assertRaises(FileExistsError):
                module.stage(self.metadata({A, B}, {A}), {A, B}, {A}, output)

    def test_no_pending(self):
        self.assertEqual(module.prepare(self.metadata(), {A}, {A})["expected_pending"], [])

    def test_invalid_inputs(self):
        for key, value in (("dev_tag", "dev"), ("source_sha", "main"), ("image_digest", "latest")):
            metadata = self.metadata()
            metadata[key] = value
            with self.assertRaises(ValueError):
                module.prepare(metadata, {A}, {A})
        for key, value in (("compatible", False), ("previous_prod_sha", "d" * 40),
                           ("image_digest", "sha256:" + "e" * 64), ("source_sha", "e" * 40)):
            metadata = self.metadata()
            metadata["rollback_evidence"][key] = value
            with self.assertRaises(ValueError):
                module.prepare(metadata, {A}, {A})
        with self.assertRaises(ValueError):
            module.prepare(self.metadata({A}, {A, B}), {A}, {A, B})
        with self.assertRaises(ValueError):
            module.inventory(A + "\n" + A)
        with self.assertRaises(ValueError):
            module.inventory("")

    def test_empty_applied_and_digest_binding(self):
        self.assertEqual(module.inventory("", allow_empty=True), set())
        self.assertEqual(module.prepare(self.metadata({A}, set()), {A}, set())["expected_pending"], [A])
        with self.assertRaisesRegex(ValueError, "inventory digest mismatch"):
            module.prepare(self.metadata(), {A, B}, {A})
        metadata = self.metadata()
        metadata["extra"] = True
        with self.assertRaises(ValueError):
            module.prepare(metadata, {A}, {A})

    def test_reject_unknown_and_duplicate_steps(self):
        known = {"id": "notification-types-to-system-info-v1", "to_source_sha": "b" * 40}
        for steps in ([{"id": [], "to_source_sha": "b" * 40}], [dict(known, id="unknown")], [known, known]):
            metadata = self.metadata()
            metadata["rollback_evidence"]["data_steps"] = steps
            with self.assertRaises(ValueError):
                module.prepare(metadata, {A}, {A})
        metadata = self.metadata()
        metadata["rollback_evidence"]["data_steps"] = [known]
        self.assertEqual(module.prepare(metadata, {A}, {A})["rollback_data_steps"], [known])

    def test_failed_stage_never_exposes_final_name(self):
        with tempfile.TemporaryDirectory() as work:
            output = Path(work) / "candidate"
            with patch.object(module, "load_release", side_effect=ValueError("validation failure")):
                with self.assertRaises(ValueError):
                    module.stage(self.metadata(), {A}, {A}, output)
            self.assertFalse(output.exists())
            self.assertEqual(list(Path(work).iterdir()), [])
            output.mkdir()
            with self.assertRaises(FileExistsError):
                module.stage(self.metadata(), {A}, {A}, output)
            self.assertEqual(list(output.iterdir()), [])

    def test_wrong_rollback_baseline(self):
        metadata = self.metadata()
        metadata["rollback_evidence"]["data_steps"] = [{"id": "notification-types-to-system-info-v1",
                                                       "to_source_sha": "d" * 40}]
        with self.assertRaises(ValueError):
            module.prepare(metadata, {A}, {A})


if __name__ == "__main__":
    unittest.main()

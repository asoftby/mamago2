"""Exercise the actual shell guard, without a Docker daemon or real data."""
import os
import subprocess
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mamago_deploy.recovery_identity import DB_GUARD

class DatabaseNameTests(unittest.TestCase):
    def test_connection_strings_and_invalid_names_are_rejected_before_client(self):
        for name in ("", "postgresql://db/prod", "dbname=prod host=other", "x=y", "-x", "a" * 64, "db name", "é"):
            with self.subTest(name=name):
                result = subprocess.run(["sh", "-c", DB_GUARD + "printf CLIENT_RAN"],
                                        env={**os.environ, "POSTGRES_DB": name}, capture_output=True, text=True)
                self.assertEqual(result.returncode, 42, result)
                self.assertEqual(result.stdout, "")

    def test_plain_name_and_canonical_route(self):
        for name in ("prod", "mamago2", "prod_v2", "prod.backup-1"):
            with self.subTest(name=name):
                result = subprocess.run(["sh", "-c", DB_GUARD + 'test -z "$PGHOST$PGPORT$PGSERVICE" && printf CLIENT_RAN'],
                                        env={**os.environ, "POSTGRES_DB": name, "PGHOST": "other", "PGPORT": "5433", "PGSERVICE": "other"},
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result)
                self.assertEqual(result.stdout, "CLIENT_RAN")

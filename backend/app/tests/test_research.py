"""Synthetic records exercise methods without network calls or a running database."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

from app.research.evidence import digest, instant, valid_imo
from app.research.study import run

START = "2026-01-01T00:00:00Z"
END = "2026-01-31T23:59:59Z"
LATE = "2026-02-01T00:00:00Z"
IMO = "1234567"
RADIO = "111000111"


def observation(n, *, position=False, when=START, fetched=None, key=None, **changes):
    if position:
        source, kind = "OCEANS-X", "vessel_position"
        data = {"vesselParticulars": {"imoNumber": IMO}, "mmsiNumber": RADIO,
                "latitudeDegrees": 1.25, "longitudeDegrees": 103.8, "timeStamp": when}
    else:
        source, kind = "OpenSanctions", "sanctions_record"
        data = {"id": key or str(n), "schema": "Vessel", "imo": "IMO " + IMO,
                "topics": ["mare.detained"], "datasets": ["test"]}
    data.update(changes)
    return {"source": source, "observation_type": kind, "source_record_id": key or str(n),
            "id": n, "observed_at": when, "fetched_at": fetched or when,
            "raw_payload": data, "payload_hash": digest(data)}


def analyze(*rows):
    return run(rows, start=instant(START), cutoff=instant(END))


class ResearchTests(unittest.TestCase):
    def setUp(self):
        self.ship = observation(1, position=True)
        self.profile = observation(2)

    def test_imo_checksum(self):
        self.assertTrue(valid_imo(IMO))
        for bad in ("1234568", "0000000", "1", "", "１２３４５６７"):
            self.assertFalse(valid_imo(bad))

    def test_identity_is_independent_of_topic(self):
        report = analyze(self.ship, self.profile)
        row = report["observations"][0]
        self.assertEqual(row["identity"], "exact_imo")
        self.assertEqual(row["candidates"][0]["record_types"], ["detention"])
        self.assertEqual(row["candidates"][0]["period"], "unknown")
        self.assertEqual(len(report["evidence"]), 2)
        self.assertNotIn("raw_payload", json.dumps(report))

    def test_missing_imo_and_shared_name(self):
        ship = observation(1, position=True, vesselParticulars={}, name="TEST")
        result = analyze(ship, observation(2, caption="TEST"))
        self.assertEqual(result["observations"][0]["identity"], "no_link")
        other = observation(2, mmsi=RADIO, topics="sanction;mare.detained")
        row = analyze(ship, other)["observations"][0]
        self.assertEqual(row["identity"], "possible")
        self.assertEqual(row["candidates"][0]["record_types"], ["detention", "sanctions_topic"])

    def test_missing_data_is_explicit(self):
        ship = observation(1, position=True, vesselParticulars={}, mmsiNumber="0")
        self.assertEqual(analyze(ship)["observations"][0]["identity"], "insufficient_id")
        self.assertEqual(analyze(self.ship)["observations"][0]["identity"], "no_profiles")
        self.assertEqual(analyze()["summary"]["positions"], 0)

    def test_conflicting_radio_id_does_not_confirm_either_candidate(self):
        report = analyze(self.ship, self.profile, observation(3, imo="9872901", mmsi=RADIO))
        row = report["observations"][0]
        self.assertEqual(row["identity"], "conflict")
        self.assertEqual([p["identity"] for p in row["candidates"]], ["conflict", "conflict"])

    def test_same_radio_different_hulls_in_cohort(self):
        other = observation(3, position=True, vesselParticulars={"imoNumber": "9872901"})
        report = analyze(self.ship, other, self.profile)
        self.assertEqual(report["observations"][0]["identity"], "conflict")
        self.assertEqual(sum(report["summary"]["identity"].values()), 2)

    def test_duplicate_profiles_preserved(self):
        row = analyze(self.ship, self.profile, observation(3))["observations"][0]
        self.assertEqual(row["identity"], "possible")
        self.assertEqual(len(row["candidates"]), 2)

    def test_date_bounds(self):
        for start, end, expected in [
            ("2026-01-01", "2026-01-30", "ended"),
            ("2026-01-01", "2026-01-31", "within_reported_period"),
            ("2026-02-01", None, "not_started"),
            ("2026-01-01", None, "unknown"),
        ]:
            record = observation(2, start_date=start, end_date=end)
            pair = analyze(self.ship, record)["observations"][0]["candidates"][0]
            self.assertEqual(pair["period"], expected)
        with self.assertRaises(ValueError):
            analyze(observation(2, start_date="2026-01-31", end_date="2026-01-01"))

    def test_no_lookahead(self):
        base = analyze(self.ship, self.profile)
        late = observation(3, key="2", fetched=LATE, topics=["sanction"])
        future = observation(4, when=LATE, fetched=START)
        self.assertEqual(base, analyze(self.ship, self.profile, late, future))

    def test_revision_tie_and_order_invariance(self):
        new = observation(3, key="2", topics=["sanction"])
        report = analyze(self.ship, new, self.profile)
        self.assertEqual(report, analyze(self.profile, self.ship, new, new))
        self.assertEqual(report["manifest"]["superseded_ids"], [2])
        self.assertEqual(report["observations"][0]["candidates"][0]["evidence_id"], 3)
        a = analyze(self.profile)["manifest"]
        b = analyze(observation(2, topics=["sanction"]))["manifest"]
        self.assertNotEqual(a["input_sha256"], b["input_sha256"])

    def test_exclusions_and_denominators(self):
        prior = observation(4, position=True, when="2025-12-31T00:00:00Z")
        report = analyze(prior, self.ship, observation(2, schema="Organization"), observation(3, when=END))
        self.assertEqual(len(report["manifest"]["excluded"]), 2)
        self.assertEqual(report["summary"]["identity"]["exact_imo"], 1)
        self.assertEqual(report["summary"]["profiles"], 1)

    def test_reject_corrupt_records(self):
        for row in [
            dict(self.ship, payload_hash="wrong"), dict(self.ship, source="Other"),
            dict(self.ship, observed_at="2026-01-01"), dict(self.profile, source_record_id=""),
            observation(1, position=True, latitudeDegrees="NaN"),
            observation(1, position=True, longitudeDegrees=181),
            observation(1, position=True, timeStamp=None),
            observation(1, position=True, imo="9872901"),
        ]:
            with self.subTest(row=row), self.assertRaises(ValueError):
                analyze(row)
        with self.assertRaises(ValueError):
            analyze(self.ship, observation(1))
        with self.assertRaises(ValueError):
            run([], start=instant(END), cutoff=instant(START))

    def test_cli(self):
        args = [sys.executable, "-m", "app.research", "--start", START, "--cutoff", END]
        for data in [json.dumps(self.ship), "bad json"]:
            proc = subprocess.run(args, input=data, capture_output=True, text=True,
                                  cwd=Path(__file__).resolve().parents[2])
            if data == "bad json":
                self.assertNotEqual(proc.returncode, 0)
                self.assertFalse(proc.stdout)
            else:
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertEqual(json.loads(proc.stdout), json.loads(json.dumps(analyze(self.ship))))

    def test_clock_offsets_and_bounds(self):
        same_time = observation(1, position=True, when="2026-01-01T08:00:00+08:00")
        report = analyze(same_time)
        self.assertEqual(report["summary"]["positions"], 1)
        self.assertEqual(report["evidence"][0]["observed_at"], instant(START).isoformat())
        with self.assertRaises(ValueError):
            instant("2026-01-01T08:00:00")

    def test_reconciliation_and_revision_precedence(self):
        newer = observation(3, key="2", fetched=END, topics=["sanction"])
        older = observation(9, key="2", fetched=START)
        org = observation(4, schema="Organization")
        result = analyze(self.ship, newer, older, org)
        manifest, counts = result["manifest"], result["summary"]
        self.assertEqual(manifest["superseded_ids"], [9])
        self.assertEqual(manifest["available_observations"], counts["positions"] + counts["profiles"]
                         + len(manifest["superseded_ids"]) + len(manifest["excluded"]))
        self.assertEqual(sum(counts["identity"].values()), counts["positions"])

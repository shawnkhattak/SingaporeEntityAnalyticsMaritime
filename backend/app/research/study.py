"""Deterministic linkage. The unit of analysis is a position observation."""
from collections import Counter, defaultdict
from datetime import date, datetime
from typing import Iterable

from .evidence import (
    POSITION, Contact, Profile, Reference, digest, instant, oceans, sanctions, valid_imo, valid_mmsi,
)

METHOD = "seam.linkage.v1"
STATES = ("exact_imo", "possible", "conflict", "no_link", "insufficient_id", "no_profiles")


def period(p: Profile, day: date) -> str:
    if p.end and p.end < day:
        return "ended"
    if p.start and p.start > day:
        return "not_started"
    return "within_reported_period" if p.start and p.end else "unknown"


def select(rows: Iterable[dict], cutoff: datetime):
    """Retain revisions known at cutoff. Reject ambiguous database identities."""
    revisions = {}
    seen = {}
    for n, row in enumerate(rows, 1):
        try:
            if instant(row["fetched_at"]) > cutoff or instant(row["observed_at"]) > cutoff:
                continue
            ref = Reference.read(row)
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError(f"input row {n}: {exc}") from exc
        if ref.id in seen and seen[ref.id] != ref:
            raise ValueError(f"observation ID {ref.id} reused")
        seen[ref.id] = ref
        key = ref.source, ref.observation_type, ref.source_record_id
        # The database key disambiguates equal capture times within this export.
        if key not in revisions or ref > revisions[key][0]:
            revisions[key] = ref, row["raw_payload"]
    return sorted(revisions.values(), key=lambda r: r[0]), sorted(seen.values())


def quality(row: Contact | Profile) -> list[str]:
    flags = []
    if not valid_imo(row.imo):
        flags.append("invalid_imo" if row.imo else "missing_imo")
    if not valid_mmsi(row.mmsi):
        flags.append("invalid_mmsi" if row.mmsi else "missing_mmsi")
    return flags


class Index:
    def __init__(self, profiles: list[Profile], contacts: list[Contact]):
        self.profiles = profiles
        self.imo = defaultdict(set)
        self.mmsi = defaultdict(set)
        self.hulls = defaultdict(set)
        for p in profiles:
            if valid_imo(p.imo):
                self.imo[p.imo].add(p)
            if valid_mmsi(p.mmsi):
                self.mmsi[p.mmsi].add(p)
        for row in [*profiles, *contacts]:
            if valid_imo(row.imo) and valid_mmsi(row.mmsi):
                self.hulls[row.mmsi].add(row.imo)

    def evaluate(self, c: Contact, day: date) -> dict:
        by_imo, by_radio = self.imo[c.imo], self.mmsi[c.mmsi]
        issues = quality(c)
        if len(self.hulls[c.mmsi]) > 1:
            issues.append("shared_mmsi")
        if len(by_imo) > 1:
            issues.append("competing_imo_profiles")
        candidates = []
        for p in sorted(by_imo | by_radio, key=lambda item: item.ref):
            same = p in by_imo
            contradictory = (
                (valid_imo(p.imo) and valid_imo(c.imo) and p.imo != c.imo)
                or (valid_mmsi(p.mmsi) and valid_mmsi(c.mmsi) and p.mmsi != c.mmsi)
            )
            if contradictory or "shared_mmsi" in issues or (by_imo and by_radio - by_imo):
                strength = "conflict"
            elif same and len(by_imo) == 1:
                strength = "exact_imo"
            else:
                strength = "possible"
            kinds = []
            if "mare.detained" in p.topics:
                kinds.append("detention")
            if "sanction" in p.topics:
                kinds.append("sanctions_topic")
            if set(p.topics) - {"mare.detained", "sanction"}:
                kinds.append("other_topic")
            candidates.append({
                "evidence_id": p.ref.id, "identity": strength,
                "basis": [k for k, index in (("imo", by_imo), ("mmsi", by_radio)) if p in index],
                "record_types": kinds or ["unspecified"], "topics": p.topics, "datasets": p.datasets,
                "period": period(p, day), "start": p.start and p.start.isoformat(), "end": p.end and p.end.isoformat(), "quality": quality(p),
            })
        if candidates:
            state = next(s for s in ("conflict", "possible", "exact_imo")
                         if any(pair["identity"] == s for pair in candidates))
        elif not valid_imo(c.imo) and not valid_mmsi(c.mmsi):
            state = "insufficient_id"
        else:
            state = "no_link" if self.profiles else "no_profiles"
        return {"position_id": c.ref.id, "identity": state, "quality": issues, "candidates": candidates}


def run(rows: Iterable[dict], *, start: datetime, cutoff: datetime) -> dict:
    start, cutoff = instant(start), instant(cutoff)
    if start > cutoff:
        raise ValueError("start must be at or before cutoff")
    chosen, available = select(rows, cutoff)
    contacts, profiles, excluded = [], [], []
    for ref, payload in chosen:
        try:
            if ref.source == POSITION[0]:
                if ref.observed_at < start:
                    excluded.append({"id": ref.id, "reason": "before_window"})
                else:
                    contacts.append(oceans(ref, payload))
            else:
                profile = sanctions(ref, payload)
                if profile is None:
                    excluded.append({"id": ref.id, "reason": "non_vessel_profile"})
                else:
                    profiles.append(profile)
        except (ValueError, TypeError) as exc:
            raise ValueError(f"observation {ref.id}: {exc}") from exc

    index = Index(profiles, contacts)
    results = [index.evaluate(c, cutoff.date()) for c in contacts]
    counts = Counter(row["identity"] for row in results)
    evidence = [ref.export() for ref in available]
    selected = {ref.id for ref, _ in chosen}
    manifest = {
        "method": METHOD, "start": start.isoformat(), "cutoff": cutoff.isoformat(),
        "input_sha256": digest(evidence), "available_observations": len(evidence),
        "superseded_ids": sorted(ref.id for ref in available if ref.id not in selected),
        "excluded": excluded, "unit": "position_observation",
        "coverage": "Stored vessel profiles only. Absence of a link does not establish clearance.",
        "latest_fetch": {source: max((r.ref.fetched_at.isoformat() for r in group), default=None)
                         for source, group in (("OCEANS-X", contacts), ("OpenSanctions", profiles))},
    }
    return {
        "manifest": manifest, "evidence": evidence, "observations": results,
        "summary": {"positions": len(contacts), "profiles": len(profiles),
                    "profiles_with_valid_imo": sum(valid_imo(p.imo) for p in profiles),
                    "positions_with_valid_imo": sum(valid_imo(c.imo) for c in contacts),
                    "positions_with_valid_mmsi": sum(valid_mmsi(c.mmsi) for c in contacts),
                    "identity": {s: counts[s] for s in STATES}},
    }

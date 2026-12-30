# Vessel record linkage protocol

**Method** `seam.linkage.v1` · **Unit** one stored OCEANS-X position observation · **Time standard** UTC

## 1. Define a study

Choose the first observation time and the last instant at which information was available. Record the study area, collection method, data permissions, database export and Git revision. The input determines the geographic scope. The code validates latitude and longitude bounds but applies no Singapore Strait boundary.

The primary statistic is the number of observations classified as exact IMO links divided by all included position observations. Report all six counts alongside the denominator. If the denominator is zero, the proportion is undefined. Repeated observations can give frequently observed ships more weight. A vessel-level estimate requires a separate sampling design.

## 2. Obtain a local evidence export

Use a database you are authorized to read. This example uses the existing Compose service from the repository root. The export contains source payloads. Keep it and any derived reports in private storage outside the repository.

```sh
set -e
umask 077
study_dir="$(mktemp -d)"
git rev-parse HEAD > "$study_dir/revision.txt"
docker compose exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U seam -d seam \
  < backend/app/research/export.sql > "$study_dir/evidence.jsonl"
cd backend
python3 -m app.research --start 2026-05-01T00:00:00Z \
  --cutoff 2026-06-01T00:00:00Z "$study_dir/evidence.jsonl" > "$study_dir/report.json"
python3 -m json.tool "$study_dir/report.json" | head -40
```

The dates illustrate the command syntax. Select dates supported by your own export. The CLI also accepts JSON Lines on standard input. No network requests or database writes occur during analysis. Use the exit code to detect rejected studies.

## 3. Input contract

The [read-only query](../backend/app/research/export.sql) selects two source and observation-type pairs from [SourceObservation](../backend/app/models/evidence.py). Each line contains a unique positive database ID, source, observation type, source record ID, observed and fetched timestamps, raw JSON object and payload hash.

| Source | Observation type | Adapter |
| --- | --- | --- |
| OCEANS-X | `vessel_position` | Read position time, coordinates and identifiers, including nested vessel particulars. Reject conflicting values within one observation. |
| OpenSanctions | `sanctions_record` | Read the normalized vessel profile ID, IMO, MMSI, datasets and topics. Exclude other schemas. Only explicit top-level start_date and end_date fields describe a reporting interval. |

An eligible payload must reproduce the ingestion service’s SHA-256 digest of sorted compact JSON. A mismatch stops the run. Check serialization differences before interpreting it as a change to the source. The digest checks consistency with stored metadata. It cannot authenticate the original provider. A position requires an explicit timezone-aware source timestamp matching observed_at. This deliberately rejects fallback timestamps that cannot be verified from the payload.

## 4. Selection and linkage

1. Convert timestamps to UTC. Both observed_at and fetched_at must be at or before the cutoff. Records beyond the cutoff do not enter the fingerprint.
2. Collapse identical database IDs. Reject inconsistent reuse. Within each source, observation type and source record ID, select the greatest observed time, then fetched time, then database ID. The last tie-breaker is local to the export. A later ID does not prove a provider revision.
3. Keep positions at or after the start, inclusive. Earlier profiles remain eligible. Record exclusions and superseded IDs. The upstream position key includes observation time, so distinct fixes generally remain separate.
4. Validate seven-digit IMO numbers with their weighted check digit. Accept nine-digit, nonzero MMSIs as candidates. Names and flags alone never join records. Retain every profile sharing a usable identifier.
5. Flag disagreement between usable identifiers, a radio ID associated with multiple valid IMOs in the study, or a radio hit outside the IMO candidate set. Different profiles with the same IMO remain possible when no contradiction is present.
6. Use one mutually exclusive identity outcome per position. A conflict takes precedence over a possible link, followed by an exact IMO link. With no candidates, distinguish insufficient identifiers, absence of vessel profiles and no link in the sample.

## 5. Read the report

| Field | Interpretation |
| --- | --- |
| manifest | Method version, inclusive time bounds, eligible evidence fingerprint, latest included fetch by source, exclusions and superseded observation IDs |
| evidence | Sorted references to eligible inputs. Follow the database ID back to the source observation. The raw payload stays in the input. |
| observations | Position ID, quality flags, identity outcome and all candidate profile references |
| summary | Denominators, identifier availability and mutually exclusive identity counts |

The fingerprint covers sorted evidence metadata including payload hashes and database IDs. Compare it together with the method, bounds and code revision. The identity counts must sum to positions. The number of eligible unique inputs must equal superseded records plus exclusions plus included profiles and positions.

Candidate topics can overlap. Only the explicit topic `sanction` generates a sanctions topic and only `mare.detained` generates a detention. Reported dates are inclusive on the UTC cutoff day. A known past end gives `ended`, a future start gives `not_started`, and a bounded interval containing the day gives `within_reported_period`. Other cases remain `unknown`. The existing CSV importer generally lacks explicit period fields. Profile dates cannot establish the status of individual programs.

## 6. Threats to validity

- **Selection bias.** The enrichment service retains matches from its own earlier selection process. Evaluate recall with complete dated source editions and independent labels.
- **Revision history.** The database deduplicates equal payloads and lacks complete withdrawal history. The study reconstructs retained evidence, not every provider publication.
- **Identifier reuse.** Conservative conflict checks can reduce apparent linkage when radios change hands. Inspect disputed pairs and compare shorter observation windows.
- **Temporal dependence.** Repeated observations are correlated. Avoid treating position rows as independent vessels in statistical inference.
- **Coverage.** A missing profile or an unknown end date cannot establish absence of a restriction. Check original authorities for current decisions.

The [source adapters](../backend/app/research/evidence.py), [study implementation](../backend/app/research/study.py) and [tests](../backend/app/tests/test_research.py) specify the method. The separate application has its own [operational flag rules](risk-flags.md).

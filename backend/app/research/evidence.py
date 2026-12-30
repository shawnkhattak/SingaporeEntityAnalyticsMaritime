"""Read the source_observations contract without depending on SQLAlchemy."""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

POSITION = ("OCEANS-X", "vessel_position")
PROFILE = ("OpenSanctions", "sanctions_record")


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False)


def digest(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def instant(value: str | datetime) -> datetime:
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    if not isinstance(value, datetime) or value.utcoffset() is None:
        raise ValueError("expected a timezone-aware timestamp")
    return value.astimezone(UTC)


def text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        raise ValueError("expected a single identifier")
    return str(value).strip()


def identifier(value: Any, kind: str) -> str:
    s = text(value).upper().removeprefix(kind).strip().removesuffix(".0")
    return "" if s in {"N/A", "NONE", "NULL", "UNKNOWN", "NA"} or not s.strip("0") else s


def valid_imo(s: str) -> bool:
    return bool(re.fullmatch(r"[1-9][0-9]{6}", s)) and (
        sum(int(n) * (7 - i) for i, n in enumerate(s[:6])) % 10 == int(s[-1])
    )


def valid_mmsi(s: str) -> bool:
    return bool(re.fullmatch(r"[0-9]{9}", s)) and s != "000000000"


@dataclass(frozen=True, order=True)
class Reference:
    source: str
    observation_type: str
    source_record_id: str
    observed_at: datetime
    fetched_at: datetime
    id: int
    payload_hash: str

    @classmethod
    def read(cls, row: dict) -> Reference:
        key = (row["source"], row["observation_type"])
        if key not in (POSITION, PROFILE):
            raise ValueError("unsupported source and observation type")
        rid = text(row["source_record_id"])
        if not rid or type(row["id"]) is not int or row["id"] <= 0:
            raise ValueError("missing observation or source record ID")
        if not isinstance(row["raw_payload"], dict) or digest(row["raw_payload"]) != row["payload_hash"]:
            raise ValueError("payload digest mismatch or invalid payload")
        return cls(*key, rid, instant(row["observed_at"]), instant(row["fetched_at"]),
                   row["id"], row["payload_hash"])

    def export(self) -> dict:
        return {**vars(self), "observed_at": self.observed_at.isoformat(),
                "fetched_at": self.fetched_at.isoformat()}


@dataclass(frozen=True)
class Contact:
    ref: Reference
    imo: str
    mmsi: str
    name: str
    flag: str
    call_sign: str
    latitude: str
    longitude: str


@dataclass(frozen=True)
class Profile:
    ref: Reference
    imo: str
    mmsi: str
    name: str
    topics: tuple[str, ...]
    datasets: tuple[str, ...]
    start: date | None
    end: date | None


def coordinate(value: Any, limit: int) -> str:
    try:
        number = Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError("missing or malformed coordinate") from exc
    if not number.is_finite() or abs(number) > limit:
        raise ValueError("coordinate outside geographic bounds")
    return str(number)


def oceans(ref: Reference, payload: dict) -> Contact:
    parts = payload.get("vesselParticulars") or payload.get("vessel_particulars") or payload.get("particulars") or {}
    if not isinstance(parts, dict):
        raise ValueError("invalid vessel particulars")

    def get(*keys):
        return next((d[k] for d in (payload, parts) for k in keys if d.get(k) not in (None, "")), None)

    stamp = get("timeStamp", "timestamp", "positionTimestamp", "position_timestamp", "observed_at")
    if not stamp or instant(stamp) != ref.observed_at:
        raise ValueError("position time missing or inconsistent with observation")

    def identity(kind, *keys):
        values = {identifier(d.get(k), kind) for d in (payload, parts) for k in keys} - {""}
        if len(values) > 1:
            raise ValueError("conflicting " + kind + " values within observation")
        return next(iter(values), "")

    return Contact(ref, identity("IMO", "imoNumber", "imo", "imo_number"),
                   identity("MMSI", "mmsiNumber", "mmsi", "mmsi_number"),
                   text(get("vesselName", "name", "vessel_name")),
                   text(get("flag", "flagCountryCode", "flag_country_code")),
                   text(get("callSign", "call_sign", "callsign")),
                   coordinate(get("latitudeDegrees", "latitude_degrees", "lat", "latitude"), 90),
                   coordinate(get("longitudeDegrees", "longitude_degrees", "lon", "lng", "longitude"), 180))


def terms(value: Any) -> tuple[str, ...]:
    if isinstance(value, str):
        value = re.split(r"[,;|]", value)
    if not isinstance(value, list):
        raise ValueError("expected a list of terms")
    return tuple(sorted({text(v) for v in value} - {""}))


def sanctions(ref: Reference, payload: dict) -> Profile | None:
    if payload.get("schema") != "Vessel":
        return None
    if text(payload.get("id")) != ref.source_record_id:
        raise ValueError("source profile ID mismatch")
    # Accept only explicit single-record periods, never infer dates from the import time.
    start, end = (date.fromisoformat(payload[k]) if payload.get(k) else None
                  for k in ("start_date", "end_date"))
    if start and end and start > end:
        raise ValueError("reversed period")
    return Profile(ref, identifier(payload.get("imo"), "IMO"), identifier(payload.get("mmsi"), "MMSI"),
                   text(payload.get("caption")), terms(payload.get("topics", [])),
                   terms(payload.get("datasets", [])), start, end)

import type { RiskFeedItem, VesselMapFeature } from "../types";
import { getHumanReadableSanctionSources } from "../sanctionsSource";
import { vesselTypeLabel } from "../labels";

export type Program = {
  authority: string[];
  program: string[];
  start: string[];
  end: string[];
  datasets: string[];
  urls: string[];
};
export type Profile = {
  id: string;
  name: string;
  sourceImo?: string;
  topics: string[];
  datasets?: string[];
  programs: Program[];
  matchStatus?: string;
  basis?: string;
  snapshotAt?: string;
  particulars?: Record<string, string[]>;
};
export type Contact = VesselMapFeature & { openSanctionsMatch?: { records: Profile[] } };
export const license = "OpenSanctions · CC BY-NC 4.0";
export const caveat = "Snapshot only. Verify current lists before making a decision.";
export const utc = (s?: string | null) =>
  s && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString().slice(0, 19).replace("T", " ") : "Unknown";
export function age(s: string | null, now = Date.now()) {
  const hours = (now - Date.parse(s || "")) / 3600000;
  if (!Number.isFinite(hours) || hours < 0) return { label: "Unknown", stale: true };
  const stale = hours > 168;
  const label =
    hours >= 24
      ? Math.floor(hours / 24) + "d " + Math.floor(hours % 24) + "h"
      : hours >= 1
        ? Math.floor(hours) + "h"
        : Math.floor(hours * 60) + "m";
  return { label, stale };
}
export function validImo(imo?: string | null) {
  return (
    !!imo &&
    /^[1-9]\d{6}$/.test(imo) &&
    [...imo.slice(0, 6)].reduce((sum, d, i) => sum + Number(d) * (7 - i), 0) % 10 === Number(imo[6])
  );
}
function array(x: unknown) {
  return Array.isArray(x)
    ? x.map(String)
    : String(x ?? "")
        .split(";")
        .filter(Boolean);
}
function legacyProfiles(items: RiskFeedItem[]) {
  const found = new Map<string, Profile>();
  for (const item of items) {
    const p = item.evidence_payload;
    if (item.flag.status === "resolved" || p?.schema !== "Vessel" || !p.id) continue;
    const id = String(p.id);
    found.set(id, {
      id,
      name: String(p.caption ?? item.subject),
      sourceImo: String(p.imo ?? "").replace(/^IMO\s*/i, ""),
      topics: array(p.topics),
      datasets: array(p.datasets),
      programs: [],
      basis: "imo",
    });
  }
  return [...found.values()];
}
export function screen(v: Contact, items: RiskFeedItem[] = []) {
  // Never carry a legacy name match forward into a newer screening snapshot.
  const profiles: Profile[] = v.openSanctionsMatch?.records ?? legacyProfiles(items);
  const records = profiles.flatMap((p) => {
    const exact =
      p.basis === "imo" && p.matchStatus !== "possible" && validImo(v.imo) && v.imo === p.sourceImo;
    const basis = exact
      ? "Exact IMO"
      : (
          {
            mmsi: "MMSI only",
            name_flag: "Name + flag",
            name_callsign: "Name + call sign",
            ambiguous_imo: "Ambiguous IMO",
          } as Record<string, string>
        )[p.basis || ""] || "Unverified";
    const rows = p.programs.map((q) => ({
      q,
      kind: q.datasets.some((d) => d.endsWith("_detention"))
        ? "PSC"
        : p.topics.includes("sanction") &&
            q.datasets.some((d) => /sanction|ofac|eu_journal|eu_fsf|mc_fund|sam_exclusions/.test(d))
          ? "Sanctions"
          : "Other",
    }));
    for (const [topic, kind] of [
      ["mare.detained", "PSC"],
      ["sanction", "Sanctions"],
    ]) {
      if (p.topics.includes(topic) && !rows.some((r) => r.kind === kind)) {
        const ids = (p.datasets ?? []).filter((d) =>
          kind === "PSC" ? d.endsWith("_detention") : /sanction|ofac|eu_journal|eu_fsf/.test(d),
        );
        rows.push({ kind, q: { authority: [], program: [], urls: [], start: [], end: [], datasets: ids } });
      }
    }
    if (!rows.length)
      rows.push({
        kind: "Other",
        q: { authority: [], program: [], urls: [], start: [], end: [], datasets: p.datasets ?? [] },
      });
    return rows.map(({ q, kind }) => {
      const start = q.start[0],
        end = q.end[0];
      const days = (Date.parse(end) - Date.parse(start)) / 86400000;
      const ended = !!end && !!p.snapshotAt && Date.parse(end + "T23:59:59Z") < Date.parse(p.snapshotAt);
      return {
        kind,
        basis,
        exact,
        id: p.id,
        source: getHumanReadableSanctionSources({ datasets: q.datasets }).join(", "),
        start,
        end,
        days: Number.isInteger(days) && days >= 0 ? days : null,
        ended,
        program: q.program.join(", "),
        url:
          q.urls.find((u) => /^https:\/\//i.test(u)) ||
          "https://www.opensanctions.org/entities/" + encodeURIComponent(p.id) + "/",
      };
    });
  });
  const psc = records.filter((r) => r.kind === "PSC");
  const sanctions = profiles.filter((p) => p.topics.includes("sanction"));
  const issues: string[] = [];
  if (!validImo(v.imo)) issues.push(v.imo ? "Invalid IMO checksum" : "Missing IMO");
  if (records.some((r) => !r.exact)) issues.push("Possible identity match");
  if (v.risk_flags?.some((f) => f.flag_type === "conflicting_identity" && f.status !== "resolved"))
    issues.push("Conflicting identity");
  const comparisons = profiles.flatMap((p) =>
    [
      ["IMO", v.imo, p.sourceImo],
      ["Build year", v.year_built, p.particulars?.buildDate?.[0]?.slice(0, 4)],
      ["Gross tonnage", v.gross_tonnage, p.particulars?.grossRegisteredTonnage?.[0]],
      ["Call sign", v.call_sign, p.particulars?.callSign?.[0]],
    ].map(([field, a, b]) => ({ field, id: p.id, a, b, diff: !!a && !!b && String(a) !== String(b) })),
  );
  for (const c of comparisons) if (c.diff) issues.push(c.field + " differs");
  const result = issues.includes("Possible identity match")
    ? "Possible"
    : sanctions.length
      ? "Sanctions"
      : psc.length
        ? "PSC"
        : profiles.length || issues.length
          ? "Review"
          : "No link";
  return {
    v,
    profiles,
    records,
    psc,
    sanctions,
    issues,
    comparisons,
    result,
    type: vesselTypeLabel(v.vessel_type_code),
  };
}
export type Row = ReturnType<typeof screen>;
export function batch(text: string, rows: Row[]) {
  const ids = [
    ...new Set(
      text
        .trim()
        .replace(/\bIMO\s*/gi, "")
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ];
  if (!ids.length || ids.length > 100) throw Error("Enter 1 to 100 unique IMO numbers.");
  return ids.map((imo) => {
    const matches = rows.filter((r) => r.v.imo === imo);
    const reason = !validImo(imo)
      ? "Invalid IMO"
      : matches.length === 0
        ? "Outside snapshot"
        : matches.length > 1
          ? "Ambiguous IMO"
          : "";
    return { imo, reason, row: reason ? undefined : matches[0] };
  });
}
export type Entry = ReturnType<typeof batch>[number];
export function report({ row: r, imo, reason }: Entry, asOf: string | null, now: number) {
  const v = r?.v;
  return {
    imo,
    mmsi: v?.mmsi,
    call_sign: v?.call_sign,
    name: v?.name,
    flag: v?.flag_country_code,
    result: reason || r?.result,
    designation_profiles: r?.sanctions.length,
    psc_records: r?.psc.length,
    match_basis: r ? [...new Set(r.records.map((x) => x.basis))].join(" / ") : undefined,
    sources: r?.records.map((x) => x.source).join(" / "),
    periods: r?.records.map((x) => (x.start || "?") + " to " + (x.end || "?")).join(" / "),
    source_ids: r?.profiles.map((x) => x.id).join(" / "),
    quality: r?.issues.join(" / "),
    ais_utc: v?.position_timestamp,
    ais_age: age(v?.position_timestamp ?? null, now).label,
    ais_stale: v ? age(v.position_timestamp, now).stale : undefined,
    opensanctions_utc: asOf || "Unknown",
    attribution: license,
    exported_utc: new Date(now).toISOString(),
    notice: caveat,
  };
}
export function csv(data: ReturnType<typeof report>[]) {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^\s*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [Object.keys(data[0]), ...data.map((r) => Object.values(r))]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}

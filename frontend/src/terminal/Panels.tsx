import { Copy, ExternalLink, ArrowDownUp } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { VesselDetail, VesselObservation } from "../types";
import { countryName } from "../labels";
import { utc, type Row } from "./screening";

const topicNames: Record<string, string> = {
  "mare.detained": "Detention record",
  "mare.shadow": "Shadow fleet watchlist",
  "reg.warn": "Regulatory warning",
  sanction: "Sanctions record",
  "export.control.linked": "Export control link",
  poi: "Person of interest",
  debarment: "Debarment",
};
const num = (n?: number | null, s = "") => (n != null && n > 0 ? n.toLocaleString("en-US") + s : "—");
export function field(k: string, v: ReactNode, copy?: (s: string) => void) {
  return (
    <div key={k}>
      <dt>{k}</dt>
      <dd>
        {v || "—"}
        {copy && v && (
          <button type="button" className="clip" aria-label={"Copy " + k} onClick={() => copy(String(v))}>
            <Copy />
          </button>
        )}
      </dd>
    </div>
  );
}
export const knots = (n: number | null) => (n != null && n >= 0 && n < 102.3 ? n.toFixed(1) + " kn" : "—");
export const angle = (n: number | null) =>
  n != null && n >= 0 && n < 360 ? (Math.round(n) % 360) + "°" : "—";
export function Panels({
  row: r,
  detail,
  raw,
  tab,
  jump,
  copy,
}: {
  row: Row;
  detail?: VesselDetail;
  raw?: VesselObservation[];
  tab: string;
  jump: (s: string) => void;
  copy: (s: string) => void;
}) {
  const { v } = r;
  const [asc, sort] = useState(false);
  const source = r.profiles.find((p) => p.matchStatus === "verified")?.particulars;
  const records = [...r.records].sort(
    (a, b) => (asc ? 1 : -1) * (a.start || "").localeCompare(b.start || ""),
  );
  const des = (
    <section key="des">
      <h2>
        DES <span>Vessel particulars & identifiers</span>
      </h2>
      <dl className="t-fields">
        {field("Vessel", v.name)}
        {field("Registry", countryName(v.flag_country_code))}
        {field("IMO", v.imo, copy)}
        {field("MMSI", v.mmsi, copy)}
        {field("Call sign", v.call_sign, copy)}
        {field("Type", source?.type?.length === 1 ? source.type[0] : r.type)}
        {field("Built · AIS", num(v.year_built).replace(",", ""))}
        {field("Gross tonnage", num(v.gross_tonnage))}
        {field("Deadweight", num(v.deadweight, " t"))}
        {field("Net tonnage", num(v.net_tonnage))}
        {field("Length", num(v.length_meters, " m"))}
        {field("Beam", num(v.breadth_meters, " m"))}
        {field("Speed", knots(v.speed_knots))}
        {field("Heading", angle(v.heading_degrees))}
      </dl>
      {r.issues.length > 0 && (
        <div className="t-warning">
          {r.issues.join(" · ")} <button onClick={() => jump("RAW")}>Compare sources</button>
        </div>
      )}
    </section>
  );
  const psc = (
    <section key="psc">
      <h2>
        PSC <span>Port state control & sanctions</span>
        <button onClick={() => jump("RAW")}>Source diff</button>
      </h2>
      <div className="t-verdict">
        <strong className={r.sanctions.length ? "red" : ""}>
          {r.sanctions.length} designation profile{r.sanctions.length !== 1 ? "s" : ""}
        </strong>
        <strong className={r.psc.length ? "amber" : ""}>
          {r.psc.length} detention{r.psc.length !== 1 ? "s" : ""}
        </strong>
        {records.length > 0 && (
          <strong className={records.every((x) => x.exact) ? "green" : "amber"}>
            {[...new Set(records.map((x) => x.basis))].join(", ")}
          </strong>
        )}
      </div>
      {records.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>List / program</th>
                <th>Type</th>
                <th>
                  <button className="th-sort" onClick={() => sort(!asc)}>
                    Start <ArrowDownUp />
                  </button>
                </th>
                <th>End</th>
                <th>Days</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {records.map((x, i) => (
                <tr key={i}>
                  <td>
                    <a href={x.url} target="_blank" rel="noreferrer">
                      {x.source}
                      <ExternalLink size={10} />
                    </a>
                    {x.program && <small> {x.program}</small>}
                  </td>
                  <td>{x.kind}</td>
                  <td>{x.start || "—"}</td>
                  <td>{x.end || "—"}</td>
                  <td>{x.days ?? "—"}</td>
                  <td className={x.ended ? "" : "amber"}>
                    {!x.exact ? "Possible" : x.ended ? "Historical" : "Review"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No linked record in this snapshot. Check current lists before acting.</p>
      )}
      {r.psc.length > 0 && <p>Detention location and deficiency codes are unavailable in this snapshot.</p>}
      {r.profiles.map((p) => (
        <p key={p.id}>
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://www.opensanctions.org/entities/" + encodeURIComponent(p.id) + "/"}
          >
            {p.name} <ExternalLink size={10} />
          </a>{" "}
          · {p.topics.map((x) => topicNames[x] || x).join(" · ")}
        </p>
      ))}
    </section>
  );
  const ais = (
    <section key="ais">
      <h2>
        AIS <span>Position log · UTC</span>
        <button onClick={() => jump("RAW")}>Raw JSON</button>
      </h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {["Time", "Latitude", "Longitude", "Speed", "Hdg", "Course"].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{utc(v.position_timestamp)}</td>
              <td>{v.latitude.toFixed(5)}°</td>
              <td>{v.longitude.toFixed(5)}°</td>
              <td>{knots(v.speed_knots)}</td>
              <td>{angle(v.heading_degrees)}</td>
              <td>{angle(v.course_degrees)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>One position in this snapshot. A nearby berth does not confirm a port call.</p>
    </section>
  );
  const own = (
    <section key="own">
      <h2>
        OWN <span>Ownership & fleet links</span>
      </h2>
      {detail?.linked_entities.length ? (
        detail.linked_entities.map((e) => (
          <p key={e.id}>
            <a href={"/entities/" + e.id}>{e.name}</a> · {e.relationship_type}
          </p>
        ))
      ) : (
        <p>
          {detail ? "No confirmed owner, operator or manager in this snapshot." : "Checking fleet links…"}
        </p>
      )}
    </section>
  );
  const diff = (
    <section key="raw">
      <h2>
        RAW <span>Source comparison</span>
      </h2>
      {r.comparisons.length ? (
        <table>
          <thead>
            <tr>
              <th>Field</th>
              <th>OCEANS-X</th>
              <th>OpenSanctions</th>
              <th>Check</th>
            </tr>
          </thead>
          <tbody>
            {r.comparisons.map((x, i) => (
              <tr key={i}>
                <td>{x.field}</td>
                <td>{x.a || "—"}</td>
                <td>{x.b || "—"}</td>
                <td className={x.diff ? "amber" : ""}>
                  {x.diff ? "Differs" : x.a && x.b ? "Same" : "Incomplete"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>There is no second source to compare.</p>
      )}
      <h2>
        JSON <span>Snapshot records</span>
      </h2>
      <pre>{JSON.stringify({ ais: raw?.length ? raw : v, openSanctions: r.profiles }, null, 2)}</pre>
    </section>
  );
  const all = [des, psc, ais, own];
  return (
    <>
      {tab === "RAW"
        ? diff
        : [
            ...all.filter((s) => s.key === tab.toLowerCase()),
            ...all.filter((s) => s.key !== tab.toLowerCase()),
          ]}
    </>
  );
}

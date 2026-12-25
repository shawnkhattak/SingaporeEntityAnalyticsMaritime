import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  Check,
  ClipboardList,
  Copy,
  Download,
  FileJson,
  Map as MapIcon,
  Plus,
  Printer,
  Search,
  X,
} from "lucide-react";
import { getVessel, getVesselObservations, getRiskFeed, loadMapVessels } from "../api-demo";
import type { VesselDetail, VesselObservation, RiskFeedItem } from "../types";
import {
  age,
  batch,
  csv,
  report,
  screen,
  utc,
  validImo,
  license,
  caveat,
  type Entry,
  type Row,
  type Contact,
} from "./screening";
import { Locator } from "./Locator";
import { field, Panels, knots, angle } from "./Panels";
import "./terminal.css";

const tabs = { DES: "Summary", PSC: "Detentions", AIS: "Positions", OWN: "Ownership", RAW: "Sources" };
const tabOf = (s: string | null) => (s && Object.hasOwn(tabs, s.toUpperCase()) ? s.toUpperCase() : "DES");
const entry = (row: Row): Entry => ({ row, imo: row.v.imo || "", reason: "" });
const tone = (s: string) => (s === "Sanctions" ? "red" : s === "No link" ? "" : "amber");
const position = (v: Contact) => v.latitude.toFixed(5) + "°, " + v.longitude.toFixed(5) + "°";
function download(name: string, body: string, mime: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: mime + ";charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function route(rows: Row[]) {
  const local = location.protocol === "file:";
  const path = (local ? location.hash.slice(1).split("?")[0] : location.pathname).replace(/\/$/, "");
  const param = path.split("/").at(-1) || "";
  const tab = tabOf(new URLSearchParams(local ? location.hash.split("?")[1] : location.search).get("tab"));
  if (!path || ["/terminal", "/index.html"].includes(path)) {
    const saved = localStorage.getItem("seam.lastVessel");
    return {
      row:
        rows.find((r) => String(r.v.vessel_id) === saved) ||
        rows.find((r) => r.v.imo === "9556741") ||
        rows.find((r) => r.psc.length) ||
        rows[0],
      tab,
    };
  }
  const hits = path.startsWith("/v/")
    ? rows.filter((r) => r.v.imo === param && validImo(param))
    : rows.filter(
        (r) =>
          String(r.v.vessel_id) === param || (path.startsWith("/terminal/vessels/") && r.v.imo === param),
      );
  return { row: hits.length === 1 ? hits[0] : undefined, tab };
}
function pathFor(r: Row, rows: Row[], tab: string) {
  const { imo, vessel_id } = r.v;
  const path =
    validImo(imo) && rows.filter((x) => x.v.imo === imo).length === 1
      ? "/v/" + imo
      : "/terminal/contact/" + vessel_id;
  return (location.protocol === "file:" ? "#" : "") + path + "?tab=" + tab.toLowerCase();
}
export default function Terminal() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    Promise.all([loadMapVessels(), getRiskFeed()])
      .then(([vessels, flags]) => {
        const links = new Map<number, RiskFeedItem[]>();
        for (const f of flags)
          if (f.vessel_id != null) links.set(f.vessel_id, [...(links.get(f.vessel_id) ?? []), f]);
        setRows(vessels.map((v) => screen(v, links.get(v.vessel_id))));
      })
      .catch(() => setError(true));
  }, []);
  return rows.length ? (
    <Desk rows={rows} />
  ) : (
    <p role="status">{error ? "Snapshot unavailable. Reload to retry." : "Loading vessel records…"}</p>
  );
}

function Desk({ rows }: { rows: Row[] }) {
  const [selection, setSelection] = useState(() => route(rows));
  const { row, tab } = selection;
  const [data, setData] = useState<{ id: number; detail: VesselDetail; raw: VesselObservation[] }>();
  const [cmd, setCmd] = useState("");
  const [query, filter] = useState("");
  const [kind, setKind] = useState(() => {
    const saved = sessionStorage.getItem("seam.queueFilter");
    return saved && location.pathname === "/" ? saved : "All";
  });
  useEffect(() => {
    sessionStorage.setItem("seam.queueFilter", kind);
  }, [kind]);
  const [list, setList] = useState<Entry[]>();
  const [paste, setPaste] = useState("");
  const [sort, order] = useState({ key: "", direction: 1 });
  const [msg, notify] = useState("");
  const [time, tick] = useState(Date.now);
  const search = useRef<HTMLInputElement>(null);
  const center = useRef<HTMLElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const [help, setHelp] = useState(false);
  const [batchError, setBatchError] = useState("");
  const asOf = useMemo(
    () => rows.flatMap((x) => x.profiles.map((p) => p.snapshotAt)).find(Boolean) || null,
    [rows],
  );
  const shown = useMemo(() => {
    const data = list ?? rows.map(entry);
    const included = data.filter(({ row: r, imo }) => {
      if (!r) return kind === "All" && (!query || imo.includes(query));
      const { v } = r;
      return (
        (kind === "All" ||
          (kind === "Tankers" && /tanker/i.test(r.type)) ||
          (kind === "PSC" && r.psc.length) ||
          (kind === "Sanctions" && r.sanctions.length) ||
          (kind === "Review" && r.issues.length)) &&
        [v.name, imo, v.call_sign, v.mmsi].some((x) => x?.toLowerCase().includes(query.trim().toLowerCase()))
      );
    });
    function value(x: Entry) {
      if (sort.key === "IMO") return x.imo;
      if (sort.key === "Result") return x.row?.result || x.reason;
      if (sort.key === "AIS") return x.row?.v.position_timestamp || "";
      return x.row?.v.name || "";
    }
    return sort.key ? included.sort((a, b) => sort.direction * value(a).localeCompare(value(b))) : included;
  }, [rows, kind, list, query, sort]);
  const detail = data?.id === row?.v.vessel_id ? data?.detail : undefined;
  const raw = detail ? data?.raw : undefined;
  const queue = useMemo(() => shown.flatMap((e) => (e.row ? [e.row] : [])), [shown]);
  const idx = row ? queue.indexOf(row) : -1;
  function choose(next: Row, t = tab, replace = false) {
    if (list && !list.some((e) => e.row === next)) {
      reset();
      notify("Outside batch. Showing full queue.");
    }
    setSelection({ row: next, tab: t });
    history[replace ? "replaceState" : "pushState"](null, "", pathFor(next, rows, t));
  }
  function reset() {
    filter("");
    setKind("All");
    setList(undefined);
  }
  function step(dir: number) {
    if (queue.length) choose(queue[idx < 0 ? 0 : (idx + dir + queue.length) % queue.length], tab, true);
  }
  function open(isHelp: boolean) {
    setHelp(isHelp);
    setBatchError("");
    modal.current?.showModal();
  }
  function go() {
    const q = cmd.trim().toUpperCase();
    if (!q) return;
    if (q === "EXP") {
      save("csv");
      setCmd("");
      return;
    }
    if (q === "HELP" || q === "?") {
      open(true);
      setCmd("");
      return;
    }
    const parts = q.split(/\s+/);
    const t = Object.hasOwn(tabs, parts.at(-1)!) ? parts.pop()! : tab;
    const key = parts.join(" ").replace(/^IMO\s*(?=\d{7}$)/, "");
    if (!key) {
      if (row) choose(row, t);
      setCmd("");
      return;
    }
    const hits = rows.filter(({ v }) =>
      [v.imo, v.mmsi, v.name, v.call_sign].some((x) => x?.toUpperCase() === key),
    );
    reset();
    setCmd("");
    if (hits.length === 1) {
      setSelection({ row: hits[0], tab: t });
      history.pushState(null, "", pathFor(hits[0], rows, t));
      return;
    }
    filter(key);
    notify(hits.length ? "Ambiguous identifier. Select a vessel." : "No exact match. Check the queue.");
  }
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      notify("Copied to clipboard");
    } catch {
      notify("Clipboard unavailable");
    }
  }
  function save(format: string) {
    const entries = list ?? (row ? [entry(row)] : []);
    if (!entries.length) return;
    const now = Date.now();
    const summary = entries.map((e) => report(e, asOf, now));
    const name = "SEAM-" + (list ? "batch" : row?.v.imo || row?.v.vessel_id);
    if (format === "csv") download(name + ".csv", csv(summary), "text/csv");
    else
      download(
        name + ".json",
        JSON.stringify(
          entries.map((e, i) => ({
            ...summary[i],
            vessel: e.row?.v,
            listings: e.row?.records,
            profiles: e.row?.profiles,
            ...(e.row && !list ? { sourceObservations: raw, nearby: detail?.current_port } : {}),
          })),
          null,
          2,
        ),
        "application/json",
      );
  }
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    const onBack = () => {
      reset();
      setSelection(route(rows));
    };
    window.addEventListener("popstate", onBack);
    return () => {
      clearInterval(timer);
      window.removeEventListener("popstate", onBack);
    };
  }, [rows]);

  useEffect(() => {
    if (msg) {
      const id = setTimeout(() => notify(""), 3300);
      return () => clearTimeout(id);
    }
  }, [msg]);
  useEffect(() => {
    if (!row) return;
    let active = true;
    const id = row.v.vessel_id;
    localStorage.setItem("seam.lastVessel", String(id));
    document.title = row.v.name + " · SEAM Terminal";
    history.replaceState(null, "", pathFor(row, rows, tab));
    Promise.all([getVessel(id), getVesselObservations(id).catch(() => [])])
      .then(([detail, raw]) => {
        if (active) setData({ id, detail, raw });
      })
      .catch(() => {
        if (active) notify("Vessel details unavailable");
      });
    return () => {
      active = false;
    };
  }, [row]);
  useEffect(() => {
    center.current?.scrollTo(0, 0);
    if (window.matchMedia("(max-width:960px)").matches) center.current?.closest(".terminal")?.scrollTo(0, 0);
  }, [row, tab]);
  useEffect(() => {
    const tr = document.querySelector<HTMLElement>(".terminal tr.selected");
    const box = tr?.closest(".t-list");
    if (tr && box) {
      const y = tr.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (y < 26 || y > box.clientHeight - 26) box.scrollTop += y - 52;
    }
  }, [row, sort, kind, list]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (modal.current?.open || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as Element)?.matches("input,textarea,select")) {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        step(e.key === "ArrowDown" ? 1 : -1);
      }
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "?" || e.key === "F1") {
        e.preventDefault();
        open(true);
      }
      if (e.key === "e") save("csv");
      if (e.key === "b") open(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const v = row?.v;
  const ais = age(v?.position_timestamp ?? null, time);
  const os = age(asOf, time);
  const nearby = detail?.current_port;
  const linked = row?.records.length;
  const count = list?.filter((x) => !x.row).length ?? 0;
  const memo = [
    v?.name + " · IMO " + (v?.imo || "—") + " · AIS " + utc(v?.position_timestamp) + " UTC",
    row?.sanctions.length +
      " designation profiles · " +
      row?.psc.length +
      " PSC records · " +
      (row?.result || "") +
      " · " +
      (row?.issues.join(", ") || ""),
    license + " · " + utc(asOf) + " UTC · " + caveat,
  ].join("\n");
  return (
    <div className="terminal">
      <header>
        <b className="t-logo">
          <img src={location.protocol === "file:" ? "./seam-mark.svg" : "/seam-mark.svg"} alt="" />
          SEAM
        </b>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go();
            search.current?.blur();
          }}
        >
          <label htmlFor="cmd">CMD ›</label>
          <input
            ref={search}
            id="cmd"
            value={cmd}
            placeholder="IMO, name or command"
            onChange={(e) => setCmd(e.target.value)}
          />
          <button>GO</button>
        </form>
        <strong>{v?.name || "Select a vessel"}</strong>
        <span>IMO {v?.imo || "—"}</span>
        <span>MMSI {v?.mmsi || "—"}</span>
        <a href="/map">
          <MapIcon />
          Full map
        </a>
        <button onClick={() => open(true)}>F1 Help</button>
      </header>
      <nav aria-label="Record views">
        {Object.entries(tabs).map(([k, label]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => row && choose(row, k)}>
            {k} <span>{label}</span>
          </button>
        ))}
        <div className="t-actions">
          <button onClick={() => open(false)}>
            <Plus />
            IMO batch
          </button>
          <button disabled={!list && !row} onClick={() => save("csv")}>
            <Download />
            {list ? "Batch " : ""}CSV
          </button>
          <button disabled={!list && !row} onClick={() => save("json")}>
            <FileJson />
            {list ? "Batch " : ""}JSON
          </button>
          <button disabled={!v} onClick={() => copy(memo)}>
            <Copy />
            Copy memo
          </button>
          <button disabled={!v} onClick={() => window.print()}>
            <Printer />
            Print
          </button>
        </div>
      </nav>
      <div className="t-strip">
        <span>
          Sanctions{" "}
          <b className={row?.sanctions.length ? "red" : ""}>{row ? row.sanctions.length + " linked" : "—"}</b>
        </span>
        <span>
          PSC{" "}
          <b className={row?.psc.length ? "amber" : ""}>
            {row
              ? row.psc.length +
                (row.psc.length && row.psc.every((x) => x.ended) ? " historical" : " records")
              : "—"}
          </b>
        </span>
        <span>
          AIS{" "}
          <b className={ais.stale ? "amber" : ""}>
            {ais.label}
            {ais.stale && ais.label !== "Unknown" ? " STALE" : ""}
          </b>
          {v ? " · " + utc(v.position_timestamp) + " UTC" : ""}
        </span>
        <span>
          OpenSanctions{" "}
          <b className={os.stale ? "amber" : ""}>
            {asOf ? os.label + (os.stale ? " STALE" : "") : "Date unknown"}
          </b>
        </span>
        <strong className={"t-match " + (linked && row?.records.every((x) => x.exact) ? "green" : "")}>
          {linked
            ? row?.records.every((x) => x.exact)
              ? "Exact IMO"
              : "Possible match"
            : v
              ? "No linked record"
              : "No selection"}
        </strong>
      </div>
      <div className="t-grid">
        <aside className="t-queue">
          <h2>
            <ClipboardList /> {list ? "Batch results" : "Vessel queue"}{" "}
            <small>
              {shown.length.toLocaleString()} / {(list || rows).length.toLocaleString()}
            </small>
          </h2>
          <div className="t-tools">
            <Search />
            <input
              aria-label="Filter queue"
              value={query}
              placeholder="Filter vessels"
              onChange={(e) => filter(e.target.value)}
            />
            <select aria-label="Vessel filter" value={kind} onChange={(e) => setKind(e.target.value)}>
              {["All", "Tankers", "PSC", "Sanctions", "Review"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          {list && (
            <div className="t-warning">
              {count} unresolved · {list.length - count} located <button onClick={reset}>Clear batch</button>
            </div>
          )}
          <div className="t-list">
            <table>
              <thead>
                <tr>
                  {["IMO", "Vessel", "Result", "AIS"].map((k) => (
                    <th key={k}>
                      <button
                        className="th-sort"
                        onClick={() => order({ key: k, direction: sort.key === k ? -sort.direction : 1 })}
                      >
                        {k}
                        {sort.key === k ? sort.direction === 1 ? " ↑" : " ↓" : <ArrowDownUp />}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map(({ row: r, imo, reason }, i) =>
                  r ? (
                    <tr key={r.v.vessel_id} className={r === row ? "selected" : ""} onClick={() => choose(r)}>
                      <td>{imo || "—"}</td>
                      <td>
                        <button
                          title={r.v.name}
                          onClick={(e) => {
                            e.stopPropagation();
                            choose(r);
                          }}
                        >
                          {r.v.name}
                        </button>
                      </td>
                      <td className={tone(r.result)}>{r.result}</td>
                      <td className={age(r.v.position_timestamp, time).stale ? "amber" : ""}>
                        {age(r.v.position_timestamp, time).label.split(" ")[0]}
                      </td>
                    </tr>
                  ) : (
                    <tr key={"missing" + i}>
                      <td title={imo}>{imo}</td>
                      <td colSpan={3} className="amber">
                        {reason}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            {!shown.length && (
              <p>
                No results. <button onClick={reset}>Reset filters</button>
              </p>
            )}
          </div>
          <div className="t-queue-foot">
            ↑ ↓ Select · / Command <span>{idx < 0 ? "Outside filter" : idx + 1 + " / " + queue.length}</span>
          </div>
        </aside>
        <main ref={center}>
          {row ? (
            <Panels row={row} detail={detail} raw={raw} tab={tab} jump={(s) => choose(row, s)} copy={copy} />
          ) : (
            <section>
              <h2>Vessel unavailable</h2>
              <p>Select a vessel from the queue. Missing or ambiguous identifiers cannot be screened.</p>
            </section>
          )}
        </main>
        <aside className="t-locator">
          {row && v && (
            <>
              <Locator row={row} rows={rows} choose={choose} />
              <h2>
                Position <span>OCEANS-X</span>
              </h2>
              <dl className="t-fields">
                {field("Lat / lon", position(v))}
                {field("Nearest", nearby?.name || (detail ? "None within 9 km" : "…"))}
                {field(
                  "Distance",
                  nearby?.distance_meters != null ? Math.round(nearby.distance_meters) + " m" : "—",
                )}
                {field("Speed / hdg", knots(v.speed_knots) + " / " + angle(v.heading_degrees))}
                {field("Observed", utc(v.position_timestamp) + " UTC")}
              </dl>
            </>
          )}
        </aside>
      </div>
      <footer>
        <strong>SEAM · SNAPSHOT</strong>
        <span>
          OpenSanctions {asOf ? utc(asOf) + " UTC" : "date unknown"} ·{" "}
          <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC 4.0
          </a>
        </span>
        <span>Verify against current lists before acting.</span>
        <a href="/news">News</a>
        <a href="/entities">Entities</a>
      </footer>
      {msg && (
        <div role="status" className="t-toast">
          {msg.startsWith("Copied") && <Check />}
          {msg}
        </div>
      )}
      <dialog ref={modal} aria-label={help ? "Keyboard help" : "Batch screening"}>
        <h2>
          {help ? "Keyboard help" : "Screen up to 100 IMOs"}
          <button aria-label="Close" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </h2>
        {help ? (
          <>
            <p>
              <b>/</b> Focus command · <b>↑ ↓</b> Step through queue · <b>B</b> Batch · <b>E</b> Export CSV
            </p>
            <p>
              Enter a name, IMO, MMSI or call sign followed by DES, PSC, AIS, OWN or RAW. Example:{" "}
              <code>{v?.imo || "9872901"} PSC</code>.
            </p>
            <p>
              AIS is stale after seven days. PSC indicates port state control. A historical detention is
              separate from a sanctions designation. “No link” means no match in this snapshot. It cannot
              establish clearance.
            </p>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                const all = batch(paste, rows);
                filter("");
                setKind("All");
                setList(all);
                order({ key: "", direction: 1 });
                const first = all.find((x) => x.row)?.row;
                if (first) {
                  setSelection({ row: first, tab });
                  history.pushState(null, "", pathFor(first, rows, tab));
                } else {
                  history.pushState(null, "", "/terminal/missing");
                  setSelection({ row: undefined, tab: "DES" });
                }
                modal.current?.close();
              } catch (err) {
                setBatchError(String(err));
              }
            }}
          >
            <p>
              Separate numbers with spaces, commas or line breaks. Screening runs locally. Batch exports
              include all rows, even when filtered.
            </p>
            <textarea
              aria-label="IMO numbers"
              maxLength={4000}
              placeholder="Paste IMO numbers"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            {batchError && <p role="alert">{batchError}</p>}
            <button className="run">Screen batch</button>
          </form>
        )}
      </dialog>
    </div>
  );
}

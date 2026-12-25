import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const vite = await createServer({
  configFile: false,
  esbuild: { jsx: "automatic" },
  logLevel: "error",
  server: { middlewareMode: true, watch: null, hmr: false },
});
after(() => vite.close());
const { screen, age, validImo, batch, report, csv } = await vite.ssrLoadModule("/src/terminal/screening.ts");
const { Panels } = await vite.ssrLoadModule("/src/terminal/Panels.tsx");
const api = await vite.ssrLoadModule("/src/api-demo.ts");
const ship = {
  imo: "9872901",
  name: "Test",
  vessel_id: 1,
  latitude: 1,
  longitude: 104,
  speed_knots: 0,
  heading_degrees: 0,
  year_built: 2014,
  position_timestamp: "2025-10-01T00:00:00Z",
};
const listing = {
  authority: [],
  program: [],
  urls: [],
  datasets: ["tokyo_mou_detention"],
  start: ["2025-01-01"],
  end: ["2025-01-05"],
};
const profile = {
  name: "Test",
  basis: "imo",
  id: "synthetic",
  sourceImo: ship.imo,
  topics: ["mare.detained"],
  snapshotAt: "2025-10-01T00:00:00Z",
  particulars: { buildDate: ["2012-01-01"] },
  programs: [listing],
};
const row = screen({ ...ship, openSanctionsMatch: { records: [profile] } });
test("historical PSC is separate from sanctions and conflicting particulars remain visible", () => {
  assert.equal(row.sanctions.length, 0);
  assert.equal(row.psc.length, 1);
  assert.equal(row.psc[0].days, 4);
  assert.equal(row.psc[0].ended, true);
  assert.deepEqual(row.issues, ["Build year differs"]);
  const text = renderToStaticMarkup(React.createElement(Panels, { row, tab: "DES" }));
  for (const label of [
    "Historical",
    "0 designation profiles",
    "Build year differs",
    "0.0 kn",
    "Tokyo MOU",
    "2014",
  ])
    assert(text.includes(label), label);
});
test("indirect matches stay possible and can include both listing types", () => {
  const x = screen({
    ...ship,
    openSanctionsMatch: {
      records: [
        {
          ...profile,
          basis: "mmsi",
          topics: ["mare.detained", "sanction"],
          programs: [listing, { ...listing, datasets: ["us_ofac_sdn"], end: [] }],
        },
      ],
    },
  });
  assert.equal(x.result, "Possible");
  assert.equal(x.psc.length, 1);
  assert.equal(x.sanctions.length, 1);
  assert.equal(x.records[1].ended, false);
  assert(x.records.every((r) => !r.exact));
});
test("age threshold is strictly over seven days, handles unknowns and future timestamps", () => {
  const now = Date.parse(ship.position_timestamp) + 7 * 86400000;
  assert.equal(age(ship.position_timestamp, now).stale, false);
  assert.equal(age(ship.position_timestamp, now + 1).stale, true);
  assert.equal(age(null, now).label, "Unknown");
  assert.equal(age(ship.position_timestamp, 0).label, "Unknown");
});
test("batch keeps unresolved rows and rejects invalid checksums, duplicate identities and oversized input", () => {
  assert(validImo(ship.imo));
  assert(!validImo("9872902"));
  const a = batch("IMO 9872901,9872902\n9872901;9556741", [row]);
  assert.equal(a.length, 3);
  assert.equal(a[0].row, row);
  assert.equal(a[1].reason, "Invalid IMO");
  assert.equal(a[2].reason, "Outside snapshot");
  assert.equal(batch(ship.imo, [row, row])[0].reason, "Ambiguous IMO");
  assert.throws(() => batch("", []));
  assert.throws(() => batch(Array.from({ length: 101 }, (_, i) => i).join(" "), []));
});
test("export includes source date, unknown coverage and spreadsheet protection", () => {
  const r = batch("9872901,=formula", [row]).map((e) => report(e, profile.snapshotAt, 0));
  const s = csv(r);
  assert(s.includes("CC BY-NC 4.0"));
  assert(s.includes(profile.snapshotAt));
  assert(s.includes("'=formula"));
  assert.equal(r[1].psc_records, undefined);
  assert.equal(report({ imo: "", reason: "Invalid IMO" }, null, 0).opensanctions_utc, "Unknown");
});
test("all snapshot contacts screen and all queue views can render", async () => {
  const vessels = await api.loadMapVessels();
  const feed = await api.getRiskFeed();
  const rows = vessels.map((v) =>
    screen(
      v,
      feed.filter((f) => f.vessel_id === v.vessel_id),
    ),
  );
  assert(rows.length > 1000);
  const example = rows.find((r) => r.v.imo === "9556741") || rows.find((r) => r.records.length);
  assert(example);
  const detail = await api.getVessel(example.v.vessel_id);
  for (const tab of ["DES", "PSC", "AIS", "OWN", "RAW"])
    assert(
      renderToStaticMarkup(React.createElement(Panels, { row: example, tab, detail })).includes("section"),
    );
  console.log(
    rows.length,
    "contacts",
    rows.filter((x) => x.psc.length).length,
    "PSC",
    rows.filter((x) => x.sanctions.length).length,
    "designation links",
  );
});

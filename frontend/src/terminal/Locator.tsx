import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { Row } from "./screening";
import { Crosshair, Maximize2, Minus, Plus } from "lucide-react";

const levels = { Berth: 14, Port: 11, Strait: 8.5 };
const style: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    base: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      attribution:
        '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
    },
  },
  layers: [
    { id: "paper", type: "background", paint: { "background-color": "#f0f2ef" } },
    {
      id: "land",
      source: "base",
      "source-layer": "landuse",
      type: "fill",
      paint: { "fill-color": "#e2e7e5" },
    },
    {
      id: "water",
      source: "base",
      "source-layer": "water",
      type: "fill",
      paint: { "fill-color": "#c8dce5", "fill-outline-color": "#9db7c5" },
    },
    {
      id: "roads",
      source: "base",
      "source-layer": "transportation",
      type: "line",
      paint: { "line-color": "#fff", "line-width": 1.6 },
    },
    {
      id: "structures",
      source: "base",
      "source-layer": "building",
      type: "fill",
      minzoom: 13,
      paint: { "fill-color": "#d7ddde" },
    },
    {
      id: "labels",
      source: "base",
      "source-layer": "place",
      type: "symbol",
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-size": 11,
        "text-font": ["Open Sans Regular"],
      },
      paint: { "text-color": "#526572", "text-halo-color": "#fff", "text-halo-width": 1 },
    },
  ],
};
export function Locator({ row, rows, choose }: { row: Row; rows: Row[]; choose: (r: Row) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mode, setMode] = useState(() => sessionStorage.getItem("seam.mapMode") || "Selected");
  useEffect(() => {
    sessionStorage.setItem("seam.mapMode", mode);
  }, [mode]);
  const [level, setLevel] = useState<keyof typeof levels>("Port");
  const [state, setState] = useState("Loading basemap…");
  const [ready, setReady] = useState(false);
  const v = row.v;
  useEffect(() => {
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: box.current!,
        style,
        center: [v.longitude, v.latitude],
        zoom: 11,
        dragRotate: false,
        touchPitch: false,
        attributionControl: { compact: true },
      });
    } catch {
      setState("Map unavailable · coordinates below");
      return;
    }
    map.current = m;
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(box.current!);
    m.once("load", () => setState((current) => (current === "Loading basemap…" ? "" : current)));
    m.on("error", () => setState("Basemap unavailable"));
    m.on("sourcedata", (e) => {
      if (e.sourceId === "base" && e.tile && e.tile.state === "loaded") setState("");
    });
    m.on("style.load", () => {
      m.addSource("traffic", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "contacts",
        source: "traffic",
        type: "circle",
        paint: {
          "circle-radius": 4,
          "circle-stroke-width": 1,
          "circle-stroke-color": "white",
          "circle-color": ["get", "ink"],
        },
      });
      setReady(true);
    });
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const el = document.createElement("div");
    el.className = "target-pin";
    const arrow = document.createElement("i");
    if (v.heading_degrees == null || v.heading_degrees < 0 || v.heading_degrees >= 360) {
      arrow.style.clipPath = "circle(35%)";
    } else {
      arrow.style.transform = "rotate(" + v.heading_degrees + "deg)";
    }
    const label = document.createElement("b");
    label.textContent = v.name;
    el.append(arrow, label);
    const pin = new maplibregl.Marker({ element: el }).setLngLat([v.longitude, v.latitude]).addTo(m);
    m.jumpTo({ center: [v.longitude, v.latitude], zoom: levels[level] });
    return () => {
      pin.remove();
    };
  }, [v, level]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const visible = rows.filter(
      (r) =>
        r !== row &&
        (mode === "All" ||
          (mode === "Flagged" && r.records.length) ||
          (mode === "Tankers" && /tanker/i.test(r.type))),
    );
    m.getSource<maplibregl.GeoJSONSource>("traffic")?.setData({
      type: "FeatureCollection",
      features: visible.map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r.v.longitude, r.v.latitude] },
        properties: {
          id: r.v.vessel_id,
          ink: r.result === "Sanctions" ? "#b91c1c" : r.records.length ? "#b45309" : "#657a8b",
        },
      })),
    });
    function select(e: maplibregl.MapLayerMouseEvent) {
      const r = rows.find((x) => x.v.vessel_id === e.features?.[0]?.properties.id);
      if (r) choose(r);
    }
    m.on("click", "contacts", select);
    return () => {
      m.off("click", "contacts", select);
    };
  }, [rows, row, mode, ready, choose]);
  return (
    <>
      <div className="t-bar">
        <Crosshair size={14} /> Locator
        <select aria-label="Map traffic" value={mode} onChange={(e) => setMode(e.target.value)}>
          {["Selected", "Flagged", "Tankers", "All"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="t-geo">
        <div ref={box} className="t-map" />
        <span className="coord">
          {v.latitude.toFixed(4)}° N · {v.longitude.toFixed(4)}° E
        </span>
        {state && <small className="map-msg">{state}</small>}
        <div className="zooms">
          <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>
            <Plus />
          </button>
          <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>
            <Minus />
          </button>
          <button
            aria-label="Recenter"
            onClick={() => map.current?.jumpTo({ center: [v.longitude, v.latitude], zoom: levels[level] })}
          >
            <Maximize2 />
          </button>
        </div>
      </div>
      <div className="t-tools">
        {(Object.keys(levels) as (keyof typeof levels)[]).map((x) => (
          <button
            key={x}
            aria-pressed={level === x}
            onClick={() => {
              setLevel(x);
              map.current?.jumpTo({ center: [v.longitude, v.latitude], zoom: levels[x] });
            }}
          >
            {x}
          </button>
        ))}
      </div>
    </>
  );
}

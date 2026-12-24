<p align="center">
  <img src="frontend/public/seam-mark-animated.svg" width="88" height="88" alt="SEAM logo" />
</p>

<h1 align="center">SEAM</h1>
<p align="center"><strong>Singapore Entity Analytics Maritime</strong></p>
<p align="center">
  <a href="https://www.seamproject.org/"><strong>Open the desktop demo</strong></a> ·
  <a href="#run-the-demo-locally">Run locally</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

SEAM brings vessel positions, ownership records, sanctions screening and maritime news onto one map of Singapore’s waters.

During my internship at Hanwha Shipping, I used vessel tracking data to follow crude oil and LNG flows and to research sanctions exposure. Finding a ship on a map was the easy part. Figuring out who operated it and which records supported a match meant piecing together information from several sources. I built SEAM to bring those steps into one place.

Built by [Shawn Khattak](https://www.linkedin.com/in/shawnkhattak/)

## Try an investigation

The [public demo](https://www.seamproject.org/) uses a fixed snapshot. You can explore it on desktop without an account or API keys.

1. Open **Vessels** and search for IMO `9872901`. Select **LNGSHIPS MANHATTAN** and compare its reported speed, heading and position timestamp.
2. Open **Ports** to see the terminals and service points nearby. A ship can be stationary near a terminal without having called there.
3. In **Risk & Sanctions**, filter by alert type and open a flagged vessel. Check whether the alert comes from a sanctions list, a detention record or conflicting identity information.
4. Open **Entities** and select a company to explore its fleet. A company can manage several vessels without owning them.

### What's in the snapshot?

| Vessels on the demo map | Vessels in the wider dataset | Source observations | Port locations |
| ---: | ---: | ---: | ---: |
| 1,132 | 4,792 | 307,250 | 468 |

The [demo map](demo/index.html) shows one position update. The [wider dataset](frontend/src/components/pages/AboutPage.tsx) spans multiple updates and includes 170 vessels with flags or sanctions records. Some evidence views in the demo use sample payloads. Check current source records before acting on a flag.

## How SEAM connects the data

| Source | What SEAM does with it |
| --- | --- |
| Singapore MPA OCEANS-X | Maps AIS positions, estimates distance to port facilities and links vessels to reported owners, operators and managers where available. |
| [OpenSanctions Maritime](docs/sources/sanctions.md) | Matches vessels by IMO number first, then MMSI, with a name or alias fallback. Groups sanctions, watchlist and detention records by vessel. |
| RSS.app | Collects maritime reporting and social posts. An optional AI weekly brief summarizes the news and links to its sources. |

The **Python and FastAPI** backend stores source records in **PostgreSQL with PostGIS**. Each observation includes the original payload, its source, timestamps and a payload hash. A vessel position or risk flag links back to its observation through an evidence ID.

The **React and TypeScript** frontend uses **MapLibre GL JS** to draw the latest position snapshot. In the database-backed app, switching from the map to a vessel profile lets you inspect the source record behind a flag.

[Risk rules](docs/risk-flags.md) assign a category and severity to each alert. For example, conflicting vessel identifiers can trigger a review. Missing ownership data alone does not. AI is limited to the news brief.

## Run the demo locally

With Git and Python 3 installed, serve the bundled demo from the repository root.

```sh
git clone https://github.com/shawnkhattak/SingaporeEntityAnalyticsMaritime.git
cd SingaporeEntityAnalyticsMaritime
python3 -m http.server 8080 --bind 127.0.0.1 --directory demo
```

Open [127.0.0.1:8080](http://127.0.0.1:8080/) in a desktop browser. The demo includes the vessel data and application code. Map tiles may need an internet connection. Press `Ctrl+C` to stop the server.

## Development

[Docker Compose](docker-compose.yml) runs the frontend on port `5173`, the API on `8000` and PostgreSQL on `5432`. Run `sh start.sh` to start the services and `sh stop.sh` to stop them. The [startup script](start.sh) creates `.env` from [.env.example](.env.example) if needed. Keep credentials in your local `.env` and check [API health](http://localhost:8000/api/health) after startup.

- **Vessel data** requires an `OCEANSX_API_KEY` with access to the relevant endpoints. Start with a positions snapshot, then fetch vessel particulars to populate company relationships.
- **Sanctions data** can be imported from a maritime CSV. Check the dataset date before importing. Live API matching requires separate credentials and confirmation.
- **News** uses `NEWS_RSS_URLS`. The optional weekly brief is disabled by default.

See the [data loading guide](docs/demo-data.md) for the refresh order and the [Operations Center](docs/dev-console.md) for job status and source health.

> **Development frontend:** [App.tsx](frontend/src/App.tsx) imports `DEMO_MODE`, which the [demo adapter](frontend/src/api-demo.ts) exports and the [standard API client](frontend/src/api.ts) currently lacks. This can prevent the default frontend from loading. The bundled demo runs independently.

## Further reading

[Data catalog](docs/data-catalog.md) · [Evidence model](docs/evidence-model.md) · [UI guide](docs/ui-overview.md) · [Testing](docs/testing.md) · [Known limitations](docs/known-limitations.md) · [Roadmap](docs/roadmap.md)

## License

Portfolio/demo project. Add a formal license before commercial reuse or public distribution.

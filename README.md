<p align="center">
  <img src="frontend/public/seam-mark-animated.svg" width="72" height="72" alt="SEAM logo" />
</p>

<h1 align="center">SEAM</h1>
<p align="center"><strong>Singapore Entity Analytics Maritime</strong></p>
<p align="center">
  <a href="https://www.seamproject.org/"><strong>Open desktop demo</strong></a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="docs/README.md">Documentation</a>
</p>

SEAM helps analysts screen vessels around Singapore. Select a ship to check its identity, reported position, detention history and sanctions records side by side.

```mermaid
mindmap
  root((SEAM))
    Vessels
      Position and speed
      IMO and MMSI
    Companies
      Owners and operators
      Related vessels
    Ports
      Terminals
      Distance to ship
    Risk
      Sanctions and detentions
      Identity conflicts
    News
      Maritime reporting
      Weekly brief
```

## Screen a vessel

The terminal uses a fixed snapshot. In the repository build, type `9872901 PSC` to open the detention records for that IMO. Press `/` to focus the command bar and `↑` or `↓` to move through the queue.

| Command | View |
| --- | --- |
| `DES` | Vessel identifiers and particulars |
| `PSC` | Port state control detentions and designation records |
| `AIS` | Reported position, speed, heading and timestamp |
| `OWN` | Available company links |
| `RAW` | Source comparison and JSON |

**IMO batch** accepts up to 100 unique numbers and exports CSV or JSON. Invalid, ambiguous and missing identifiers stay visible. A detention alone does not establish a sanctions designation. “No link” means the snapshot has no linked record.

The repository contains an older sample of 1,132 vessels. The hosted snapshot can differ. Check the observation date and verify current lists before acting.

## How the data flows

```mermaid
flowchart TD
    A["MPA OCEANS-X"] -->|Vessel data| D["Python · FastAPI"]
    B["OpenSanctions"] -->|Watchlists| D
    C["RSS.app"] -->|News| D
    D <--> E[("PostgreSQL · PostGIS")]
    D -->|Linked records| F["React · TypeScript · MapLibre"]
    F --> G["Map and vessel profiles"]
    F --> H["Risk and sanctions"]
    F --> I["News and weekly brief"]
```

SEAM screens vessels against OpenSanctions by IMO number first, then MMSI, then names and aliases. [Risk rules](docs/risk-flags.md) determine which matches to flag. AI only summarizes news.

To verify a flag in the database-backed app, open its [evidence record](docs/evidence-model.md) and check the source and timestamp. The public demo uses sample evidence for some records.

## Run locally

Use Node.js 22.12 or newer. The static build reads the bundled sample without API keys.

```sh
cd frontend
npm ci
npm run test:terminal
npm run build:site
npm run preview:site
```

Open the local URL printed by Vite. The terminal opens at `/`, the full map at `/map` and a vessel at `/v/9872901?tab=psc`. Serve `frontend/dist/site` with a fallback to `index.html` for deep links. The older `demo/` directory is a separate archived build.

<details>
<summary>Development setup with Docker Compose</summary>

Run `sh start.sh` to start the frontend (`5173`), API (`8000`) and database (`5432`). The script creates `.env` from [.env.example](.env.example) if needed. Run `sh stop.sh` to stop the services.

- Add `OCEANSX_API_KEY` to `.env` for vessel data. Follow the [data loading guide](docs/demo-data.md) to populate the map.
- Import the [OpenSanctions maritime CSV](docs/sources/sanctions.md) for bulk screening.
- Configure news feeds with `NEWS_RSS_URLS`. The AI brief is optional.

The standard frontend imports `DEMO_MODE` from [api.ts](frontend/src/api.ts), which currently lacks that export. This can prevent the development UI from loading. The bundled demo runs independently.

</details>

[Architecture](docs/architecture.md) · [Data catalog](docs/data-catalog.md) · [Operations](docs/dev-console.md) · [Limitations](docs/known-limitations.md)

## License

Portfolio/demo project. Add a formal license before commercial reuse or public distribution.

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

SEAM maps vessels around Singapore and connects each ship to available ownership records, sanctions alerts and maritime news.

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

## Explore the map

The demo uses a fixed snapshot. Search **Vessels** for IMO `9872901` to find **LNGSHIPS MANHATTAN**. Check its speed and position timestamp, then open **Ports** to see nearby facilities. Proximity alone cannot confirm a port call.

| Vessels on the map | Vessels in database | Source observations | Port locations |
| ---: | ---: | ---: | ---: |
| 1,132 | 4,792 | 307,250 | 468 |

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

From the repository root, serve the bundled demo with Python 3. No API keys are required.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory demo
```

Open [127.0.0.1:8080](http://127.0.0.1:8080/) in a desktop browser. Press `Ctrl+C` to stop.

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

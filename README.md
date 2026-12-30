<p align="center">
  <img src="frontend/public/seam-mark-animated.svg" width="64" height="64" alt="SEAM logo" />
</p>

# SEAM

**Singapore Entity Analytics Maritime**
A research framework for linking vessel observations in the Singapore Strait to maritime regulatory records.

[Methods](docs/research-methods.md) · [Development plan](docs/research-plan.md) · [Python implementation](backend/app/research) · [Documentation](docs/README.md)

## Research question

How often can a vessel position be linked to a regulatory profile by a unique, valid ship identifier? How often do the available identifiers disagree?

A vessel may change its name or radio identifier. A regulatory profile may also describe a historical event. SEAM examines identity and event dates separately so that a researcher can inspect the evidence behind each link.

## Data and method

The existing backend stores observations from Singapore’s [OCEANS-X](https://oceans-x.mpa.gov.sg/) and [OpenSanctions](https://www.opensanctions.org/). The research module reads a local export and reconstructs the evidence available at a specified cutoff.

```mermaid
flowchart TD
    A[("OCEANS-X")] --> B[/"Position observations"/]
    C[("OpenSanctions")] --> D[/"Maritime profiles"/]
    B --> E["Check sources and timestamps"]
    D --> E
    E --> F["Select records available at cutoff"]
    F --> G["Compare vessel identifiers"]
    G --> H["Observation-level results"]
    G --> I["Coverage and exclusions"]
    classDef source fill:#d4e1f3,stroke:#526077,color:#18283d
    classDef method fill:#eef2f7,stroke:#526077,color:#18283d
    classDef result fill:#dcebe6,stroke:#4e7167,color:#16362d
    class A,C source
    class B,D,E,F,G method
    class H,I result
    linkStyle default stroke:#526077
```

The unit of analysis is **one position observation**. A ship observed ten times contributes ten observations. Reported proportions describe the sample of positions, not the proportion of distinct ships.

## How a link is classified

An IMO number identifies a ship. An MMSI identifies a radio station and can be reassigned. SEAM checks the IMO checksum and treats agreement on MMSI alone as a candidate for review.

```mermaid
flowchart TD
    A["Position observation"] --> B{"Usable identifier?"}
    B -->|No| C["Insufficient information"]
    B -->|Yes| D{"Vessel profiles available?"}
    D -->|No| E["No comparison set"]
    D -->|Yes| F{"Shared IMO or MMSI?"}
    F -->|No| G["No link in sample"]
    F -->|Yes| H{"Contradictory identifiers?"}
    H -->|Yes| I["Conflict"]
    H -->|No| J{"One matching valid IMO profile?"}
    J -->|Yes| K["Exact IMO link"]
    J -->|No| L["Possible link"]
    classDef question fill:#d4e1f3,stroke:#526077,color:#18283d
    classDef neutral fill:#eef2f7,stroke:#526077,color:#18283d
    classDef review fill:#f6e7d3,stroke:#86664b,color:#422e1b
    classDef exact fill:#dcebe6,stroke:#4e7167,color:#16362d
    class B,D,F,H,J question
    class A,C,E,G neutral
    class I,L review
    class K exact
    linkStyle default stroke:#526077
```

A profile can contain both a port state control detention and a sanctions topic. The report retains each category, the basis for the link and the reported period. A detention alone provides no evidence of a sanctions designation.

## Reproduce the method

Python 3.12 or later is sufficient for the research module. The tests use synthetic observations and run offline.

```sh
cd backend
python3 -m unittest -v app.tests.test_research
python3 -m app.research --help
```

The [research protocol](docs/research-methods.md) explains how to export stored observations, run a study and interpret the output. The [application architecture](docs/architecture.md) covers FastAPI, PostgreSQL/PostGIS and the separate React interface.

## Limits of inference

The existing importer saves selected matches. An unmatched observation may reflect incomplete source coverage. These data cannot establish screening accuracy, current legal status or the prevalence of sanctions in the Singapore Strait. See the [validation plan](docs/research-plan.md) for the evidence required to evaluate those questions.

The existing web demo uses a separate historical snapshot. Its labels and counts are independent of this research module.

<details>
<summary>Existing application and licensing</summary>

From the repository root, run `sh start.sh` for the local application or `sh stop.sh` to stop it. See the [data loading guide](docs/demo-data.md) for source configuration. For the bundled static sample, use Node.js 22.12 or newer and run the following from the repository root.

```sh
cd frontend
npm ci
npm run test:terminal
npm run build:site
npm run preview:site
```

The repository has no formal software license. Third-party datasets remain subject to their providers’ terms.

</details>

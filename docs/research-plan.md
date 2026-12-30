# Research framework development plan

**Scope, 30 December 2026.** Study how reliably vessel observations can be linked to maritime regulatory records using evidence available by a specified time. Leave the website, demo data and deployment unchanged.

| Stage | Deliverable | Acceptance condition |
| --- | --- | --- |
| 1. Evidence | Read the existing source_observations contract through source-specific adapters | Each included row has a source, record ID, observed and fetched times, and a verified payload digest. No source credentials required. |
| 2. Study population | Select a bounded observation window and an independent knowledge cutoff | Later revisions cannot change earlier results. Tied revisions have an explicit rule. Report exclusions. |
| 3. Linkage | Distinguish exact IMO matches, candidates, conflicts and missing information | A reused radio identifier or name alone cannot confirm a match. Preserve competing records. |
| 4. Interpretation | Keep record category, reported period and identity separate | A detention cannot by itself produce a sanctions classification. Missing dates stay unknown. |
| 5. Reproduction | Generate a deterministic report with a version, input fingerprint, denominators and source references | Reordered input gives an identical report. A changed eligible payload changes the fingerprint. |
| 6. Review | Publish executable checks, methods and Mermaid figures | A clean checkout can run the analysis tests without database credentials or network access. |

## Subsequent research

- Preserve complete source editions and withdrawal events. Measure what fraction of the original sources the stored observations cover.
- Evaluate precision and recall against independently adjudicated vessel pairs, stratified by identifier availability. Record disagreements and confidence intervals.
- Extend evidence adapters to dated ownership roles, port proximity and news mentions separately. Use a labelled geographic-name control set before treating a mention as a vessel link.
- Review data permissions, user interface, exports, mobile usability, accessibility and deployment separately before any public demonstration.

The first six stages establish a method. They do not establish performance on real vessels.

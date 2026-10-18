## Contract-check report — 40-1 contract.md

Framework: BMAD v6 story, native engine. `source_class: non-confidential` (synthetic internal planning doc, no PII). gbrain prior-art lookup: not run (headless workflow run). Checked 2026-10-18.

| ID | Statement | Tag | Verification method / Note |
| --- | --- | --- | --- |
| AC-001 | One inventory row per `src/` file that writes `entities.properties` (single/multi-line or dynamic SET) | → fact | unit test: `tests/unit/architecture/entity-write-inventory.test.ts` scans `src/` and diffs against the table |
| AC-002 | Every `N` row has a one-line justification | → fact | unit test: same guard asserts a non-empty justification cell |
| AC-003 | Harness seeds ≥16,000 entities via the real migration chain and runs 1,000 `updateEntity` calls | → fact | performance gate: `entity-update-latency.perf.test.ts` asserts the counts |
| AC-004 | Inventory records `p50_ms/p95_ms/p99_ms/sample_size/db_entity_count` | → fact | unit test: guard asserts the results table header |
| AC-005 | `NFR1 budget = <N> ms p95` + rationale; `<N>` equals `NFR1_P95_BUDGET_MS` | → fact | unit test: guard parses the line and compares it with the constant |
| AC-006 | Story 40.2 links the doc and cites the budget | → fact | unit test, delivered by slice 40-2 (epic text edit) |
| — | "Whether the budget is defensible" | → commentary | Review judgment; the rationale states the arithmetic. |

### Totals

- 6 facts (5 unit test, 1 performance gate), 1 commentary, 0 deleted.

### Red flags (universal six)

- Audit trail: no production write changes in this slice; the audit claim belongs to 40.2. Not a defect.
- Accessibility / backward compatibility: N/A (no UI, no published contract change); frame no-gos carry diff-scope checks.
- Privacy: synthetic data only, temp file removed. Covered by frame no-go.
- HTML companion (`softcom-render`) not generated in this headless run. The markdown is canonical.

Cleaned doc: `contract.md` already carries an `AC-NNN` id and verification method on every line, so it is the cleaned doc.

# Frame — Story 40.4: Observation Storage Growth Guard

> Facts-First slice · **native pipeline (no BMAD engine)** · Tribe: PersonalFLOW (Local-first Desktop)
> Source: `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md` → Story 40.4

## Outcome

A PersonalFLOW operator can read how much of the database the `observations`
table consumes — bytes, row count, and ratio of total DB size — and is
automatically warned when observations exceed **10%** of DB size (NFR3 breach),
so the ADR's re-open trigger is detected without a manual profiling run.

## Appetite

**0.5 engineer-day.** Data-access point only — no UI, no migration, no
write-path changes. If it grows past one new handler + one helper module, stop
and re-frame.

## Tribe + No-gos (PersonalFLOW pack — each names its check)

| Category | Concrete check for this slice |
| --- | --- |
| **Accessibility** | N/A — no UI in this slice (data-access point only). _Check:_ zero files under `src/renderer/` touched (verifiable in the diff). |
| **Privacy / local-first** | Reads local SQLite only; zero outbound calls. _Check:_ handler body contains no `fetch`/`http`/network import (grep-verifiable). |
| **Audit trail** | Read-only — emits no observations, mutates nothing. _Check:_ no `INSERT`/`UPDATE`/`DELETE` in the handler or helper (grep-verifiable). |
| **Domain conformance** | Returns the exact contract shape `StorageStats`. _Check:_ unit tests assert every field + the `NFR3_BREACH` warning. |
| **Performance / SLO** | Constant number of aggregate statements (no per-row scan in app code). _Check:_ helper issues ≤ 3 prepared statements (verifiable in the diff). |
| **Backward compatibility** | Additive only — new channel + new preload method. _Check:_ diff adds no change to any existing channel name or return shape. |
| **Portability** | Unaffected — read-only stat; no export/import surface. _Check:_ no schema change. |

## Out of scope

- Any UI / settings panel (explicitly deferred by the story).
- Backfill, pruning, or rotation of observations.
- Gating writes on the ratio — the guard is **observe-only**.
- Historical trend / time-series tracking of the ratio.

## Open questions / pair

- `dbstat` virtual-table availability in the shipped `better-sqlite3` build —
  resolved during Beat 4 by empirical check; documented as a verified fact in
  `contract.md`.
- Owner: solo. Contract reviewed against the four epic-40 Story-40.4 ACs.

**Exit:** Outcome ✓ · Appetite ✓ · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ → ready for Contract.

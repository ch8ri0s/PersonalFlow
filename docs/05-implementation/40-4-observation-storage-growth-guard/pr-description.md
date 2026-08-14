# Story 40.4 — Observation Storage Growth Guard

> Definition of Done = a list of **green facts**, not prose. Reviewers challenge
> the facts. Produced via the **native Facts-First pipeline (no BMAD engine)** —
> see `weight-comparison.md`.

## What

New read-only IPC handler `kg:system:storageStats` that reports the
`observations` table's size vs total DB size and flags an **NFR3 breach** when it
exceeds 10%. No UI (data-access point only), no migration, no write-path changes.

## Contract

`ServiceResult<StorageStats>` on channel `kg:system:storageStats` (no params):
`{ total_db_bytes, observations_bytes, observations_ratio, observations_row_count, warning?, message? }`.
Exposed to the renderer as `window.kg.storageStats()`.

## Green facts (each is mechanically checked)

- [x] **Normal** (ratio < 10%) → stats returned, no `warning` — `storageStats.test.ts`, `systemHandlers.test.ts`
- [x] **Breach** (ratio > 10%) → `warning: 'NFR3_BREACH'` + message mentioning 10% — `storageStats.test.ts`, `systemHandlers.test.ts`
- [x] **Threshold boundary** (exactly 10%) → not a breach — `storageStats.test.ts`
- [x] **Empty observations table** → zeros, ratio 0, no divide-by-zero — `storageStats.test.ts`
- [x] **DB unavailable** → `{ success: false }`, no throw — `systemHandlers.test.ts`
- [x] **Total size** via `PRAGMA page_count * page_size`; **observations size** via `dbstat` (availability verified empirically)
- [x] **Preload** exposes `window.kg.storageStats()` invoking the channel
- [x] `npm run typecheck` green · `npm run lint` green (repo-wide) · 44/44 touched tests green
- [x] IPC channel snapshot reconciled — diff is exactly `+ "kg:system:storageStats"`

## No-go coverage (PersonalFLOW pack)

- [x] **Accessibility** — N/A, zero `src/renderer/` files touched
- [x] **Privacy / local-first** — no outbound calls; reads local SQLite only
- [x] **Audit trail** — read-only; no `INSERT/UPDATE/DELETE`
- [x] **Domain conformance** — exact `StorageStats` shape asserted by tests
- [x] **Backward compatibility** — additive only (new channel + new preload key)

## Drift fixed in this commit (THE NON-NEGOTIABLE)

Epic AC #2 specified `window.kg.system.storageStats()`, but `window.kg.system`
is already a **function** (`kg:system:operation`) in this codebase. Reconciled to
`window.kg.storageStats()` and recorded in `contract.md` — same commit.

## Out of scope

UI / settings panel · backfill / pruning · gating writes on the ratio · trend tracking.

## Files

`src/electron/handlers/migrated/storageStats.ts` (new) ·
`systemHandlers.ts` (register) · `src/main/preload/system.ts` + `preload.ts` (expose) ·
`tests/unit/handlers/storageStats.test.ts` (new) · `systemHandlers.test.ts` (+4 tests) ·
`ipc-contract-integrity.test.ts.snap` (+1 channel) · slice docs under `docs/05-implementation/40-4-…/`.

# Frame — Story 40.1: Call-Site Inventory & Latency Baseline for Entity Writes

> Facts-First slice · native pipeline · Tribe: PersonalFLOW (local-first desktop, universal six no-gos)
> Source: [spec][_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md#Story 40.1]
> Amended by: [spec][docs/05-implementation/adr/0048-field-update-observations-are-the-single-value-history.md] (status **Proposed**, PR #975, not yet on `dev`)
> Mode: non-interactive (the BMAD story already carries the five fields). The gaps below were resolved from code facts; none needs a human answer before work starts.

## Gaps surfaced (resolved from code, recorded so review can challenge them)

> Gap 1 (story text vs code): the story benchmarks `EntityLifecycleService.update`. That class has no `update`; it owns delete and restore. The single property-update path is `EntityUpdateService.update` (`src/services/kg/crud/EntityUpdateService.ts`), reached through `EntityCRUDFacade.update` from `EntityServiceFacade.updateEntity`. The baseline measures `EntityServiceFacade.updateEntity`, which is the call every production caller makes.

> Gap 2 (story commands miss multi-line SQL): `rg -n "UPDATE entities SET" src/` only matches single-line SQL (3 hits). The main writers (`EntityUpdateService`, `EntityBatchService`, `EntityCRUDRepository`) use multi-line template SQL. The inventory adds a multi-line pass, and a guard test re-runs that pass on every CI run.

> Gap 3 (`npm run seed:large` does not exist): the harness seeds its own 16,000-entity database through the full real migration chain instead of adding an npm script. That is the "or equivalent" the AC allows.

> Gap 4 (measurement environment): the harness uses bare `better-sqlite3` (no SQLCipher) on a temp file in WAL mode. Encryption overhead in the packaged app is not measured. The budget carries a margin for it.

> Gap 5 (doc location): the AC names `.scratch/2026-04-XX-…`. `.scratch/` is git-ignored, so the PR could not carry it. The doc lives in this folder, as the orchestrator instructed.

## Outcome

A maintainer planning Story 40.2 opens one committed document that lists every code path writing `entities.properties`, each classified Y/N for audit emission with a reason. The same document holds a measured p50/p95/p99 baseline of the entity update path on a 16,000-entity database, and the NFR1 p95 budget that Story 40.2 must meet.

## Appetite

**1 engineer-day.** One doc, one perf harness, one drift guard test, and no production code. Loop budget: `max_iterations: 40`, `wall_clock: 1 Bolt / 8h`, `on_breach: escalate`. `max_tokens` is a gap (no house number yet; set from pilot data).

## No-gos (each with its check)

| Category | Check |
| --- | --- |
| Accessibility | No UI. Check: the diff touches nothing under `src/renderer/`. |
| Privacy / local-first | The harness uses synthetic data in a temp dir only. Check: no network import, and the temp file is removed in `afterAll`. |
| Audit trail | Read-only analysis; no production write path changes. Check: the diff touches nothing under `src/`. |
| Domain conformance | The inventory is complete. Check: `tests/unit/architecture/entity-write-inventory.test.ts` fails if a `src/` file writes `entities.properties` and is missing from the inventory. |
| Performance / SLO | The baseline is measured, not guessed. Check: the perf test prints `p50_ms/p95_ms/p99_ms/sample_size/db_entity_count` and asserts `db_entity_count >= 16000` and `sample_size = 1000`. |
| Backward compatibility | Nothing ships to users. Check: no migration and no IPC change. |

## Out of scope

- Any observation emission (Story 40.2).
- Latency logging in the app (Story 40.3).
- A `seed:large` npm script (the harness seeds itself).
- Measuring SQLCipher overhead.

## Open questions / pair

- None blocking. ADR-0048 is still Proposed, but 40.1 does not depend on its payload shape.
- Owner: solo agent run. Reviewer: Olivier at PR review.

**Exit:** Outcome ✓ · Appetite ✓ (loop budget filled, tokens = gap) · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ · STATE.md seeded ✓ → ready for beat 2.

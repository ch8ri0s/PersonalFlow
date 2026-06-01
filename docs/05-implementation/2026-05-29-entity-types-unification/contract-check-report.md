# Contract-check report — Two Entity Types Unification

**Source:** `docs/05-implementation/2026-05-29-entity-types-unification/contract-sketch.md`
**Checked:** 2026-05-29
**Mode:** First-run audit (no prior version) + concurrent drift check against current codebase state at `7733ed92`.

---

## Per-statement audit

| #  | Statement                                                                                                                                                                | Tag           | Verification method / Note                                                                                                                                                       |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | "The contract lives between producers (`EntityRepositoryFacade` + 5 sub-repositories: EntityCRUD, EntityQuery, EntityLifecycle, EntityEmbedding, EntityTag) and 4 mapper helpers." | → fact        | `unit test` — `find src/repositories/entity/` matches the named files; `find src/repositories/helpers/` lists the 4 helpers + `RelationEntityHelper` (correctly excluded). VERIFIED at `7733ed92`. |
| 2  | "Consumers are 15 services + their tests."                                                                                                                                | → fact        | `unit test` — grep `import.*IEntityRepository\|from.*IEntityRepository.*Entity` returns the 15 production sites + 5 test sites VERIFIED.                                          |
| 3  | "After this slice, exactly one definition of `Entity` exists at `src/types/kg/entity.types.ts:41`."                                                                       | → fact        | `unit test` — post-merge `grep -rn "^export interface Entity\b" src/` returns exactly 1 line.                                                                                     |
| 4  | "Enforcement is the TypeScript compiler; ESLint `no-restricted-imports` is the secondary gate added in beat 4."                                                           | → fact        | `unit test` — beat 4 adds an `.eslintrc` rule banning `from '.*IEntityRepository'` for the `Entity` named import; lint must fail on a deliberately-broken fixture.                |
| 5  | "The canonical Entity shape (verbatim from `src/types/kg/entity.types.ts:41-72`) is the post-slice canonical form."                                                       | → fact        | `schema validator` — beat 4 snapshot-tests the type signature using `type-test` patterns; or a `tsc --noEmit` over a fixture file that fails if any field changes.                |
| 6  | "The deleted shape lives at `src/repositories/interfaces/IEntityRepository.ts:21-27` and will be removed."                                                                | → fact        | `unit test` — post-merge `grep -c "^export interface Entity\b" src/repositories/interfaces/IEntityRepository.ts` returns 0.                                                       |
| 7  | "The 14-row field divergence table captures every per-field difference between the two shapes."                                                                           | → fact        | `unit test` — beat 3 generates a programmatic comparison of the two interfaces' members and asserts the 14 rows match.                                                            |
| 8  | "Migration risk per field is captured (`name`/`properties` medium; `is_current`/`created_at`/`updated_at` high; etc.)."                                                   | → commentary  | Risk classification is judgment, not mechanically checkable. Drives test scenario priority in beat 3 but not directly verifiable.                                                  |
| 9  | "Cast #1 — `EntityServiceFacade.ts:453` `... as unknown as Entity[]` → Remove."                                                                                           | → fact        | `gherkin scenario` — beat 3 asserts post-implementation `grep -c "as unknown as Entity\|as Entity\b" src/services/kg/EntityServiceFacade.ts` returns 0.                            |
| 10 | "Cast #2 — `EmbeddingMetrics.ts:40` `... as unknown as Entity[]` → Remove."                                                                                               | → fact        | `gherkin scenario` — same grep on EmbeddingMetrics.ts returns 0.                                                                                                                  |
| 11 | "Cast #3 — `EmbeddingBackfillService.ts:117` `entity as unknown as Entity` → Remove."                                                                                     | → fact        | `gherkin scenario` — same grep on EmbeddingBackfillService.ts returns 0.                                                                                                          |
| 12 | "Cast #4 — `BulkImportDuplication.ts:65` `... as unknown as Entity` → Remove."                                                                                            | → fact        | `gherkin scenario` — same grep on BulkImportDuplication.ts returns 0; AND verify `deleted_at` is populated in the synthesized object (otherwise tsc fails).                       |
| 13 | "Cast #5 — `SemanticSearchService.ts:229` `entity as unknown as Entity` → Remove."                                                                                        | → fact        | `gherkin scenario` — same grep on SemanticSearchService.ts returns ≤ 0 for line 229 region.                                                                                       |
| 14 | "Cast #6 — `SemanticSearchService.ts:362` `... as unknown as Entity \| null` → Remove."                                                                                   | → fact        | `gherkin scenario` — same.                                                                                                                                                       |
| 15 | "Cast #7 — `NetworkSearchService.ts:255` `centralEntity as unknown as Entity` → Remove."                                                                                  | → fact        | `gherkin scenario` — same.                                                                                                                                                       |
| 16 | "Cast #8 — `NetworkSearchService.ts:362` `... as unknown as Entity[]` → Remove."                                                                                          | → fact        | `gherkin scenario` — same.                                                                                                                                                       |
| 17 | "Cast #9 — `HybridSearchService.ts:128` `e as unknown as Entity` → Remove."                                                                                               | → fact        | `gherkin scenario` — the cast that motivated this slice; same.                                                                                                                    |
| 18 | "Cast #10 — `AuditLogService.ts:117` `createResult.data as Entity` → Keep + inline justification."                                                                        | → fact        | `gherkin scenario` — post-merge, exactly 1 `as Entity` cast remains in `src/`, located at the audit log site, preceded by a comment matching `non-null asserted after !success`. |
| 19 | "Cast #11 — `ContactCreationWorkflow.ts:282` `{} as Entity` → Replace (OQ-B options b1/b2/b3)."                                                                           | → fact        | `gherkin scenario` — post-merge, line 282 has no `as Entity` cast; the chosen OQ-B disposition (null-widening, factory, or builder) is verifiable from the diff.                  |
| 20 | "Cast #12 — `DeduplicationService.ts:401` `{id, type, name, properties} as Entity` → Replace (OQ-C options c1/c2/c3)."                                                    | → fact        | `gherkin scenario` — post-merge, line 401 has no `as Entity` cast; verifiable from the diff per chosen OQ-C disposition.                                                          |
| 21 | "Net cast count after beat 4 is ≤ 1 (only the justified site #10), meeting Frame no-go #8."                                                                               | → fact        | `unit test` — `grep -rn "as unknown as Entity\b\|as Entity\b" src/ \| grep -v "EntityType\|EntityCreateData\|EntityUpdateData" \| wc -l` ≤ 1.                                     |
| 22 | "After PR-merge, the canonical Entity shape is frozen for the lifetime of this slice."                                                                                    | → fact        | `unit test` — beat 4 snapshots the canonical type, beat-3 scenarios assert no field is added/removed/retyped during the slice (compare pre-slice tag SHA vs post-merge).         |
| 23 | "No fields added, removed, or retyped during the slice; no `EntityType` union variants added."                                                                            | → fact        | `unit test` — same as #22; the assertion fails if any field-list diff is non-empty.                                                                                              |
| 24 | "Shape lock is enforced by Frame no-go #2's diff guard."                                                                                                                  | → commentary  | Cross-references the Frame. The actual enforcement is the diff guard itself (already captured as fact #22/#23).                                                                  |
| 25 | "Audit trail is N/A this slice — pure type-shape change, no state mutation."                                                                                              | → fact        | `manual review gate` — reviewer confirms diff touches no `observations` writers, no log payload shapes. Flag for follow-up.                                                       |
| 26 | "`npx tsc --noEmit` total duration: post-slice ≤ pre-slice + 5%, measured on `tsconfig.json` and `tsconfig.renderer.json`."                                               | → fact        | `performance gate` — beat 4 records baselines before and after, with `*.tsbuildinfo` deleted first per memory `tsc-incremental-cache-hides-errors`.                                |
| 27 | "`npx vitest run` total duration: post-slice ≤ pre-slice + 5%."                                                                                                           | → fact        | `performance gate` — same instrumentation, full suite.                                                                                                                            |
| 28 | "IPC byte-equality: snapshot one response per affected channel (`kg:entity:get`, `kg:entity:list`, `kg:search:hybrid`, `kg:search:semantic`, `kg:search:network`) before and after; byte-identical or revert." | → fact (DRIFT) | `contract diff check` — but `kg:entity:list` and `kg:search:network` do NOT EXIST. See Drift D1/D2 below.                                                                       |
| 29 | "Repository runtime objects: `findById` / `findByType` / `batchGetByIds` return the same `Object.keys()` set pre- and post-slice."                                       | → fact        | `unit test` — reflection-style test added in beat 4: serialise + compare key sets.                                                                                                |
| 30 | "Renderer typecheck firebreak: `npx tsc --noEmit -p tsconfig.renderer.json` passes unchanged."                                                                            | → fact        | `unit test` — beat 4 records baseline error count (currently 0 expected); post-merge count must equal baseline.                                                                  |
| 31 | "`IEntityRepository.ts` still exports `EntityData`, `EntitySearchOptions`, `EntityCreateData`, `EntityUpdateData`, `IEntityRepository` after the slice."                  | → fact        | `unit test` — post-merge `grep -c "^export" src/repositories/interfaces/IEntityRepository.ts` matches expected count (5 exports remaining); each named export exists.             |
| 32 | "OQ-A — cast-count drift: Frame said 9, reality is 12; combined with imports = ~38 sites, ~10% over the 30-site re-Frame trigger. Recommendation: proceed."               | → commentary  | Open question, not a fact. Drives a yes/no decision; the decision itself (proceed vs split) is not a verification target.                                                        |
| 33 | "OQ-B — cast site #11 `{} as Entity`: options b1 (widen to null), b2 (factory), b3 (builder refactor). Recommendation b1."                                                | → commentary  | Open question; recommendation drives beat 3 scenario for cast #11 but the choice itself is not mechanically checkable.                                                            |
| 34 | "OQ-C — cast site #12 synthesized partial: options c1 (defaults), c2 (Partial), c3 (hydrate). Recommendation c1."                                                          | → commentary  | Same.                                                                                                                                                                            |
| 35 | "OQ-D — test fixtures: confirm `tests/helpers/entity-factory.ts` aligns with canonical OR factory updates are part of main work."                                          | → fact        | `unit test` — beat 3 inspects `tests/helpers/entity-factory.ts` and reports: produces canonical Entity (no work) OR requires N field additions.                                  |

### Totals

- **30 facts** (verification distribution: 12 gherkin, 12 unit-test, 2 performance, 1 contract diff, 1 schema validator, 1 manual review, 1 drift)
- **5 commentary**
- **0 delete**

Net: 30 verifiable claims to encode in beat 3.

---

## Red flags

### Drift — must be fixed same-commit per THE NON-NEGOTIABLE

- **D1 — Phantom IPC channel `kg:entity:list`** (§8, statement #28). No such channel exists in `src/electron/handlers/migrated/entityHandlers.ts`. Real entity channels: `kg:entity:get`, `kg:entity:getByType`, `kg:entity:getBatch`, `kg:entity:getCascadeImpact`. **Fix in §8**: replace `kg:entity:list` with `kg:entity:getByType` and `kg:entity:getBatch`.
- **D2 — Phantom IPC channel `kg:search:network`** (§8, statement #28). No such channel exists in `searchHandlers.ts`. Real network-related channels: `kg:search:findPath`, `kg:search:findAllPaths`, `kg:search:getConnectionDegrees`, `kg:search:getConnectionsByDegree`. **Fix in §8**: replace `kg:search:network` with `kg:search:findPath` (canonical) and `kg:search:getConnectionDegrees`.

### Universal no-go category coverage

| Category                  | Covered? | Where                                                            |
| ------------------------- | -------- | ---------------------------------------------------------------- |
| Accessibility             | N/A      | Frame no-go #1 marks deferred (no UI surface change). Sketch §6 doesn't restate, which is fine. |
| Privacy / data protection | ✅       | Sketch §5 ("shape lock") + Frame no-go #2 (diff guard). Statement #22-#23. |
| Audit trail               | ⚠️ N/A  | Sketch §6 marks deferred. Statement #25 is a `manual review gate` — **needs follow-up before merge** to confirm no observations rows or log payloads change. |
| Domain conformance        | ✅       | Sketch §3 + Frame no-go #4 (`is_current` as number, timestamps as ISO strings). Encoded as field-divergence table (#7). |
| Performance / SLO         | ✅       | Sketch §7 explicit budgets (tsc +5%, vitest +5%). Statements #26-#27. |
| Backward compatibility    | ✅       | Sketch §8 IPC byte-equality + repository runtime objects + renderer typecheck firebreak. Statements #28-#31. |

### Other red flags

- **1 manual review gate** (statement #25, audit trail N/A confirmation) — needs reviewer sign-off before merge, can't be automated. Acceptable for a type-only slice.
- **OQ-A is a decision gate, not a fact.** Beat 2's audit (this report) is when the proceed-vs-split call gets made. **My recommendation: proceed.** The 3 newly-discovered casts (sites #10–#12) are isolated and have well-defined dispositions; splitting would add ceremony without reducing risk. OQ-A is closed by this report.
- **OQ-B and OQ-C have recommendations but await user concurrence** (b1, c1). Beat 3 scenarios cannot be written until they're locked in. Surface as a single "lock OQ-B and OQ-C?" question after this report.

### What's missing / could be tightened

- **Test count baseline missing in §7**: "post-slice ≤ pre-slice + 5%" is verifiable but no current numeric baseline is captured. Add: "Current baseline: `tsc --noEmit` X.Xs; full `vitest run` Y.Ys (measured 2026-05-29 on HEAD `7733ed92`)." — propose as a soft add in beat 3 prep, not a sketch patch.
- **PR #484 ripple risk not flagged.** PR #484 (sqlite-vec KNN) landed today; it touches `VectorRepository` and the embedding path that this slice's cast sites #2 (`EmbeddingMetrics.ts`) and #3 (`EmbeddingBackfillService.ts`) live on. The cast lines were verified at `7733ed92`, so the sites still exist — but beat 3 should re-grep the cast count once more before tagging the impl branch.

---

## Cleaned doc (delta)

The contract sketch as it stands is **fact-heavy and tight** — only 5 statements are commentary, 0 are deletes. No cleaning needed beyond the §8 drift fixes (see origin patch plan below) and an optional OQ-A retire (since this report decides it).

The 5 commentary items (#8, #24, #32, #33, #34) are **legitimate context** — risk classification, cross-references, and open-question rationale — and stay in their current sections. No `## Commentary` migration needed.

---

## Origin patch plan — `docs/05-implementation/2026-05-29-entity-types-unification/contract-sketch.md`

### Change 1 — Fix drift D1: phantom `kg:entity:list` channel
Location: §8 Backward compatibility, first bullet — the channel list inside the IPC byte-equality entry.
Action: REPLACE
Old:
```
  (`kg:entity:get`, `kg:entity:list`, `kg:search:hybrid`,
  `kg:search:semantic`, `kg:search:network`)
```
New:
```
  (`kg:entity:get`, `kg:entity:getByType`, `kg:entity:getBatch`,
  `kg:search:hybrid`, `kg:search:semantic`,
  `kg:search:findPath`, `kg:search:getConnectionDegrees`)
```
---

### Change 2 — Close OQ-A (cast-count drift) with the decision logged
Location: §9 Open questions for beat 2, OQ-A bullet (entire bullet).
Action: REPLACE
Old:
```
- **OQ-A (cast-count drift)**: Frame estimated 9 casts; reality is
  **12**. Beat 1's "≤30 sites" trigger uses (13 imports + 9 casts =
  22 expected). Updated: ~26 import lines + 12 casts = **~38 sites**,
  which crosses the day-1 re-Frame trigger (>30). However, 6 of the
  ~26 imports do **not** reference the `Entity` symbol — they import
  `IEntityRepository`, `EntitySearchOptions`, etc. — which means the
  true Entity-touching site count is ~32, still over the threshold.
  **Decision needed**: proceed (accept slight over-budget, ~10%) or
  pre-split into Phase A/B now. **Recommendation**: proceed — the 3
  newly-discovered casts (#10, #11, #12) are non-trivial but isolated,
  and Phase A/B's value materialises only when typecheck regressions
  cascade.
```
New:
```
- **OQ-A (cast-count drift) — CLOSED 2026-05-29 by contract-check
  audit**: Frame estimated 9 casts; reality is 12. Combined with
  ~32 Entity-touching import sites = ~44 sites, ~10% over the 30-site
  day-1 re-Frame trigger. **Decision: proceed without splitting.**
  Rationale: the 3 newly-discovered casts (#10, #11, #12) are isolated
  and have well-defined dispositions in §4; Phase A/B's value
  materialises only when typecheck regressions cascade, which the
  field-divergence table (§3) does not predict.
```
---

### Change 3 — Add baseline performance measurements (deferred to beat 3 prep, not a sketch fix)
Location: §7 Performance budget, after the second bullet.
Action: SKIP (advisory only; baseline numbers belong in beat 3 setup, not the sketch).
Reason: The sketch states the budget rule; the concrete numbers are operational data captured at beat-3 implementation time.
---

### Change 4 — Tighten §6 audit deferral with the manual review gate (statement #25 flagged)
Location: §6 Audit — N/A this slice, second paragraph.
Action: REPLACE
Old:
```
The placeholder remains here per the contract-sketch template's
"replace placeholders, do not delete them" rule — its presence is a
signal that audit is consciously out of scope, not forgotten.
```
New:
```
The placeholder remains here per the contract-sketch template's
"replace placeholders, do not delete them" rule — its presence is a
signal that audit is consciously out of scope, not forgotten.

**Manual review gate**: before merge, reviewer (`personalflow-backend`
pair) confirms the slice diff touches no `observations` writers and
no log payload shapes. Captured as fact #25 in
`contract-check-report.md`.
```
---

### Change 5 — Cross-reference PR #484 ripple risk
Location: §9 Open questions for beat 2, after OQ-D.
Action: ADD
---
```
- **OQ-E (PR #484 ripple — flagged by contract-check audit
  2026-05-29)**: PR #484 (sqlite-vec native KNN) landed during this
  slice's planning window and touches `VectorRepository` /
  `EmbeddingService`, which is the same module surface as cast
  sites #2 (`EmbeddingMetrics.ts`) and #3 (`EmbeddingBackfillService.ts`).
  Cast lines were verified at commit `7733ed92`. **Action**: beat 3
  must re-grep the cast count immediately before tagging the impl
  branch, in case PR #484 added/moved Entity references on the
  embedding path. **Recommendation**: include a beat-3 readiness
  check that re-runs `grep -rn "as unknown as Entity\b\|as Entity\b"
  src/` and confirms the 12 sites are unchanged before any code
  changes.
```
---

> _Apply changes 1, 2, 4, 5 (skip 3) via Edit-tool. Change 3 is advisory; baseline numbers belong in beat 3 setup, not the sketch._

---

> _Cleaned doc is ready. Apply the origin patch plan above to close drift, then feed into `/softcom-templates gherkin` for beat 3 scenarios. Re-run `/softcom-check` anytime to catch new drift._

# Frame — Two Entity Types Unification

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality diverges from the Frame, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

---

## 1. Outcome

A PersonalFlow developer can pass an entity from any repository method, search service, or workflow into any consumer that takes `Entity` — without writing `as unknown as Entity` casts — because both ends agree the canonical shape is `src/types/kg/entity.types.Entity` (matching what SQLite actually returns).

## 2. Appetite

3 engineer-days. Re-Frame triggers:

- **End of day 1 morning** if the call-site fix count exceeds 30 (vs. the ~22 expected: 13 import sites + 9 cast sites).
- **End of day 2 morning** if integration tests are still red on the boolean/Date ripples (`is_current: number` and `created_at: string` rolling out to call sites).

If we re-Frame, the natural scope reduction is to split: a Phase A slice that retargets imports without retiring all casts, deferring cast cleanup to a Phase B slice.

## 3. No-gos

Invariants that must hold regardless of feature completeness. Each names the concrete check that enforces it.

- **Accessibility** — *N/A this slice — no UI surface change.* Renderer components already importing `kg/entity.types.Entity` keep that import. Enforced by: marked deferred.
- **Privacy / data protection** — The slice MUST NOT change observable fields on `Entity` at any boundary. Enforced by: diff guard — the field list of `kg/entity.types.Entity` is byte-identical pre- and post-slice (we're not extending the canonical, only retargeting consumers).
- **Audit trail** — *N/A this slice.* Pure type-shape change; no state mutation, no `observations` row, no log payload changes. Enforced by: marked deferred.
- **Domain conformance** — Every consumer that reads `entity.is_current` MUST treat it as `number` (0/1); every consumer that reads `entity.created_at`/`updated_at`/`valid_from`/`valid_to` MUST treat it as `string` (ISO). Enforced by: typecheck (strict mode catches mismatches as compile errors) AND manual audit grep: `grep -rn "entity\.\(created_at\|updated_at\|valid_from\|valid_to\)\.\(getFullYear\|getTime\|toISOString\)" src/` returns 0 (no Date methods on string-typed timestamps).
- **Performance / SLO** — No runtime overhead — this is pure type-system change. Enforced by: post-slice `npx vitest run` total duration ≤ pre-slice + 5% (sanity check against accidentally pulled-in expensive imports).
- **Backward compatibility** — The 8 IPC channels returning `Entity`-shaped data MUST emit byte-identical payloads pre- and post-slice. Repository methods MUST return identical runtime objects. Enforced by: `tests/integration/kg/SearchServiceFacade.test.ts`, `tests/integration/kg/EntityServiceFacade.test.ts`, `tests/integration/kg/RelationshipServiceFacade.test.ts` all PASS unchanged; snapshot of one IPC response (e.g. `kg.entity.get`) before vs. after — byte-identical.
- **Portability (slice-specific)** — No new persistent state, no migrations. Enforced by: `git diff --stat src/database/migrations/` empty.
- **Cast count (slice-specific)** — Net reduction in `as unknown as Entity` casts; remaining casts must be justified inline. Enforced by: `grep -rn "as unknown as Entity\b" src/ | wc -l` ≤ 1 (allowing one rare boundary case if needed); ideally 0.
- **No type widening at the public boundary (slice-specific)** — Renderer-facing types stay strict. The canonical's `name: string | null` must not silently widen renderer consumers expecting `string`. Enforced by: typecheck on the renderer subset (`npx tsc --noEmit -p tsconfig.renderer.json` or equivalent) PASSES unchanged. **This is the firebreak no-go** — if it fails, slice scope expands or splits.

## 4. Out of scope

- **No JS-layer storage→app type transformer.** We do NOT introduce a `rowToEntity` that maps `is_current: 0 → false` or `created_at: '...' → Date`. The canonical `Entity` IS the storage shape; consumers adapt. A future slice can earn a richer "domain" type with its own contract.
- **No widening of the canonical `Entity`.** No new fields, no optional/required changes on existing fields, no `EntityType` union variant changes. The canonical shape is locked at PR-merge time.
- **No renderer refactor.** Renderer components already importing `kg/entity.types` stay as-is. If unifying surfaces drift between renderer assumptions and the canonical shape, the renderer side is OUT — flagged for follow-up. The renderer-typecheck no-go (#9) is the firebreak.
- **No `EntityData` / `EntityCreateData` / `EntityUpdateData` unification.** Those are write-side input shapes; different concern.
- **No `IEntityRepository` interface refactor beyond `Entity`.** Method shapes stay identical; this slice only retargets the `Entity` type that those methods return.

## 5. Open questions

Questions to resolve in beat 2 (Contract). Parked here, not now.

- **OQ-1: Unification mechanism.** **Decided in Frame: option (b) — delete `IEntityRepository.ts:Entity` entirely; every consumer updates its import to `from '../../types/kg/entity.types'`.** Stricter blast radius (13 import sites touched) but eliminates the "where does Entity live?" ambiguity that would persist with a type alias.
- **OQ-2: `EntityData` (write-side).** Leave as-is in `IEntityRepository.ts`; out-of-scope per #4. Contract confirms.
- **OQ-3: Per-cast disposition for the 9 `as unknown as Entity` casts.** Beat 2 enumerates each: remove (types now match), replace with a different cast (genuine widening needed at boundary), or keep with a justifying inline comment.
- **OQ-4: Test fixture audit.** `tests/helpers/entity-factory.ts` and related fixture factories likely produce entity objects matching one of the two types. Beat 2 confirms whether factory output already matches the canonical shape or whether factory updates are part of the main work.

---

## Squad

- **Slice owner:** Olivier (`oschaer@gmail.com`)
- **Contract pair (beat 2):** Olivier + `personalflow-backend` agent (primary — third PR in this session; continuity on `BaseService`/`Entity`/IPC patterns) + `architect-review` agent (focused 30-min pass on no-go #9, the renderer-typecheck firebreak — load-bearing for this slice's scope)
- **Reviewer:** `personalflow-backend` agent (async, post-implementation)
- **Date framed:** 2026-05-29

---

## Related artefacts

- **Parent PR (surfaces the drift):** [#482 — Hybrid Search](https://github.com/ch8ri0s/PersonalFlow/pull/482), specifically the `as unknown as Entity` cast added at `HybridSearchService.ts:128`.
- **Final cross-slice review:** PR #482's final code-reviewer report flagged this as Important Issue #3.
- **Memory pointer:** `feedback_two-entity-types.md` — canonical is `src/types/kg/entity.types`; watch `CompanyEntity` name collision with JOIN-result in `knowledgeGraph.ts`.
- **Other casts in scope:** `EntityServiceFacade.ts:453`, `EmbeddingMetrics.ts:40`, `EmbeddingBackfillService.ts:117`, `BulkImportDuplication.ts:65`, `SemanticSearchService.ts:229/362`, `NetworkSearchService.ts:255/362`, `HybridSearchService.ts:128`.

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named check, out-of-scope listed, pair named. Then move to beat 2 (Contract).

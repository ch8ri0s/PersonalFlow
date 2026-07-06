# Story 48.3: Gate the Inference Tier on Structural Coverage

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want the inference tier to run only for relations the structural tier could not establish, and never to overwrite a structural relation,
so that the AI infers only what is genuinely ambiguous and authoritative facts are protected.

**Epic context:** Story 48.1 made structural relations authoritative (`tier: 'structural'`, `confidence: 1.0`); Story 48.2 wired imports through them. Story 48.3 closes the loop on the inference side: the inference tier consults **structural coverage** before proposing/persisting a relation, and a persistence guard ensures an inferred relation can never overwrite or downgrade a structural relation of the same `(from, to, type)`. Inference remains gated at the existing `confidence_threshold` (0.6, unchanged from Epic 11) and stays fully decoupled from import success (graceful degradation, NFR-RT5).

**Audience:** Backend only. Touches both inference services and the relation-persistence path.

**FRs covered:** FR-RT4 (inference runs only for structurally-unestablished relations), FR-RT5 (inference never overwrites/downgrades a structural relation).
**Depends on:** Stories 48.1, 48.2.

## Acceptance Criteria

1. **AC1 — Structurally-covered type is not re-inferred.** Given a contact already has a `works_at` structural relation to Acme, when the inference tier runs over that contact, then it does not emit or apply an inferred `works_at` relation for Acme, and the existing structural relation is unchanged (`confidence` stays `1.0`, `tier` stays `'structural'`).

2. **AC2 — Uncovered types are still inferred (threshold unchanged).** Given a contact has structured email/company data but an ambiguous reporting line, when the inference tier runs, then it may infer `reports_to` / `manages` (relation types with NO deterministic source mapping in `STRUCTURAL_RELATION_RULES`), inferred relations are persisted with `tier: 'inferred'` and the model-provided `confidence`, and only relations meeting the existing `confidence_threshold` (0.6) are persisted (unchanged from Epic 11).

3. **AC3 — Overwrite guard: structural wins.** Given the inference tier proposes a relation type that already exists structurally between the same two entities, when the persistence step runs, then the structural relation wins — the inferred one is discarded (logged at debug, not applied). This holds even if the inferred `confidence` were somehow higher (it cannot exceed structural `1.0`, but the guard does not rely on confidence comparison — it keys on `tier === 'structural'`).

4. **AC4 — Graceful degradation when the provider is down.** Given the AI provider is unavailable when an import runs, when the inference tier is scheduled, then structural relations are already persisted and the import is considered successful, and inference is deferred/skipped with a single warn log — no error surfaced to the user (NFR-RT5).

5. **AC5 — Coverage check is deterministic and cheap.** The "structural coverage" check consults existing relations (via `queryRelations`/`batchCheckRelationExists`) and the `STRUCTURAL_RELATION_RULES` type set — it makes no AI call and adds no network round-trip beyond the relation reads the inference tier already performs.

6. **AC6 — No downgrade path.** There is no code path by which an inferred relation update lowers a structural relation's `confidence` below `1.0` or flips its `tier` away from `'structural'`. The guard sits in the shared relation-apply/persist path so it protects both inference services (Epic 11 `inferRelationships` promotion AND co-attendance `promoteInferred`).

7. **AC7 — Build + tests gate.** `npm run typecheck` (0 errors), `npm run lint` (0 warnings), and the new unit + degradation tests pass.

## Tasks / Subtasks

- [ ] **Task 1 — Structural coverage check** (AC: 1, 5)
  - [ ] 1.1 Add a `StructuralCoverageChecker` (small class or pure helper) in `src/services/kg/relations/structuralCoverage.ts`. Public: `hasStructuralCoverage(from: string, to: string, type: RelationType | string): Promise<boolean>` and `isStructurallyOwnedType(type): boolean` (delegates to `structuralRelationTypes()` from Story 48.1's registry). The first checks whether a CURRENT relation of that `(from,to,type)` exists with `tier: 'structural'`; the second checks whether the type is one the structural tier is even responsible for.
  - [ ] 1.2 Implement `hasStructuralCoverage` by reading existing relations for the pair (`queryRelations({ from_entity_id, to_entity_id, relation_type, is_current: true })`) and testing `relation.tier === 'structural'` on the result (tier hydrated from properties per Story 48.1 Task 2.3). No AI call, no extra network hop.
  - [ ] 1.3 Batch variant for the inference pass: `filterUncovered(candidates: Array<{from,to,type}>): Promise<Array<...>>` using `batchCheckRelationExists` + a single tier read, so gating a whole inference batch is O(1) round-trips (AC5).

- [ ] **Task 2 — Gate the Epic 11 inference tier** (AC: 1, 2)
  - [ ] 2.1 In the path that consumes `RelationshipInferenceService.inferRelationships` results and turns them into persisted relations / suggestions (find the consumer of `InferredRelation[]` — the raw service only returns candidates; persistence happens in the intelligence/suggestion-approval path), filter out any candidate whose `(from,to,type)` `hasStructuralCoverage(...)` is true BEFORE persistence/suggestion creation (AC1).
  - [ ] 2.2 Ensure candidates whose type is NOT structurally owned (`reports_to`, `manages`, `colleague_of`, `met_at`, etc.) pass through untouched and are persisted with `tier: 'inferred'` + model `confidence`, still subject to the existing `confidence_threshold` (0.6) filter (AC2). Do NOT change the 0.6 threshold or the Epic 11 filtering/sorting — only ADD the coverage filter upstream of persistence.
  - [ ] 2.3 When persisting an inferred relation, pass `tier: 'inferred'` through `CreateRelationOptions` (Story 48.1 field) so the read model reflects the tier. The co-attendance `promoteInferred` already sets `source: PROMOTED_RELATION_SOURCE`; add `tier: 'inferred'` there too.

- [ ] **Task 3 — Overwrite/downgrade guard in the persist path** (AC: 3, 6)
  - [ ] 3.1 Add a guard so that creating/updating an inferred relation whose `(from, to, type)` already has a `tier: 'structural'` current relation is a NO-OP (discard + `logger.debug`). Place it where BOTH inference services converge on relation creation. If they do not share a single choke point, add the guard as a small method both call, OR inside `StructuralRelationService`'s sibling — but the cleanest single site is a pre-check in the inferred-relation creation helper the inference paths use (Story 48.1's `StructuralRelationService` is structural-only; add an `InferredRelationWriter` or a guard function they share). Decide and document (see Open Questions).
  - [ ] 3.2 The guard keys on `tier === 'structural'`, NOT on confidence comparison (AC3) — an inferred edge never wins even in a hypothetical confidence tie.
  - [ ] 3.3 The guard must NOT block legitimate inference of a DIFFERENT type between the same pair (e.g. structural `works_at` + inferred `reports_to` between the same two people are both valid and coexist). Key strictly on the full `(from,to,type)` triple.
  - [ ] 3.4 Confirm no update path (e.g. `updateRelation`) lets an inferred write lower a structural relation's `confidence`/`tier` (AC6) — audit the update callers touched by inference and add the same triple guard if any exists.

- [ ] **Task 4 — Decouple inference from import success** (AC: 4)
  - [ ] 4.1 Verify (from Story 48.2 Task 3) that inference scheduling is already async and not awaited on the import-completion path. If any import path awaits inference, move it off the critical path.
  - [ ] 4.2 When the AI provider is unavailable, the inference tier logs ONE warn and returns without error; the scheduling caller does not surface an error to the user (NFR-RT5). Reuse the existing provider-availability check (`AIProviderManager` / the pattern `EmbeddingEnqueuer.isAvailable()` uses) — do NOT invent a new health probe.
  - [ ] 4.3 Ensure structural relations persisted in Story 48.2 are untouched by a skipped inference pass (they are already committed before inference is scheduled).

- [ ] **Task 5 — Tests** (AC: 1, 2, 3, 4, 6)
  - [ ] 5.1 `tests/unit/services/kg/relations/structuralCoverage.test.ts` — `hasStructuralCoverage` true only when a current `tier:'structural'` relation of that triple exists; false for inferred/absent; `isStructurallyOwnedType` true for `works_at`/`has_email`/`has_phone`/`has_social_profile`, false for `reports_to`/`manages`/`met_at`.
  - [ ] 5.2 `tests/unit/services/kg/inference-gating.test.ts` — structural-covered `works_at` candidate is dropped (AC1); uncovered `reports_to` above 0.6 is persisted with `tier:'inferred'` (AC2); a `reports_to` below 0.6 is dropped by the unchanged threshold; overwrite guard: attempting to write inferred `works_at` where structural exists is a no-op and the structural row is byte-for-byte unchanged (AC3/AC6).
  - [ ] 5.3 Coexistence test: structural `works_at` + inferred `reports_to` between the same pair both persist (AC / Task 3.3).
  - [ ] 5.4 **Degradation test (AC4, non-negotiable):** provider double reports unavailable → structural relations present and unchanged, inference skipped, exactly one warn logged, import result is `success: true`, no error propagated.
  - [ ] 5.5 Mock setup per `personalflow-testing`. Assert structural row immutability by snapshotting the relation before/after the guarded inference attempt.

- [ ] **Task 6 — Verify** (AC: 7)
  - [ ] 6.1 `npm run typecheck` → 0 errors. `npm run lint` → 0 warnings. Run new unit suites → green.

## Dev Notes

### Previous Story Intelligence (Stories 48.1, 48.2)

- **48.1** gave you the `tier` field (`'structural' | 'inferred' | 'unknown'`), the registry, `structuralRelationTypes()` (the set of structurally-owned types — Task 1.1 depends on it), and `StructuralRelationService`. Structural relations are `tier:'structural'`, `confidence:1.0`. `tier` lives in `properties` JSON, hydrated onto `Relation.tier` on read — so `hasStructuralCoverage` reads relations and checks `.tier`.
- **48.2** guaranteed structural wiring runs BEFORE inference is scheduled and inference is not awaited on the import path. Story 48.3 relies on that ordering — do not re-litigate it, just verify (Task 4.1).
- **Two inference services exist** (critical — the gate must cover both):
  1. **Epic 11 `src/services/kg/intelligence/RelationshipInferenceService.ts`** — `inferRelationships(options)` returns `InferredRelation[]` (`{from_entity_id,to_entity_id,relation_type,properties?,confidence,evidence}`), `confidence_threshold` default `0.6`. It does NOT persist — it returns candidates. Persistence happens downstream (intelligence handlers / suggestion approval). **Gate at that downstream persistence, and also as an upstream filter of the candidate list.**
  2. **Co-attendance `src/services/kg/relationship/RelationshipInferenceService.ts`** — `inferConnections` is ephemeral (no persist); `promoteInferred` DOES persist a `met_at` relation with `source: PROMOTED_RELATION_SOURCE`, confidence, and `properties {confidence, evidence, signal_type}`. `met_at` is NOT a structurally-owned type, so it is never gated OUT by coverage — but it MUST get `tier:'inferred'` (Task 2.3) and go through the overwrite guard (harmless for `met_at` but keeps one path).

### Where inferred relations actually get persisted (READ BEFORE Task 2/3)

`inferRelationships` only returns suggestions — it never calls `createRelation`. Trace the consumer of `InferredRelation[]` (intelligence handlers → suggestion approval → `SuggestionWorkflowService` / `suggestionApproval/*` which calls `RelationshipServiceFacade.createRelation`). The coverage filter (Task 2.1) belongs at the point candidates become suggestions OR become relations; the overwrite guard (Task 3) belongs at the `createRelation`-adjacent choke point so it protects ANY inferred write. Do not assume a single function — verify the actual flow with the codebase before placing the guard, and prefer ONE shared guard helper both inference paths call (MEMORY: "Handler decomp = orchestrator + sub-register" — keep the guard as one reusable unit, not duplicated).

### Guard design — key on the triple + tier, not confidence

- The overwrite guard's predicate is: `existingCurrentRelation(from,to,type)?.tier === 'structural'` → discard the inferred write. It does NOT compare confidences (AC3). A structural edge is `1.0`; an inferred edge could never legitimately exceed it, but keying on `tier` makes the invariant explicit and future-proof (MEMORY: "ADR prescription is not consumer evidence" — encode the rule in code, not just docs).
- Different-type coexistence (Task 3.3) is a real requirement: `works_at` (structural) and `reports_to` (inferred) between the same two people are both true. Never gate on `(from,to)` alone.

### Graceful degradation (NFR-RT5)

The provider-availability pattern already exists (`EmbeddingEnqueuer.isAvailable()` gates the embedding backfill; `AIProviderManager` is the provider). When unavailable: one warn, return, no throw. The import already succeeded because structural wiring committed first (48.2). Do NOT add retry storms (MEMORY: "Paginated backfill flips status BEFORE enqueue" / "Backfill idempotency seal" spirit — skip cleanly, let the next scheduled pass pick it up).

### Anti-patterns to avoid (MEMORY-derived)

- **"LLM rescue band bypassed by broad rules"** — the coverage filter must not accidentally suppress inference for types the structural tier does NOT own. Gate ONLY structurally-owned types that actually have a current structural relation; everything else flows to inference.
- **"as-any + try/catch creates zombie features"** — the degradation path must genuinely skip and log, not silently swallow into a dead branch. The warn log + `success:true` is the observable contract (Task 5.4 asserts the warn count).
- **"SERVICE_UNAVAILABLE may be a method-name typo"** — when wiring the provider-availability check, verify the method name resolves; a typo'd guard reads as "always down."
- **Do not change the 0.6 threshold** — it is Epic 11's contract; this story is additive gating only.

### What this story does NOT do

- ❌ No provenance observation / audit / UI — Story 48.4 (this story sets `tier:'inferred'` on the payload but does not write the observation).
- ❌ No backfill — Story 48.5.
- ❌ No new relation types, no threshold change, no scoring change to co-attendance.
- ❌ No DB migration, no IPC change.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/relations/structuralCoverage.ts` (`StructuralCoverageChecker` / helpers)
- (possibly) `src/services/kg/relations/InferredRelationWriter.ts` OR a shared guard helper — decide per Task 3.1
- `tests/unit/services/kg/relations/structuralCoverage.test.ts`
- `tests/unit/services/kg/inference-gating.test.ts`

Files to UPDATE (verify exact persistence sites first):

- The `InferredRelation[]` consumer / suggestion-approval path that persists inferred relations — add coverage filter + `tier:'inferred'`.
- `src/services/kg/relationship/RelationshipInferenceService.ts` → `promoteInferred` — add `tier:'inferred'` to the `createRelation` options.
- The shared relation-persist choke point — add the overwrite/downgrade guard.

NO file should be moved, renamed, or split as part of this story.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md` § "Story 48.3"
- Previous stories: `48-1-...md`, `48-2-...md`
- Epic 11 inference (threshold 0.6, returns candidates): `src/services/kg/intelligence/RelationshipInferenceService.ts`; `InferredRelation` in `src/services/kg/IntelligenceService.types.ts`
- Co-attendance inference (persists `met_at`): `src/services/kg/relationship/RelationshipInferenceService.ts` → `promoteInferred`
- Registry + `structuralRelationTypes()`: `src/services/kg/relations/structuralRelationRules.ts` (48.1)
- Coverage read helpers on facade: `RelationshipServiceFacade.queryRelations`, `relationExists`, `batchCheckRelationExists`
- Provider-availability precedent: `EmbeddingEnqueuer.isAvailable()` in `src/services/kg/embedding/EmbeddingBackfillService.ts`; `AIProviderManager`
- Suggestion-approval persistence: `src/services/kg/workflows/suggestionApproval/`, `SuggestionWorkflowService.ts`
- Testing skill: `.claude/skills/personalflow-testing`

## Open Questions for Architect (resolve before merging the story PR)

1. **Single choke point for the overwrite guard?** Do both inference persistence paths funnel through one `createRelation`-adjacent site, or two? If two, the guard should be a shared helper both call. Confirm the topology before placing it (avoids MEMORY: "Orchestrator must not mirror delegate's deps").
2. **Coverage filter placement: candidate-time vs. persist-time.** Filtering `InferredRelation[]` early (before suggestions are created) avoids surfacing dead suggestions to the user; the persist-time guard is the safety net. Confirm both are wanted (defense in depth) vs. persist-time only.
3. **`met_at` and coverage.** `met_at` is not structurally owned, so co-attendance promotion is never gated out — correct? Confirm structural wiring will never emit `met_at` (it is an inference-only type), so there is no structural/inferred `met_at` collision to guard.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed - comprehensive developer guide created.

### File List

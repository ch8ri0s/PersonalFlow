# Story 48.1: Relation-Tier Registry & Structural Wiring Service

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer maintaining the Knowledge Graph,
I want a deterministic service that creates typed relations from structured source fields without any LLM call,
so that certain relationships are wired instantly at full confidence and the AI budget is reserved for genuinely ambiguous edges.

**Epic context:** Epic 48 splits relation creation into two explicit tiers. The **structural tier** wires typed relations deterministically from structured source fields — no LLM, `confidence: 1.0`, instant. The **inference tier** (`RelationshipInferenceService`, threshold `0.6`) runs only for edges the structural tier cannot establish and never overwrites a structural relation. Story 48.1 is the **foundation**: it introduces the registry (source-field → relation-type map), the `StructuralRelationService`, and the `tier` provenance field on the relation payload. Every later story in the epic depends on this: 48.2 routes imports through it, 48.3 gates inference on its coverage, 48.4 surfaces its provenance, 48.5 backfills the tier it defines.

**Audience:** Backend only. No renderer changes in this story. Additive to `RelationshipServiceFacade` — no public signature changes (NFR-RT2).

**FRs covered:** FR-RT1 (deterministic typed relations from source fields), FR-RT2 (relation-tier registry).
**Depends on:** None (builds on existing `RelationshipServiceFacade` + the `RelationType` union in `RelationshipService.types.ts`).

## Acceptance Criteria

1. **AC1 — `works_at` + `has_email` wired structurally from a populated contact.** Given a Contact entity is created with a populated `company` field and `email` field, when `StructuralRelationService` processes it, then a `works_at` relation is created between the contact and the company entity (company created or matched first), a `has_email` relation is created for the email, and each relation is persisted with `confidence: 1.0` and `tier: 'structural'`.

2. **AC2 — Zero AI invocation.** No call is made to either `RelationshipInferenceService` (Epic 11 `src/services/kg/intelligence/RelationshipInferenceService.ts` or co-attendance `src/services/kg/relationship/RelationshipInferenceService.ts`) or any `AIProviderManager` during structural wiring — verified by a spy asserting zero AI-provider invocations.

3. **AC3 — Registry-driven, unambiguous mappings only.** Given a relation-tier registry mapping source-field keys to relation types, when the service evaluates a structured payload, then it produces relations only for fields with an unambiguous mapping — `company → works_at`, `email → has_email`, `phone → has_phone`, `linkedin_url → has_social_profile` — and fields with no deterministic mapping (e.g. free-text notes, ambiguous reporting lines) emit no structural relation (left to the inference tier in Story 48.3).

4. **AC4 — Company entity resolution before relation creation.** Given the target Company entity for a `works_at` relation does not yet exist, when structural wiring runs, then the Company entity is created (or matched to an existing one by normalized name) before the relation is created, and the relation references the resolved company entity id.

5. **AC5 — Idempotent (re-import safe).** Given a structural relation of the same `(from_entity_id, to_entity_id, relation_type)` already exists, when structural wiring runs again (e.g. re-import), then the existing relation is reused — no duplicate relation is created. Idempotency uses the existing `relationExists` / `batchCheckRelationExists` on the facade.

6. **AC6 — `tier` provenance on the payload (snake_case backend).** The `tier` value is persisted with each structurally created relation and readable back on the relation read model. `tier` is snake_case in the backend payload (NFR-RT3). No existing relation consumer breaks (NFR-RT2 — additive only).

7. **AC7 — Graceful company-resolution failure.** Given a company value cannot be resolved to an entity (entity create fails), when structural wiring runs, then the `has_email` / `has_phone` relations that CAN be wired are still created, the `works_at` relation is skipped with a single warn log, and the service returns a partial-success result rather than throwing (NFR-RT5 spirit — structural graph still produced).

8. **AC8 — Build gate.** Given `npm run typecheck` and `npm run lint` are run after this story, when the build completes, then both pass with zero errors and zero warnings.

## Tasks / Subtasks

- [ ] **Task 1 — Define the relation-tier type + registry** (AC: 3, 6)
  - [ ] 1.1 Add `export type RelationTier = 'structural' | 'inferred' | 'unknown';` to `src/services/kg/RelationshipService.types.ts` (next to the `RelationType` union). `'unknown'` is reserved for the Story 48.5 backfill where a tier cannot be determined — declare it now so the union is stable across the epic.
  - [ ] 1.2 Extend `CreateRelationOptions` (same file) with an OPTIONAL `tier?: RelationTier;` field. Optionality is critical: every existing `createRelation` caller must keep compiling unchanged (NFR-RT2).
  - [ ] 1.3 Extend the `Relation` interface (same file) with an OPTIONAL `tier?: RelationTier;` field so the read model can surface it. Do NOT make it required — legacy rows have no tier until Story 48.5 backfills them.
  - [ ] 1.4 Create `src/services/kg/relations/structuralRelationRules.ts` (new dir). Export `STRUCTURAL_RELATION_RULES` — a readonly map of source-field key → `RelationType`: `{ company: 'works_at', email: 'has_email', phone: 'has_phone', linkedin_url: 'has_social_profile' }`. Type it as `Readonly<Record<string, RelationType>>` and add a doc-block: "Deterministic-only. A field belongs here ONLY if its relation type is unambiguous; everything else is left to the inference tier (Story 48.3)." Export a helper `structuralRelationTypes(): Set<RelationType>` returning the distinct target types (used by the Story 48.3 coverage check — declare it now).

- [ ] **Task 2 — Thread `tier` through the create path** (AC: 6)
  - [ ] 2.1 In `src/services/kg/relationship/helpers/RelationBuilderHelper.ts` → `buildRelationProperties`, persist `tier` into the `properties` JSON when `options.tier` is set (there is NO `tier` column on the `relations` table — see Dev Notes → schema). Guard: only write when defined, to avoid rewriting every legacy relation's properties.
  - [ ] 2.2 In the same helper's `buildRelationObject`, set `tier: options.tier` on the returned `Relation` object so callers see it immediately without a re-read.
  - [ ] 2.3 In `src/repositories/helpers/RelationMapperHelper.ts` (`mapRowToRelation`), hydrate `tier` from `properties.tier` on read so the value round-trips (persisted in JSON, surfaced as a first-class `Relation.tier`). Verify the field name via the actual helper before editing.
  - [ ] 2.4 Confirm no `RelationshipServiceFacade` / `RelationshipCRUDService` signature changes are needed — `tier` flows through the existing `CreateRelationOptions`. Do NOT add a new facade method.

- [ ] **Task 3 — `StructuralRelationService`** (AC: 1, 3, 4, 5, 7)
  - [ ] 3.1 Create `src/services/kg/relations/StructuralRelationService.ts` and `src/services/kg/relations/StructuralRelationService.types.ts`. Constructor takes narrow interfaces, NOT the concrete facades (MEMORY: "Narrow handler-service interfaces"): a `StructuralRelationDeps { relationshipService: <subset of RelationshipService>; entityService: <subset of EntityService> }`. The relationship subset needs `createRelation`, `relationExists`, `batchCheckRelationExists`. The entity subset needs entity lookup + Company create/match (reuse the company-resolution helper the contact workflow already uses — see Dev Notes; do NOT re-implement name normalization).
  - [ ] 3.2 Public method: `wireStructuralRelations(input: StructuralWiringInput): Promise<ServiceResult<StructuralWiringResult>>` where `StructuralWiringInput = { entityId: string; fields: Record<string, unknown>; source: string; userId?: string }`. `source` is the provenance string (e.g. `'linkedin-import'`, `'csv-import'`, `'apple-contacts'`, `'manual'`) recorded on each relation via `CreateRelationOptions.source` (existing column).
  - [ ] 3.3 Algorithm: for each `[fieldKey, value]` in `input.fields` with a non-empty value AND a rule in `STRUCTURAL_RELATION_RULES`: resolve the target entity (for `company` → resolve/create Company by normalized name and use its id; for `email`/`phone`/`linkedin_url` → resolve/create the value-object entity as the existing helpers do), then idempotently create the relation with `{ type: ruleType, tier: 'structural', confidence: 1.0, source: input.source }`. Skip (no-op) if `relationExists(from, to, type)` is already true.
  - [ ] 3.4 Batch the existence checks via `batchCheckRelationExists` for the whole field set (one round-trip) before creating, per the existing batch pattern — avoids N `relationExists` calls per contact (NFR-RT1 groundwork for the 1,000-row import in Story 48.2).
  - [ ] 3.5 Company-resolution failure isolation (AC7): wrap each rule's entity-resolution in its own try/catch; a failure logs one warn (`logger.warn`, counts only — no PII) and continues to the next rule. Return `StructuralWiringResult { created: RelationSummary[]; skippedExisting: number; skippedNoRule: string[]; failed: string[] }`.
  - [ ] 3.6 Register the service in the KG service composition root where the other kg services are constructed (find the wiring site — likely `src/electron/initialization/*` — and expose it the same way sibling services are). Do NOT construct facades inside the service (MEMORY: "Init helpers consume shared infra, don't construct-and-return").

- [ ] **Task 4 — Unit tests** (AC: 1, 2, 3, 4, 5, 6, 7)
  - [ ] 4.1 `tests/unit/services/kg/relations/StructuralRelationService.test.ts` — assert: `works_at` + `has_email` created for a company+email contact; `confidence: 1.0` and `tier: 'structural'` on each; `phone → has_phone`, `linkedin_url → has_social_profile`; fields with no rule produce NO relation; company created when absent and matched (not duplicated) when present; idempotency (second run creates nothing, `skippedExisting` increments); company-resolution failure still wires email/phone (AC7).
  - [ ] 4.2 **Zero-AI spy test (AC2, non-negotiable):** inject spy doubles for BOTH inference services and any `AIProviderManager`; assert `.mock.calls.length === 0` after `wireStructuralRelations`. Pin this test — it is the core claim of the epic.
  - [ ] 4.3 `tests/unit/services/kg/relations/structuralRelationRules.test.ts` — snapshot the registry keys/types; assert `structuralRelationTypes()` returns exactly `{ works_at, has_email, has_phone, has_social_profile }`.
  - [ ] 4.4 Mock setup per `personalflow-testing` skill: SQLite mock via `IDatabaseAccess`, `ServiceResult` shapes, no real DB. Use narrow-interface doubles, not full facade mocks.

- [ ] **Task 5 — Integration test** (AC: 1, 6)
  - [ ] 5.1 `tests/integration/services/kg/structural-relation-wiring.integration.test.ts` — against a real in-memory SQLite (migrations applied): create a Contact with `company` + `email`, run `wireStructuralRelations`, then query relations and assert `works_at` + `has_email` exist with `tier: 'structural'` round-tripped from the DB (proves Task 2.3 read-hydration), `confidence = 1.0`, `source = '<given>'`.

- [ ] **Task 6 — Verify** (AC: 8)
  - [ ] 6.1 Run `npm run typecheck` → zero errors. `npm run lint` → zero warnings. `npm run test:unit` for the new suites → green.

## Dev Notes

### Why this story is the foundation

Story 48.1 is shaped like 46.1 and 44.1: it introduces a contract (the `tier` field + the registry + the deterministic service) that every later Epic 48 story consumes, but is itself a thin, regression-free, additive change. Get the `tier` provenance and the registry right here and Stories 48.2–48.5 are downstream wiring.

The single most important property: **the structural tier NEVER touches an LLM.** The zero-AI spy test (Task 4.2) is the proof of the epic's whole premise — "spend AI budget only on genuinely ambiguous edges." If that test is weak, the epic's value claim is unverified.

### Relations schema — where `tier` lives (READ THIS BEFORE Task 2)

The `relations` table (`src/database/migrations/20251001000000-create-kg-core-tables.ts`) has columns:
`id, from_entity_id, to_entity_id, relation_type, properties JSON, confidence REAL DEFAULT 1.0, source TEXT, created_at, updated_at, deleted_at, created_by, updated_by`.

There is **NO `tier` column** and **this story adds no migration**. `tier` is stored inside the existing `properties` JSON and hydrated onto `Relation.tier` on read. Rationale:

- `confidence` and `source` are already real columns and already carry provenance — the structural tier sets `confidence: 1.0` and `source: '<import>'` for free through `CreateRelationOptions`.
- NFR-RT4 makes the **immutable observation** (Story 48.4) the authoritative provenance record; the `properties.tier` value is the fast in-row read.
- Keeping 48.1 migration-free keeps it purely additive (NFR-RT2) and avoids a schema-change review cycle in the foundation story.

If Story 48.5's structural-vs-inferred COUNT query proves too slow over `json_extract(properties,'$.tier')`, a generated column + index can be added THEN — flagged as an open question below.

### Existing relation-create path — what to reuse, what NOT to touch

- **`RelationshipServiceFacade.createRelation(options)`** → `RelationshipCRUDService.createRelation` → `RelationBuilderHelper.buildRelationProperties` + `buildRelationObject` → `insertRelationToDatabase` → `emitAfterCreate`. `buildRelationObject` already defaults `confidence ?? 1.0` and `source || 'manual'`. You are adding `tier` alongside these — do NOT change the confidence/source defaulting.
- **`relationExists(from, to, type)`** and **`batchCheckRelationExists(checks)`** already exist on the facade (delegated to `RelationshipQueryService`). Use them for idempotency — do NOT write a new duplicate-check query.
- **Company resolution:** the contact workflows already resolve/create a Company by normalized name — `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` and `ContactRelationsOrchestrator.ts`. Reuse the existing normalization/match helper rather than re-implementing name matching (MEMORY: "Dup-matching normalizers must not route through validators"). If the helper is not cleanly extractable, depend on it via a narrow interface method on `entityService`; do NOT copy its logic.
- **Do NOT touch:** `RelationshipInferenceService` (either one), `RelationshipHelperService` public methods, the `kg:relation:*` IPC channels, any renderer code. Story 48.1 is additive service + type work only.

### Naming conventions

- Backend value-object fields are camelCase in TS but the persisted/`tier` provenance string is snake_case-friendly (`'structural'` / `'inferred'` / `'unknown'` are already lowercase literals). `CreateRelationOptions.tier` and `Relation.tier` are camelCase TS field names carrying a snake_case-safe string value — consistent with how `source` is already handled.
- New file paths: `src/services/kg/relations/StructuralRelationService.ts` (PascalCase class file), `structuralRelationRules.ts` (camelCase for a rules/data module — matches `coAttendanceScoring.ts` precedent in `src/services/kg/relationship/`).

### Architecture decisions

- **Registry as a data map, not a switch** (MEMORY: "Map vs Record for dynamic key dispatch" + "Empty switch-case stub vs populated config map"): `STRUCTURAL_RELATION_RULES` is a `Record`, iterated — not a `switch`. Adding a new deterministic mapping later is a one-line data edit with no control-flow change.
- **Narrow deps, injected** (MEMORY: "Narrow handler-service interfaces", "Stateful extracts — class over fn-with-deps"): `StructuralRelationService` is a class taking a `StructuralRelationDeps` of narrow interfaces so a future facade refactor trips the compiler at one call site.
- **Idempotency via batch existence check** (MEMORY: "Backfill idempotency seal" spirit): one `batchCheckRelationExists` before creating, not per-field `relationExists`.

### What this story does NOT do (scope fence for PR review)

- ❌ No import-pipeline wiring — that is Story 48.2. `StructuralRelationService` exists and is unit/integration tested but is not yet called from any connector.
- ❌ No inference gating / overwrite guard — Story 48.3.
- ❌ No observation/audit provenance write and no UI — Story 48.4.
- ❌ No backfill of existing relations and no summary counts — Story 48.5.
- ❌ No DB migration, no new IPC channel, no preload change.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/relations/structuralRelationRules.ts`
- `src/services/kg/relations/StructuralRelationService.ts`
- `src/services/kg/relations/StructuralRelationService.types.ts`
- `tests/unit/services/kg/relations/StructuralRelationService.test.ts`
- `tests/unit/services/kg/relations/structuralRelationRules.test.ts`
- `tests/integration/services/kg/structural-relation-wiring.integration.test.ts`

Files to UPDATE:

- `src/services/kg/RelationshipService.types.ts` — add `RelationTier`; add optional `tier` to `CreateRelationOptions` and `Relation`.
- `src/services/kg/relationship/helpers/RelationBuilderHelper.ts` — persist `tier` into properties; set on the built object.
- `src/repositories/helpers/RelationMapperHelper.ts` — hydrate `tier` from `properties` on read (verify exact function name first).
- KG service composition root (`src/electron/initialization/*`) — construct + expose `StructuralRelationService` (verify site).

NO file should be moved, renamed, or split as part of this story.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md` § "Story 48.1"
- Relation contract + `RelationType` union: `src/services/kg/RelationshipService.types.ts`
- Create path: `src/services/kg/relationship/RelationshipCRUDService.ts` → `createRelation`; `src/services/kg/relationship/helpers/RelationBuilderHelper.ts`
- Facade (idempotency helpers): `src/services/kg/RelationshipServiceFacade.ts` → `relationExists`, `batchCheckRelationExists`
- Relations schema: `src/database/migrations/20251001000000-create-kg-core-tables.ts`
- Company resolution to reuse: `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`, `.../orchestrator/ContactRelationsOrchestrator.ts`
- Inference tiers NOT to call (spy targets): `src/services/kg/intelligence/RelationshipInferenceService.ts`, `src/services/kg/relationship/RelationshipInferenceService.ts`
- Data-map-over-switch precedent: `src/services/kg/relationship/coAttendanceScoring.ts`
- Testing skill: `.claude/skills/personalflow-testing` (SQLite/ServiceResult/IPC mock setup)
- CLAUDE.md → "Naming Conventions", "Options Object Pattern", "Import Patterns"

## Open Questions for Architect (resolve before merging the story PR)

1. **`tier` as JSON property vs. dedicated column.** This story stores `tier` in `properties` JSON (no migration, purely additive). Story 48.5 needs a structural-vs-inferred count — if `json_extract(properties,'$.tier')` counting is too slow at scale, a generated `tier` column + index would be introduced there. Confirm the JSON-first approach is acceptable for the foundation story.
2. **Company resolution helper extraction.** `CompanyRelationManager` owns normalized-name company matching. Should Story 48.1 inject it via a narrow `entityService` method, or is a small shared `resolveCompanyByName` helper worth extracting now (it will also be used by the import paths in 48.2)? Both are additive; extraction is cleaner but slightly larger.
3. **`linkedin_url → has_social_profile` target entity shape.** Confirm whether a social-profile value maps to a dedicated value-object entity (like Email/Phone) or is stored as a relation property. If there is no SocialProfile entity kind yet, `has_social_profile` should point at a lightweight value entity created the same way Email/Phone are — verify the existing pattern before Task 3.3.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed - comprehensive developer guide created.

### File List

# Story 48.1: Relation-Tier Registry & Structural Wiring Service

Status: ready-for-dev

## Story

As a developer maintaining the Knowledge Graph,
I want a deterministic service that creates typed relations from structured source fields without any LLM call,
so that certain relationships are wired instantly at full confidence and the AI budget is reserved for genuinely ambiguous edges.

## Acceptance Criteria

1. **AC1 — `tier` column added to `relations` table.**
   A new migration (`20260615000000-add-tier-to-relations.ts`) adds `tier TEXT NOT NULL DEFAULT 'unknown'` to the `relations` table. Both up and down migrations are implemented. `npm run migration:up` succeeds on a fresh DB and on an existing DB with rows.

2. **AC2 — `tier` flows through repository layer.**
   `RelationCreateData` and `Relation` in `src/repositories/interfaces/IRelationRepository.ts` gain optional `tier?: 'structural' | 'inferred' | 'unknown'`.
   `RelationMapperHelper.mapRowToRelation` maps `row.tier` to `tier` on the returned object.
   `RelationCRUDRepository.prepareRelationCreate` writes `tier: data.tier ?? 'unknown'` to the DB, with `'unknown'` as the explicit sentinel for pre-tier rows (not `null`).
   Existing callers that omit `tier` receive `'unknown'` transparently — no call-site changes required.

3. **AC3 — `tier` flows through service layer.**
   `Relation` and `CreateRelationOptions` in `src/services/kg/RelationshipService.types.ts` gain `tier?: 'structural' | 'inferred' | 'unknown'`.
   `RelationshipServiceFacade.createRelation` passes `tier` through to the CRUD service with no other changes (API is already additive via the `options` object).

4. **AC4 — Relation-tier registry exists.**
   `src/services/kg/relationship/structuralRelationRules.ts` exports a typed registry:
   ```typescript
   export const STRUCTURAL_RELATION_RULES: ReadonlyMap<string, RelationType>
   ```
   Mapping:
   - `'company'` → `'works_at'`
   - `'email'` → `'has_email'`
   - `'phone'` → `'has_phone'`
   - `'linkedin_url'` → `'has_social_profile'`

   Only these four deterministic mappings exist in the registry. All other source-field keys are absent (left for inference).

5. **AC5 — `StructuralRelationService` creates deterministic relations.**
   `src/services/kg/relationship/StructuralRelationService.ts` exposes:
   ```typescript
   async wireRelations(payload: StructuralWiringPayload): Promise<StructuralWiringResult>
   ```
   Where `StructuralWiringPayload` = `{ entityId: string; fields: Record<string, string | undefined>; source: string; userId?: string }`.

   For each key in `fields` that matches a `STRUCTURAL_RELATION_RULES` entry:
   - If `company`: resolve (find or create) the company entity by normalized name via `EntityServiceFacade`, then create a `works_at` relation from `entityId` to company.
   - For `email`, `phone`, `linkedin_url`: find or create the corresponding entity (EmailAddress / PhoneNumber / SocialProfile) and create the mapped relation.
   - Each created relation: `confidence: 1.0`, `tier: 'structural'`, `source: payload.source`.
   - Idempotent: `RelationshipServiceFacade.relationExists(from, to, type)` is checked first; existing relations are reused (not duplicated).

6. **AC6 — No AI provider is invoked.**
   Unit tests assert — using `vi.spyOn` on `RelationshipInferenceService` and `AIProviderManager` — that zero calls to inference or AI are made during `wireRelations`. This is the foundational correctness guarantee.

7. **AC7 — TypeScript and lint clean.**
   `npm run typecheck` and `npm run lint` pass with zero errors and zero warnings after all changes. The `tier` field follows snake_case in all DB/service payloads (NFR-RT3).

## Tasks / Subtasks

- [ ] Task 1: Add `tier` DB column (AC1)
  - [ ] 1.1: Create `src/database/migrations/20260615000000-add-tier-to-relations.ts`
    - Up: `ALTER TABLE relations ADD COLUMN tier TEXT NOT NULL DEFAULT 'unknown'`
    - Down: `ALTER TABLE relations DROP COLUMN tier` (or SQLite-compatible re-create)
    - Pattern: copy structure from `20260514000000-create-entity-field-provenance.ts`
  - [ ] 1.2: Register the migration in the migration runner if not auto-discovered

- [ ] Task 2: Thread `tier` through repository layer (AC2)
  - [ ] 2.1: Add `tier?: 'structural' | 'inferred' | 'unknown'` to `RelationData` in `src/repositories/interfaces/IRelationRepository.ts`
  - [ ] 2.2: In `src/repositories/helpers/RelationMapperHelper.ts` → `mapRowToRelation`: add `tier: row.tier ?? 'unknown'`
  - [ ] 2.3: In `src/repositories/relation/RelationCRUDRepository.ts` → `prepareRelationCreate`:
    - Add `tier` to the local `relation` object: `tier: data.tier ?? 'unknown'`
    - Add `'tier'` to the column list (near `'confidence'`, `'source'` at line ~235)
    - Add `relation.tier` to the params array at the matching position

- [ ] Task 3: Thread `tier` through service layer (AC3)
  - [ ] 3.1: Add `tier?: 'structural' | 'inferred' | 'unknown'` to `Relation` and `CreateRelationOptions` in `src/services/kg/RelationshipService.types.ts`
  - [ ] 3.2: Verify `RelationshipServiceFacade.createRelation` already forwards the full `options` object — no change needed if so

- [ ] Task 4: Implement the registry (AC4)
  - [ ] 4.1: Create `src/services/kg/relationship/structuralRelationRules.ts` with the four `ReadonlyMap<string, RelationType>` entries plus the exported `RelationType` for tier type:
    ```typescript
    export type RelationTier = 'structural' | 'inferred' | 'unknown';
    export const STRUCTURAL_RELATION_RULES: ReadonlyMap<string, RelationType> = new Map([...])
    ```

- [ ] Task 5: Implement `StructuralRelationService` (AC5, AC6)
  - [ ] 5.1: Create `src/services/kg/relationship/StructuralRelationService.ts`
  - [ ] 5.2: Define `StructuralWiringPayload` and `StructuralWiringResult` types (inline or in a `.types.ts` companion)
  - [ ] 5.3: Implement `wireRelations` — iterates `STRUCTURAL_RELATION_RULES` keys, calls `relationExists`, skips if present, creates relation with `confidence: 1.0 / tier: 'structural' / source: payload.source`
  - [ ] 5.4: Company resolution: normalize name (trim, lowercase for matching), call `entityService.findOrCreateEntity('Company', name)` or equivalent

- [ ] Task 6: Unit tests (AC6, AC7)
  - [ ] 6.1: `src/services/kg/relationship/__tests__/StructuralRelationService.test.ts`
    - Tests: `works_at` created for company field; `has_email` for email field; idempotency (second call → no new relation); unmapped field → no relation; zero AI invocations (spy)
  - [ ] 6.2: Integration test: create entity with `company` + `email` fields → assert `works_at` and `has_email` both exist in DB with `tier: 'structural'` and `confidence: 1.0`
  - [ ] 6.3: Run `npm run typecheck && npm run lint` — must pass clean

## Dev Notes

### Architecture Fit

This story is **purely additive**. No existing public API changes; all modifications extend existing interfaces with optional fields. The `tier` field defaults to `'unknown'` everywhere so all pre-existing callers are unaffected.

### File Paths (confirmed from codebase)

| What | Path |
|------|------|
| Relations DB interface | `src/repositories/interfaces/IRelationRepository.ts` |
| Row mapper | `src/repositories/helpers/RelationMapperHelper.ts` |
| CRUD repo | `src/repositories/relation/RelationCRUDRepository.ts` (see `prepareRelationCreate` around line 85) |
| Service types | `src/services/kg/RelationshipService.types.ts` |
| Facade | `src/services/kg/RelationshipServiceFacade.ts` |
| Inference service types | `src/services/kg/relationship/RelationshipInferenceService.types.ts` |
| **NEW registry** | `src/services/kg/relationship/structuralRelationRules.ts` |
| **NEW service** | `src/services/kg/relationship/StructuralRelationService.ts` |
| **NEW migration** | `src/database/migrations/20260615000000-add-tier-to-relations.ts` |

### `RelationType` Enum (current)

`has_email`, `has_phone`, `has_social_profile`, `works_at`, `reports_to`, `manages`, `subsidiary_of`, `partner_with`, `competitor_of`, `participated_in`, `organized`, `invited_to`, `met_at`, `tagged_with`, `categorized_as`, `configured_for`, `prefers`, `related_to`, `associated_with`, `derived_from`.
[Source: `src/services/kg/RelationshipService.types.ts`]

### Current DB Columns on `relations`

`id`, `from_entity_id`, `to_entity_id`, `relation_type`, `properties`, `confidence`, `source`, `is_current`, `valid_from`, `valid_to`, `created_at`, `updated_at`, `created_by`.
`confidence` defaults to `1` and `source` defaults to `'manual'` in `prepareRelationCreate`.
[Source: `src/repositories/relation/RelationCRUDRepository.ts`]

### Inference Service (do not touch)

The existing `RelationshipInferenceService` handles only `'met_at'` co-attendance edges and sets `source = 'inferred'` (`PROMOTED_RELATION_SOURCE` constant). This story must NOT modify that service — story 48.3 gates it.
[Source: `src/services/kg/relationship/RelationshipInferenceService.types.ts`]

### Migration Pattern

Newest migration: `20260609000000-fix-contact-list-cache-triggers.ts`. Use the naming convention `YYYYMMDDHHMMSS`. Up/down pattern matches other `ALTER TABLE ADD COLUMN` migrations (e.g., `20251022000000-update-schema-add-deleted-columns.ts`).

### Testing Standards

- `vi.spyOn` for zero-AI-invocation assertion
- `vi.unmock()` pattern for real SQLite in integration tests
- All test files under `src/services/kg/relationship/__tests__/`
- The `idempotent` test must call `wireRelations` twice with identical payload and assert relation count = 1 (not 2) after both calls

### Naming Conventions

- Backend / DB / service payload: `tier` (snake_case already, since it's a single word)
- Frontend transformer will need `tier` mapped camelCase → camelCase (no change needed, single word)

### References

- [Source: `src/services/kg/RelationshipServiceFacade.ts`] — façade API
- [Source: `src/services/kg/RelationshipService.types.ts`] — `Relation`, `CreateRelationOptions`
- [Source: `src/repositories/interfaces/IRelationRepository.ts`] — `RelationCreateData`, `RelationData`
- [Source: `src/repositories/helpers/RelationMapperHelper.ts`] — row → object mapping
- [Source: `src/repositories/relation/RelationCRUDRepository.ts`] — `prepareRelationCreate`
- [Source: `src/services/kg/relationship/RelationshipInferenceService.types.ts`] — `PROMOTED_RELATION_SOURCE = 'inferred'`
- [Source: Epic 48, Story 48.1] — acceptance criteria and FR-RT1/RT2 coverage

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List

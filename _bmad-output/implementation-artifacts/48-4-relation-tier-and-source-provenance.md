# Story 48.4: Relation Tier & Source Provenance

Status: ready-for-dev

## Story

As a user,
I want to see whether a relationship came from an import or was inferred by AI,
so that I can trust authoritative edges and review uncertain ones.

## Acceptance Criteria

1. **AC1 — Provenance observation written for structural relations.**
   When `StructuralRelationService.wireRelations` creates a relation, it writes an immutable observation on the source entity with content:
   ```
   Relation [relation_type] created structurally from [source] (confidence: 1.0)
   ```
   The observation uses `ObservationRepository.create` (or `EntityServiceFacade` if it exposes a create-observation path). This observation is separate from the `CommonRelationshipHooks.logToObservations` hook — it's the provenance record, not a generic audit log.

2. **AC2 — Provenance observation written for inferred relations.**
   When `promoteInferred` persists a `met_at` relation, it writes an observation on both entities in the pair with content including `tier: 'inferred'`, the model-provided `confidence`, and the `evidence` string from `InferredConnection`.

3. **AC3 — Tier indicators rendered in the contact relationship list UI.**
   The `ContactRelationshipsTransformer` (or the component consuming it) surfaces `tier` from the relation payload to the renderer.
   The relationship list in the contact profile renders:
   - Structural relations: an icon or badge labelled with i18n key `relation.tier.structural` (e.g., "Verified")
   - Inferred relations: a badge labelled with i18n key `relation.tier.inferred` (e.g., "AI-inferred") plus confidence as a percentage
   - Unknown tier: no badge (neutral — backward-compatible)
   Indicators are NOT conveyed by colour alone (an icon + text label or tooltip) — a11y requirement (WCAG 1.4.1).

4. **AC4 — i18n keys added.**
   `src/renderer/src/i18n/en.json` and `fr.json` gain:
   - `relation.tier.structural` — "Verified" / "Vérifié"
   - `relation.tier.inferred` — "AI-inferred" / "Inféré par IA"
   - `relation.tier.unknown` — omitted from UI (no label shown)

5. **AC5 — Inferred relation detail shows evidence and confidence.**
   When the user hovers or expands an `inferred` relation, they see:
   - The `evidence` string (e.g., "Co-attended 3 meetings including 'Q1 Review'")
   - Confidence as a human-readable percentage (e.g., "78% confidence")
   - A "Confirm" action (calls `promoteInferred` already wired from Epic 11's UI) and a "Remove" action

6. **AC6 — `tier` flows through the IPC transformer.**
   `src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts` maps snake_case `tier` from the backend to camelCase `tier` on the frontend. Since `tier` is a single word, no transformation is needed — but it must be explicitly included in the mapped type/transformer output.
   `src/renderer/src/utils/relationshipTransformers.ts` likewise includes `tier`.

7. **AC7 — No audit-log hard dependency.**
   Epic 40 (Universal Audit Log) is not yet shipped. The provenance observation path (AC1, AC2) must NOT hard-depend on Epic 40. If `AuditService` / `AuditLogService` is available (feature-detected via `services.auditService != null`), an audit entry is also written. Otherwise, the observation alone is the record.

8. **AC8 — Accessibility and i18n.**
   All new UI strings use `useTranslation()` (no hardcoded text). Tier indicators are keyboard-focusable and include `aria-label`. The confidence detail tooltip/popover is accessible via keyboard (not mouse-only).

## Tasks / Subtasks

- [ ] Task 1: Backend — provenance observations (AC1, AC2)
  - [ ] 1.1: Add observation-writing to `StructuralRelationService.wireRelations` — after each successful `createRelation`, call `ObservationRepository.create` or equivalent with the provenance string
  - [ ] 1.2: Read how observations are created in existing code — check `src/repositories/BaseRepository.ts` or `ObservationRepository` for the create pattern
  - [ ] 1.3: Add observation-writing to `RelationshipInferenceService.promoteInferred` — include `evidence` string from the `PromoteInferredRequest`
  - [ ] 1.4: Feature-detect Epic 40 audit service (check `services.auditService != null`); if present, call `auditService.logEvent('relation_created', ...)` as a secondary write

- [ ] Task 2: IPC transformer — thread `tier` to renderer (AC6)
  - [ ] 2.1: Read `src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts` fully
  - [ ] 2.2: Add `tier` to the transformer output type and mapping
  - [ ] 2.3: Read `src/renderer/src/utils/relationshipTransformers.ts` and add `tier` there as well
  - [ ] 2.4: Verify the IPC schema in `src/electron/validation/relationSchemas.ts` includes `tier` in the response shape (it may not need a change if it passes through via `properties`)

- [ ] Task 3: UI — tier badges in relationship list (AC3, AC4, AC5, AC8)
  - [ ] 3.1: Identify the contact relationship list component (likely under `src/renderer/src/components/ContactDetail/` or the profile component)
  - [ ] 3.2: Add `RelationTierBadge` component (or inline): renders nothing for `unknown`, "Verified" badge for `structural`, "AI-inferred" badge + confidence for `inferred`
  - [ ] 3.3: Add inferred-relation detail expand: shows `evidence` + confidence + Confirm/Remove actions (reuse existing Epic 11 inference UI hooks if available)
  - [ ] 3.4: Add i18n keys to `en.json` and `fr.json` (AC4)
  - [ ] 3.5: Ensure badge icon + text (not colour-only), `aria-label` on icon-only elements, keyboard focus

- [ ] Task 4: Tests (AC1, AC3, AC6, AC8)
  - [ ] 4.1: Unit test: `StructuralRelationService.wireRelations` → observation is written per relation created
  - [ ] 4.2: Unit test: `RelationshipInferenceService.promoteInferred` → observation includes `evidence` string
  - [ ] 4.3: Component test: `RelationTierBadge` renders correct text and aria-label for each tier value
  - [ ] 4.4: Transformer test: `ContactRelationshipsTransformer` maps `tier` correctly

## Dev Notes

### Dependency

Requires Stories 48.1 and 48.3 to be `done` (tier column + inference guard in place).

### Observation Pattern (Existing)

Look at how `CommonRelationshipHooks.logToObservations` writes observations — it already creates observations from relation lifecycle events. The provenance observation in this story is different: it's written explicitly by `StructuralRelationService` and `promoteInferred`, not from a hook. This is intentional — hooks fire for ALL relation creates; the provenance observation has specific content.

Check `ObservationRepository.create` or `EntityServiceFacade.addObservation` for the right API. An observation in PersonalFLOW is stored in the `observations` table (the third core KG table) with `entity_id`, `content`, `observation_type`, `source`, `created_at`.

### `tier` in the IPC Chain

The `Relation` type now has `tier` (Story 48.1). The preload layer at `src/main/preload/relation.ts` proxies IPC calls — verify `tier` is not stripped anywhere between the handler response and the renderer. The response shape should pass through automatically if the handler returns the full `Relation` object.

### Existing Inference UI (Epic 11)

Epic 11 already has story 11.5 (infer companies from email) and may have UI for viewing inferred connections. Check `src/renderer/src/components/RelationshipGraph/hooks/useInferredConnections.ts` for an existing hook that could be extended for the evidence/confidence detail display (AC5). Do not duplicate — reuse or extend.

### a11y Contract

- Badge: `<span role="status" aria-label={t('relation.tier.structural')}>` with visible icon + text
- Confidence tooltip: accessible via `aria-describedby` or a `<details>`/`<summary>` pattern
- "Confirm" and "Remove" buttons: `aria-label` describing the specific relation (e.g., "Confirm AI-inferred connection to Marie Dupont")

### References

- [Source: `src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts`] — transformer location
- [Source: `src/renderer/src/utils/relationshipTransformers.ts`] — frontend transformer
- [Source: `src/services/kg/relationship/RelationshipInferenceService.types.ts`] — `evidence` field on `InferredConnection`
- [Source: `src/renderer/src/components/RelationshipGraph/hooks/useInferredConnections.ts`] — existing inference UI hook
- [Source: Epic 48, Story 48.4] — FR-RT6 coverage

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List

# Story 48.4: Relation Tier & Source Provenance

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see whether a relationship came from an import or was inferred by AI,
so that I can trust authoritative edges and review uncertain ones.

**Epic context:** Stories 48.1–48.3 established the tier on the relation payload (`tier: 'structural' | 'inferred'`), routed imports through the structural tier, and gated inference. Story 48.4 makes provenance **auditable and visible**: on every relation create (both tiers) an immutable observation records the tier + source (NFR-RT4); where Epic 40's audit log is present, a corresponding audit entry is written (feature-detected, no hard dependency); and the Electron relationship UI shows a "from import / verified" affordance for structural relations and an "AI-inferred" affordance (with confidence + evidence) for inferred ones.

**Audience:** Backend (observation/audit write) + Frontend (relationship-list indicators). First renderer changes in the epic.

**FRs covered:** FR-RT6 (each relation records its tier and source as immutable provenance).
**Depends on:** Stories 48.1, 48.3.

## Acceptance Criteria

1. **AC1 — Immutable observation on structural create.** Given a structural relation is created, when it is persisted, then an immutable observation records `tier: 'structural'` and the source (e.g. `"linkedin-import"`, `"csv-import"`, `"manual"`) (NFR-RT4). Where Epic 40 (Universal Audit Log / `AuditLogService`) is present, a corresponding audit entry is written.

2. **AC2 — Immutable observation on inferred create.** Given an inferred relation is created, when it is persisted, then an observation records `tier: 'inferred'`, the model-provided `confidence`, and the `evidence` string from `InferredRelation`.

3. **AC3 — Tier indicators in the relationship list.** Given I view a contact's relationships in the Electron UI, when the relationship list renders, then structural relations show a "from import" / verified affordance and inferred relations show an "AI-inferred" affordance with their confidence. All labels use translation keys (i18n), and the indicators are NOT color-only (icon + text/shape — a11y, NFR-RT3 a11y parity).

4. **AC4 — Inferred detail: evidence + confidence + actions.** Given I hover or expand an inferred relation, when the detail shows, then I see the evidence and confidence so I can confirm or remove it (confirm promotes/keeps; remove deletes the inferred relation).

5. **AC5 — Provenance write is non-blocking and isolated.** The observation/audit write happens on the existing relation-create event path (afterCreate hook) and its failure never fails the relation create (isolated handler, warn-logged) — consistent with the existing `logToObservations` hook behavior.

6. **AC6 — No provenance for legacy rows yet.** Relations created before this story (no tier) show a neutral/"unknown source" affordance, NOT a false "verified" badge. (The backfill that assigns their tier is Story 48.5; this story must degrade gracefully for `tier === undefined`.)

7. **AC7 — Build + tests gate.** `npm run typecheck` (0 errors), `npm run lint` (0 warnings), component + unit tests pass. Every new user-facing string has a key in `en.json` and `fr.json`.

## Tasks / Subtasks

- [ ] **Task 1 — Provenance observation on relation create (both tiers)** (AC: 1, 2, 5)
  - [ ] 1.1 Extend the existing relation-create observation write. The current `CommonRelationshipHooks.logToObservations` (`src/services/kg/events/RelationshipEventEmitter.ts`) writes an `observation_type: 'relationship_changed'` row with `data` JSON on `afterCreate`. Add a dedicated provenance observation (or enrich the existing `data`) capturing `{ tier, source, confidence, evidence? }` from the relation. Prefer a distinct `observation_type: 'relation_provenance'` so provenance is queryable independently from change-log observations (Story 48.5 backfill + summary read it).
  - [ ] 1.2 Source `tier` from `relation.tier` (hydrated per Story 48.1), `source` from `relation.source` (existing column), `confidence` from `relation.confidence`, and `evidence` from `relation.properties.evidence` when present (inferred relations carry it; structural do not).
  - [ ] 1.3 Keep the write on the isolated afterCreate hook path so a provenance-write failure warns but does not fail the relation create (AC5). Observations are immutable (CASCADE delete only) — never UPDATE a provenance observation.
  - [ ] 1.4 Provenance observation carries no PII in a way that violates existing rules — it stores entity ids, tier, source, confidence, and the evidence string (evidence may name a meeting/company; that is already surfaced in-app but MUST NOT be logged — mirror the co-attendance privacy note: "titles/ids in response, never in logs").

- [ ] **Task 2 — Audit-log entry (feature-detected, Epic 40)** (AC: 1)
  - [ ] 2.1 When an `AuditLogService` (`src/services/kg/privacy/AuditLogService.ts`) is available in the service context, write an audit entry on relation create: `auditLogService.logEvent('<category>', '<description>', { … })` — reuse the existing `logEvent(category, description, detail)` signature (see `IntelligenceServiceFacade.ts:171` for a call example). Use a relation-provenance-appropriate category consistent with existing usage (verify the category enum; co-attendance uses `'ai_processing'` for inference confirmations).
  - [ ] 2.2 Feature-detect — NO hard dependency on Epic 40. If `auditLogService` is absent/undefined in the context, skip silently (the observation from Task 1 is the mandatory record; audit is additive). Mirror the co-attendance `promoteInferred` pattern which guards on `this.deps.auditService`.
  - [ ] 2.3 Do not double-write: structural relations get provenance audit here; inferred relations promoted via `promoteInferred` already write `relationship_inference.confirmed` — avoid emitting two audit rows for the same event (choose one site per path; document).

- [ ] **Task 3 — Relationship-list tier indicators (renderer)** (AC: 3, 6)
  - [ ] 3.1 Update `src/renderer/src/components/ContactEnhancement/components/RelationshipItem.tsx` (the relationship row) to render a tier affordance. The relation's `tier`/`confidence`/`source` must reach the renderer — confirm the IPC/hook payload carries them (the preload transform snake→camel per MEMORY "preload must transform snake→camel"; `tier` is a plain string so it survives; verify the relation read hook surfaces `tier`, `confidence`, `source`, and `properties.evidence`).
  - [ ] 3.2 Affordance rules: `tier === 'structural'` → verified/"from import" badge (icon + text, e.g. a shield/check icon + label); `tier === 'inferred'` → "AI-inferred" badge (icon + text) with the confidence value shown; `tier === 'unknown'` or `undefined` → neutral/no strong claim (AC6 — never render "verified" for unknown). NOT color-only: each badge pairs an icon/shape with text (a11y, NFR-RT3).
  - [ ] 3.3 All strings via `useTranslation()` keys — add e.g. `relationships.tier.structural`, `relationships.tier.inferred`, `relationships.tier.unknown`, `relationships.tier.confidence`, plus `aria-label`s. Icon-only elements need `aria-label`; badges that are non-interactive spans carrying an `aria-label` need `tabIndex` (MEMORY: "aria-label on non-interactive span needs tabIndex").

- [ ] **Task 4 — Inferred-relation detail (evidence + confidence + confirm/remove)** (AC: 4)
  - [ ] 4.1 On hover/expand of an inferred relation row, show the `evidence` string and `confidence`. Reuse the existing expand/detail affordance in `RelationshipItem` / `RelationshipDiscovery.tsx` if one exists; do not invent a new modal if an inline expand already exists.
  - [ ] 4.2 Provide "confirm" and "remove" actions. Confirm = keep/promote the inferred relation (if a promotion action exists — co-attendance has `promoteInferred`; for Epic 11 inferred relations, "confirm" may simply mean "acknowledge/keep"). Remove = delete the inferred relation (soft delete via existing `deleteRelation`). Wire to existing IPC operations (`src/renderer/src/ipc/operations/relationOperations.ts`) — do not add new channels unless a confirm/remove op is genuinely missing.
  - [ ] 4.3 Structural relations do NOT show confirm/remove-as-uncertain affordances — they are authoritative (they can still be edited/deleted through the normal relation controls, but not framed as "review this uncertain edge").

- [ ] **Task 5 — Tests** (AC: 1, 2, 3, 4, 6)
  - [ ] 5.1 `tests/unit/services/kg/relation-provenance-observation.test.ts` — structural create writes a provenance observation with `tier:'structural'` + source; inferred create writes `tier:'inferred'` + confidence + evidence; observation-write failure does not fail the relation create (AC5); audit entry written when `auditLogService` present, skipped when absent (AC2/Task 2.2).
  - [ ] 5.2 `tests/unit/renderer/RelationshipItem.tier.test.tsx` — renders verified badge for structural, AI-inferred badge + confidence for inferred, neutral for unknown/undefined (AC6); asserts i18n keys used (not hardcoded text — react-i18next mock must export `initReactI18next` per MEMORY); asserts `aria-label` present and indicator not color-only (query by role/text, not by color).
  - [ ] 5.3 `tests/unit/renderer/RelationshipItem.inferredDetail.test.tsx` — expand shows evidence + confidence; confirm/remove actions present and call the expected IPC op (mock IPC per `personalflow-testing`).
  - [ ] 5.4 i18n completeness check: every new key exists in BOTH `en.json` and `fr.json` (add a parity assertion or verify manually).

- [ ] **Task 6 — Verify** (AC: 7)
  - [ ] 6.1 `npm run typecheck` → 0 errors. `npm run lint` → 0 warnings. Run new suites → green.

## Dev Notes

### Previous Story Intelligence (Stories 48.1, 48.3)

- **48.1** — `Relation.tier` (`'structural'|'inferred'|'unknown'`, optional) is hydrated from `properties.tier` on read; `source` and `confidence` are real columns. Structural = `tier:'structural'`, `confidence:1.0`, `source:'<import>'`.
- **48.3** — inferred relations are persisted with `tier:'inferred'` and model `confidence`; co-attendance `promoteInferred` sets `tier:'inferred'`, `source: PROMOTED_RELATION_SOURCE`, and `properties {confidence, evidence, signal_type}`. Epic 11 inferred relations carry `evidence` on `InferredRelation` and (per 48.3 Task 2.3) `tier:'inferred'` on persist.
- The tier is therefore ALREADY on every newly-created relation by the time this story runs. Story 48.4 only READS it to write provenance + render indicators. Legacy rows still have `tier === undefined` until Story 48.5 — hence AC6's graceful-degradation requirement.

### Existing observation + audit infrastructure (reuse, do not rebuild)

- **Observation write on relation create** already exists: `CommonRelationshipHooks.logToObservations(db)` in `src/services/kg/events/RelationshipEventEmitter.ts`, registered on `afterCreate`/`afterUpdate`/`afterDelete` in `RelationshipServiceFacade.registerDefaultHooks()`. It INSERTs into `observations (id, entity_id, observed_at, observer_type, observation_type, data, created_at)`. Extend/parallel this — do NOT create a new event system.
- **Observations table** columns: `id, entity_id, observed_at, observer_type, observation_type, data JSON, confidence, created_at`. Provenance fits: `observation_type: 'relation_provenance'`, `data: { relation_id, tier, source, confidence, evidence? }`, `confidence` column set to the relation confidence.
- **Observations are immutable** (CLAUDE.md → Soft Delete: "Observations are immutable (CASCADE delete)") — write once on create; never update.
- **AuditLogService** (`src/services/kg/privacy/AuditLogService.ts` → `logEvent(category, description, detail)`). Call examples: `IntelligenceServiceFacade.ts:171`, `TelemetryService.ts:362`. Co-attendance already writes `'relationship_inference.confirmed'` — do not duplicate for promoted inferred relations.

### Renderer integration

- **Relationship row:** `src/renderer/src/components/ContactEnhancement/components/RelationshipItem.tsx`. Related: `RelationshipDiscovery.tsx`, `RelationshipHeader.tsx`, `SidebarContent.tsx`. Verify which component owns the per-relation row that renders type/target — that is where the tier badge goes.
- **IPC payload:** the relation read path must surface `tier`, `confidence`, `source`, and `properties.evidence` to the renderer. Preload transforms snake→camel (MEMORY: "preload must transform snake→camel"); `tier`/`source` are plain strings and survive, but VERIFY the relation-read hook/operation actually includes them (MEMORY: "Optional prop without fetch site = inert feature" — a badge prop with no data source is dead). If the relation read DTO omits `tier`, add it to the transform.
- **i18n:** `src/renderer/src/i18n/locales/en.json` + `fr.json`. ALL strings via `useTranslation()` (CLAUDE.md → i18n non-negotiable).
- **a11y (CLAUDE.md checklist):** icon-only → `aria-label`; non-interactive `aria-label` span → `tabIndex`; color never the sole indicator (icon/shape + text).

### Anti-patterns to avoid (MEMORY-derived)

- **"Optional prop without fetch site = inert feature"** — confirm `tier` reaches the component via a real IPC/hook path before styling the badge.
- **"kg:change field typos silently dropped" / "client transform must match consumer key shape"** — if you add `tier` to the relation DTO, ensure the camelCase key matches what the component reads.
- **"three-state optional array for absence UI"** analogue — treat `tier` as three-state (`structural` / `inferred` / `unknown|undefined`); never collapse undefined into "verified".
- **react-i18next mock must export `initReactI18next`** in component tests.
- **happy-dom has no innerText** — assert via `textContent` in tests.

### What this story does NOT do

- ❌ No backfill of legacy relations' tier — Story 48.5 (this story just degrades gracefully for undefined tier).
- ❌ No structural-vs-inferred COUNT summary — Story 48.5.
- ❌ No new relation types, no changes to structural wiring or inference gating.
- ❌ No new IPC channel unless a confirm/remove op is genuinely missing (verify `relationOperations.ts` first).

### Project Structure Notes

Files to CREATE:

- `tests/unit/services/kg/relation-provenance-observation.test.ts`
- `tests/unit/renderer/RelationshipItem.tier.test.tsx`
- `tests/unit/renderer/RelationshipItem.inferredDetail.test.tsx`

Files to UPDATE:

- `src/services/kg/events/RelationshipEventEmitter.ts` — provenance observation on afterCreate (`observation_type: 'relation_provenance'`).
- Relation-create audit site (feature-detected `AuditLogService`) — verify best hook location.
- `src/renderer/src/components/ContactEnhancement/components/RelationshipItem.tsx` (+ possibly `RelationshipDiscovery.tsx`) — tier badges + inferred detail.
- Relation read DTO/transform + `src/renderer/src/ipc/operations/relationOperations.ts` — ensure `tier`/`confidence`/`source`/`evidence` surface (verify first).
- `src/renderer/src/i18n/locales/en.json`, `fr.json` — new keys.

NO file should be moved, renamed, or split as part of this story.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-48-two-tier-relation-wiring.md` § "Story 48.4"
- Previous stories: `48-1-...md`, `48-3-...md`
- Existing relation observation hook: `src/services/kg/events/RelationshipEventEmitter.ts` → `CommonRelationshipHooks.logToObservations`
- Observations schema: `src/database/migrations/20251001000000-create-kg-core-tables.ts`
- Audit log (Epic 40): `src/services/kg/privacy/AuditLogService.ts` → `logEvent`; call examples `IntelligenceServiceFacade.ts:171`, `TelemetryService.ts:362`
- Co-attendance audit/evidence precedent: `src/services/kg/relationship/RelationshipInferenceService.ts` → `promoteInferred`, `writeAudit`
- Renderer: `src/renderer/src/components/ContactEnhancement/components/RelationshipItem.tsx`; ops `src/renderer/src/ipc/operations/relationOperations.ts`
- i18n: `src/renderer/src/i18n/locales/en.json`, `fr.json`
- CLAUDE.md → "i18n", "Accessibility Checklist", "React Keys"
- Testing skill: `.claude/skills/personalflow-testing`

## Open Questions for Architect (resolve before merging the story PR)

1. **Provenance as new observation_type vs. enrich existing `relationship_changed`.** A distinct `'relation_provenance'` observation is cleaner to query for Story 48.5's summary, but adds a second row per create. Confirm the distinct type is wanted vs. enriching the existing change-log observation's `data`.
2. **Audit category for structural relation provenance.** Co-attendance uses `'ai_processing'` — inappropriate for a no-AI structural edge. Confirm the correct `AuditLogService` category for a structural/import-sourced relation (verify the category enum before Task 2.1).
3. **"Confirm" semantics for Epic 11 inferred relations.** Co-attendance has an explicit `promoteInferred` → `met_at`. For Epic 11 inferred relations that are already persisted with `tier:'inferred'`, does "confirm" mean flip them to a trusted state (and if so, which field), or simply dismiss the review prompt? Clarify the intended user action before Task 4.2.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

Ultimate context engine analysis completed - comprehensive developer guide created.

### File List

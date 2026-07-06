# Story 47.4: Job-Change Suggestions Update Career History

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user notified of a VIP's job change,
I want the detected change delivered as a cited suggestion that, on acceptance, updates the contact's career history correctly,
so that my graph reflects reality without manual data entry or unreviewed writes.

**Epic context:** Story 47.3's scheduler produces `DetectionEvent`s. Story 47.4 turns each into a **reviewable, cited `job_change` suggestion** in the Suggestions Inbox, and — on acceptance — updates the contact's employment using the EXISTING career-history patterns (close the current `works_at` per soft-delete conventions, record a new position, no new relation types), writing provenance observations. Dismiss leaves the KG untouched; duplicate detections are idempotent. This is the story where web-detected data can finally reach the Knowledge Graph — and it does so only through the user-confirmed suggestion pipeline (FR34: every AI suggestion is user-confirmed, never auto-applied).

**Audience:** Full stack — an ingest path (`DetectionEvent` → `ai_suggestions`), a suggestion-type + payload schema, the accept-path KG write (career-history transition), provenance observations, and Suggestions Inbox rendering (confidence + citations + ambiguous-identity treatment).

**Hard prerequisites:** Story 47.3 (detection events arrive with subject entity id, new employer/title, citation URLs, detection timestamp, confidence). Epic 60 foundation (the Suggestions Inbox "landing zone"). If Epic 60 Story 60.4 (research-result review UI with citation links + "is this the right person?" treatment) has shipped, **reuse its citation and identity components** rather than building parallel ones (see Dev Notes / Open Questions).

## Acceptance Criteria

1. **AC1 — Detection event lands as a `job_change` suggestion.** When a `DetectionEvent` for a watched contact is ingested, a suggestion of type `job_change` lands in the Suggestions Inbox with a confidence indicator and citations (FR-PE15, UX-PE2, UX-PE3). (See Dev Notes for the type-representation decision: a first-class `job_change` enum value vs. the Epic 46 `relationship`+`payload.kind` precedent.)

2. **AC2 — Payload is validated, length-capped, plain-text only.** The event payload is Zod-validated against a closed schema with length caps and rendered as plain text only — never HTML/rich text (NFR-PE10). Citation links are https-only, display their full domain, and open via the external browser.

3. **AC3 — Ambiguous identity blocks acceptance.** When the detection's subject identity is ambiguous (low identity confidence), the suggestion shows an explicit "is this the right person?" treatment that blocks field acceptance until the user confirms identity (UX-PE3).

4. **AC4 — Accept updates career history via existing patterns, no new relation types.** When the user accepts, the KG update uses the existing career-history patterns: the current `works_at` relation is closed per soft-delete conventions (this IS the "formerly_at semantics" — `formerly_at` is NOT a stored relation type), and a new position (`works_at`, `is_current=true`) is recorded — with NO new relation types introduced (closed `RelationType` enum) (FR-PE15).

5. **AC5 — The career timeline renders the transition.** After acceptance, the contact's career/employment timeline (FR15/FR16) renders the closed prior position and the new current one.

6. **AC6 — Provenance observations record source, citations, timestamp.** Acceptance writes provenance observations recording the source (Parallel monitoring), the citation URLs, and the detection timestamp, keyed to the contact (observations FK to `entities`, so relation ids are embedded in observation `properties`, not used as `entity_id`).

7. **AC7 — Dismiss leaves the KG untouched and retains the suggestion.** When the user dismisses the suggestion, the KG is untouched and the suggestion is retained for later review (status `dismissed`, not deleted).

8. **AC8 — Idempotent ingest (no duplicate suggestions).** When the same job transition is detected again (duplicate event), no duplicate suggestion is created. There is no DB uniqueness constraint on `ai_suggestions` — idempotency is enforced in application code (see Dev Notes).

9. **AC9 — No auto-apply.** No field reaches the KG without explicit user acceptance. Ingestion only stages a `pending` suggestion; the scheduler/ingest path never writes to employment relations directly.

## Tasks / Subtasks

- [ ] **Task 1 — Decide + implement the `job_change` suggestion representation** (AC: 1)
  - [ ] 1.1 Choose (Open Question 1): **(A) first-class type** — add `'job_change'` to `SuggestionType` in `src/repositories/aiSuggestion/AISuggestion.types.ts:13` AND the renderer mirror `src/renderer/src/hooks/ai/useSuggestions.ts:18`, add it to the DB CHECK via a NEW migration recreating `ai_suggestions` (the current 11-value CHECK list at `20260214100000-add-check-constraints-and-indexes.ts:79` does not include it — inserts will throw otherwise), and add it to the exhaustive `Record<SuggestionType,…>` maps: `mapSuggestionTypeToEntityType` (`SuggestionApprovalHelpers.ts:78`), and `SuggestionCard.tsx` (`typeIcons` L25, `typeLabelKeys` L111, `getDisplayName` L176). OR **(B) reuse the Epic 46 precedent** — `suggestion_type = 'relationship'` + `payload.kind = 'job_change'`, intercepted in the approval path like `isTagLinkSuggestion` (no migration, no enum/exhaustive-map churn).
  - [ ] 1.2 Match whatever Epic 60 Story 60.4 chose for `web_research` for consistency (60.4's epic text says "new `web_research` type (closed-enum extension via PR review)", i.e. approach A). Confirm and follow the same approach.

- [ ] **Task 2 — Payload Zod schema (closed, length-capped, plain-text)** (AC: 2)
  - [ ] 2.1 Define a closed Zod schema (`.strict()`) for the `job_change` payload: `entity_id` (the watched contact), `new_company` (string, length cap), `new_title` (string, length cap, optional), `citations` (array of https URLs, capped count + length), `detected_at` (ISO timestamp), `identity_confidence` (0–1), `confidence` (0–1). Reject non-https citation URLs. No HTML fields.
  - [ ] 2.2 Validate the `DetectionEvent` → payload at the ingest boundary; a schema failure yields a logged error + no suggestion (never a partial write), per NFR-PE5/PE10.

- [ ] **Task 3 — Ingest path (DetectionEvent → ai_suggestions)** (AC: 1, 8, 9)
  - [ ] 3.1 Add an ingest function (plugin-owned) that the Story 47.3 scheduler hands `DetectionEvent[]` to. For each: build + validate the payload, run the idempotency check, then `AISuggestionRepository.create({ suggestionType: <A: 'job_change' | B: 'relationship'>, payload, confidence, sourceContext: 'parallel_monitor' })`.
  - [ ] 3.2 **Idempotency (AC8):** there is no unique constraint. Before creating, query existing suggestions (`findWithOptions({ suggestionType, sourceContext: 'parallel_monitor' })`) and skip if one already exists for the same `entity_id` + `new_company` (+ still `pending`). Do NOT rely on `AISuggestionRepository.update()` to refresh an existing one — `update()` silently drops `payload`/`confidence` (only writes status/reviewed_at/reviewed_by). If a refresh is truly needed, `delete()` + `create()`.
  - [ ] 3.3 Ingest never writes to employment relations (AC9) — it only stages a `pending` suggestion.

- [ ] **Task 4 — Accept-path KG write (career-history transition)** (AC: 4, 5, 6)
  - [ ] 4.1 Extend `SuggestionWorkflowService.executeApproval` (`src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts`) with a `job_change` branch, intercepting BEFORE the generic `createEntity` path (mirror how `isTagLinkSuggestion` → `approveTagLink` intercepts at L130). The whole approval already runs in a DB transaction (`approveSuggestion` L98–110) — rely on that for atomicity.
  - [ ] 4.2 In the branch, mirror `src/electron/services/linkedinTabDiffRelationApply.ts` → `rotateCompanyRelation` (L72–128):
    1. Resolve the target company: `findOrCreateCompany(new_company)` (dedup — see `CompanyRelationManager.findOrCreateCompany` or the linkedin-diff helper).
    2. Find the contact's current `works_at` (query relations `from = entity_id`, `type = 'works_at'`, `properties.is_current`).
    3. **Close it:** `relationshipService.endRelation(currentRelationId, nowIso, userId)` — stamps `valid_to`, sets `is_current = 0`. This is the formerly_at semantics; do NOT create a `formerly_at` relation (it is not in the `RelationType` enum, `src/services/kg/RelationshipService.types.ts:12`).
    4. **Create the new position:** `relationshipService.createRelation({ from: entity_id, to: companyId, type: 'works_at', properties: { is_current: true, valid_from: now, start_date: now, job_title: new_title }, source: 'parallel_monitor', confidence })`.
    5. Flip suggestion status: `suggestionRepo.approve(suggestionId, userId)` + `suggestionRepo.createAuditEntry(suggestionId, 'entity_created', userId, <newRelationOrContactId>)`.
  - [ ] 4.3 **Provenance observations (AC6):** `ObservationRepository.create({ entity_id: <contactId>, observation_type: 'job_change_applied', category, content, properties: { field: 'company', prior_value, new_value, relation_id: <newRelationId>, citations, detected_at }, source: 'parallel_monitor', confidence: 1 })`. Observations FK to `entities` — key on the CONTACT id, embed the relation id in `properties` (this is the required pattern from `linkedinTabDiffRelationApply.emitFieldAppliedObservations` L168–199; you cannot key an observation on a relation id).
  - [ ] 4.4 If the contact had NO prior `works_at` (rare — a watched contact with unknown employer), skip the close step and just create the new position + observation.

- [ ] **Task 5 — Inbox rendering: confidence, citations, identity treatment** (AC: 1, 2, 3)
  - [ ] 5.1 Confidence: reuse `src/renderer/src/components/ai/ConfidenceBadge.tsx` (already rendered by `SuggestionCard`) — no new confidence UI needed.
  - [ ] 5.2 Citations: there is **no citation-rendering UI today** (repo-wide "citation" = 0 matches). Either reuse Epic 60 Story 60.4's citation component (if shipped) or add a citations block in `SuggestionCard.tsx`'s content that reads `payload.citations`, shows full domains, and opens links in the external browser (`shell.openExternal` via an IPC/preload affordance — never a renderer `window.open` to arbitrary URLs). https-only enforced at schema (Task 2) AND render time.
  - [ ] 5.3 Ambiguous identity: reuse Epic 60 Story 60.4's "is this the right person?" treatment if present; otherwise add a gate in the card that, when `payload.identity_confidence` is below a threshold, blocks the accept button until the user confirms identity. This is a hard block on acceptance, not a warning (UX-PE3).
  - [ ] 5.4 A `job_change` card must render a meaningful display name / summary ("<Contact> moved to <new_company>") — add the branch in the exhaustive `getDisplayName`/label maps (approach A) or a `payload.kind` branch (approach B).

- [ ] **Task 6 — Dismiss path** (AC: 7)
  - [ ] 6.1 Dismiss uses the existing `suggestion:dismiss` channel → `dismiss(id, userId)` (status → `dismissed`, retained). No `job_change`-specific work needed beyond confirming the generic path leaves the KG untouched (it does — dismiss never writes entities).

- [ ] **Task 7 — Tests** (AC: 1–9)
  - [ ] 7.1 Ingest: valid event → one `pending` suggestion; invalid payload → no suggestion + logged error; duplicate event → no second suggestion (idempotency); ingest never touches relations.
  - [ ] 7.2 Accept: closes current `works_at` (`endRelation` called with the current relation id) + creates new `works_at` `is_current=true`; NO new relation type appears; provenance observation written keyed on contact with `relation_id`/citations/`detected_at` in properties; suggestion → `approved` + audit entry. Assert atomic rollback if the create fails after the close (transaction).
  - [ ] 7.3 Accept with no prior employment → creates new position only, no error.
  - [ ] 7.4 Dismiss: KG untouched, suggestion retained as `dismissed`.
  - [ ] 7.5 Renderer: citations render https-only + open externally; identity-ambiguous card blocks accept until confirmed; confidence badge shown; i18n keys used.
  - [ ] 7.6 If approach A: contract/CHECK migration test + the exhaustive-map compile coverage (TS fails if a map misses `job_change`).

## Dev Notes

### The career-history write is the load-bearing part — reuse `rotateCompanyRelation`

The single highest-risk area is the accept-path KG write. Do NOT invent an employment-transition path. `src/electron/services/linkedinTabDiffRelationApply.ts` → `rotateCompanyRelation` (Story 44.3) is the canonical "accept an externally-sourced employer change" pattern and does exactly what AC4/AC6 need: `endRelation` the current `works_at`, `createRelation` the new one with `source`, then `emitFieldAppliedObservations`. Mirror it. `updateJobTitleOnly` (L130) is the title-only case if the company is unchanged but the title moved — consider handling it for completeness.

**`formerly_at` is a trap.** It appears in the NL-query allow-list (`src/services/kg/intelligence/nl-query-types.ts:23`) as a _query vocabulary token_, and in a stray code comment, but it is NOT in the canonical `RelationType` enum (`src/services/kg/RelationshipService.types.ts:12–39`, which has `works_at` and no `formerly_at`). "Former employment" = a `works_at` with `is_current = 0` + `valid_to` set. Introducing a `formerly_at` relation type would violate AC4 and the closed-enum rule.

### `endRelation` vs the alternatives

- **`endRelation(id, asOfDate, userId?)`** (`RelationshipCRUDService.ts:363`, facade `RelationshipServiceFacade.ts:204`) — sets `valid_to = asOfDate`, `is_current = 0`. **This is the one to use** — it records WHEN employment ended.
- `softDelete(id)` (`RelationCRUDRepository.ts:297`) sets `is_current = 0` but does NOT stamp `valid_to` — insufficient for a dated transition.
- Higher-level `createWorksAtRelation(contact, company, { jobTitle, isCurrent:true })` (`CompanyRelationManager.ts:191`) and `updateContactCompany(contactId, newCompanyId, jobTitle)` (`RelationshipHelperService.ts:472`) already do close-then-create transactionally, but neither threads a `source` through — so for an externally-sourced suggestion where provenance matters, the explicit `endRelation` + `createRelation({…, source})` + observation path is the better fit. (`updateContactCompany` DOES stamp `valid_to`; `createWorksAtRelation` uses only property-based `is_current`/`end_date`.)

### ai_suggestions realities (from the schema + repo)

- Table `ai_suggestions`: `id, suggestion_type (CHECK), payload (JSON TEXT), confidence (0–1 CHECK), status ('pending'|'approved'|'dismissed'|'deferred'|'archived'), source_context, …`. **No `citations` column, no `entity_id` column** — everything (contact id, citations, timestamps) lives in `payload` JSON. Accept = status `approved` (NOT "accepted").
- `SuggestionType` TS union (5 values) and the DB CHECK (11 values) DISAGREE. Approach A must edit BOTH the union(s) AND the CHECK (new migration recreating the table — you cannot `ALTER` a SQLite CHECK).
- **`AISuggestionRepository.update()` silently drops `payload`/`confidence`** (`AISuggestionCRUDRepository.ts:164` only handles status/reviewed_at/reviewed_by). Never use it to refresh a suggestion's payload — `delete()` + `create()` instead (relevant to idempotent re-ingest).
- Approve path: `suggestion:approve` → `SuggestionApprovalServiceFacade.approveSuggestion` → `SuggestionWorkflowService.approveSuggestion` (transactional) → `executeApproval`. The Epic 46 `approveTagLink` interception (`isTagLinkSuggestion` L41–56, `approveTagLink` L310–369) is the exact precedent for a custom-branch approval that acts on existing entities/relations rather than `createEntity`.
- The dedicated `entity_field_provenance` table is written ONLY by `EntityMergeService`, not by the suggestion path — so field-level provenance for job changes is via the observation pattern (Task 4.3), consistent with `linkedinTabDiffRelationApply`.

### Inbox is Gmail-scan-centric — but source-agnostic for display

`useSuggestionsInbox.ts` auto-triggers a `gmail:refresh` scan on empty load; that is Gmail-specific and harmless — a `parallel_monitor`-sourced `job_change` suggestion still appears because the list query is source-agnostic. Do not add a Parallel auto-scan trigger there.

### Untrusted-content handling (NFR-PE10)

Detection payloads are untrusted web content. Enforce: `.strict()` Zod schema + length caps, plain-text rendering only (no `dangerouslySetInnerHTML`), https-only citation links displayed as full domains and opened via the external browser. Also apply the project rule: external content must never be interpretable as prompt instructions if any of it flows into an LLM path (it does not here, but keep it plain-text and delimited if it ever does).

### Previous Story Intelligence

- **47.3** hands this story `DetectionEvent[]` from its scheduler. Confirm the `DetectionEvent` shape (defined in 47.1, produced by 47.3) carries: subject entity id, new employer, new title, citation URLs, detection timestamp, confidence, and an identity-confidence signal. If identity confidence is missing from the event, coordinate with 47.1/47.3 to add it — AC3 needs it.
- **47.3** established that ingest is a seam the scheduler calls; keep the ingest function plugin-owned and invoked from the tick, not embedded in the scheduler's timing logic.
- **47.1/47.2** established the plugin boundary and `sourceContext: 'parallel_monitor'` convention — tag suggestions and ledger/audit entries consistently so Story 47.5 can filter monitoring vs research.

### What this story does NOT do

- ❌ No scheduler, no detection mechanism, no reconciliation (Stories 47.1/47.3).
- ❌ No pause/resume controls, no cost display, no Activity Center card (Story 47.5).
- ❌ No new relation types (closed enum — `works_at` only).
- ❌ No auto-apply — every write is behind explicit user acceptance.

### Project Structure Notes

Files to CREATE:

- Ingest module (plugin-owned) + closed Zod payload schema
- (Approach A) migration recreating `ai_suggestions` CHECK with `'job_change'`
- Citation-render + identity-gate UI (or reuse Epic 60 60.4's) in `SuggestionCard.tsx`
- Tests for ingest, accept, dismiss, idempotency, rendering

Files to UPDATE:

- `src/repositories/aiSuggestion/AISuggestion.types.ts` + `src/renderer/src/hooks/ai/useSuggestions.ts` (approach A: add `'job_change'`)
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts` (`job_change` branch) + `SuggestionApprovalHelpers.ts` (map, approach A)
- `src/renderer/src/components/suggestions/SuggestionCard.tsx` (type maps + citation/identity UI)

### References

- Epic file: `epic-47-job-change-monitoring.md` § "Story 47.4"; UX-PE2/PE3, NFR-PE10, FR-PE15
- Career-history transition precedent: `src/electron/services/linkedinTabDiffRelationApply.ts` (`rotateCompanyRelation` L72, `emitFieldAppliedObservations` L168) — Story 44.3
- Relation API: `src/services/kg/relationship/RelationshipCRUDService.ts:363` (`endRelation`), `RelationshipServiceFacade.ts` (`createRelation`, `endRelation`); enum `src/services/kg/RelationshipService.types.ts:12`
- Company dedup: `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` (`findOrCreateCompany` L~<see GitNexus>`)
- Suggestion approval: `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts` (`approveSuggestion`, `executeApproval`, `approveTagLink`), `SuggestionApprovalHelpers.ts:78`
- ai_suggestions schema: `src/database/migrations/20260214100000-add-check-constraints-and-indexes.ts:77` (+ fix `20260218100000-fix-ai-suggestions-schema.ts`); repo `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` (`update` gotcha L164), types `AISuggestion.types.ts:13/95`
- Observations: `src/repositories/ObservationRepository.ts:23`
- Inbox UI: `src/renderer/src/components/suggestions/SuggestionCard.tsx`, `useSuggestionsInbox.ts`, `hooks/ai/useSuggestions.ts:18`, `components/ai/ConfidenceBadge.tsx`
- Epic 60 Story 60.4 (citation + identity treatment to reuse): `epic-60-parallel-contact-research.md` § "Story 60.4"
- Previous story: `47-3-watch-lifecycle-scheduled-checks-and-lifecycle-safety.md`
- MEMORY: `feedback_ai-suggestion-update-drops-payload`, `feedback_undo-flips-is-current`, `feedback_valid-from-is-creation-only`, `feedback_kg-entity-get-camelcase-flat`

## Open Questions for Architect (resolve before merging)

1. **`job_change` type representation — first-class enum value (approach A) vs. `relationship`+`payload.kind` (approach B).** Recommend matching Epic 60 Story 60.4's `web_research` choice (its epic text implies a first-class closed-enum extension). Confirm so the migration/enum churn is intentional and consistent.
2. **Citation + "is this the right person?" components — build or share with Epic 60 Story 60.4?** These do not exist in the base app. Strongly prefer a shared component so research (60.4) and monitoring (47.4) render identically. Confirm 60.4's shipping status and component path.
3. **Does the `DetectionEvent` carry an identity-confidence signal?** AC3 requires it. If 47.1/47.3 did not include it, add it upstream.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

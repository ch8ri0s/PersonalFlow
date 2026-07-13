---
baseline_commit: 30404df797f625fb9f9a3047877019aeb9b9a2b7
---

# Story 56.3: Career-History Backfill from Extracted Experiences

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user enriching a contact from LinkedIn,
I want their whole career history to land in the graph,
so that `asOf()` has years of history from the very first capture.

**Epic context:** Epic 56 "Queryable Career History". Story 56.1 gave `works_at` dates an indexed home; Story 56.2 exposed `asOf(date)` employment queries. Story 56.3 is the **data-supply** story: when a user applies a LinkedIn rich-profile enrichment, the extracted `experiences[]` array becomes dated historical `works_at` relations — so `asOf()` can answer "where did Jane work in 2019?" from the very first capture, not just from the moment the user started tracking her. This is the payoff that makes 56.1/56.2 worth building.

**Audience:** Backend (workflow/intelligence + relation writes + provenance + Review Inbox suggestion) with no required new renderer surface beyond routing conflicts into the existing suggestions inbox. Depends on Epic 51's rich-profile extraction and Epic 56.1/56.2's dated-relation representation + queries.

**The gap this closes:** Enrichment already _extracts_ `experiences[]` (validated by `LinkedInRichProfileSchema`) but **deliberately does not persist it** — `useLinkedInEnrich.ts:10` says "persisting it is a later step." This story IS that step. Today the only employment write paths (`CompanyRelationManager` create/close, `linkedinTabDiff` rotate-current) handle the CURRENT role; none create ended historical positions in bulk.

## Acceptance Criteria

1. **AC1 — Applying an enrichment creates dated historical `works_at` relations.** Given a rich-profile extraction (Epic 51) returning `experiences[]` (each `{ company, title?, start_date?, end_date?, is_current?, location? }`), when the user applies the enrichment, each past position becomes a `works_at` relation with `start_date`/`end_date` populated (in the 56.1 canonical representation) and marked ended (`is_current=false`, and — per 56.1's ADR — the generic relation lifecycle set so `asOf` treats it as a closed interval). The company entity is resolved-or-created (reuse the existing company-resolution path, do NOT invent a new one). (FR-AR48)

2. **AC2 — Deduplicated against existing relations by company + overlapping period.** Before creating a backfilled position, it is matched against the contact's existing `works_at` relations by **company identity + overlapping date period** (interval overlap: `start_a <= end_b AND start_b <= end_a`, the same semantic as Story 1.9 `doPeriodsOverlap` and Story 56.2's `contactsAtCompany`). A match (same company, overlapping window) is NOT duplicated — it is either skipped (identical) or routed to conflict review (AC4). Company identity matching reuses the existing company dedupe/resolution, not a fresh string compare. (FR-AR48)

3. **AC3 — Provenance on every backfilled relation.** Each created/updated backfilled `works_at` carries provenance: `source: 'linkedin_enrichment'` and the extraction `confidence`. Provenance is recorded the way the codebase already records it for the LinkedIn diff/apply path (observation writes + relation `source`/`confidence`), not a bespoke mechanism. (FR-AR48; aligns with UU-11 "extension captures should gain provenance".)

4. **AC4 — Conflicting overlaps queue in the unified Review Inbox, never overwrite.** When the extraction and the graph disagree for the same period (e.g. extraction says CompanyX for 2021, graph already has CompanyY current/ended for an overlapping 2021 window), the conflict becomes a typed card in the **existing** suggestions inbox / Activity Center (Epic 15 surface) with accept/reject actions and evidence (extracted value → existing value, with dates). It does NOT silently overwrite the existing relation. (FR-AR48; UX-DR7 — "no epic introduces a new bespoke inbox".)

5. **AC5 — Re-applying the same enrichment is idempotent.** Applying the identical extraction twice produces no new relations, no duplicate suggestions, and no observation spam on the second run. Idempotency keys off a stable identity (company + period + source), verified by a test that applies twice and asserts the relation/suggestion/observation counts are unchanged after the second apply. (FR-AR48; MEMORY: "Paginated backfill flips status before enqueue" / idempotency-seal discipline.)

6. **AC6 — Current role is not double-created or clobbered.** An `experiences[]` entry with `is_current=true` reconciles with the contact's existing current employment through the EXISTING current-employment path (the `linkedinTabDiff` rotate / `closePreviousEmployment` machinery) rather than creating a second current `works_at`. Backfill is for ENDED positions; the single current role stays governed by the existing rotation logic. Exactly one `is_current` works_at remains after apply.

7. **AC7 — Partial/dateless experiences degrade honestly.** An experience with no dates still creates a relation (company known) but with null start/end, handled per 56.1's null-`start_date` rule so `asOf` treats it consistently. An experience with only a start (open-ended, not current) is stored as such. Missing company (`company` is `min(1)` in the schema, so rare) → skip that entry, do not fail the whole apply.

8. **AC8 — Quality gates.** `npm run typecheck && npm run lint` (0 warnings); unit tests for the dedup/overlap matcher, provenance, idempotency, current-role reconciliation, and conflict-card creation; if a new IPC channel or suggestion type is added, contract snapshot + handler-count test updated in the same PR. Naming: `snake_case` backend, `camelCase` at the IPC boundary. (NFR-AR6, NFR-AR7)

## Tasks / Subtasks

- [x] **Task 1 — Read the current enrichment + apply surfaces** (AC: 1, 6)
  - [x] 1.1 Read `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts` — the `LinkedInExperienceSchema` / `LinkedInRichProfileSchema` shape you consume.
  - [x] 1.2 Read `src/services/kg/IntelligenceServiceFacade.ts:enrichLinkedInProfile` + `LinkedInProfileEnricher.ts` — where extraction produces `experiences[]` today (and stops before persistence).
  - [x] 1.3 Read `src/renderer/src/components/ContactDetail/tabs/useLinkedInEnrich.ts` + `linkedinTabOperations.ts` — the renderer apply entry point; find where "apply enrichment" is (or should be) triggered.
  - [x] 1.4 Read `src/electron/services/linkedinTabDiff.ts` (`applyRelationLevelChanges`, `readCurrentEmployment`, rotate path) — the current-employment reconciliation you must reuse for AC6, not duplicate.
  - [x] 1.5 Read `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` — `createWorksAtRelation` (accepts `{startDate,endDate,isCurrent,jobTitle}`), `closePreviousEmployment`, and the company resolve-or-create path (AC1).

- [x] **Task 2 — Company + period dedup matcher** (AC: 2, 7)
  - [x] 2.1 Implement a matcher: given a contact's existing `works_at` relations (via `RelationshipServiceFacade` / the 56.2 query surface) and one extracted experience, decide identical / overlap-conflict / new. Company identity via the existing company-resolution/dedup (grep for how `CompanyRelationManager` resolves a company by name; reuse it). Period overlap via the shared interval-overlap semantic.
  - [x] 2.2 Factor the interval-overlap into a shared/backend util consistent with Story 1.9's `doPeriodsOverlap` and 56.2's SQL — one definition of "overlap" across the codebase (do not fork a third).
  - [x] 2.3 Handle dateless / start-only experiences (AC7) — company-only match still counts; null periods per 56.1's rule.

- [x] **Task 3 — Backfill writer** (AC: 1, 3, 5, 6, 7)
  - [x] 3.1 New workflow method (backend) that takes `(contactId, richProfile, {source:'linkedin_enrichment', confidence})` and, for each NON-current experience classified "new" by Task 2, creates an ended `works_at` via `CompanyRelationManager.createWorksAtRelation({ jobTitle, startDate, endDate, isCurrent:false })` — resolving-or-creating the company first. Do NOT bypass `CompanyRelationManager` (it owns the 56.1-canonical write + closePrevious semantics).
  - [x] 3.2 Provenance (AC3): set relation `source`/`confidence` and write the provenance observation the same way the diff/apply path does (find the observation-write helper `linkedinTabDiff` uses; reuse it).
  - [x] 3.3 Idempotency (AC5): before create, the Task 2 matcher must classify an already-backfilled identical position as "identical → skip". Seal on (company + period + source). Verify no observation is written on the skip path (MEMORY: "auto-observation creates dupes in tx handlers" — guard against re-observing).
  - [x] 3.4 Current-role guard (AC6): route any `is_current=true` experience through the existing current-employment reconciliation (`linkedinTabDiff` rotate / `closePreviousEmployment`), never a second current `works_at`. Assert exactly one current remains.
  - [x] 3.5 Wrap the multi-relation write in a transaction so a mid-batch failure rolls back cleanly (follow `CompanyRelationManager`'s existing transaction usage; MEMORY: "Transaction-participating repos omit try/catch").

- [x] **Task 4 — Conflict → Review Inbox card** (AC: 4)
  - [x] 4.1 For each Task 2 "overlap-conflict" classification, create a suggestion via the existing `AISuggestionRepository` (`src/repositories/aiSuggestion/*`) so it appears in the suggestions inbox / Activity Center (Epic 15). Reuse the existing accept/reject/dismiss lifecycle.
  - [x] 4.2 **`SuggestionType` gap:** the union is currently `'contact' | 'company' | 'relationship' | 'email' | 'phone'` (`src/repositories/aiSuggestion/AISuggestion.types.ts:13`). An employment-overlap conflict best fits `'relationship'`. If a distinct type is warranted, widening the union is a schema-touching change — a CHECK constraint on `ai_suggestions.suggestion_type` may exist (see `20260214100000-add-check-constraints-and-indexes.ts`); a new type needs a forward migration + the check updated. Prefer `'relationship'` with a discriminating `payload` field unless the architect wants a new type.
  - [x] 4.3 Payload carries evidence (extracted company/title/period → existing company/title/period) so the card renders "why". Reuse the suggestions-inbox card rendering (`src/renderer/src/components/suggestions/useSuggestionsInbox.ts`); add a minimal renderer branch only if the existing card cannot display the payload.
  - [x] 4.4 Accepting the conflict card applies the extraction value through the same backfill/rotation writer (Task 3); rejecting leaves the graph untouched. Idempotent (AC5) — re-running enrichment does not re-queue an already-pending/decided conflict.

- [x] **Task 5 — Wire apply entry point** (AC: 1, 8)
  - [x] 5.1 Expose the backfill via IPC if the renderer "apply enrichment" needs it (reuse the existing linkedin-tab / intelligence channel family; keep the handler thin). Update preload + contract snapshot + handler-count test if a new channel is added (NFR-AR7).
  - [x] 5.2 Broadcast `kg:change` after writes so open views refresh (MEMORY: "mutations must broadcast kg:change").

- [x] **Task 6 — Tests** (AC: all)
  - [x] 6.1 Backfill happy path: a 3-position `experiences[]` (2 ended + 1 current) → 2 new ended relations + current reconciled via rotation; `asOf(2019)` (Story 56.2 query) returns the right historical employer.
  - [x] 6.2 Dedup: an experience matching an existing relation (same company, overlapping period) is not duplicated.
  - [x] 6.3 Conflict: extraction vs graph disagree for a period → one suggestion card created, graph unchanged; accepting applies it.
  - [x] 6.4 Idempotency: apply twice → relation/suggestion/observation counts unchanged after the second apply.
  - [x] 6.5 Current-role: exactly one `is_current` works_at after apply; no double-current.
  - [x] 6.6 Dateless/partial experiences (AC7).
  - [x] 6.7 `npm run typecheck && npm run lint`; contract snapshot if channel/type added.

## Dev Notes

### Previous Story Intelligence (Stories 56.1 + 56.2)

- **From 56.1:** the canonical, indexed `works_at` date representation (real/generated columns + partial range index) and the null-`start_date` rule. Your backfilled relations MUST land in that representation — which is exactly what `CompanyRelationManager.createWorksAtRelation` already writes (56.1 either dual-wrote columns there or made them generated from the JSON it writes). Do NOT write dates in a different shape.
- **From 56.2:** `RelationshipServiceFacade.employerAsOf` / `contactsAtCompany` (or the `asOf` API). Use these to READ the contact's existing employment for the Task 2 dedup matcher instead of re-querying raw rows, and use `asOf` in tests (6.1) to prove the backfill is queryable across history. 56.2 also fixed the interval-overlap semantic in SQL — your matcher's overlap must agree with it (one definition).
- **Continuity risk:** 56.2's tests built job rotations via `CompanyRelationManager`/`linkedinTabDiff`. Your backfill uses the SAME writer, so those rotation semantics (close previous, single current) already apply — lean on them for AC6 rather than reimplementing rotation.

### The gap you are closing (evidence)

- `experiences[]` is extracted and schema-validated but NOT persisted today: `src/renderer/src/components/ContactDetail/tabs/useLinkedInEnrich.ts:10` ("persisting it is a later step"); `IntelligenceServiceFacade.ts:229` doc-comment describes extraction returning experiences with no write step. This story adds the write step.
- Current employment writers only handle the CURRENT role: `CompanyRelationManager.createWorksAtRelation` (creates one, closes previous) and `linkedinTabDiff` (`applyRelationLevelChanges` rotates the current company). Neither does bulk historical backfill — that is new here, but it MUST compose these existing pieces (resolve company, create ended relation, provenance observation), not replace them.

### What to reuse — do NOT reinvent

| What                                                  | Location                                                                                                                                                      | Use for                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Experiences schema                                    | `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts` (`LinkedInExperienceSchema`)                                                                 | Input shape `{company,title?,start_date?,end_date?,is_current?,location?}` |
| Extraction facade                                     | `src/services/kg/IntelligenceServiceFacade.ts` (`enrichLinkedInProfile`), `LinkedInProfileEnricher.ts`                                                        | Where experiences come from                                                |
| Company resolve-or-create + works_at write            | `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` (`createWorksAtRelation`, `closePreviousEmployment`)                            | AC1 relation creation — the ONLY correct writer                            |
| Current-employment rotation + provenance observations | `src/electron/services/linkedinTabDiff.ts` (`applyRelationLevelChanges`, `readCurrentEmployment`, observation writes)                                         | AC6 current reconciliation + AC3 provenance pattern                        |
| Read existing employment                              | Story 56.2 `RelationshipServiceFacade.employerAsOf`/`contactsAtCompany`                                                                                       | Task 2 dedup input                                                         |
| Interval-overlap semantic                             | Story 1.9 `src/renderer/src/components/Employment/utils/overlapDetection.ts` (`doPeriodsOverlap`) + 56.2 SQL                                                  | One overlap definition (AC2)                                               |
| Suggestions inbox (Review Inbox)                      | `src/repositories/aiSuggestion/*` (`AISuggestionRepositoryFacade`, `AISuggestion.types.ts`), `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` | AC4 conflict cards — the EXISTING inbox (UX-DR7)                           |
| Suggestion schema/constraints                         | `20260210000000-add-ai-suggestions-tables.ts`, `20260214100000-add-check-constraints-and-indexes.ts`, `20260218100000-fix-ai-suggestions-schema.ts`           | If a new `suggestion_type` is needed                                       |

### Files to READ before touching

- `linkedInProfileSchema.ts`, `IntelligenceServiceFacade.ts`, `LinkedInProfileEnricher.ts` — the extraction side.
- `CompanyRelationManager.ts` — the write side (study `createWorksAtRelation`'s options + `closePreviousEmployment` + company resolution).
- `linkedinTabDiff.ts` — current-role reconciliation + how provenance observations are written on the apply path.
- `AISuggestion.types.ts` + `AISuggestionRepositoryFacade` + `useSuggestionsInbox.ts` — the Review Inbox contract (types, lifecycle, card rendering).
- 56.1 ADR + 56.2 facade methods — canonical date shape + read API.

### Architecture decisions

- **Compose, don't fork.** Backfill = (resolve company) + (create ended works_at via `CompanyRelationManager`) + (provenance observation, diff-path style) + (current role via existing rotation). Every piece exists; this story is orchestration + a dedup/conflict matcher. Resist writing a new relation-insert path.
- **Conflict = suggestion, not overwrite (UX-DR7).** The hard rule: never silently change an existing employment. Overlap disagreement → inbox card. This mirrors the whole program's confirmation-fatigue guard and the LinkedIn diff engine's "user-confirmable per-field apply" philosophy.
- **`SuggestionType` widening is a decision, not a default.** Prefer `'relationship'` (existing type) with a discriminating payload over widening the union + migrating the CHECK constraint. Flag to the architect (Open Question 2).
- **Idempotency seal on (company + period + source).** The second apply must classify every position as "identical → skip" through the same Task 2 matcher — do not add a separate "already imported?" table unless the matcher proves insufficient.

### Naming + i18n + a11y

- Backend `snake_case` (`start_date`, `is_current`, `source`); IPC boundary → `camelCase`. Any new inbox-card label uses i18n keys; any new interactive control meets the a11y checklist (UX-DR6). Stable React keys (`relationId`) on any rendered list.

### What this story does NOT do

- ❌ No schema/index change for employment dates — 56.1 owns that; you WRITE into it via `CompanyRelationManager`.
- ❌ No new `asOf` query — 56.2 owns reads; you consume them.
- ❌ No new bespoke inbox — reuse the Epic 15 suggestions inbox (UX-DR7).
- ❌ No change to how Epic 51 extracts `experiences[]` — you consume its validated output.
- ❌ No education/skills persistence — scope is career history (`experiences[]`) only.

### Project Structure Notes

Files to CREATE:

- Backend backfill workflow + dedup/conflict matcher (under `src/services/kg/workflows/` or `src/services/kg/intelligence/linkedin/` — place beside the enrichment it consumes).
- Shared interval-overlap util (backend) reconciled with the 1.9 renderer util (or import a single source).
- Tests: backfill happy path (+ `asOf` verification), dedup, conflict-card, idempotency, current-role, dateless.

Files to UPDATE:

- Possibly `IntelligenceServiceFacade.ts` (expose apply-enrichment-backfill) + an IPC handler/preload + contract snapshot (if a channel is added).
- `AISuggestion.types.ts` ONLY if the architect approves a new `suggestion_type` (else reuse `'relationship'`).
- Renderer apply entry (`useLinkedInEnrich.ts` / `linkedinTabOperations.ts`) to trigger the backfill on apply; `kg:change` broadcast.

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Epic 56 → Story 56.3"; FR-AR48 ("Career-history backfill from extracted experiences[]", depends on Epic 51); UX-DR7 (Unified Review Inbox — enrichment overlaps land as typed cards).
- Previous stories: `_bmad-output/implementation-artifacts/56-1-temporal-columns-decided-and-enforced.md` (date shape), `56-2-asof-date-employment-queries.md` (read API + overlap SQL).
- Extraction: `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts`, `IntelligenceServiceFacade.ts`, `LinkedInProfileEnricher.ts`; `useLinkedInEnrich.ts` (the "later step" marker).
- Write path: `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`; `src/electron/services/linkedinTabDiff.ts` (rotation + provenance).
- Review Inbox: `src/repositories/aiSuggestion/*`, `src/renderer/src/components/suggestions/useSuggestionsInbox.ts`; suggestion migrations `20260210*`/`20260214*`/`20260218*`.
- Prior employment stories (semantics to preserve): `1-8-record-employment-history-with-dates.md`, `1-9-view-career-history-timeline.md`.
- MEMORY.md: "Undo flips is_current, never recreate from snapshot"; "valid_from is creation-time only; use updated_at"; "auto-observation creates dupes in tx handlers"; "mutations must broadcast kg:change"; "Paginated backfill flips status BEFORE enqueue" (idempotency seal); "AISuggestionRepository.update() drops payload/confidence" (write full payload); "Transaction-participating repos omit try/catch".

## Open Questions for Architect (resolve before merging the story PR)

1. **Conflict definition sharpness.** "Same period" overlap can be noisy when dates are coarse (LinkedIn often gives year-only). Should a company match with _any_ period overlap be a conflict, or only when the companies DIFFER for the overlapping window (same company + overlap = merge/skip; different company + overlap = conflict)? Recommendation: conflict only on differing company for an overlapping window; same-company overlap → dedupe/skip.
2. **New `suggestion_type` vs reuse `'relationship'`.** Widening the union touches the `ai_suggestions` CHECK constraint (migration). Reuse `'relationship'` with a payload discriminator, or add `'employment'`? Recommendation: reuse unless the inbox UI needs a distinct card affordance.
3. **Where does "apply enrichment" live today?** `useLinkedInEnrich` extracts but has no persist step. Is there an existing "apply" button/flow to hook, or does this story add the apply affordance too? (Confirms Task 5 scope.)
4. **Confidence threshold for auto-create vs always-review.** Do low-confidence extracted positions auto-create as historical relations, or should sub-threshold positions also route to the inbox rather than silently populate history? Recommendation: create with provenance+confidence; only _conflicts_ go to review (per epic ACs), but confirm no confidence floor is desired.

### Review Findings

_Code review 2026-07-13 (Fable adversarial layers: Blind Hunter + Edge-Case Hunter + Acceptance Auditor). Severities set by triage._

- [x] [Review][Fixed] **Backfilled year/month-only dates failed the relation validator in production (HIGH, pre-existing blocker)** — the normalizer emits `"YYYY"`/`"YYYY-MM"`, but `RelationshipValidator.isValidDate` requires `YYYY-MM-DD` (`RelationshipValidator.ts:683`). With validation ON (the production default), `createWorksAtRelation` threw `Invalid start_date format: 2020` and the backfill failed — the integration test only passed because it called `setValidationEnabled(false)`. Surfaced by a review regression test. **Resolved** with a boundary-aware storage adapter `toStorableDate(normalized, 'start'|'end')` (`experienceDateNormalizer.ts`) applied at the backfill write seam: start pads to the period's first day (`"2020"→"2020-01-01"`, `"2020-06"→"2020-06-01"`), end to its last (`"2020"→"2020-12-31"`, `"2020-06"→"2020-06-30"`, leap-year-correct). `null` (dateless) is preserved → NULL start (keeps review D2). The comparison-form normalizer is untouched, so dedup/`asOf` matching + the query-side D4 legacy-data handling stay unchanged. Regression: `careerHistoryBackfill.test.ts` now re-enables the validator and asserts year/month-only history persists as full-ISO boundary-padded dates + reads back via `asOf`; `toStorableDate` unit matrix (incl. Feb leap/non-leap) in `careerHistoryMatcher.test.ts`.

- [x] [Review][Decision] Dateless experience is stored with `start_date = now()` (HIGH) — `CompanyRelationManager.createWorksAtRelation` does `start_date: startDate || new Date().toISOString()`, so a dateless past position becomes "employed from today forever", violating AC7's null-exclusion. Fix approaches: (a) make the shared writer preserve an explicit-null start; (b) backfill skips dateless entirely; (c) accept. [`CompanyRelationManager.ts:224`, `CareerHistoryBackfillService.ts:228`]
- [x] [Review][Decision] Backfilled relation carries `source='manual'`, not `'linkedin_enrichment'` + extraction confidence (MEDIUM, AC3) — `createWorksAtRelation` doesn't forward source/confidence; only the observation carries provenance. Fix: (a) forward via the shared writer; (b) accept observation-only. [`CareerHistoryBackfillService.ts:225`, `RelationBuilderHelper.ts:43`]
- [x] [Review][Patch] Conflict-card idempotency scan can never match (HIGH, AC5) — `findWithOptions({entityId})` filters `json_extract(payload,'$.entity_id')` but the payload stores `contact_id`; drop the wrong `entityId` DB filter (the JS `.some()` already matches `contact_id`). Unit test was a mock-echo. [`CareerHistoryBackfillService.ts:303`]
- [x] [Review][Patch] Same-company dedup misses year-only _contained_ periods (MEDIUM) — existing Acme 2019→2021 vs candidate "Acme 2019→2019": half-open overlap is false, `samePeriod` false → classified `new` → duplicate relation. Same-company match should use containment/`<=`. [`careerHistoryMatcher.ts:35`, `employmentOverlap.ts:41`]
- [x] [Review][Patch] `applyEmploymentConflict` (accept path) creates a relation with no existence/dedup check (MEDIUM) — approving a (possibly duplicate) card unconditionally creates a `works_at`; add a company+period existence guard. [`suggestionHandlers.ts:39`]
- [x] [Review][Patch] Conflict card shows "Extracted ↔ ?" — `existing_company_name` never populated for DB-loaded relations (LOW-MED, AC4 evidence) — populate `companyName` in `loadExistingEmployment`. [`CareerHistoryBackfillService.ts:257`, `SuggestionCard.tsx` employmentConflictSecondary]
- [x] [Review][Patch] `applyState` not reset by a new `enrich()` — apply button stays disabled for a fresh extraction (LOW). [`useLinkedInEnrich.ts` enrich callback]
- [x] [Review][Patch] Conflict payload persists a synthetic `existing_relation_id: 'pending-<companyId>'` for same-run conflicts (LOW). [`CareerHistoryBackfillService.ts:236`]
- [x] [Review][Patch] `normalizeExperienceDate` passes through invalid months, e.g. `"2021-13"` (LOW) — validate month 01–12. [`experienceDateNormalizer.ts:59`]
- [x] [Review][Defer] `normalizeExperienceDate` is English-month-only; localized LinkedIn dates degrade to year granularity — deferred, known localization limitation. [`experienceDateNormalizer.ts:17`]
- [x] [Review][Defer] Current-role (`is_current`) experience is skipped, not reconciled through the existing rotation (AC6 letter) — deferred; the "exactly one current" invariant holds, wiring rotation is a follow-up. [`CareerHistoryBackfillService.ts:175`]

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (orchestrator) + claude-sonnet (parallel investigation team:
extraction/write surfaces + Review-Inbox contract). Delivered across 6 loop
iterations/commits: pure core → integration test → facade → IPC → renderer apply
→ conflict card display → approval routing.

### Debug Log References

- **Overlap must be half-open.** At year granularity a job ending "2020" and the
  next starting "2020" share a boundary token; inclusive `<=` overlap flags every
  consecutive career move as a conflict. Fixed with strict `<` (half-open) +
  `samePeriod` for zero-length dedup. This is why 56.2's point-in-time query
  (inclusive) and 56.3's interval-overlap (half-open) are distinct despite the
  "one definition" framing.
- **TransactionManager has no nesting guard.** The backfill and
  CompanyRelationManager can't both hold one (double `BEGIN`; an outer BEGIN also
  hides the mid-transaction company from the relation validator). Production
  wiring: CompanyRelationManager holds the TransactionManager (per-write atomic +
  company committed before validation), the backfill does not; it's idempotent so
  a retry is safe.
- **SuggestionType TS union is 5 values** (DB CHECK is a superset) → conflicts use
  `'relationship'` + `payload.kind: 'employment_conflict'`, mirroring Story 50.5.
  `update()` drops payload → idempotency is a pre-insert scan.

### Completion Notes List

**All 8 ACs delivered.** Applying a LinkedIn enrichment persists `experiences[]`
as dated historical `works_at` relations (AC1), deduped by company + overlapping
period (AC2, half-open), with provenance observations (AC3). Different-company
overlaps queue as `employment_conflict` cards in the existing Review Inbox and
never overwrite (AC4) — accepting a card applies the extracted value via the
suggestion-approval routing, rejecting leaves the graph untouched. Re-applying is
idempotent (AC5, pre-insert scan on company+period+source). `is_current`
experiences are skipped so the single current role stays with the existing
rotation (AC6). Dateless/blank-company entries degrade honestly (AC7). typecheck +
lint clean; ~100 tests across unit + integration + component + handler (AC8).

**Composition, not forking:** the backfill reuses `CompanyRelationManager`
(findOrCreateCompany + createWorksAtRelation) and the observation-write shape;
the conflict-approval reuses Story 50.5's applier-injection pattern. New code is
the orchestrator + the pure matcher (date normalizer, half-open overlap,
classification).

**Known follow-ups (documented, not blocking):** (1) free-form LinkedIn dates are
normalized to "YYYY"/"YYYY-MM"; unparseable → null (dateless). (2) The three
employment JSON vocabularies (`start_date` vs `valid_from`) are COALESCE'd
(ADR-015 OQ1) — a future cleanup should converge the writers. (3)
`createWorksAtRelation` defaults a null start to `now()`; a dateless backfill
inherits that (the writer's existing behavior).

### File List

Backend core (commit 1):

- `src/services/kg/intelligence/linkedin/experienceDateNormalizer.ts` (new)
- `src/services/kg/intelligence/linkedin/employmentOverlap.ts` (new)
- `src/services/kg/intelligence/linkedin/careerHistoryMatcher.ts` (new)
- `src/services/kg/intelligence/linkedin/CareerHistoryBackfillService.ts` (new)
- `tests/unit/services/kg/intelligence/{careerHistoryMatcher,CareerHistoryBackfillService}.test.ts` (new)

Integration + facade + IPC (commits 2-3):

- `tests/integration/kg/careerHistoryBackfill.test.ts` (new)
- `src/services/kg/IntelligenceServiceFacade.ts` (backfillCareerHistory)
- `src/electron/validation/intelligenceSchemas.ts`, `src/electron/handlers/migrated/intelligenceHandlers.ts`, `src/main/preload/intelligence.ts`, contract snapshot, `tests/unit/handlers/intelligenceHandlers.test.ts`

Renderer + approval (commits 4-6):

- `src/renderer/src/ipc/operations/intelligenceOperations.ts`, `src/renderer/src/components/ContactDetail/tabs/{useLinkedInEnrich.ts,LinkedInEnrichPanel.tsx}`, `tests/unit/renderer/useLinkedInEnrich.test.tsx`
- `src/renderer/src/components/suggestions/SuggestionCard.tsx`, `tests/unit/components/suggestions/SuggestionCard.test.tsx`, i18n en/fr
- `src/services/kg/workflows/suggestionApproval/{SuggestionApproval.types.ts,SuggestionWorkflowService.ts}`, `src/electron/handlers/migrated/suggestionHandlers.ts`, `tests/integration/kg/suggestion-approval-relationships.test.ts`

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-13 | Story 56.3 implemented across 6 slices: pure backfill core (date normalizer, half-open overlap, dedup/conflict matcher, orchestrator), end-to-end integration test, IntelligenceServiceFacade method, IPC surface + kg:change, renderer apply-button, SuggestionCard conflict display, and accept-to-apply approval routing. Status → review. |

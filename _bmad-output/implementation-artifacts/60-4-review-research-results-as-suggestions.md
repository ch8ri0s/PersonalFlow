# Story 60.4: Review Research Results as Suggestions

Status: backlog

> **Held 2026-12-08: re-plan before use.** Epic 60 is deferred past the Contact-Focused Release (`planning-artifacts/sprint-change-proposal-2026-12-08.md`). Do not start this story from the text below. Corrections verified against code on 2026-12-08:
>
> - **AC1 / Task 1.2.** The `ai_suggestions.suggestion_type` CHECK was already rebuilt by `20261125000000-widen-suggestion-kinds-and-audit-before-json.ts` (Story 77.6). SQLite cannot ALTER a CHECK, so reuse its FK-safe rebuild (reads the live schema, saves child rows in TEMP tables, verifies counts). A naive recreate cascade-deletes audit rows (see the earlier `20260713020000` rebuild).
> - **New requirement.** Accepting a row resolves it to a `SuggestionKind` (`src/services/kg/workflows/suggestionApproval/suggestionKinds.ts`) and approval throws for a type with no applier. `'web_research'` needs its own applier.
> - **FR-PE10 provenance.** Re-base on the Evidence Ledger (Epics 74–76, backlog) and Epic 77's proposal model; decide at re-plan whether provenance is an observation or a ledger entry.
> - **Inbox.** The renderer inbox is now `useSuggestionsInbox` (Epic 77.1, with the "From agents" filter); re-base the UX on it.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user who commissioned research,
I want results to arrive as per-field suggestions with citations and confidence,
so that nothing enters my Knowledge Graph without my explicit field-by-field acceptance.

**Epic context:** Story 60.4 closes Epic 60's value chain — the validated research result from 60.3 becomes reviewable suggestions, and only on explicit per-field acceptance does anything touch the Knowledge Graph, always with provenance. It also surfaces the **local acceptance-rate metric** that is the concrete go/no-go signal for Epic 47 (VIP Job-Change Monitoring). This reuses the existing Suggestions Inbox rather than building a new review surface.

**Audience:** Backend (new suggestion type + CHECK-recreate migration + ingestion + accept-writes-provenance branch) + renderer (citation-link + identity-gate + acceptance-rate additions to the existing inbox).

**Critical design decision — model each researched field as its own `web_research` suggestion.** The existing inbox is whole-suggestion (one Approve/Dismiss per suggestion id); there is NO per-field UI, and `AISuggestionRepository.update()` silently drops `payload`/`confidence` so a suggestion's payload cannot be mutated after creation. Rather than build net-new per-field UI and a per-field mutation path, **ingestion creates one `web_research` suggestion per researched field** (current position, company, each public link, each notable item), all sharing a `source_context` / `parent_operation_id` that identifies the research task. Existing per-suggestion Approve/Dismiss then IS per-field accept/dismiss, and the existing bulk/filter/count machinery works unchanged. This is the recommended v1; the alternative (extend `update()` + build per-field UI) is heavier and is explicitly deferred.

## Acceptance Criteria

1. **AC1 — `web_research` suggestion type (FR-PE9).** Add `'web_research'` to the `SuggestionType` union (`src/repositories/aiSuggestion/AISuggestion.types.ts:13-18`) AND to the DB CHECK constraint via a NEW migration that recreates `ai_suggestions` with the extended `suggestion_type IN (...)` list (SQLite requires full-table recreation for CHECK changes — follow the idempotent `safeTableRecreate` pattern in `src/database/migrations/20260214100000-add-check-constraints-and-indexes.ts`; the current authoritative schema is `20260218100000-fix-ai-suggestions-schema.ts`). Also extend the renderer's re-declared union in `src/renderer/src/hooks/ai/useSuggestions.ts` so the type filter includes it.

2. **AC2 — Results land as per-field suggestions, KG untouched until accept (FR-PE9, UX-PE2).** **Given** a completed research task (from 60.3), **when** results are ingested, **then** ingestion creates one `web_research` suggestion per researched field via `AISuggestionRepository.createMany(...)`, each with: `suggestion_type: 'web_research'`, a `payload` JSON carrying the single field's `{ field, value, citations: string[], subject_ref }`, a `confidence`, a shared `source_context` (e.g. `parallel_research:<task_id>`), and `parent_operation_id: <task_id>`. **And** no field touches the KG until its suggestion is explicitly approved. Status defaults to `'pending'`.

3. **AC3 — Accept writes a provenance observation (FR-PE10).** **Given** the user accepts a `web_research` suggestion, **when** the KG is updated, **then** the approval workflow (a NEW `web_research` branch in `SuggestionWorkflowService.executeApproval`, mirroring the Epic 46 `approveTagLink` branch) applies the field to the contact AND writes a provenance observation via `ObservationRepository.create({ entity_id, observation_type: 'web_research_applied', category, content, properties: { field, new_value, citation_urls }, confidence, source: 'parallel_research', created_by })`, and upserts `entity_field_provenance` via `FieldProvenanceRepository.upsertBatch(entityId, [{ field, source: 'parallel_research', confidence, set_at }])` so the source badge (Epic 39) reflects it. (Model after `emitFieldAppliedObservations` in `src/electron/services/linkedinTabDiffRelationApply.ts:168-199`, `source: 'linkedin_diff'` → `'parallel_research'`.) Today's approval path writes NO observation — this is new behavior.

4. **AC4 — Confidence indicator + citation links (UX-PE3, FR69, NFR-PE10).** **Given** a `web_research` suggestion is displayed, **when** the user reviews it, **then** a confidence indicator (`ConfidenceBadge`, already rendered by `SuggestionCard.tsx`) and tappable citation links are shown. Citation links are **https-only**, display their full domain, render as **plain text/anchor only (never HTML or rich text)**, and open in the **external browser** (via `context.electron.openExternalUrl` through an IPC channel — the renderer must not open arbitrary URLs itself). Any non-https or malformed citation URL is dropped, not rendered.

5. **AC5 — Identity-confidence gate (UX-PE3).** **Given** the research subject's identity is ambiguous (low identity confidence, as flagged in the 60.3 result), **when** the suggestion is displayed, **then** an explicit "Is this the right person?" treatment blocks field acceptance (Approve disabled) until the user confirms the identity. Confirming unblocks acceptance for that research task's suggestions.

6. **AC6 — Acceptance-rate metric, local, no telemetry (go/no-go signal).** **Given** suggestions are accepted or dismissed over time, **when** the user views the Parallel settings section or an inbox summary, **then** a locally-computed acceptance-rate metric is visible (e.g., "9 of 12 researched fields accepted"). It is computed from `ai_suggestions` rows where `suggestion_type = 'web_research'` (approved vs total resolved) — NO PostHog/telemetry dependency. This is the concrete Epic 47 go/no-go feedback mechanism.

7. **AC7 — Plain-text rendering of all result content (NFR-PE10).** All `web_research` payload values render as plain text only — never HTML, never rich text. Length caps from the 60.3 Zod schema already bound the strings; the card must not `dangerouslySetInnerHTML` or interpret markup.

8. **AC8 — Dismiss-all leaves KG untouched, retains suggestions (FR-PE9).** **Given** the user dismisses all fields of a result, **when** the inbox updates, **then** the KG is untouched and the dismissed suggestions are retained (status `'dismissed'`, not deleted) for later review, consistent with existing dismiss semantics (`AISuggestionRepository.dismiss`).

## Tasks / Subtasks

- [ ] **Task 1 — New suggestion type + migration** (AC: 1)
  - [ ] 1.1 Add `'web_research'` to `SuggestionType` (`src/repositories/aiSuggestion/AISuggestion.types.ts:13-18`).
  - [ ] 1.2 Create `src/database/migrations/<timestamp>-add-web-research-suggestion-type.ts` recreating `ai_suggestions` with `'web_research'` appended to the `suggestion_type` CHECK list (copy the current list from `20260218100000-fix-ai-suggestions-schema.ts` + `web_research`; use `safeTableRecreate`). Add a migration test (accepts `web_research`, preserves existing rows, rollback).
  - [ ] 1.3 Extend the renderer union in `src/renderer/src/hooks/ai/useSuggestions.ts` so the inbox type filter offers `web_research`.

- [ ] **Task 2 — Ingestion (result → per-field suggestions)** (AC: 2)
  - [ ] 2.1 Create `src/plugins/parallel/services/ParallelSuggestionIngestor.ts` (or a method on `ParallelResearchService`): map the validated 60.3 result into N `CreateSuggestionInput` rows (one per field: current position, company, each public link, each notable item), sharing `source_context = 'parallel_research:<task_id>'` and `parent_operation_id = <task_id>`. Persist via `context.suggestionRepository.createMany(...)` (the repo is already on `PluginContext`).
  - [ ] 2.2 Payload per suggestion: `{ field, value, citations: string[], subject_ref, identity_confidence }`. Keep citations in the payload (they ride to the card).
  - [ ] 2.3 Wire 60.3's `startResearch` completion to call the ingestor; the dialog's terminal "results ready" state links to the inbox.

- [ ] **Task 3 — Accept → provenance branch** (AC: 3, 8)
  - [ ] 3.1 Add a `web_research` case to `SuggestionWorkflowService.executeApproval` (`src/services/kg/workflows/suggestionApproval/…`), parallel to `approveTagLink`. It applies the single field to the contact entity (per-field, NOT spread-merge — reconcile the one field) and writes the provenance observation + field-provenance row (AC3). Wrap in the existing approval transaction; write the `ai_suggestion_audit` entry via `createAuditEntry(..., 'entity_created' | 'approved', ...)`.
  - [ ] 3.2 Confirm `dismiss` needs no change (existing `AISuggestionRepository.dismiss` retains the row as `'dismissed'`).
  - [ ] 3.3 Do NOT route field mutation through `AISuggestionRepository.update()` (it drops payload/confidence) — the field value comes from the suggestion payload read at approval time.

- [ ] **Task 4 — Citation links + identity gate + plain text** (AC: 4, 5, 7)
  - [ ] 4.1 Extend `SuggestionCard.tsx` (or a `web_research`-specific card variant) to render citation links for `web_research` suggestions: https-only filter, full-domain display, plain-text, open-external via a new `parallel:openCitation` (or existing external-open) IPC that calls `context.electron.openExternalUrl`. Drop non-https/malformed URLs.
  - [ ] 4.2 Identity gate: when the payload `identity_confidence` is low, render an "Is this the right person?" block and disable Approve until confirmed; confirming (per task/`parent_operation_id`) unblocks the task's suggestions.
  - [ ] 4.3 Ensure no markup interpretation (no `dangerouslySetInnerHTML`); reuse `ConfidenceBadge` (already wired at `SuggestionCard.tsx`).

- [ ] **Task 5 — Acceptance-rate metric** (AC: 6)
  - [ ] 5.1 Compute locally from `ai_suggestions` where `suggestion_type='web_research'`: accepted / (accepted + dismissed) resolved count. Add a read (reuse `getCountByStatus` filtered by type, or a small query) exposed via `parallel:getAcceptanceRate` (or fold into `parallel:getStatus`).
  - [ ] 5.2 Display "N of M researched fields accepted" in the Parallel settings section (from 60.1) and/or an inbox summary. i18n; no telemetry.

- [ ] **Task 6 — Tests** (AC: 1–8)
  - [ ] 6.1 Migration test: `web_research` accepted by CHECK; existing rows preserved; rollback.
  - [ ] 6.2 Ingestion test: a multi-field result → N suggestions with shared `source_context`/`parent_operation_id`; citations carried in payload; nothing written to KG.
  - [ ] 6.3 Approval test: accepting a `web_research` suggestion applies the field AND writes a provenance observation (`source: 'parallel_research'`, citation_urls) AND a field-provenance row; verify no spread-merge stale-data bug.
  - [ ] 6.4 Dismiss-all test: KG untouched; suggestions retained as `'dismissed'`.
  - [ ] 6.5 Citation test: non-https/malformed dropped; https rendered plain-text; open-external invoked (not in-renderer navigation).
  - [ ] 6.6 Identity-gate test: low identity_confidence disables Approve until confirmed.
  - [ ] 6.7 Acceptance-rate test: counts accepted/dismissed `web_research` only; no telemetry call.

## Dev Notes

### Previous Story Intelligence (Story 60.3)

- **60.3 returns a validated, closed-schema result** (current position, company, public links, notable items, citations, identity confidence) via `parallel:startResearch`. It writes NO suggestions and NO KG state — 60.4 owns ingestion onward.
- **Citations are captured but not rendered in 60.3** — 60.4 renders them (https-only, plain-text, external browser).
- **Untrusted-content discipline continues:** result strings are already length-capped by 60.3's Zod schema; 60.4 must still render plain-text-only and never interpret markup.
- **`PluginContext` already provides `suggestionRepository`** (`AISuggestionRepository`) — ingestion uses `context.suggestionRepository.createMany`, no boundary violation.

### Existing infrastructure to REUSE (and its gotchas)

| Need                         | Reuse                                                                                          | Source / gotcha                                                                                                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suggestion type union        | add `'web_research'`                                                                           | `src/repositories/aiSuggestion/AISuggestion.types.ts:13-18` — TS union AND DB CHECK are already out of sync; edit BOTH                                                                                  |
| Create suggestions           | `AISuggestionRepository.createMany`                                                            | facade `src/repositories/aiSuggestion/AISuggestionRepositoryFacade.ts:59`; on `PluginContext`                                                                                                           |
| Status transitions           | `approve` / `dismiss` / `defer`                                                                | facade `:88-96`; **do NOT use `update()` — it drops payload/confidence** (`AISuggestionCRUDRepository.ts:164-194`)                                                                                      |
| Inbox UI                     | `SuggestionsInbox.tsx`, `SuggestionCard.tsx`, `useSuggestionsInbox.ts`, page `Suggestions.tsx` | `src/renderer/src/components/suggestions/`; channels `suggestion:*` (NOT `kg:*`)                                                                                                                        |
| Confidence badge             | `ConfidenceBadge`                                                                              | `src/renderer/src/components/ai/ConfidenceBadge.tsx` (already in `SuggestionCard`)                                                                                                                      |
| Provenance write             | `ObservationRepository.create({... source ...})`                                               | `src/repositories/ObservationRepository.ts:48`; NO `EntityService.addObservation` exists                                                                                                                |
| Accept→observation precedent | `emitFieldAppliedObservations`                                                                 | `src/electron/services/linkedinTabDiffRelationApply.ts:168-199` (`source: 'linkedin_diff'`)                                                                                                             |
| Field-source badge           | `FieldProvenanceRepository.upsertBatch` + `SourceProvenanceBadge`                              | `src/repositories/FieldProvenanceRepository.ts:8`; `entity_field_provenance` (migration `20260514000000`); badge `src/renderer/src/components/ContactIntelligence/components/SourceProvenanceBadge.tsx` |
| Approval workflow            | `SuggestionWorkflowService.executeApproval` / `approveSuggestion`                              | `src/services/kg/workflows/suggestionApproval/…`; special-case branch like `approveTagLink`                                                                                                             |
| Open external URL            | `context.electron.openExternalUrl`                                                             | `PluginContext.electron` (`src/plugins/core/types.ts`)                                                                                                                                                  |

### Architecture decisions

- **One suggestion per field (chosen).** Sidesteps the missing per-field UI and the `update()`-drops-payload gotcha; reuses the entire existing inbox (filter, bulk, counts, audit) unchanged. Group by `parent_operation_id`/`source_context` so the UI can show them together and compute the acceptance rate per task. The alternative (single suggestion + per-field checkboxes + new mutation path) is explicitly deferred.
- **Accept writes provenance — new behavior.** The current approval path creates entities/relations but writes NO observation. The `web_research` branch adds the observation + field-provenance so accepted research is auditable to its citations (FR-PE10). Reuse the LinkedIn diff-apply shape exactly, only changing `source`.
- **Never spread-merge the contact.** Apply the single accepted field via per-field reconcile (project-context.md: `{...incoming, ...existing}` is the stale-data-wins bug).
- **Citations open external, https-only, plain-text.** Untrusted web content must never be rendered as HTML nor navigated in-app (NFR-PE10). Filter + `openExternalUrl`.
- **Acceptance rate is a local SQL count, not telemetry.** It is the Epic 47 go/no-go signal and must work fully offline with no PostHog dependency.

### What this story does NOT do

- No new inbox surface — extends the existing one.
- No per-field-checkbox UI — modeled as multiple suggestions instead.
- No Activity Center card / navigation from a card — Story 60.5 (the inbox is reachable directly here).
- No changes to how 60.3 fetches/validates — consumes its result.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-add-web-research-suggestion-type.ts`
- `src/plugins/parallel/services/ParallelSuggestionIngestor.ts`
- Tests under `tests/unit/plugins/parallel/**`, `tests/unit/services/kg/workflows/**`, `tests/unit/components/suggestions/**`, `tests/unit/database/migrations.test.ts` (extend)

Files to UPDATE:

- `src/repositories/aiSuggestion/AISuggestion.types.ts` — `'web_research'`
- `src/renderer/src/hooks/ai/useSuggestions.ts` — renderer union (type filter)
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts` — `web_research` approval branch (field apply + provenance observation + field-provenance)
- `src/renderer/src/components/suggestions/SuggestionCard.tsx` — citation links + identity gate + plain-text for `web_research`
- `src/plugins/parallel/handlers/parallelHandlers.ts` — `parallel:getAcceptanceRate` (+ `parallel:openCitation` if not reusing an existing external-open channel)
- `src/renderer/src/components/settings/panels/ParallelIntegrationSection.tsx` — acceptance-rate display
- i18n locales, `tests/setup/i18n-setup.ts`; IPC contract snapshot + handler count test

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` § "Story 60.4", FR-PE9, FR-PE10, NFR-PE10; "Go/no-go signal for Epic 47"
- Previous story: `60-3-research-this-contact-preview-send-and-track.md`
- Suggestions schema/repo/inbox: `src/repositories/aiSuggestion/*`, `src/renderer/src/components/suggestions/*`, `src/electron/handlers/migrated/suggestionHandlers.ts`
- Provenance: `src/repositories/ObservationRepository.ts`, `FieldProvenanceRepository.ts`, `src/electron/services/linkedinTabDiffRelationApply.ts:168-199` (Epic 39/44 precedent)
- Approval workflow: `src/services/kg/workflows/suggestionApproval/`
- MEMORY.md: "AISuggestionRepository.update() drops payload/confidence", "NEVER spread-merge contact data", "every applied field writes a provenance observation"

## Open Questions for Architect (resolve before merging the story PR)

1. **Field application target.** For `current position`/`company`, do accepted fields update the contact entity's employment/company relation (Epic 1/48 two-tier wiring) or a simple property? Confirm which fields map to properties vs relations so the approval branch applies them correctly (and writes the right observation shape). "Notable items" land as observations only (no field mutation) — confirm.
2. **Identity confidence source.** Confirm 60.3's result carries a per-result `identity_confidence` the card can gate on (vs per-field). If Parallel doesn't return one, define how it's derived (e.g., presence of the disambiguator URL, name-match heuristic).
3. **Citation open-external channel.** Reuse an existing external-URL IPC if one exists, or add `parallel:openCitation`. Confirm the safest existing path so we don't add a redundant channel.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

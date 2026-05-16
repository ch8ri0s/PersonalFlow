# Story 46.6: Contact Ranking + Suggestion Generation

Status: draft

## Story

As a PersonalFLOW user,
I want the app to automatically surface the most relevant non-contact Outlook senders as contact suggestions after each scan,
so that I can review and add them with one click without manually searching through my email.

**Epic context:** This story runs immediately after the `scan-complete` event from Story 46.5. It reads from `outlook_sender_interactions`, applies recency + frequency scoring via `SuggestionScoringService`, and feeds the top candidates into the existing `ContactSuggestionPipeline`. The pipeline already handles deduplication against existing KG entities, noise filtering, and writing to the `ai_suggestions` table. The suggestion review UI (Epic 20) surfaces them automatically — no UI changes needed here.

**Key insight from codebase:** `ContactSuggestionPipeline` (`src/services/kg/integrations/ContactSuggestionPipeline.ts`) is explicitly documented as "source-agnostic" with a comment listing "Gmail, Outlook, CSV import, etc." as intended consumers. The `source` field in `ai_suggestions` will be set to `'outlook_web_scan'` to distinguish from Gmail-sourced suggestions.

**Dependency:** Stories 46.2 and 46.5 must be merged. `ContactSuggestionPipeline`, `SuggestionScoringService`, and `AISuggestionRepository` are existing code — no modification required.

## Acceptance Criteria

1. **AC1 — `OutlookSuggestionGenerator` class.** Created at `src/plugins/outlook-web/services/OutlookSuggestionGenerator.ts`. Constructor:
   ```typescript
   constructor(deps: {
     interactionRepo: OutlookSenderInteractionRepository;
     suggestionPipeline: ContactSuggestionPipeline;
     scoringService: SuggestionScoringService;
   })
   ```

2. **AC2 — `generateSuggestions(options?: GeneratorOptions): Promise<GenerationResult>`.** Method:
   ```typescript
   interface GeneratorOptions {
     top_n?: number;           // default 25 — max candidates fed to pipeline
     min_interaction_count?: number; // default 2 — ignore senders seen only once
     lookback_days?: number;   // default 180 — 6-month window for getTopNonContacts
   }
   interface GenerationResult {
     candidates_evaluated: number;
     suggestions_created: number;
     duplicates_skipped: number;
     noise_filtered: number;
   }
   ```

3. **AC3 — Ranking step.** Before calling `ContactSuggestionPipeline`:
   1. `interactionRepo.getTopNonContacts(top_n * 2, sinceDate)` — fetch 2x candidates to allow for pipeline filtering. `sinceDate` = `lookback_days` ago ISO string.
   2. Filter: drop rows where `interaction_count < min_interaction_count`.
   3. For each remaining row, compute composite score via `SuggestionScoringService`:
      - `frequencyScore = scoringService.computeFrequencyScore(row.interaction_count)`
      - `recencyScore = scoringService.computeRecencyScore(row.last_interaction_at)`
      - `compositeScore = frequencyScore * 0.5 + recencyScore * 0.5`
   4. Sort descending by `compositeScore`. Take top `top_n`.

4. **AC4 — Pipeline input mapping.** Map each ranked `SenderRow` to a `DiscoveredContact` (the type expected by `ContactSuggestionPipeline`):
   ```typescript
   const contact: DiscoveredContact = {
     email: row.email,
     name: row.display_name ?? undefined,
     frequency: row.interaction_count,
     last_seen_at: row.last_interaction_at,
     source: 'outlook_web_scan',
     // No headers — omit header fields; pipeline handles missing headers gracefully
   };
   ```
   Verify `DiscoveredContact` from `src/services/kg/integrations/scanning/types.ts` accepts `source: 'outlook_web_scan'` — if `source` is a union type, add `'outlook_web_scan'` to the union. If it's `string`, no change needed.

5. **AC5 — Pipeline invocation.** Call `suggestionPipeline.processBatch(contacts)`. The pipeline handles:
   - Name parsing (`NameParser`)
   - Deduplication check against existing KG entities
   - Final noise filtering (classifier inside pipeline)
   - Writing to `ai_suggestions` table
   Returns `SuggestionCreationResult` — map its fields to `GenerationResult`.

6. **AC6 — Triggered by scan-complete.** `OutlookScanService` (Story 46.5) calls `outlookSuggestionGenerator.generateSuggestions()` after emitting `scan-complete`. The call is `await`-ed; any error is caught, logged, and emitted as a `suggestion-error` event (not a scan failure — scan succeeded, suggestion generation is best-effort).

7. **AC7 — `source` field in union.** Check `src/services/kg/integrations/scanning/types.ts` for the `DiscoveredContact.source` field type. If it is a string-literal union (e.g., `'gmail' | 'linkedin' | 'csv'`), add `'outlook_web_scan'` to the union. If it is `string`, no change. This is the only permissible modification to existing files in this story.

8. **AC8 — No duplicate suggestions across sources.** `ContactSuggestionPipeline.processBatch` already deduplicates against existing `ai_suggestions` rows by email. Verify (by reading the pipeline code) that the dedup check is source-agnostic (i.e., an Outlook sender who was already suggested via Gmail won't create a second suggestion). If the dedup is source-specific, update the pipeline's dedup query to be email-only — document the change in this story's Dev Notes.

9. **AC9 — Unit tests.**
   - Test `generateSuggestions` happy path: 5 interaction rows → correct ranking order → pipeline called with top N.
   - Test `min_interaction_count` filter drops singletons.
   - Test `compositeScore` formula correctness (mock `SuggestionScoringService` returns deterministic values).
   - Test pipeline error is caught and emitted as `suggestion-error`, not rethrown.
   - Test `source = 'outlook_web_scan'` on `DiscoveredContact` inputs to pipeline.

10. **AC10 — Integration test.** Seed `outlook_sender_interactions` with 10 rows (mix of high/low frequency, recent/old). Run `generateSuggestions()` with a mock pipeline. Assert the top 5 by composite score are passed to the pipeline in the correct order.

## Tasks / Subtasks

- [ ] **Task 1 — Check DiscoveredContact.source type** (AC: 7)
  - [ ] 1.1 Read `src/services/kg/integrations/scanning/types.ts`
  - [ ] 1.2 Add `'outlook_web_scan'` to union if needed; verify no other source string union in codebase needs updating

- [ ] **Task 2 — OutlookSuggestionGenerator** (AC: 1, 2, 3, 4, 5, 6)
  - [ ] 2.1 Create `src/plugins/outlook-web/services/OutlookSuggestionGenerator.ts`
  - [ ] 2.2 Implement `generateSuggestions` with ranking step
  - [ ] 2.3 Implement `DiscoveredContact` mapping
  - [ ] 2.4 Wire into `OutlookScanService` post-scan-complete call (Story 46.5 Task 2 — add the call)

- [ ] **Task 3 — Dedup verification** (AC: 8)
  - [ ] 3.1 Read `ContactSuggestionPipeline.processBatch` dedup logic
  - [ ] 3.2 Confirm or fix email-only dedup (document outcome in Dev Notes below)

- [ ] **Task 4 — Tests** (AC: 9, 10)
  - [ ] 4.1 `tests/unit/plugins/outlook-web/outlookSuggestionGenerator.test.ts`
  - [ ] 4.2 `tests/integration/plugins/outlook-web/outlookSuggestionGeneration.integration.test.ts`

## Dev Notes

**Why `top_n * 2` fetch?** The pipeline applies its own noise filter (a `ContactClassifier` pass). Fetching 2x the target ensures that after the pipeline's filtering, we still have enough candidates to surface `top_n` suggestions. If fewer than `top_n` survive, that's fine — the user gets whatever is genuinely high-quality.

**Composite score formula:** The same formula as `GmailScanService`'s downstream scoring. Frequency and recency weighted equally (0.5 each). The `reply_count` bonus is already baked into `interaction_count` via the 2x weight in `upsertInteraction` (Story 46.2 AC6) — no additional weighting needed here.

**Dedup across sources (to be confirmed):** Read `ContactSuggestionPipeline.processBatch`. If the existing dedup SQL is `WHERE email = ? AND status = 'pending'` (or similar), it's source-agnostic and no change is needed. If it's `WHERE email = ? AND source = ? AND status = 'pending'`, update to `WHERE email = ? AND status = 'pending'` — otherwise an Outlook sender who was rejected from a Gmail suggestion would be re-suggested via Outlook, defeating the user's rejection decision.

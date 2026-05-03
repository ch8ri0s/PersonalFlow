# Story 5.13: Two-Stage Gmail Sender Filtering (Headers + Local LLM)

Status: backlog

## Story

As a PersonalFLOW user importing contacts from Gmail,
I want automated email senders (no-reply, newsletters, transactional, marketing, mailing-lists, bounces) filtered out before they're saved as contact suggestions,
so that the suggestions I review are real people, not the daily noise of my inbox.

**Epic context:** Epic 5 reopened. Story 5.12 added an inline call to the existing prefix-based `ContactClassifier` during scan. Story 5.13 hardens that classification by:

- Adding header-based deterministic rules (`List-Unsubscribe`, `Precedence`, `Auto-Submitted`, `Return-Path`).
- Adding a local Gemma 3 1B fallback for ambiguous cases (confidence in a configurable middle band).
- Building a labelled fixture corpus and gating quality at ≥98% personal-recall.

This story explicitly carries the user's directive: "spend a great deal of time testing it is working well." Test investment is heavier here than in 5.12.

**Audience:** End user benefits indirectly via cleaner suggestions. Implementation is wholly main-process: extend `ContactClassifier`, extend Gmail metadata-headers fetch, add a `TransformersService.classifySenderWithLLM` method, build the corpus.

## Acceptance Criteria

1. **AC1 — Extended Gmail metadata headers**: `GmailScanService.types.ts` `GMAIL_SCAN_CONFIG.metadata_headers` is extended to include `List-Unsubscribe`, `Precedence`, `Auto-Submitted`, `X-Auto-Response-Suppress`, `Return-Path`. Single Gmail API call cost stays the same.

2. **AC2 — Stage 1 deterministic header rules**: `ContactClassifier.classify()` accepts an optional `headers?: Record<string, string>` parameter and applies (in addition to existing prefix rules):
   - `List-Unsubscribe` present → `mailing_list`, `should_create_suggestion = false`, confidence 0.95.
   - `Precedence: bulk` or `Precedence: list` → `mailing_list`, drop, confidence 0.95.
   - `Auto-Submitted: auto-generated` (or any non-`no` value per RFC 3834) → `automated_service`, drop, confidence 0.95.
   - `Return-Path: <>` (null sender) → `automated_service` (bounce), drop, confidence 0.95.
     Existing prefix rules continue to apply as fallbacks.

3. **AC3 — Stage 2 LLM fallback (Gemma 3 1B)**: When stage 1 confidence falls inside `[0.5, 0.75]` (configurable constant), `TransformersService.classifySenderWithLLM({ email, displayName, headers })` is invoked. It returns `{ classification: ContactType, confidence: number }` parsed from a JSON LLM response. The structured prompt and JSON parser pattern mirror the existing `extractEntitiesWithLLM`.

4. **AC4 — Per-scan sender cache**: A `Map<string, ClassificationResult>` keyed by lowercased email address caches LLM results for the lifetime of one `executeScan` invocation. The same sender across many messages incurs one LLM call max.

5. **AC5 — LLM call ceiling**: A single scan must NOT exceed 100 LLM calls regardless of mailbox size. If the cap is hit, subsequent ambiguous senders fall back to stage-1 result without LLM enhancement; log the count.

6. **AC6 — Personal recall ≥98%**: Across the labelled fixture corpus (Task 5 below, ≥200 senders), the combined stage-1+stage-2 classifier correctly preserves ≥98% of `personal_contact` and `business_contact` (real-people) entries — i.e., it must NOT filter real people.

7. **AC7 — Automated precision ≥90%**: Across the same corpus, the classifier correctly drops ≥90% of automated/mailing-list/transactional entries.

8. **AC8 — Stage 1 latency**: Stage-1 (deterministic with headers) classification must be <1 ms per sender on M-series MacBook hardware.

9. **AC9 — Performance budget**: A synthetic 1000-message scan must complete in <60s with stage 1 only. With stage 2 enabled, it must complete in <120s assuming ≤10% ambiguity rate.

10. **AC10 — Backward-compatible call sites**: Existing `ContactClassifier` consumers (`ContactSuggestionPipeline`, the inline call introduced in 5.12) continue to work without code change. Headers param is optional with default `undefined`.

11. **AC11 — i18n / no UX change**: This story has zero user-visible UX change. No new translation keys.

12. **AC12 — Logging**: Each LLM invocation logs `info` with sender (redacted to first char + domain), classification, confidence, latency. Each cache hit logs `debug`.

## Tasks / Subtasks

- [ ] **Task 1 — Extend Gmail metadata headers** (AC: 1)
  - [ ] 1.1 Edit `GMAIL_SCAN_CONFIG.metadata_headers` in `src/plugins/gmail/services/GmailScanService.types.ts:90` to include the five new headers.
  - [ ] 1.2 Verify `gmailApiClient.ts` passes them all (the existing `metadataHeaders` loop should handle any number).
  - [ ] 1.3 Plumb headers through to the extractor: `GmailContactExtractor.upsertDiscoveredContact` receives the message's full header map, passes it to the classifier.

- [ ] **Task 2 — Stage 1 header rules in ContactClassifier** (AC: 2, 10)
  - [ ] 2.1 Extend `ContactClassifier.classify(input)` signature with optional `headers?: Record<string, string>`.
  - [ ] 2.2 Apply header rules BEFORE existing prefix rules (header signals are stronger).
  - [ ] 2.3 Confidence aggregation: when both header AND prefix signals fire, take the higher of the two.
  - [ ] 2.4 Return `signals` array on the result (for diagnostics + tests): list which rules triggered.

- [ ] **Task 3 — Stage 2 LLM classifier** (AC: 3, 4, 5, 12)
  - [ ] 3.1 Add `classifySenderWithLLM({ email, displayName, headers })` to `TransformersService`. Pattern mirrors `extractEntitiesWithLLM` in the same service.
  - [ ] 3.2 Prompt template: instructs Gemma to return `{"classification": "personal" | "business" | "automated" | "mailing_list", "confidence": <0..1>}` based on email + display name + relevant headers. Keep the prompt under 200 tokens.
  - [ ] 3.3 Robust JSON parsing: handle malformed output by falling back to stage-1 result + warning log.
  - [ ] 3.4 Cache per-scan, keyed on lowercased email. Clear cache when a new scan starts (`startScan` method).
  - [ ] 3.5 Counter for LLM calls per scan; hit cap → no more calls; log warn once.
  - [ ] 3.6 Wire into `ContactClassifier.classify`: when stage-1 confidence ∈ [0.5, 0.75], invoke stage-2 and adopt its result if confidence > stage-1.

- [ ] **Task 4 — Cache + cap surfaces in `GmailScanService`** (AC: 4, 5)
  - [ ] 4.1 Hold the cache + counter on the scan instance. Pass into `GmailContactExtractor` constructor (or via a context object). Reset on each `startScan`.
  - [ ] 4.2 Surface per-scan stats in the final progress event: `llm_calls_made`, `llm_cache_hits`, `noise_filtered_total`.

- [ ] **Task 5 — Labelled fixture corpus** (AC: 6, 7)
  - [ ] 5.1 Create `tests/fixtures/gmail-senders.ts` exporting `senderFixtures: SenderFixture[]` where `SenderFixture = { email, displayName?, headers?, expected: ContactType, shouldFilter: boolean, source: 'real-world' | 'synthetic' | 'edge-case' }`.
  - [ ] 5.2 Cover ≥200 senders across these categories (target counts):
    - 50 personal (gmail.com, hotmail.com, work-domain personal)
    - 30 business (named individuals at corporate domains: stripe, linear, notion, agency partners)
    - 30 newsletters with `List-Unsubscribe`
    - 20 transactional (`receipts@`, `notifications@github`, Stripe payment receipts)
    - 20 marketing (`marketing@`, `team@<saas>`, Mailchimp-driven)
    - 15 no-reply variants (`noreply`, `no-reply`, `donotreply`, `do-not-reply`, `do.not.reply`)
    - 15 bounce/postmaster (`Return-Path: <>`, `mailer-daemon`)
    - 10 ambiguous (`news@stripe.com`, `support@<saas>`, `team@<startup>`)
    - 10 international / unicode names
  - [ ] 5.3 Hand-label `expected` and `shouldFilter` (the truth set). Add a brief `note` field for surprising cases.

- [ ] **Task 6 — Quality + latency tests** (AC: 6, 7, 8, 9)
  - [ ] 6.1 `tests/unit/services/integrations/gmail/ContactClassifier.headers.test.ts`: each header rule fires correctly in isolation.
  - [ ] 6.2 `tests/unit/services/ai/TransformersService.classifySenderWithLLM.test.ts`: mock the LLM call; assert prompt shape, JSON parsing (success + malformed), cache + counter behaviour, latency budget.
  - [ ] 6.3 `tests/unit/services/integrations/gmail/ClassifierCorpus.test.ts`: run the full fixture corpus through the combined classifier (with LLM mocked to return its labelled `expected`). Assert `personal_recall ≥ 0.98`, `automated_precision ≥ 0.90`. Stage-1-only run should hit `personal_recall ≥ 0.98, automated_precision ≥ 0.85`.
  - [ ] 6.4 `tests/integration/gmail/scan-classifier-perf.test.ts`: synthetic 1000-message scan with mocked Gmail API; assert performance budgets.

- [ ] **Task 7 — Real-world dev validation** (AC: all)
  - [ ] 7.1 `npm run dev` against a real Gmail account; collect `noise_filtered` and `llm_calls_made` from final progress; sanity-check 5 sample suggestions are NOT filtered out (real people) and 5 sample dropped senders ARE noise (newsletters / no-reply).

## Dev Notes

### Why headers, not just prefixes

The existing `ContactClassifier` catches prefix patterns (`noreply@`) but misses many automated senders that use innocent prefixes (`hello@`, `team@`, `news@`). Headers are the standard signal: any sender that includes `List-Unsubscribe` is — by definition of RFC 8058 + RFC 2369 — a bulk/list sender. Likewise `Precedence: bulk` and `Auto-Submitted: auto-generated` are the canonical RFC indicators.

### LLM band [0.5, 0.75]

Stage 1 returns confidence ≥0.85 for header-driven verdicts (strong signal) and ≥0.85 for explicit prefix matches. The LLM only fires for the squishy middle: `team@stripe.com` (0.6 — could be transactional, could be personal customer success), `support@<saas>` (0.65 — sometimes a real human, sometimes a queue). This keeps LLM cost low (target ≤10% of unique senders) while catching the cases stage 1 can't decide.

### Personal recall is the hard constraint

Filtering real people is catastrophic — they vanish from the user's CRM forever (or until the user re-runs dedup with full mailbox in story 5.14). The acceptance bar for personal recall is 98% for stage 1+2 combined. If a tuning change drops personal recall below 98%, the change reverts.

### Caching scope

Cache lifetime = scan lifetime. Cross-scan persistence is out of scope for this story (would require a Setting entity or a dedicated table; not worth it for this round). Resetting on each scan is fine because:

1. Stage 1 is fast (<1ms/sender) — re-running is cheap.
2. Stage 2 results may change as the model improves; not pinning is safer.
3. Storage simplicity.

### LLM call ceiling = 100

Empirically, ambiguous senders are <10% of unique senders. With story 5.12's 100-sender cap, expect ≤10 LLM calls per onboarding scan. The 100 cap is for the deep scan (story 5.14) which can hit thousands of unique senders. 100 LLM calls × ~1.5s each = ~150s — hard ceiling on classifier latency for a deep scan.

### Files NOT to touch

- `src/services/ai/AIProviderManager.ts` — only consume the existing TransformersProvider; no provider-routing changes.
- The integrations panel — sender filtering is universal, no panel-specific UI.
- Story 5.12's inline call site (the extractor) — already wired; just receives richer output.

### References

- Plan: `/Users/olivier/.claude/plans/b-5-two-stage-6-pure-lake.md`
- Story 5.12 (sets up inline classifier call): `_bmad-output/implementation-artifacts/5-12-gmail-onboarding-quick-scan-and-cancel-continue.md`
- TransformersProvider: `src/services/ai/TransformersProvider.ts`
- Existing classifier: `src/services/kg/integrations/ContactClassifier.ts`
- Header standards: RFC 2369 (List-Unsubscribe), RFC 3834 (Auto-Submitted), RFC 5321 (Return-Path / null sender)

## Dev Agent Record

### Agent Model Used

(to be filled by dev agent)

### Debug Log References

(to be filled by dev agent)

### Completion Notes List

(to be filled by dev agent)

### File List

(to be filled by dev agent)

### Change Log

(to be filled by dev agent)

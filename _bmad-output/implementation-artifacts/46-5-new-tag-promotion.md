# Story 46.5: New-Tag Promotion from Subject Patterns (Higher Bar)

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want the workflow to occasionally propose a brand-new `Tag` entity when a recurring subject pattern doesn't match any of my existing tags,
so that the system can surface emergent themes I haven't yet labeled — without flooding me with low-quality suggestions.

**Epic context:** Stories 46.2 + 46.3 + 46.4 only suggest links to EXISTING tags. Story 46.5 is the carefully-gated path for proposing entirely new tags. The bar is intentionally higher: ≥5 messages, ≥3 distinct recipient clusters, confidence ≥0.85, plus a name-cleaning step (optionally LLM-assisted) and a 90-day rejection memo. Without these gates the suggestions inbox would flood with generic patterns like "Q3 update" or "Weekly status."

**Audience:** Backend only (renderer card variant lands in 46.6). New payload kind `tag_link_new_tag`. Adds an N-gram extractor module and the optional LLM-assisted name cleaner. Approval path creates both the new `Tag` entity AND the `tagged_with` relations atomically.

**Privacy boundary:** Header-only — N-grams come from subject tokens that already passed the matcher's denylist (Story 46.2 AC5). No body access. The LLM call (when available) sends only the cleaned candidate tag name string, NOT recipient lists or message IDs.

## Acceptance Criteria

1. **AC1 — Recurrence threshold.** A new-tag candidate is considered only when a normalized N-gram (length 2–4 tokens after stopword + denylist filtering) appears in ≥5 distinct envelopes within the last 90 days. The 90-day window uses `envelope.internalDate`. Bound is enforced at extraction time — older envelopes do not contribute.

2. **AC2 — Recipient-cluster diversity threshold.** The ≥5 envelopes must span ≥3 distinct recipient clusters. A "recipient cluster" is the sorted tuple of `[fromEmail, ...toEmails, ...ccEmails]` (the same set used for Story 46.4 clustering). 5 emails between the same exact 3 people = 1 cluster, not 5; that does NOT pass the diversity bar.

3. **AC3 — Confidence floor 0.85.** The default confidence floor for new-tag promotion is 0.85 (epic-level decision: higher than the 0.7 default for existing-tag matches). Confidence is computed from: recurrence count (more = higher), cluster diversity (more = higher), stopword purity (fewer stopwords in the N-gram = higher). Cap at 0.95 — the workflow is never "certain" about a brand-new tag.

4. **AC4 — N-gram extraction details.** Tokens come from the subject AFTER: NFKC normalization, Re:/Fwd:-stripping, denylist suppression, lowercasing, and stopword removal. Stopwords are a fixed embedded set of ~120 common English words (a, an, the, and, or, but, in, on, at, for, …) plus email-specific noise (re, fwd, fyi, draft, update, status, eom). Punctuation is split as token boundary. N-grams of length 2–4 are emitted; the same N-gram appearing twice in one subject counts ONCE for that subject.

5. **AC5 — Collision with existing-tag opt-outs.** Before emitting a candidate, normalize the proposed name (title-case, single spaces). If the normalized name matches an existing `Tag` entity (case-insensitive, NFKC-normalized) AND that tag has `inferFromEmail: false`, drop the candidate silently — the user has already opted that tag out of email inference. (If the existing tag has `inferFromEmail: true`, this is a bug — the matcher should have caught it in Story 46.2; log a warning and skip.)

6. **AC6 — 90-day rejection memo.** A proposed tag name that the user has DISMISSED is suppressed from re-proposal for 90 days. Persistence uses the same `payload_hash` column added in Story 46.4 — hash is `sha256(normalized_proposed_name)`. Lookup: `SELECT 1 FROM ai_suggestion_audit WHERE action='dismissed' AND payload_hash=? AND created_at > datetime('now', '-90 days')`. Different cooldown from Story 46.4's 30-day cluster cooldown — kept in a per-feature settings key (see Task 5).

7. **AC7 — Approve creates Tag + tagged_with atomically.** When the user approves a `tag_link_new_tag` suggestion:
   1. In ONE transaction: create a new `Tag` entity with `properties = { name: <proposedName>, color: <deterministic from name>, inferFromEmail: true }` via `EntityService.createEntity`.
   2. Create `tagged_with` relations for every participant in the suggestion (just like Story 46.4's cluster-approve cascade, but the contactIds come from the new-tag suggestion's payload).
   3. Write a `source='email_metadata_v1'` observation on each created relation.
   4. Mark the suggestion `status='approved'`, write the audit row.
   5. Auto-resolve any pending per-participant `tag_link` suggestions for those `(contactId, newTagId)` pairs created post-hoc by the workflow if any such races occurred (rare but possible if 46.3 and 46.5 ran in parallel — guard explicitly).
   6. Emit ONE `kg:change { entityType: 'entity', operation: 'created' }` (for the Tag) and ONE `{ entityType: 'relation', operation: 'created' }` and ONE `{ entityType: 'aiSuggestion', operation: 'updated' }`.

8. **AC8 — Dismiss writes the rejection memo.** When dismissing a new-tag suggestion, the audit row carries `payload_hash = sha256(normalizedProposedName)` so AC6's suppression lookup works.

9. **AC9 — Optional LLM-assisted name cleaning.** If `AIProviderManager` (existing — see `epic-23-upgrade-local-llm-gemma.md` and Story 29-related work) reports an available provider, the workflow MAY call it with a single prompt: "Clean this proposed tag name for capitalization and remove generic words: '<rawCandidate>'. Respond with the cleaned name only." The LLM is consulted with a hard timeout of 3 seconds; on timeout/error/no provider, fall back to deterministic title-casing + stopword strip. LLM call is fire-and-forget logged; never blocks the workflow result on its outcome. NFR-EM3: the workflow remains fully functional offline.

10. **AC10 — Deterministic fallback name cleaner.** Independent of the LLM path: trim whitespace, NFKC-normalize, title-case each word with locale-aware case folding (so `"münchen-meetup"` → `"München-Meetup"`), strip leading/trailing punctuation. Always invoked even when the LLM succeeded — the deterministic result is used if the LLM output is empty, too short (<2 chars), too long (>50 chars), contains profanity hits (use a tiny embedded blocklist — NOT a full library), or differs by >50% character-edit distance from the input (suspect hallucination).

11. **AC11 — Payload shape.** `payload = { kind: 'tag_link_new_tag', proposedName: string, proposedNameHash: string, proposedColor: string, contactIds: string[] (sorted), llmCleaned: boolean, evidence: Array<{ messageId, subjectExcerpt, sourcePlugin, internalDate, ngram: string }> }`. `proposedColor` is computed at suggestion time using the existing `generateTagColor` helper from `src/services/kg/utils/tagUtils.ts:28` so the inbox card can preview the color BEFORE the Tag entity is created.

12. **AC12 — Promotion runs AFTER cluster post-pass.** Order inside `runBatch`: (a) per-envelope per-participant suggestions (46.3), (b) cluster post-pass (46.4), (c) new-tag promotion (46.5). The promotion pass needs the cluster post-pass's recipient-cluster data to compute AC2's diversity threshold — keep them adjacent in the workflow.

13. **AC13 — No promotion when matcher already had a hit.** If a subject already matched an existing tag (Story 46.2 returned ≥1 `TagHit`), N-grams from that subject are STILL extracted for promotion of OTHER candidates, but the matched tag's name is removed from the candidate N-gram set first. Prevents re-proposing an existing tag.

## Tasks / Subtasks

- [ ] **Task 1 — N-gram extractor module** (AC: 4, 13)
  - [ ] 1.1 Create `src/services/kg/workflows/email-metadata/extractNgrams.ts` (EUPL-1.2). Exports `extractCandidateNgrams(subject: string, options: { minLen: 2, maxLen: 4, stopwords: Set<string>, excludeNames: Set<string> }): string[]`.
  - [ ] 1.2 Tokenization: NFKC → lowercase → split on `/[^\p{L}\p{N}]+/u`. Drop empty tokens.
  - [ ] 1.3 Stopword strip happens AFTER tokenization, BEFORE N-gram windowing.
  - [ ] 1.4 N-grams of length minLen..maxLen, joined with single spaces. Dedup within one subject.
  - [ ] 1.5 Exclude any N-gram whose normalized form matches `excludeNames` (used for AC13).

- [ ] **Task 2 — Stopword set** (AC: 4)
  - [ ] 2.1 Embed the stopword set as `src/services/kg/workflows/email-metadata/stopwords.ts` exporting `EN_STOPWORDS: ReadonlySet<string>` and `EMAIL_NOISE: ReadonlySet<string>`.
  - [ ] 2.2 ~120 common English words + ~30 email-noise tokens. NOT a full NLP library — just enough to suppress obvious noise.
  - [ ] 2.3 Doc-comment: "FR/DE locale stopwords intentionally NOT included — adding them is a separate decision once user-locale-driven matching is in scope."

- [ ] **Task 3 — Recurrence + diversity accumulator** (AC: 1, 2, 13)
  - [ ] 3.1 In `EmailMetadataTagWorkflow.runBatch`, after the per-envelope loop and the cluster post-pass, run an N-gram accumulation pass over the SAME envelope set that was just processed.
  - [ ] 3.2 But: envelopes already-tagged by an existing-tag hit have their hit-tag names added to `excludeNames` for THAT envelope's extraction.
  - [ ] 3.3 Maintain `Map<ngram, { envelopeIds: Set<string>, clusters: Set<string>, evidence: EvidenceRecord[] }>` where cluster = sorted-participants hash.
  - [ ] 3.4 90-day window: envelopes older than `now - 90d` are dropped at the gate. This requires either: (a) querying additional historical envelopes from the connector OR (b) limiting promotion to the CURRENT batch only and relying on persisted state from prior runs. **For Story 46.5, scope to CURRENT BATCH ONLY** — add a `last_seen_ngrams` durable cache in the next iteration if signal is too low.

- [ ] **Task 4 — Confidence scoring** (AC: 3)
  - [ ] 4.1 `computePromotionConfidence({ recurrenceCount, clusterCount, ngram }): number`:
    - Base 0.7. Add `0.03 * min(recurrenceCount - 5, 10)` (up to +0.30 for 15+ recurrences). Add `0.05 * min(clusterCount - 3, 5)` (up to +0.25 for 8+ clusters). Subtract `0.05` per stopword-adjacent token in the n-gram. Cap to `[0, 0.95]`.
  - [ ] 4.2 Only emit candidates with `confidence >= 0.85` (the AC3 floor; the setting in 46.7 can override).

- [ ] **Task 5 — Settings keys** (AC: 6, 3)
  - [ ] 5.1 Add settings keys (read-only in this story; UI lands in 46.7):
    - `email_metadata_workflow.new_tag_min_recurrence` (default 5)
    - `email_metadata_workflow.new_tag_min_clusters` (default 3)
    - `email_metadata_workflow.new_tag_confidence_floor` (default 0.85)
    - `email_metadata_workflow.new_tag_dismiss_cooldown_days` (default 90)
  - [ ] 5.2 Snapshot at the start of each `runBatch` (consistency with Story 46.2 AC6 "no surprise mid-batch behavior").

- [ ] **Task 6 — Deterministic name cleaner + LLM optional path** (AC: 9, 10)
  - [ ] 6.1 Create `src/services/kg/workflows/email-metadata/cleanProposedName.ts`. Exports `cleanProposedNameDeterministic(raw: string): string` and `cleanProposedNameWithLLM(raw: string, providerManager: AIProviderManagerLike, timeoutMs = 3000): Promise<string>`.
  - [ ] 6.2 Deterministic flow: trim → NFKC → split on whitespace → title-case each word with `String.prototype.toLocaleUpperCase('en')` on first char → join with single space → strip leading/trailing punctuation.
  - [ ] 6.3 LLM flow: get provider via existing `AIProviderManager` (verify the actual class/method name — likely `getAvailableProvider()` or similar). Build a one-shot prompt; pipe through provider's text-generation method with `AbortSignal.timeout(3000)`. On any error/null/timeout, return the deterministic result.
  - [ ] 6.4 Validation post-LLM: length 2..50, no profanity hits (embed a 20-token blocklist; NOT a moderation API call), edit distance ≤50% from input. If any check fails, use deterministic.

- [ ] **Task 7 — Approve-new-tag handler + service method** (AC: 7)
  - [ ] 7.1 `EmailMetadataTagWorkflow.approveNewTagSuggestion(suggestionId, userId?): Promise<{ tagId, relationsCreated }>`. Inside a transaction:
    - Load suggestion. If not pending, return zeros (idempotent).
    - Check if a Tag with the proposedName already exists (race with another approval) — if yes, link to existing tag instead of creating a new one. Set returned `tagId` accordingly.
    - Otherwise call `entityService.createEntity({ type: 'Tag', data: { name, color, inferFromEmail: true }, userId })`.
    - For each contactId: call `relationshipService.createRelation({ from: contactId, to: tagId, type: 'tagged_with', properties: {}, userId })` after the active-relation dedup check.
    - Write `source='email_metadata_v1'` observation on each created relation (epic AC).
    - Mark suggestion `status='approved'`, audit row.
    - Resolve any pending per-participant `tag_link` suggestions for the new (contactId, tagId) pairs.
  - [ ] 7.2 Outside the transaction: emit `kg:change` events (AC7 step 6).
  - [ ] 7.3 New IPC channel `kg:suggestion:approve-new-tag` with Zod schema `{ suggestionId: string }`.

- [ ] **Task 8 — Dismiss-new-tag handler** (AC: 8)
  - [ ] 8.1 New IPC channel `kg:suggestion:dismiss-new-tag` with Zod schema `{ suggestionId: string }`.
  - [ ] 8.2 Inside transaction: set `status='dismissed'`, write audit row with `payload_hash = payload.proposedNameHash`.
  - [ ] 8.3 No `kg:change` broadcast.

- [ ] **Task 9 — Unit + integration tests** (AC: all)
  - [ ] 9.1 `tests/unit/services/kg/workflows/email-metadata/extractNgrams.test.ts` — 16 tests covering: tokenization, stopword strip, n-gram window length 2–4, dedup within subject, excludeNames honored, NFKC normalization, accent handling, empty subject, single-token subject (no 2-gram emitted), Unicode subject pass-through, punctuation as boundary, email noise tokens stripped.
  - [ ] 9.2 `tests/unit/services/kg/workflows/email-metadata/cleanProposedName.test.ts` — 14 tests covering: deterministic title-casing, German umlauts, hyphenated multi-word, leading/trailing punctuation, LLM happy path mocked, LLM timeout → deterministic, LLM error → deterministic, LLM blocked by length/profanity/edit-distance → deterministic, no provider available → deterministic, AbortSignal honored, LLM call payload sanity (sends only the name, NOT recipient data).
  - [ ] 9.3 `tests/unit/services/kg/workflows/email-metadata/promotionPass.test.ts` — 18 tests covering: recurrence below threshold → no candidate, cluster diversity below threshold → no candidate, both met → candidate emitted, confidence floor enforced, recent dismissal suppresses (use mocked audit lookup), inferFromEmail=false collision suppresses, matched-tag exclusion (AC13), payload shape correct including proposedColor, sorted contactIds, current-batch-only scope honored, idempotent re-run, settings overrides snapshot, multiple candidates ranked by confidence, low-confidence candidates dropped.
  - [ ] 9.4 `tests/unit/services/kg/workflows/email-metadata/approveNewTag.test.ts` — 10 tests covering: creates new Tag, creates relations, race-with-existing-tag re-uses, idempotent re-approve, audit rows correct, source observations written, dismiss writes rejection memo, kg:change events emitted in correct order.
  - [ ] 9.5 `tests/integration/electron/email-metadata-new-tag-promotion.integration.test.ts` — 4 end-to-end tests against a real SQLite DB.

## Dev Notes

### Why the high bar matters

Email subjects are noisy. "Q3 Status" appears in dozens of subjects across multiple senders. Proposing it as a tag for every recurrence would be inbox spam. The threshold (≥5 recurrences × ≥3 clusters × ≥0.85 confidence) is calibrated to "this looks like a real recurring project or theme, not generic activity." The 90-day rejection memo handles the case where the user said "no, that's not a tag I want."

The confidence math is intentionally conservative: starts at 0.7 base, +0.03 per recurrence above 5 capped at +0.30, +0.05 per cluster above 3 capped at +0.25. Maximum possible: 1.25, capped at 0.95. The floor of 0.85 means the user sees this only when at least one of the two diversity signals is strong.

### Why current-batch-only is acceptable for v1

A more thorough implementation would maintain a durable `last_seen_ngrams` table across batches so recurrence accumulates over a sliding 90-day window. For Story 46.5 we scope to current-batch-only because:

1. Implementation complexity (new table, migration, retention sweep) is significant.
2. Users typically run the workflow on weekly batches or so — recurrence within a single batch IS the signal that matters.
3. Cross-batch accumulation is a clear follow-up if the signal is too low after launch.

Flag this in the PR description.

### LLM call boundaries (privacy)

The LLM gets ONLY the cleaned candidate name as the prompt input. NOT message IDs, NOT recipient lists, NOT subjects. The cleaning function signature enforces this — `cleanProposedNameWithLLM(raw: string, ...)` accepts a single string. If a future contributor tries to pass richer context (e.g., "here are the senders, suggest a tag"), the contract requires changing the function signature, which is a visible diff.

For the deterministic fallback, the privacy boundary is even tighter — no network calls at all.

### Existing patterns to mirror

- **`generateTagColor`:** `src/services/kg/utils/tagUtils.ts:28` — already in the codebase. Reuse verbatim for `proposedColor`.
- **`AIProviderManager`:** verify the actual API. Likely exposed via `IntelligenceServiceFacade` or directly via the AI provider abstraction layer. Use `import type` to avoid pulling runtime deps; pass via the workflow's DI bag.
- **Transaction shape:** Story 46.3 + 46.4 set the pattern — `transactionManager.withTransaction(async (tx) => { ... })` wraps all writes; `kg:change` emits after commit.
- **Existing-Tag creation:** `TagNormalizationService.findOrCreateTag` at `src/services/kg/workflows/TagNormalizationService.ts:113` shows the canonical create-Tag pattern. Story 46.5 uses `EntityService.createEntity` directly because we don't need the cache-and-lookup behavior — we're creating an explicitly new tag and have already verified it doesn't exist.

### Library/version notes

- `crypto.createHash('sha256')` — built-in. Reused from Story 46.4.
- Levenshtein edit-distance for the LLM-output sanity check — small enough to implement inline (~20 lines) instead of adding a dependency.

### Testing strategy

- Heaviest unit-test coverage of the epic so far — the promotion pass has the most branches.
- Mock the LLM provider explicitly in tests. The integration test runs WITHOUT a provider to verify deterministic fallback.
- Profanity blocklist test uses a benign filler word as the trigger to avoid putting real slurs in the repo.

### What this story does NOT do

- ❌ Cross-batch N-gram accumulation (durable cache) — explicitly current-batch-only.
- ❌ Renderer cards for new-tag suggestions — Story 46.6.
- ❌ Settings UI — Story 46.7.
- ❌ Undo + provenance display — Story 46.8.
- ❌ LLM-call telemetry — defer to a generic LLM-observability follow-up.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/workflows/email-metadata/extractNgrams.ts`
- `src/services/kg/workflows/email-metadata/stopwords.ts`
- `src/services/kg/workflows/email-metadata/cleanProposedName.ts`
- `src/services/kg/workflows/email-metadata/promotionPass.ts` (extracted from runBatch)
- `src/services/kg/workflows/email-metadata/profanityBlocklist.ts` (tiny embedded list)
- Tests under `tests/unit/services/kg/workflows/email-metadata/`
- Integration test under `tests/integration/electron/`

Files to UPDATE:

- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — invoke promotion pass after cluster pass; add `approveNewTagSuggestion`, `dismissNewTagSuggestion`.
- `src/electron/handlers/migrated/emailMetadataWorkflowHandlers.ts` — two new IPC channels.
- Three-mirror updates: preload allowlist, channelRegistry, securityConfig.

### Previous Story Intelligence

- The 46.4 `payload_hash` column + `isClusterDismissedRecently` audit query is reused here (different cooldown, same mechanism). The `payloadHash` field is overloaded to mean "any normalized identity for dismissal lookup."
- Story 46.3 evidence map already populated per envelope — augment to also store n-grams, don't run a second pass.
- The pattern of "approve = atomic transaction that creates entities + relations + audit, then broadcast kg:change after commit" is established by 46.3 and 46.4 — copy the shape.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.5"
- Story 46.4: `_bmad-output/implementation-artifacts/46-4-co-occurrence-cluster-anchor.md` (`payload_hash` reuse)
- TagNormalizationService: `src/services/kg/workflows/TagNormalizationService.ts`
- tagUtils (`generateTagColor`, `sanitizeTagList`): `src/services/kg/utils/tagUtils.ts`
- Epic 23 (Gemma LLM upgrade) and Epic 29 (multi-tier provider) — defines `AIProviderManager`; verify naming in `src/services/`.
- MEMORY.md → "Backend mutations must broadcast kg:change to refresh live views"
- MEMORY.md → "AISuggestion.types fields with no SQL column" — N/A here, but a reminder that the payload JSON is the contract surface, not table columns.

## Open Questions for Architect

1. **AIProviderManager exact API.** Verify the method name (`generate`, `complete`, `getProvider`, etc.) before writing the LLM-cleaner flow.
2. **Current-batch-only vs durable accumulation.** Confirm v1 scope choice with PM — the cross-batch accumulator is a 4-hour follow-up if signal is weak.
3. **Profanity blocklist scope.** Embedding even a minimal list creates a maintenance footprint. Alternative: skip blocklist entirely and rely on length + edit-distance only. PM call.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

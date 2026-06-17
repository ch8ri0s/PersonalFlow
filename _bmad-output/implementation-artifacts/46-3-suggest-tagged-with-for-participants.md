# Story 46.3: Suggest `tagged_with` Edges for Email Participants

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want the workflow to suggest linking each email participant (sender + To + CC) to the tag inferred from the subject,
so that I can confirm in one click that, e.g., Alice, Bob, and Carol are all part of "Project Falcon" without writing each `tagged_with` relation manually.

**Epic context:** Story 46.3 is the **first DB-writing story** of Epic 46. It chains:

1. `EmailHeaderEnvelope` stream from Story 46.1
2. → `SubjectTagMatcher` from Story 46.2
3. → participant resolution against existing `Contact` entities
4. → deduplication against already-active `tagged_with` relations
5. → upsert into `ai_suggestions` (suggestion_type='relationship', payload.kind='tag_link')
6. → `kg:change` broadcast for live UI refresh

This story does NOT add the renderer Inbox filter — that's Story 46.6. It does NOT add cluster suggestions — that's Story 46.4. It does NOT promote brand-new tags from N-grams — that's Story 46.5.

**Audience:** Backend only. The workflow's `runBatch` stub from Story 46.2 is fleshed out, the AI suggestion CRUD repo is the write surface, and an IPC channel `kg:workflow:email-metadata-tag:run` is added so the activity-centre / cron / manual trigger can kick a batch.

**Privacy boundary:** Participants are matched against EXISTING `Contact` entities ONLY. The workflow MUST NOT create new contacts. If an email address has no matching Contact, the participant is silently skipped — contact creation is Epic 5's job, not this epic's.

## Acceptance Criteria

1. **AC1 — End-to-end batch runner.** `EmailMetadataTagWorkflow.runBatch(envelopes: AsyncIterable<EmailHeaderEnvelope>, options?: { maxSuggestionsPerBatch?: number }): Promise<RunStats>` consumes the stream, runs the matcher per envelope, resolves participants, dedups, persists, and returns `{ envelopesProcessed, hitsProduced, suggestionsCreated, suggestionsUpdated, suggestionsSkippedDuplicate, suggestionsSkippedUnknownContact, batchCapped: boolean }`.

2. **AC2 — Participant resolution against active Contacts only.** For each envelope, the workflow collects the union of `[fromEmail, ...toEmails, ...ccEmails]` (already lowercased per Story 46.1 AC4), dedupes, and resolves each to a Contact entity via a single batched query (`SELECT id FROM entities WHERE type='Contact' AND is_current=1 AND json_extract(properties,'$.emails') LIKE ?` with one parameterized lookup per email, OR — preferred — a single query using `json_each` over the user's contact emails; see Dev Notes). Unmatched emails are counted in `suggestionsSkippedUnknownContact` (one increment per envelope-participant pair, not per email — see Dev Notes for shape).

3. **AC3 — Skip already-tagged contacts.** Before generating a candidate `(contactId, tagId)` pair, the workflow checks whether an ACTIVE `tagged_with` relation already exists between them (`relations WHERE from_entity_id=? AND to_entity_id=? AND relation_type='tagged_with' AND is_current=1`). If yes, drop the candidate and increment `suggestionsSkippedDuplicate`. The check is batched per envelope: query all `(contactId, tagId)` pairs in one SQL call using an `IN` clause over the deduplicated candidate set.

4. **AC4 — Upsert into `ai_suggestions` (existing pending dedup).** Before INSERT, check whether a `pending` `ai_suggestion` row already exists for the same `(contactId, tagId)` pair: `SELECT id, payload, confidence FROM ai_suggestions WHERE suggestion_type='relationship' AND status='pending' AND source_context='email_metadata_v1' AND json_extract(payload,'$.kind')='tag_link' AND json_extract(payload,'$.contactId')=? AND json_extract(payload,'$.tagId')=?`. If found, UPDATE: append the new evidence record to `payload.evidence[]`, set `confidence = MAX(existing, new)` (per Epic AC), bump `updated_at`. If not found, INSERT new row with `status='pending'`. Increment `suggestionsUpdated` or `suggestionsCreated` accordingly.

5. **AC5 — Payload shape.** Each `tag_link` suggestion payload is `{ kind: 'tag_link', contactId: string, tagId: string, evidence: Array<{ messageId: string, subjectExcerpt: string, sourcePlugin: 'gmail' | 'outlook', internalDate: string, matchKind: TagHit['matchKind'] }> }`. `subjectExcerpt` is the original raw subject truncated to 80 chars with `…` ellipsis (no NFKC normalization in the persisted form — the original surface is what the user sees in inbox cards).

6. **AC6 — Source context fixed.** Every row INSERTed by this workflow has `source_context='email_metadata_v1'`. The `v1` suffix lets us version the workflow without colliding with future iterations (e.g., a body-scanning successor would be `email_metadata_v2`).

7. **AC7 — Batch cap with overflow queueing.** When `suggestionsCreated + suggestionsUpdated >= options.maxSuggestionsPerBatch` (default 50), the workflow stops consuming envelopes for THIS run, sets `batchCapped: true` in the result, and returns. The unconsumed portion of the iterable is NOT explicitly preserved — the next `runBatch` call gets a fresh envelope iterable from Story 46.1's `Plugin.emitHeaders()`. To avoid re-processing already-handled envelopes, the workflow persists a `last_processed_internal_date` setting after each successful (non-capped) batch; the next run's envelope query uses it as `sinceInternalDate`. (This means a capped batch may re-process some envelopes on the next run, which is fine because the existing-suggestion dedup AC4 makes it idempotent.)

8. **AC8 — All writes wrapped in a single transaction per envelope batch.** The workflow opens ONE SQLite transaction per `runBatch` call. All inserts, updates, and the `last_processed_internal_date` setting write happen inside it. Partial failure rolls back the entire batch (the next run retries — see AC7). Use the project's existing `TransactionManager` (`src/services/kg/TransactionManager.ts`).

9. **AC9 — `kg:change` broadcast after commit.** After successful commit, emit ONE `kg:change` event via `getMainWindow()?.webContents.send` with payload `{ entityType: 'aiSuggestion', operation: 'created' }` so the renderer's `UnifiedDataFacade` invalidates its cache and live Suggestions Inbox refreshes. Use the `broadcastKgChange()` helper if it exists, NOT the raw `webContents.send` (per MEMORY.md "Backend mutations must broadcast kg:change to refresh live views" and "kg:change payload field typos are silently discarded").

10. **AC10 — New IPC channel `kg:workflow:email-metadata-tag:run`.** Adds one handler to the migrated handlers registry (factory pattern). Schema: `{ maxSuggestionsPerBatch?: number, sinceInternalDate?: string }` validated with Zod. Behavior: discovers `emitHeaders`-capable plugins via `PluginRegistry.getAll().filter(isEmailHeaderEmitter)`, concatenates their iterables (`async function* concat(...iters) { for (const it of iters) yield* it; }`), and invokes `workflow.runBatch(concatStream, options)`. Returns the `RunStats` payload. Rate-limit: 1 invocation per 30 seconds (precludes accidental DoS from a renderer button-mash).

11. **AC11 — Idempotency under re-run.** Running the same batch twice in succession against the same envelopes produces the same set of pending suggestions — no duplicate inserts, no duplicate evidence entries within a single payload's `evidence[]`. Implementation: when appending evidence in the AC4 update path, dedupe by `messageId` — if the messageId is already present, skip the append and do NOT bump `updated_at` (avoids touching DB for true no-ops).

12. **AC12 — Performance: 1000 envelopes × 200 tags ≤ 30 s wall time p95.** On the dev-machine baseline (M-series Mac, project's existing perf-test harness). Hot paths:
    - Matcher runs at AC11 budget from Story 46.2.
    - Contact resolution is ONE batched SQL per envelope, not N.
    - Existing-relation check is ONE batched SQL per envelope.
    - Existing-suggestion check is ONE batched SQL per envelope.
      Add a `perf` test under `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.perf.test.ts` that synthesizes the workload and asserts the bound. Mark `test.skipIf(process.env.CI)` if CI machines are too noisy.

13. **AC13 — Audit trail on creation.** Every INSERT into `ai_suggestions` carries a `created` audit row via the existing `AISuggestionAuditRepository.createAuditEntry(id, 'created')` (already invoked by `AISuggestionCRUDRepository.create()` — no extra code needed if we use the existing CRUD method). Evidence appends in the UPDATE path do NOT create new audit rows (audit covers status transitions, not payload mutations).

## Tasks / Subtasks

- [ ] **Task 1 — Flesh out `EmailMetadataTagWorkflow.runBatch`** (AC: 1, 2, 3, 4, 5, 6, 7, 8, 11, 13)
  - [ ] 1.1 Replace the `// TODO Story 46.3` stub from Story 46.2 with the full pipeline.
  - [ ] 1.2 New private methods: `resolveParticipants(envelope): Promise<Array<{ email; contactId }>>`, `dropAlreadyTagged(candidates): Promise<Candidate[]>`, `upsertSuggestion(candidate, evidence): Promise<'created' | 'updated' | 'noop'>`, `recordLastProcessedDate(latestInternalDate): Promise<void>`.
  - [ ] 1.3 The whole `runBatch` body wrapped in `transactionManager.withTransaction(async () => { ... })`. Read MEMORY.md → "Backend mutations must broadcast kg:change" before deciding where the broadcast goes — broadcast MUST be AFTER commit, not inside the transaction (the renderer might fetch and see uncommitted state if we broadcast pre-commit).
  - [ ] 1.4 Increment `suggestionsSkippedUnknownContact` counter shape: count distinct `(envelopeId, email)` pairs to keep the metric meaningful — a single envelope with 5 unknown CC's increments by 5.

- [ ] **Task 2 — Batched participant resolution** (AC: 2)
  - [ ] 2.1 New helper `resolveEmailsToContactIds(emails: string[]): Promise<Map<string, string>>` that returns a Map keyed by lowercased email → contactId. Implementation chooses between two strategies (see Dev Notes; prefer the `json_each` approach):
    - **Preferred:** single SQL using `json_each(properties->'$.emails')` joined against a temp `emails(value)` table built from the input. Returns matched pairs in one query.
    - **Fallback:** parameterized `IN (?, ?, …)` against a flattened `email` column if Story 19/45 has added one — check `src/database/migrations/` for a `contact_emails` table or `email` column on contacts.
  - [ ] 2.2 If neither shape works for the current schema, document a TODO at the top of `EmailMetadataTagWorkflow.ts` AND add a per-email loop for correctness — flag in PR description.

- [ ] **Task 3 — Existing-relation dedup batched query** (AC: 3)
  - [ ] 3.1 `findActiveTaggedWithPairs(pairs: Array<[string, string]>): Promise<Set<string>>` where the set element is a `${contactId}|${tagId}` key. One SQL using `(from_entity_id, to_entity_id) IN (VALUES ...)` over the candidate pair set.
  - [ ] 3.2 Note that SQLite supports the `VALUES` list syntax in subqueries — this is the cleanest pattern.

- [ ] **Task 4 — Existing-suggestion upsert** (AC: 4, 5, 11)
  - [ ] 4.1 Add `findPendingTagLinkSuggestion(contactId, tagId): Promise<AISuggestion | null>` to `AISuggestionQueryRepository` (existing file `src/repositories/aiSuggestion/AISuggestionQueryRepository.ts`). Make it a NARROW addition — do NOT generalize to "find by any payload kind"; the next epic can add the generalized form when it's needed.
  - [ ] 4.2 Use `AISuggestionCRUDRepository.create()` for new rows (already wraps the audit row creation per AC13).
  - [ ] 4.3 For UPDATEs: use the existing `AISuggestionCRUDRepository.update()` if it accepts a partial `payload` — otherwise add a narrow `appendEvidence(id, evidenceItem, newConfidence)` method to the CRUD repo. Keep its scope tight: it ONLY adjusts `payload.evidence[]`, `confidence`, and `updated_at`. No status changes. No audit row.

- [ ] **Task 5 — `last_processed_internal_date` setting** (AC: 7)
  - [ ] 5.1 Setting key: `email_metadata_workflow.last_processed_internal_date`. Stored via existing `SettingsService.set(key, value)`.
  - [ ] 5.2 Read on `runBatch` invocation if `options.sinceInternalDate` is not provided. Write at the END of a successful (non-capped) batch with the MAX `internalDate` seen.
  - [ ] 5.3 If a batch is capped (AC7), do NOT advance the setting — next run reprocesses, and dedup handles correctness.

- [ ] **Task 6 — IPC handler** (AC: 10)
  - [ ] 6.1 Create `src/electron/handlers/migrated/emailMetadataWorkflowHandlers.ts` (snake_case-pattern services, factory pattern handlers — see `src/electron/handlers/migrated/contactWorkflowHandlers.ts` for the precedent shape).
  - [ ] 6.2 One handler: `kg:workflow:email-metadata-tag:run`. Zod schema in `src/electron/validation/workflowSchemas.ts` (or add a new file if the existing schema files are unrelated).
  - [ ] 6.3 Inside the handler: get `PluginRegistry` from services, filter by `isEmailHeaderEmitter`, concat the iterables, invoke `workflow.runBatch(stream, options)`. Return the stats object.
  - [ ] 6.4 Rate limit: `rateLimit: { maxCallsPerMinute: 2 }` (this is the project's existing rate-limit shape — verify with `ipcHandlerFactory.ts`). 2/min = 1/30s effectively.
  - [ ] 6.5 Register the handler in `src/electron/handlers/registerHandlers.ts` (or the equivalent registration entry point — verify).
  - [ ] 6.6 Add the new channel to the preload allowlist + channelRegistry mirror + securityConfig whitelist (MEMORY.md → "New IPC channel prefix requires three synchronized updates" — `kg:workflow:*` prefix already exists, so likely only the exact-channel allowlist needs an update; verify all three).

- [ ] **Task 7 — `kg:change` broadcast** (AC: 9)
  - [ ] 7.1 Use the existing `broadcastKgChange()` helper if present (search `src/electron/` — MEMORY.md flagged its existence). Otherwise the broadcast goes through `getMainWindow()?.webContents.send('kg:change', { entityType: 'aiSuggestion', operation: 'created' })` with lowercase `entityType`.
  - [ ] 7.2 Broadcast happens ONCE per `runBatch` call after commit, regardless of how many suggestions were created/updated.

- [ ] **Task 8 — Unit + integration tests** (AC: all)
  - [ ] 8.1 `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.runBatch.test.ts` — 20 tests with mocked repositories: empty stream, single envelope no match, single match new suggestion, single match existing suggestion (evidence appended), already-tagged contact dropped, unknown contact skipped + counted, batch cap honored, idempotency under re-run (same evidence not re-appended), transaction rolls back on mid-batch failure (one create succeeds then a fake DB error — assert no rows remain), `kg:change` broadcast called once per run, `last_processed_internal_date` advanced on success, NOT advanced on cap, runStats correct in every scenario.
  - [ ] 8.2 `tests/integration/electron/email-metadata-tag-workflow.integration.test.ts` — 6 tests against a real SQLite test DB (Vitest `node` profile, NOT Electron — see MEMORY.md "e2e Electron tests switch native modules"): seeds 3 contacts + 2 tags + a 5-envelope stream, runs `runBatch`, asserts rows in `ai_suggestions`, asserts `ai_suggestion_audit` has the matching `created` rows, asserts no `tagged_with` writes (Epic 46 never writes the relation — only suggests it). Re-run the same batch and assert idempotency at the DB level.
  - [ ] 8.3 `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.perf.test.ts` — synthetic 1000-envelope × 200-tag run with `performance.now()` timing; `test.skipIf(process.env.CI)` to avoid CI flake.
  - [ ] 8.4 IPC contract test: extend the existing contract-check (per MEMORY.md "IPC contract test must scan plugin handler directories") so the new channel is recognized as registered.

## Dev Notes

### Why this story is the load-bearing one

Story 46.3 turns Epic 46 from "type contract + matcher" into "running pipeline that produces user-visible Inbox entries." Everything from Story 46.6 (Inbox UI) and Story 46.8 (Undo + audit) depends on the data this story persists. Get the payload shape, source_context value, and dedup semantics right and the rest of the epic is decoration.

### Participant resolution — the schema choice

The CLAUDE.md note "Hydrated contacts use plural property arrays" (MEMORY.md feedback memory) confirms that contact emails live in `properties.emails: string[]` on the entity row. The two query strategies:

**Strategy A — `json_each` (preferred):**

```sql
WITH input(email) AS (VALUES (?), (?), (?))
SELECT input.email, e.id AS contact_id
FROM input
JOIN entities e ON e.type='Contact' AND e.is_current=1
JOIN json_each(e.properties, '$.emails') je ON LOWER(je.value)=input.email
```

One round-trip, indexed if `entities.type` has an index (it does — see existing migrations).

**Strategy B — flattened email table:**
If a `contact_emails(contact_id, email)` table exists (check `src/database/migrations/` — there may be one for Story 19/45 or for FTS), use it: `SELECT email, contact_id FROM contact_emails WHERE email IN (?,?,?)`. Faster, simpler, indexable.

Verify which the schema actually supports before committing to a strategy. The `EntityRepository` and `EntityServiceFacade` codebase may already have a `findContactsByEmails(emails: string[])` helper — search first.

### Existing-suggestion lookup — payload-indexed JSON

SQLite's `json_extract` on a `payload` BLOB is correct but unindexed. For pending-suggestion dedup performance, the lookup is bounded by the number of pending email-metadata suggestions (likely << 1000 at steady state). A full scan with `json_extract` filtering is acceptable here. If steady-state pending count grows (say >10k), consider an expression index: `CREATE INDEX ix_ai_suggestions_tag_link ON ai_suggestions(json_extract(payload,'$.contactId'), json_extract(payload,'$.tagId')) WHERE source_context='email_metadata_v1' AND status='pending';` — but defer this to a follow-up migration once we have production-shaped data. NOT in scope for Story 46.3.

### Transaction boundary discipline

MEMORY.md "Backend mutations must broadcast kg:change" and "kg:change broadcast pre-commit" issues argue for broadcast AFTER commit. The cleanest shape:

```ts
const stats = await transactionManager.withTransaction(async (tx) => {
  // all reads + writes through tx
  return innerRunBatch(tx, ...);
});
if (stats.suggestionsCreated + stats.suggestionsUpdated > 0) {
  broadcastKgChange({ entityType: 'aiSuggestion', operation: 'created' });
}
return stats;
```

Skip the broadcast entirely when no rows changed — saves an unnecessary cache invalidation.

### `kg:change` payload — exact field names (critical)

Per MEMORY.md "kg:change payload field typos are silently discarded", the renderer's `UnifiedDataFacade` invalidates based on EXACT field names. Use `{ entityType: 'aiSuggestion', operation: 'created' }` — both keys, both with the exact casings shown. NOT `{ type: 'aiSuggestion' }`, NOT `{ entityType: 'AISuggestion' }`, NOT `{ entityType: 'aiSuggestion', action: 'created' }`. If a `broadcastKgChange` helper exists, use it — it enforces the contract.

### Performance budget math

1000 envelopes × ~5 participants per envelope = 5000 candidate `(contactId, tagId)` pairs at most. Three batched lookups per envelope (resolve, dedup-active-relation, dedup-pending-suggestion) = 3000 SQL calls. SQLite handles this in well under 30 seconds on M-series Macs with the project's WAL config. The matcher cost (Story 46.2 budget: 5 ms per envelope) = 5 s total. Plenty of headroom for the AC12 bound.

### Why `confidence = MAX(existing, new)` and not average

Epic-level decision in `epic-46-email-metadata-tag-linking.md` Story 46.3 AC. Reasoning: averaging punishes a tag that shows up once with high confidence then a few times with lower confidence (noisier subjects). MAX surfaces the strongest evidence — that's what the user actually needs to triage. The confidence field is for ranking the Inbox; the `evidence[]` array tells the full story.

### Existing patterns to mirror

- **CRUD repo pattern:** `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` — already wraps audit row creation in `create()`. The `buildInsertPayload()` helper at L59 is exactly the shape the new `appendEvidence()` method should follow (single source of truth for SQL).
- **Query repo extension pattern:** Add `findPendingTagLinkSuggestion` to `AISuggestionQueryRepository`, NOT a new repo. Sub-repo splits already exist (`Audit`, `CRUD`, `Query`) — see `src/repositories/aiSuggestion/` directory.
- **Handler factory:** `src/electron/handlers/migrated/contactWorkflowHandlers.ts` is the closest precedent for "trigger a long-running workflow via IPC."
- **Transaction manager:** `src/services/kg/TransactionManager.ts` — `withTransaction(async (tx) => ...)` is the canonical shape.

### Library/version notes

- No new dependencies.
- `json_each` is a SQLite built-in, available since 3.9 — well past project minimum.

### Testing strategy

- Mocked-repository unit tests are the bulk. They verify the orchestration logic without DB cost.
- One integration test against a real SQLite DB to catch the JSON-extract dedup query actually working end-to-end (this is the easiest place to ship a regression).
- Performance test gated on local dev (`skipIf(CI)`) per project precedent.

### What this story does NOT do

- ❌ No cluster suggestions — Story 46.4.
- ❌ No new-tag promotion — Story 46.5.
- ❌ No renderer changes — Story 46.6.
- ❌ No settings UI — Story 46.7.
- ❌ No undo — Story 46.8.
- ❌ No writes to `relations` table — only `ai_suggestions` and one settings row.

### Project Structure Notes

Files to CREATE:

- `src/electron/handlers/migrated/emailMetadataWorkflowHandlers.ts`
- `src/electron/validation/workflowSchemas.ts` (if no existing file fits) OR extend an existing schemas file
- `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.runBatch.test.ts`
- `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.perf.test.ts`
- `tests/integration/electron/email-metadata-tag-workflow.integration.test.ts`

Files to UPDATE:

- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — flesh out `runBatch`.
- `src/repositories/aiSuggestion/AISuggestionQueryRepository.ts` — add `findPendingTagLinkSuggestion`.
- `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` — add narrow `appendEvidence` method.
- `src/electron/handlers/registerHandlers.ts` — register the new handler.
- Preload allowlist + `channelRegistry` mirror + `securityConfig` (the three-mirror rule).
- IPC contract-check test config — extend the channel directory scan.

### Previous Story Intelligence (Stories 46.1 + 46.2)

- `EmailHeaderEnvelope` is the input type — already lowercased emails (46.1 AC4), empty arrays not nulls (46.1 AC6), BCC not present (46.1 AC7). Trust the contract.
- `SubjectTagMatcher.match(envelope)` returns `TagHit[]` sorted (46.2 AC12). Use the result directly; don't re-sort.
- `runBatch` was a stub returning `{ envelopesProcessed: 0, hitsProduced: 0 }` — extend its return shape, do not break existing tests' calling contract.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.3"
- AI suggestion types: `src/repositories/aiSuggestion/AISuggestion.types.ts`
- AI suggestion CRUD: `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts`
- Transaction manager: `src/services/kg/TransactionManager.ts`
- Settings service: `src/services/kg/SettingsService.ts`
- MEMORY.md → "Backend mutations must broadcast kg:change to refresh live views"
- MEMORY.md → "kg:change payload field typos are silently discarded"
- MEMORY.md → "IPC contract test must scan plugin handler directories"
- MEMORY.md → "New IPC channel prefix requires three synchronized updates"
- MEMORY.md → "Hydrated contacts use plural property arrays" (justifies `properties.emails[]` lookup)
- MEMORY.md → "ServiceResult.data optional after success check" (guard pattern for repo calls)

## Open Questions for Architect

1. **Participant resolution strategy** — verify whether a flattened `contact_emails` table exists in current migrations. If yes, use it. If no, decide between `json_each` query and adding a flattened table (latter is invasive — probably not in scope for Story 46.3).
2. **`appendEvidence` location** — should the narrow `appendEvidence` method live on `AISuggestionCRUDRepository` or on `AISuggestionQueryRepository`? CRUD seems right (it's a write) but the "query repo for read, CRUD for write" split has gray edges. Confirm with repo owner.
3. **Rate limit shape on the new IPC handler** — verify the exact `rateLimit` option name in `ipcHandlerFactory.ts`. Story assumes `{ maxCallsPerMinute: 2 }` — check the actual API.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

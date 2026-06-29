# Story 46.4: Co-Occurrence Anchor — Group Suggestions via Shared Tags

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want the workflow to recognize when a group of contacts repeatedly appears together on emails tagged with the same anchor,
so that I see one consolidated "this cluster shares tag X" suggestion instead of N individual edges I have to approve one-by-one.

**Epic context:** Story 46.4 is **additive** to Story 46.3 — per-participant suggestions (`payload.kind='tag_link'`) keep flowing as before. This story adds a post-pass that, when ≥3 contacts share ≥3 emails on the same tag, ALSO emits a single `tag_link_cluster` suggestion that lets the user approve the whole group in one click. Dismissing the cluster does NOT auto-dismiss the per-participant rows (epic-level decision: preserve user agency).

**Audience:** Backend only. Builds on the in-memory evidence-accumulation map that already exists by the end of Story 46.3 (see Dev Notes for the exact shape). One new payload kind, one new suppression record type, no new IPC channels (the same `kg:workflow:email-metadata-tag:run` handler from 46.3 triggers everything).

**Privacy boundary:** Same as 46.3 — headers only. The cluster includes contact IDs and message IDs; no email body, no snippet, no BCC participants.

## Acceptance Criteria

1. **AC1 — Threshold gate.** A cluster suggestion is emitted ONLY when the in-memory evidence map contains ≥3 distinct `contactId`s for the same `tagId` AND ≥3 distinct `messageId`s spanning that group. Below either threshold, no cluster row is created; per-participant 46.3 suggestions continue as normal. Thresholds are configurable via settings (`email_metadata_workflow.cluster_min_contacts`, `email_metadata_workflow.cluster_min_messages`, defaults 3 and 3) but the workflow snapshots them at the start of each `runBatch`.

2. **AC2 — Stable cluster key.** The cluster identity is keyed by `(tagId, sortedContactIdsHash)`. `sortedContactIdsHash` is the SHA-256 of the JSON-encoded array of contact IDs sorted lexicographically. Stable across runs — same group + same tag = same key. Same group adding a NEW contact across batches produces a DIFFERENT key (which intentionally creates a new suggestion when the group composition genuinely changes — see AC5 for the "membership grows" update path).

3. **AC3 — Additive emission.** When a cluster suggestion is created, the per-participant `tag_link` rows from Story 46.3 are NOT deleted, NOT marked, and NOT mutated. The cluster row is purely additive. The inbox (Story 46.6) groups them visually by `(tagId, set of contactIds)` but the underlying rows are independent.

4. **AC4 — Cluster payload shape.** `payload = { kind: 'tag_link_cluster', tagId: string, contactIds: string[] (sorted), clusterKeyHash: string (the SHA-256), evidence: Array<{ messageId, subjectExcerpt, sourcePlugin, internalDate, matchKind }> }`. Same evidence shape as Story 46.3 except the cluster carries the evidence from ALL contributing messages, deduplicated by `messageId`. Confidence: `max` of the constituent per-participant hit confidences (consistent with 46.3 AC4 MAX rule).

5. **AC5 — Update on membership growth across batches.** When a subsequent `runBatch` extends a previously-seen cluster (same `tagId` + same exact `contactIds[]`), the existing pending cluster suggestion is updated: append new evidence (deduped by `messageId`), recompute `confidence = max(existing, new)`, bump `updated_at`. When the contactIds set CHANGES (any add or remove), the existing pending cluster row is left as-is and a NEW cluster suggestion is created for the new key. Rationale: changing membership is a different relational claim and deserves a fresh review.

6. **AC6 — Approve-cluster cascade.** When the user approves a cluster suggestion (this story implements the backend; UI lands in 46.6), the approval handler:
   1. Creates `tagged_with` relations for every (contactId, tagId) pair in one transaction.
   2. Sets the cluster suggestion `status='approved'`, writes its `'approved'` audit row.
   3. Auto-marks every pending per-participant `tag_link` row covered by the cluster as `status='approved'` (writes their `'approved'` audit rows too) — but DOES NOT create their `tagged_with` relations (already created in step 1; the dedup query in Story 46.3 AC3 would have prevented re-creation, but we want to keep the writes deterministic).
   4. Emits ONE `kg:change` event with `{ entityType: 'relation', operation: 'created' }` for the relations and ONE `{ entityType: 'aiSuggestion', operation: 'updated' }` for the suggestion state changes (two events, not N+1).

7. **AC7 — Dismiss-cluster does NOT cascade.** When the user dismisses a cluster suggestion: `status='dismissed'`, write `'dismissed'` audit row, record the cluster key in the dismissed-clusters memo (AC8). DO NOT touch the per-participant suggestions. The user may still want to approve some of them individually.

8. **AC8 — Dismissed-cluster suppression memo with 30-day cooldown.** A cluster key (the SHA-256 hash, NOT the contactIds list) that has been dismissed is suppressed from re-emission for 30 days. Persisted as audit rows in the existing `ai_suggestion_audit` table — leverage the existing schema by adding a `payload_hash` column to that table via migration. Lookup pattern: `SELECT 1 FROM ai_suggestion_audit WHERE action='dismissed' AND payload_hash=? AND created_at > datetime('now', '-30 days')`.

9. **AC9 — Min-cluster-size = 2 is NEVER emitted.** A cluster of exactly 2 contacts is too noisy — per-participant suggestions are sufficient signal. The threshold gate (AC1) enforces this strictly; the cluster scan must short-circuit before hashing or building the payload. Unit test pins this behavior.

10. **AC10 — Idempotency under re-run.** Running the same batch twice produces no duplicate cluster suggestions. Implementation: the cluster post-pass runs INSIDE the same transaction as per-participant upserts in Story 46.3's `runBatch`, so dedupe-by-`clusterKeyHash` lookup is consistent within the run. Re-running across `runBatch` calls relies on AC5 ("same key → update existing"; "different key → new row, dedup-via-AC4-existing-pending check" — same as 46.3 AC4).

11. **AC11 — Performance budget unchanged.** The cluster post-pass adds O(N_tags × N_contacts_per_tag) work to a batch that already ran the matcher. For 200 tags × ≤50 contacts-per-tag avg = 10k cluster-building operations, well under 1 second. The Story 46.3 AC12 perf bound (30 s for 1000 envelopes × 200 tags) is preserved.

12. **AC12 — Approve-cluster handler shape.** New IPC handler `kg:suggestion:approve-cluster` accepts `{ suggestionId: string }`. Returns `{ relationsCreated: number, perParticipantSuggestionsResolved: number }`. Idempotent — re-approving an already-`approved` cluster is a no-op returning zero counters. Rate-limited per the project's existing approval-handler rate limit (verify with `ipcHandlerFactory`).

## Tasks / Subtasks

- [ ] **Task 1 — Migration: `payload_hash` column on `ai_suggestion_audit`** (AC: 8)
  - [ ] 1.1 Create `src/database/migrations/<timestamp>-add-payload-hash-to-ai-suggestion-audit.ts` adding `payload_hash TEXT NULL` column. Index it: `CREATE INDEX ix_ai_suggestion_audit_payload_hash ON ai_suggestion_audit(payload_hash, action, created_at) WHERE payload_hash IS NOT NULL;`.
  - [ ] 1.2 Backfill NULL — no historical rows have a hash (none of the existing audit actions need one). Safe additive migration.
  - [ ] 1.3 Update `AISuggestionAuditRepository` to accept an optional `payloadHash` field in audit-entry creation (extend the existing method signature with a defaulted optional param).
  - [ ] 1.4 Sonar/typecheck pass before moving on.

- [ ] **Task 2 — Evidence accumulator data structure inside `runBatch`** (AC: 1, 2, 4)
  - [ ] 2.1 In `EmailMetadataTagWorkflow.runBatch`, augment the existing per-envelope processing with an in-memory map: `Map<tagId, Map<contactId, EvidenceRecord[]>>`. Populated as a side effect of the same loop that produces per-participant suggestions in Story 46.3 — no second pass over envelopes.
  - [ ] 2.2 After the envelope loop completes (inside the same transaction), run the cluster post-pass:
    ```ts
    for (const [tagId, contactMap] of evidence.entries()) {
      const contactIds = [...contactMap.keys()].sort();
      if (contactIds.length < minContacts) continue;
      const allMessageIds = new Set<string>();
      for (const evs of contactMap.values())
        for (const e of evs) allMessageIds.add(e.messageId);
      if (allMessageIds.size < minMessages) continue;
      const hash = sha256(JSON.stringify(contactIds));
      // AC8 suppression check
      if (await audit.isClusterDismissedRecently(hash)) continue;
      await this.upsertClusterSuggestion(tagId, contactIds, hash, allEvidence);
    }
    ```
  - [ ] 2.3 `upsertClusterSuggestion` mirrors the upsert shape from Story 46.3 but keyed on `payload.clusterKeyHash` rather than `(contactId, tagId)`.

- [ ] **Task 3 — SHA-256 helper** (AC: 2)
  - [ ] 3.1 Use Node's built-in `crypto.createHash('sha256')` — no new dependency. Wrap in a tiny `src/services/kg/workflows/email-metadata/clusterHash.ts` so it has one canonical implementation: `export function clusterKeyHash(contactIds: string[]): string { return crypto.createHash('sha256').update(JSON.stringify([...contactIds].sort())).digest('hex'); }`.
  - [ ] 3.2 Note: the input MUST be sorted before hashing for stability. The function sorts defensively even if the caller already sorted — premature optimization to skip; the hash cost dominates.

- [ ] **Task 4 — Dismissed-cluster suppression lookup** (AC: 8)
  - [ ] 4.1 Add `AISuggestionAuditRepository.isClusterDismissedRecently(payloadHash: string, withinDays = 30): Promise<boolean>`.
  - [ ] 4.2 Single `EXISTS` SQL with the new index.

- [ ] **Task 5 — Approve-cluster handler + service method** (AC: 6, 12)
  - [ ] 5.1 New service method `EmailMetadataTagWorkflow.approveClusterSuggestion(suggestionId: string, userId?: string): Promise<{ relationsCreated, perParticipantSuggestionsResolved }>`.
  - [ ] 5.2 Inside a transaction:
    - Load the cluster suggestion. Verify `status==='pending'` (idempotency: return zeros if already approved).
    - For each (contactId, tagId) pair: check active `tagged_with` (Story 46.3 AC3 pattern); if absent, create the relation with `source='email_metadata_v1'` observation (per Epic 46 AC for provenance — see Story 46.8 for the observation details, but write the source observation NOW so 46.8 isn't a backfill story).
    - Update cluster `status='approved'`, audit row.
    - Find every pending per-participant `tag_link` whose `(contactId, tagId)` is covered by the cluster. UPDATE `status='approved'`, write audit rows. Return the count.
  - [ ] 5.3 Outside the transaction: emit the two `kg:change` events (AC6).
  - [ ] 5.4 New IPC handler `kg:suggestion:approve-cluster` registered alongside the Story 46.3 channel. Zod schema validates `{ suggestionId: string (UUID) }`.

- [ ] **Task 6 — Dismiss-cluster handler** (AC: 7, 8)
  - [ ] 6.1 New IPC handler `kg:suggestion:dismiss-cluster` accepts `{ suggestionId: string }`. Loads cluster, sets `status='dismissed'`, writes audit row with `payload_hash` populated (the cluster's `clusterKeyHash`). Returns `{ ok: true }`.
  - [ ] 6.2 Per-participant suggestions left untouched (AC7).
  - [ ] 6.3 NO `kg:change` broadcast — dismiss does not surface UI state outside the inbox.

- [ ] **Task 7 — Unit + integration tests** (AC: all)
  - [ ] 7.1 `tests/unit/services/kg/workflows/email-metadata/clusterPostPass.test.ts` — 18 tests: 2 contacts → no cluster; 3 contacts + 2 messages → no cluster; 3 contacts + 3 messages → cluster; 3 contacts + 3 messages but recently dismissed → no cluster; threshold settings override applied; membership unchanged → update path; membership grew by 1 → NEW cluster suggestion; membership shrank → existing cluster preserved + no new emission; idempotent re-run; evidence dedup by messageId; sort stability of contactIds across runs; sha256 known-vector test (3 contact IDs → expected hex); cluster confidence = MAX of per-participant; cluster suggestion has same `source_context='email_metadata_v1'`.
  - [ ] 7.2 `tests/unit/services/kg/workflows/email-metadata/approveCluster.test.ts` — 10 tests: approve-cluster creates N relations, resolves N per-participant suggestions, idempotent re-approve, partial-already-tagged short-circuits relation create per pair, observation `source='email_metadata_v1'` written on each relation, one `kg:change` per category emitted, audit rows correct, rejects non-pending cluster, rejects non-existent ID, rate-limit enforced (mock).
  - [ ] 7.3 `tests/integration/electron/email-metadata-tag-cluster.integration.test.ts` — 4 tests: seed 4 contacts + 1 tag + 4 emails, run `runBatch`, assert 4 per-participant + 1 cluster row in DB; approve the cluster, assert 4 `tagged_with` rows + 5 approved suggestions + audit rows present; dismiss a cluster, assert suppression in next run.

## Dev Notes

### Why cluster suggestions are worth the complexity

Without clustering, a 5-person email thread on `project-falcon` produces 5 per-participant suggestions. The user gets 5 inbox cards and 5 clicks. With clustering, they get 5 cards + 1 cluster card; one click on the cluster handles the lot. The downside is some inbox repetition — mitigated by the inbox grouping in Story 46.6.

The reason the per-participant rows are still emitted in parallel (rather than ONLY the cluster) is **partial-approval support**: a user might trust 3 of the 5 and want to defer the others. The cluster is a convenience; the per-participant rows are the source of truth.

### Why a separate `clusterKeyHash` rather than reusing `payload.contactIds`

JSON `IN` queries over SQLite are slow. A 64-char hash is one byte-string comparison against the existing index. The hash is computed once at insert time, indexed in the audit table for 30-day dismissal lookups (AC8), and used as the dedup key in the upsert.

The hash function MUST be stable across processes and Node versions — SHA-256 of a sorted-JSON-array string is. Don't use a JavaScript hash function (V8 changes string-hash internals); don't use `crypto.randomUUID()`; don't use object-hash libraries that may sort differently.

### Membership-change semantics

A membership change (one person leaves, one joins) is, conceptually, a different group claim. Treating it as "update the existing pending suggestion" would silently lose the user's chance to review the new composition. Treating it as a new suggestion is correct — the previous one stays pending (or gets dismissed if the user already decided on it), and the new one shows up for fresh review.

The downside: if the same 4-person group gets 1 person added then immediately removed in a follow-on batch (e.g., reply-all on the thread including a forwarded copy then a corrective reply), the inbox may briefly show 3 cluster suggestions for the same group. The 30-day cooldown on dismissed clusters (AC8) cushions this, but it's worth flagging in the PR description as a known behavior.

### `kg:change` emission shape

Two events are required because the renderer's `UnifiedDataFacade` caches by `entityType`:

- `{ entityType: 'relation', operation: 'created' }` → relation views (network panel, contact detail) refresh.
- `{ entityType: 'aiSuggestion', operation: 'updated' }` → Suggestions Inbox refreshes.

NOT one combined event. NOT `{ entityType: 'mixed' }`. The renderer code routes on the exact field.

### Existing patterns to mirror

- **Batched audit creation:** `AISuggestionAuditRepository.createAuditEntry` is the existing pattern. The new `payloadHash` param is an additive change — keep the old callsites working by defaulting to `undefined`.
- **Migration shape:** see `src/database/migrations/20260218100000-fix-ai-suggestions-schema.ts` for a recent AI-suggestion-table migration as a precedent.
- **Per-pair active-relation check:** reuse the batched lookup from Story 46.3 Task 3 — the cluster approval needs the SAME batched query to avoid N+1.

### Testing strategy

- Unit tests with mocked repositories cover the orchestration logic; one integration test against real SQLite catches the migration + index + dismissal-cooldown working end-to-end.
- The sha256 known-vector test (`['c1','c2','c3']` → specific hex) is the simplest way to guard against accidental hash-function changes.
- The membership-change tests (grew/shrank) are subtle — write them as table-driven tests for clarity.

### Library/version notes

- Node `crypto` — built-in, zero dependency.
- SHA-256 hex output is 64 chars — store in a `TEXT` column. SQLite has no fixed-width type so `TEXT` is fine.

### What this story does NOT do

- ❌ No renderer changes — inbox card for cluster suggestions lands in Story 46.6.
- ❌ No new-tag promotion — Story 46.5.
- ❌ No undo flow — Story 46.8.
- ❌ No settings UI for cluster thresholds — Story 46.7 (this story reads from settings).

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<ts>-add-payload-hash-to-ai-suggestion-audit.ts`
- `src/services/kg/workflows/email-metadata/clusterHash.ts`
- `src/services/kg/workflows/email-metadata/clusterPostPass.ts` (the post-pass logic extracted from runBatch for testability)
- `tests/unit/services/kg/workflows/email-metadata/clusterPostPass.test.ts`
- `tests/unit/services/kg/workflows/email-metadata/approveCluster.test.ts`
- `tests/integration/electron/email-metadata-tag-cluster.integration.test.ts`

Files to UPDATE:

- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — add cluster post-pass invocation, add `approveClusterSuggestion`, `dismissClusterSuggestion` methods.
- `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts` — extend with `payloadHash` param + `isClusterDismissedRecently`.
- `src/repositories/aiSuggestion/AISuggestionCRUDRepository.ts` — narrow `appendEvidence` from 46.3 reused for cluster updates (no new method needed).
- `src/electron/handlers/migrated/emailMetadataWorkflowHandlers.ts` — two new IPC channels.
- Three-mirror updates: preload allowlist, channelRegistry, securityConfig.

### Previous Story Intelligence (Story 46.3)

- `runBatch` already builds the per-envelope evidence loop. Augment, don't refactor — the evidence map for clusters is a side-effect of the existing loop, not a second pass.
- `AISuggestionCRUDRepository.appendEvidence` already exists from 46.3 — reuse it for cluster updates (the payload shape is structurally identical aside from the `kind` discriminator).
- Don't re-emit `kg:change` twice if 46.3 already emitted one; if a single `runBatch` produces both individual and cluster suggestions, the existing `aiSuggestion` `created` event from 46.3 is sufficient — but the cluster cascade approval in Task 5 emits its own events for the `tagged_with` writes.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.4"
- Story 46.3: `_bmad-output/implementation-artifacts/46-3-suggest-tagged-with-for-participants.md` (evidence accumulator shape is established there)
- AI suggestion audit repo: `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts`
- AI suggestion type enum: `src/repositories/aiSuggestion/AISuggestion.types.ts` (no enum extension needed — we keep `suggestion_type='relationship'` with discriminator)
- Migration precedent: `src/database/migrations/20260218100000-fix-ai-suggestions-schema.ts`
- MEMORY.md → "kg:change payload field typos are silently discarded" (two-event broadcast)
- MEMORY.md → "Backend mutations must broadcast kg:change to refresh live views"

## Open Questions for Architect

1. **`source` observation written here vs. Story 46.8.** Story 46.4's approve-cluster cascade writes `source='email_metadata_v1'` observations on each created `tagged_with` relation. Story 46.8's epic AC says provenance is owned by 46.8. Reconciling: 46.4 writes the observation as part of the approval transaction; 46.8 surfaces it in the UI + audit log. Confirm this split with the architect.
2. **Cluster vs new-tag-cluster.** Story 46.4 covers existing-tag clusters only. Story 46.5 covers new-tag promotion. Should new-tag promotion ALSO generate a `tag_link_cluster_new_tag` variant, or stay strictly `tag_link_new_tag`? Defer the answer to Story 46.5 — it informs the payload-kind enum there.
3. **30-day cooldown configurability.** Story hardcodes 30 days. Could be a setting (`email_metadata_workflow.cluster_dismiss_cooldown_days`). Worth adding now? Probably yes — costs nothing and Story 46.7 adds the setting UI.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

# Story 55.4: Interaction Timestamps from Gmail and Calendar

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want the system to know when I last emailed or met each contact,
so that "last interaction" is data, not memory.

**Epic context:** Epic 55 "Freshness Cockpit." Stories 55.1–55.3 made verification staleness real. This story adds the OTHER freshness axis: interaction recency. Gmail scans see message timestamps per sender/recipient; calendar syncs link meeting attendees to contacts. This story records, per contact, the most-recent interaction (timestamp + type) — **incrementally and idempotently**, with source provenance. Story 55.5 then surfaces it in `contact_list_cache` so "sort by last interaction" stops lying; Story 55.2's reconnect ranker already reads it opportunistically.

**Audience:** Backend only. Consumes the existing Epic-46 `EmailHeaderEnvelope` stream; writes to a new interaction store. No renderer changes (55.5 does the surfacing).

**The load-bearing constraints:** (1) **Idempotent** — re-scanning an overlapping window must NOT regress or duplicate timestamps; keyed on a stable per-message/per-event reference. (2) **Incremental** — no full-cache invalidation per message; process the envelope stream and upsert. (3) **Provenance** — every interaction write carries `source` (`gmail`/`calendar`).

## Acceptance Criteria

1. **AC1 — Interaction recorded from Gmail envelopes.** Consuming the Gmail `emitHeaders()` stream, for each envelope the involved contact(s) (resolved from `fromEmail` and `toEmails` via the `has_email` back-lookup) get an interaction record at the envelope's `internalDate`, `type = 'email'`, `source = 'gmail'`. (FR-AR29)

2. **AC2 — Interaction recorded from Calendar.** Calendar events (via `calendarEventToEnvelope` or the attendee-linking path) record an interaction for each linked attendee-contact at the meeting `startAt`, `type = 'meeting'`, `source = 'calendar'`. (FR-AR29)

3. **AC3 — Only most-recent matters, computed incrementally.** The system can answer "most-recent interaction timestamp + type" per contact without rescanning all history. Writing a new interaction updates the per-contact latest incrementally — **no full-cache rebuild per message** (FR-AR29). (The denormalization into `contact_list_cache.last_interaction_date` is Story 55.5; this story owns the durable interaction records + an efficient "latest per contact" read.)

4. **AC4 — Provenance on every write.** Each interaction record carries `source ∈ {'gmail','calendar'}` and a stable `source_ref` (Gmail `messageId`; calendar event external id). (FR-AR29)

5. **AC5 — Idempotent re-scan.** Re-processing the same period/message does not create a duplicate interaction and does not move the timestamp. Enforced by a UNIQUE constraint on `(contact_id, source, source_ref)` (upsert / INSERT OR IGNORE). Re-scanning an overlapping Gmail window or re-syncing a calendar range is a no-op for already-seen refs. (FR-AR29)

6. **AC6 — Incremental cursor respected.** The consumer uses the envelope stream's `sinceInternalDate` (and/or the existing Gmail/calendar sync cursors) so normal operation processes only new messages/events; idempotency (AC5) covers any overlap. No new full-mailbox rescan is introduced.

## Tasks / Subtasks

- [ ] **Task 1 — Interaction store** (AC: 3, 4, 5)
  - [ ] 1.1 New migration `src/database/migrations/20260708000000-add-contact-interactions.ts`: table `contact_interactions (id TEXT PK, contact_id TEXT NOT NULL, source TEXT NOT NULL, interaction_type TEXT NOT NULL, occurred_at TEXT NOT NULL, source_ref TEXT, created_at TEXT DEFAULT (datetime('now')), FOREIGN KEY(contact_id) REFERENCES entities(id) ON DELETE CASCADE)`.
  - [ ] 1.2 `CREATE UNIQUE INDEX idx_contact_interactions_dedup ON contact_interactions(contact_id, source, source_ref);` and `CREATE INDEX idx_contact_interactions_latest ON contact_interactions(contact_id, occurred_at DESC);` (fast "latest per contact").
  - [ ] 1.3 Repository (thin, transaction-participating — no try/catch swallow, per MEMORY): `recordInteraction({contact_id, source, interaction_type, occurred_at, source_ref})` via `INSERT … ON CONFLICT(contact_id, source, source_ref) DO NOTHING` (requires the UNIQUE index — SQLite ON CONFLICT needs a matching unique constraint, per MEMORY). A `getLatestInteraction(contact_id)` read for consumers.
- [ ] **Task 2 — Gmail interaction ingestion** (AC: 1, 4, 5, 6)
  - [ ] 2.1 A consumer (service under `src/services/kg/...` or a workflow like the email-metadata runner) that iterates `emitHeaders({ sinceInternalDate })`, resolves contacts for `fromEmail` + each `toEmails` via `resolveContactIdByEmail` (reuse `KgEmailMetadataAdapters.resolveContactIdByEmail` / the `has_email` back-lookup — do NOT reinvent), and calls `recordInteraction` with `source:'gmail'`, `interaction_type:'email'`, `occurred_at: internalDate`, `source_ref: messageId`.
  - [ ] 2.2 Drive it from the existing scan trigger surface (alongside or after the email-metadata tag workflow, which already consumes `emitHeaders` in `emailTagWorkflowHandlers.ts`) so one stream pass feeds both — avoid a second independent mailbox pass.
  - [ ] 2.3 Use the existing incremental cursor (`gmail_last_scan_at` Setting / `gmail_scan_state`) or the envelope `sinceInternalDate` to bound work; rely on AC5 idempotency for overlap.
- [ ] **Task 3 — Calendar interaction ingestion** (AC: 2, 4, 5, 6)
  - [ ] 3.1 In the calendar sync path (`CalendarSyncService.processEvent` links attendees and already creates `participated_in` relations), also record an interaction per linked attendee-contact: `source:'calendar'`, `interaction_type:'meeting'`, `occurred_at: meeting.startAt`, `source_ref: event externalId`. Reuse `attendeeLinker` results — do not re-resolve.
  - [ ] 3.2 Respect the existing `calendar_sync_state` cursor and the `participatedRelationExists` idempotency already there; AC5's unique key covers interaction re-writes.
- [ ] **Task 4 — Tests** (AC: 1–6)
  - [ ] 4.1 Idempotency test (the core proof): process the same Gmail envelope twice → exactly one interaction row, timestamp unchanged. Same for a calendar event.
  - [ ] 4.2 Resolution test: an envelope with a `fromEmail` matching a contact's `has_email` records against that contact; unknown emails record nothing (no orphan rows).
  - [ ] 4.3 Latest-per-contact test: multiple interactions across sources → `getLatestInteraction` returns the max `occurred_at` with its type/source.
  - [ ] 4.4 Provenance test: `source` and `source_ref` populated correctly for both paths.
  - [ ] 4.5 Overlap-window test: re-scan a window that overlaps a prior scan → no duplicates, no regressions (MEMORY: "Paginated backfill flips status BEFORE enqueue" / idempotency-seal thinking).

## Dev Notes

### Previous Story Intelligence (Stories 55.1–55.3)

- 55.1–55.3 delivered the verification-staleness axis (`last_verified_at`, sort/tile/queue, insight). This story is the parallel interaction-recency axis. They converge in 55.2's ranker (max of both) and in the contact list.
- 55.3 denormalized `last_verified_at` into `contact_list_cache` and taught `refreshContactCache()` to derive a cache column from a base table — **55.5 will mirror that exact pattern** to derive `last_interaction_date` from THIS story's `contact_interactions`. Keep the "latest per contact" read cheap for that consumer.
- The reconnect ranker (55.2) already reads `contact_list_cache.last_interaction_date` opportunistically and degrades to verification-only when it is NULL — so this story + 55.5 are what "activate" 55.2's full ranking.

### Current state — what already exists vs. the gap (READ FIRST)

- **No interaction concept exists at the KG level today** — grep confirms `last_interaction` is a renderer/cache display field only; there is no interaction table or observation type. You are introducing it.
- **BUT calendar meetings ALREADY partially feed interaction recency**: `CalendarSyncService.processEvent` (`src/plugins/calendar-core/CalendarSyncService.ts`) creates `participated_in` relations to `Meeting` entities, and the cache triggers (`20260609000000-fix-contact-list-cache-triggers.ts`, and `EntityCacheService.recalculateActivityFields`) already derive `contact_list_cache.last_interaction_date` from `participated_in`(Meeting)/`has_note`(Note) relations. **Gmail email recency is the genuine net-new signal.** Decide (Open Q1) whether calendar recency flows through the NEW `contact_interactions` table (single source of truth) or stays on the existing `participated_in`→trigger path — do not accidentally double-count.
- **Envelope stream (the data source):** `src/plugins/core/types.ts` — `EmailHeaderEnvelope` (`internalDate` ISO L233, `fromEmail` lowercased L237, `toEmails[]` L239, `sourcePlugin:'gmail'|'outlook'|'calendar'` L243), `EmitHeadersOptions.sinceInternalDate` L249. Gmail emitter: `src/plugins/gmail/index.ts` `emitHeaders` (L55) → `src/plugins/gmail/GmailHeaderEnvelopeStream.ts`. Calendar→envelope: `src/services/kg/workflows/email-metadata/calendarEventToEnvelope.ts`. Existing consumer/driver: `src/electron/handlers/migrated/emailTagWorkflowHandlers.ts` (L86 `emitHeaders`), runner `src/services/kg/workflows/email-metadata/EmailMetadataTagExtractionRunner.ts`.
- **Contact resolution (REUSE, do not reinvent):** `src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters.ts` `resolveContactIdByEmail(email)` — `search.findByEmail` then `has_email` back-lookup to the owning Contact (`from_entity_id`). Calendar: `src/plugins/calendar-core/attendeeLinker.ts` (`findContactsForEmail`, `CONTACT_OWNER_TYPES = {'Contact','User'}`).
- **Incremental cursors:** Gmail — `gmail_last_scan_at` Setting + `gmail_scan_state` table (`20260211100000-add-gmail-scan-state.ts`), helpers in `src/plugins/gmail/services/GmailScanHelpers.ts`. Calendar — `calendar_sync_state` (`20260417000000-add-calendar-sync-state.ts`), `SqliteCalendarSyncStateStore.ts`. **Neither prevents re-emission on overlap** — your UNIQUE key is the idempotency guarantee (AC5).
- **Meeting date field:** `src/plugins/calendar-core/meetingEntity.ts` `startAt` (L39). Relation constant `MEETING_ATTENDED_BY_RELATION = 'participated_in'` (L82).

### Why a dedicated table (not observations, not a relation)

- **Idempotency needs a UNIQUE constraint** on `(contact_id, source, source_ref)`; the observations table has no such natural key and is append-only (would accumulate duplicates on re-scan). A dedicated table with `INSERT … ON CONFLICT DO NOTHING` is the clean idempotent primitive (MEMORY: "ON CONFLICT(col) needs a UNIQUE constraint").
- Reusing `participated_in`/Meeting for Gmail would force fake Meeting entities per email and trigger churn. A flat interaction row is cheaper and keeps "no full-cache invalidation per message" (AC3) trivial.

### Provenance & privacy

- Store only: contact id, source, type, timestamp, opaque `source_ref`. NO subject, NO body, NO email address (the envelope is header-only by Epic-46 contract; keep the interaction record even leaner — just the timestamp/type/ref).

### Naming / conventions

- Table + columns: snake_case (`contact_interactions`, `occurred_at`, `source_ref`). Repo methods: camelCase TS. Transaction-participating repo: no internal try/catch (let the tx roll back).

### What this story does NOT do

- ❌ Does NOT populate `contact_list_cache.last_interaction_date` or fix the sort — that's 55.5.
- ❌ Does NOT emit job-change hints (55.6) — though it consumes the same Gmail stream; keep the two consumers separate.
- ❌ No renderer changes, no new scan pipeline, no new OAuth scope, no LLM.
- ❌ Does NOT change the existing `participated_in`/Meeting relation writes.

### Project Structure Notes

CREATE:

- `src/database/migrations/20260708000000-add-contact-interactions.ts`
- `src/repositories/...ContactInteractionRepository.ts` (+ types)
- A Gmail interaction ingestion consumer (service/workflow)
- Tests (idempotency, resolution, latest-per-contact, provenance, overlap)

UPDATE:

- `src/plugins/calendar-core/CalendarSyncService.ts` (record interaction beside `participated_in`) — OR the envelope-based calendar path, per Open Q1
- The Gmail scan/envelope driver to also feed interactions (`emailTagWorkflowHandlers.ts` region or a sibling consumer)

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.4" (L819-831); FR-AR29 (L81).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-4 ("Gmail scan already sees message recency per sender; calendar already links attendees … writing those timestamps un-stubs 'sort by last contacted'").
- Epic 46 envelope contract: `_bmad-output/implementation-artifacts/46-1-email-header-envelope-contract.md`.
- MEMORY.md → "ON CONFLICT(col) needs a UNIQUE constraint"; "Transaction-participating repos omit try/catch"; "Paginated backfill flips status BEFORE enqueue" (idempotency-seal); "Already-resolved contacts skip email resolution".

## Open Questions for Architect (resolve before merging the story PR)

1. **Single source of truth for calendar recency.** Route calendar interactions through the new `contact_interactions` table (unified provenance, but now two mechanisms write "meeting recency": this table AND the existing `participated_in`→trigger path), or leave calendar on the existing path and only add Gmail here? Recommend: route BOTH through `contact_interactions` and have 55.5 derive `last_interaction_date` solely from it, to avoid two divergent "latest" computations — but confirm the existing trigger-derived `last_interaction_date` is then superseded (55.5's concern).
2. **Direction semantics.** Count only inbound (from the contact), only outbound (to the contact), or both as "interaction"? Recommend both (any email involving the contact = interaction), since the header envelope gives `fromEmail` + `toEmails`.
3. **Multi-recipient fan-out cost.** A message to 50 recipients records 50 interactions. Cap/threshold (e.g. skip bulk-recipient messages > N addresses, matching the email-metadata co-occurrence guard)? Recommend a recipient-count cap aligned with Epic 46.
4. **Where does the Gmail consumer live** — folded into the email-metadata runner (one stream pass, shared cursor) or a standalone interaction service? Recommend folding in to reuse the single `emitHeaders` pass.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List

---
title: 'Story 55.4 — Interaction Timestamps from Gmail and Calendar'
type: 'feature'
created: '2026-07-13'
status: 'done'
baseline_revision: 'b13a6e0adbbd22c3792b4504c9613e77580e7d3b'
final_revision: '345f4da32ddc585e82922f1d6e940df3557cffe5'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/55-4-interaction-timestamps-from-gmail-and-calendar.md'
warnings:
  - oversized
---

<intent-contract>

## Intent

**Problem:** PersonalFlow has no per-contact "last interaction" signal at the KG level — `contact_list_cache.last_interaction_date` is derived only from `participated_in`(Meeting)/`has_note`(Note) relations, so Gmail email recency is invisible and 55.2's reconnect ranker degrades to verification-only (it already reads `last_interaction_date` opportunistically). "Sort by last interaction" therefore lies for email contacts.

**Approach:** Introduce a durable, idempotent, provenance-carrying `contact_interactions` store (net-new table + thin repository) and feed it from (1) the existing single Gmail envelope pass and (2) the calendar sync path — backend only. Story 55.5 later surfaces it into the cache/sort; this story owns the durable records + a cheap "latest per contact" read.

## Boundaries & Constraints

**Always:**

- Idempotency key is a UNIQUE index on `(contact_id, source, source_ref)`; all writes use `INSERT … ON CONFLICT(contact_id, source, source_ref) DO NOTHING`. Re-scanning an overlapping window or re-syncing a calendar range must be a no-op for already-seen refs and must never move a timestamp.
- New migration timestamp MUST sort after the latest existing migration `20260712000000-add-entity-last-verified-at.ts` (55.1). Use `20260713xxxxxx` (today = 2026-07-13).
- Reuse existing contact resolution — Gmail via `KgContactEmailResolver.resolveContactIdByEmail` (`has_email` back-lookup, returns single nullable id); calendar via `attendeeLinker.findContactsForEmail`. Do NOT reinvent resolution. Unknown emails record nothing (no orphan rows).
- Repository is transaction-participating: no internal try/catch that swallows errors (let the tx roll back).
- Store ONLY: `contact_id`, `source`, `interaction_type`, `occurred_at`, opaque `source_ref`. NEVER store subject, body, or email address.
- snake_case for table/columns; camelCase for TS repo methods.
- Gmail ingestion runs INSIDE the existing `EmailMetadataTagWorkflow.runBatch` loop — the `emitHeaders()` `AsyncIterable` is single-consumption, so a second independent consumer would force a second mailbox scan. One pass feeds both tag-extraction and interaction-recording.

**Block If:**

- A task appears to require modifying `contact_list_cache` derivation, the `20260609000000` cache triggers, `EntityCacheService.recalculateActivityFields`, or the existing `participated_in`/Meeting relation writes. Those belong to the existing path and to Story 55.5's cache-source decision — HALT with status `blocked` (the cache-vs-live surfacing fork is 55.3/55.5's escalated decision, out of scope here).
- Adding interaction recording is found to require a new `kg:*` IPC channel or any renderer change (it must not — backend only).

**Never:**

- No renderer changes, no new IPC/preload channel, no new OAuth scope, no LLM, no new scan pipeline, no second mailbox pass.
- Does NOT populate `contact_list_cache.last_interaction_date` or fix the sort (55.5).
- Does NOT emit job-change hints (55.6), though it reads the same Gmail stream — keep the two consumers separate.
- Does NOT change existing `participated_in`/Meeting relation writes or the cache trigger path.

## I/O & Edge-Case Matrix

| Scenario                            | Input / State                                                                 | Expected Output / Behavior                                                                        | Error Handling           |
| ----------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------ |
| Gmail envelope, known sender        | envelope `{fromEmail, internalDate, messageId}`, sender resolves to contact C | one row `(C,'gmail','email',internalDate,messageId)`                                              | No error expected        |
| Gmail envelope, multiple recipients | `toEmails`+`ccEmails` resolve to C1,C2                                        | one row per resolved contact, same `messageId`                                                    | No error expected        |
| Gmail envelope, unknown email       | no `has_email` match                                                          | no row written (skip)                                                                             | No error; not an error   |
| Bulk-recipient message              | recipient count (to+cc) > cap (25)                                            | skip the message entirely (mass-mail guard)                                                       | No error; logged/counted |
| Re-scan overlapping window          | same `messageId` seen again                                                   | ON CONFLICT DO NOTHING → 0 new rows, timestamp unchanged                                          | No error expected        |
| Calendar event, linked attendee     | `event.externalId`, `meeting.startAt`, attendee resolves to C                 | one row `(C,'calendar','meeting',startAt,externalId)`; existing `participated_in` write unchanged | No error expected        |
| Calendar re-sync                    | same `externalId` for same contact                                            | ON CONFLICT DO NOTHING → no-op                                                                    | No error expected        |
| getLatestInteraction                | contact with rows across sources                                              | max `occurred_at` with its `interaction_type`/`source`                                            | Returns null if none     |

</intent-contract>

## Code Map

- `src/database/migrations/20260713010000-add-contact-interactions.ts` -- NEW migration: `contact_interactions` table + unique dedup index + latest-per-contact index (retimestamped from the story's stale `20260708000000`, which collides and sorts too early).
- `src/repositories/ContactInteractionRepository.ts` (+ `.types.ts`) -- NEW thin, tx-participating repo: `recordInteraction(...)` (ON CONFLICT DO NOTHING), `getLatestInteraction(contactId)`.
- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` -- runBatch loop (L235-267): add interaction recording inside the existing `for await` pass; resolve via existing resolver; apply recipient cap.
- `src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters.ts` -- `resolveContactIdByEmail` (REUSE) — `has_email` back-lookup, single nullable id.
- `src/plugins/core/types.ts` -- `EmailHeaderEnvelope` (`messageId` L272, `internalDate` L274, `fromEmail` L278, `toEmails` L280, `ccEmails` L282); `EmitHeadersOptions.sinceInternalDate` L290.
- `src/plugins/calendar-core/CalendarSyncService.ts` -- `processEvent` (L135-228): record interaction beside the existing `participated_in` write, reusing attendee-link results; `event.externalId` is the stable ref, `meeting.startAt` the timestamp.
- `src/plugins/calendar-core/attendeeLinker.ts` / `meetingEntity.ts` -- `findContactsForEmail`; `startAt`; `MEETING_ATTENDED_BY_RELATION='participated_in'`.
- `src/types/IDatabaseAccess.ts` -- `prepare/all/get/run/exec/withTransaction`. NOTE: `.get()` DOES exist here (a stale MEMORY note claims otherwise) — either `db.get(...)` or `db.prepare(sql).get(...)` is valid.
- `src/repositories/FieldPinRepository.ts` -- template for a small ON CONFLICT repo.

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20260713010000-add-contact-interactions.ts` -- CREATE table `contact_interactions (id TEXT PK, contact_id TEXT NOT NULL, source TEXT NOT NULL, interaction_type TEXT NOT NULL, occurred_at TEXT NOT NULL, source_ref TEXT, created_at TEXT DEFAULT (datetime('now')), FOREIGN KEY(contact_id) REFERENCES entities(id) ON DELETE CASCADE)`; `CREATE UNIQUE INDEX idx_contact_interactions_dedup ON contact_interactions(contact_id, source, source_ref)`; `CREATE INDEX idx_contact_interactions_latest ON contact_interactions(contact_id, occurred_at DESC)`. Include a `down()`.
- [x] `src/repositories/ContactInteractionRepository.ts` (+types) -- `recordInteraction({contact_id, source, interaction_type, occurred_at, source_ref})` via `INSERT … ON CONFLICT(contact_id, source, source_ref) DO NOTHING`; `getLatestInteraction(contact_id)` returning `{occurred_at, interaction_type, source} | null` (ORDER BY occurred_at DESC LIMIT 1). Tx-participating, no swallowing try/catch. Wire construction where sibling repos are built.
- [x] `src/services/kg/workflows/email-metadata/interactionRecipientCap.ts` (or a const in the repo/workflow) -- NEW `MAX_INTERACTION_RECIPIENTS = 25` guard (no existing cap to reuse — Q3 premise was false). A pure `shouldRecordInteractions(envelope): boolean` helper for unit testing.
- [x] `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` -- inside the existing `runBatch` `for await (const envelope of envelopes)` loop, after tag work: if `shouldRecordInteractions`, resolve `fromEmail` + each of `toEmails`(+`ccEmails`) via `resolveContactIdByEmail`, and for each non-null distinct contact id call `recordInteraction({source:'gmail', interaction_type:'email', occurred_at: envelope.internalDate, source_ref: envelope.messageId})`. Both inbound and outbound count.
- [x] `src/plugins/calendar-core/CalendarSyncService.ts` -- in `processEvent`, for each linked attendee-contact (reuse the attendee-link results already computed for `participated_in`), call `recordInteraction({source:'calendar', interaction_type:'meeting', occurred_at: meeting.startAt, source_ref: event.externalId})`. Do NOT alter the existing `participated_in` write or its idempotency guard.
- [x] `tests/unit/...` -- cover the I/O matrix: idempotency (same envelope/event twice → 1 row, timestamp fixed), resolution (known→row, unknown→no row), latest-per-contact (max across sources), provenance (source+source_ref correct both paths), recipient-cap guard (bulk message skipped), overlap-window re-scan no-op.

**Acceptance Criteria:**

- Given a Gmail envelope whose `fromEmail`/`toEmails` resolve to contacts, when the runBatch pass processes it, then each resolved contact gets one `contact_interactions` row `(gmail, email, internalDate, messageId)`.
- Given a calendar event with linked attendee-contacts, when `processEvent` runs, then each gets one row `(calendar, meeting, startAt, externalId)` and the existing `participated_in` relation is still written unchanged.
- Given an already-processed message/event, when re-scanned, then no duplicate row is created and no `occurred_at` changes (UNIQUE + ON CONFLICT DO NOTHING).
- Given an envelope with recipient count (to+cc) above `MAX_INTERACTION_RECIPIENTS`, when processed, then no interaction rows are written for it.
- Given a contact with interactions across gmail and calendar, when `getLatestInteraction` is called, then it returns the max `occurred_at` with the correct `interaction_type`/`source`.
- Given an envelope email that matches no contact, when processed, then no row is written (no orphan `contact_id`).

## Spec Change Log

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 1, medium 2, low 2)
- defer: 2: (low 2)
- reject: 1: (low 1)
- addressed_findings:
  - `[high]` `[patch]` `getLatestInteraction` lexicographic `ORDER BY occurred_at DESC` over mixed timestamp formats (Gmail `…Z` vs GoogleCalendarConnector offset `+02:00`/date-only all-day) returned the wrong "latest" — normalized `occurred_at` to canonical UTC ISO at the `ContactInteractionRepository` write choke-point; unparseable/empty timestamps are rejected (no garbage rows). Added mixed-offset, all-day, and invalid-timestamp tests.
  - `[medium]` `[patch]` NULL `source_ref` would defeat the `UNIQUE(contact_id, source, source_ref)` idempotency guard (SQLite treats NULLs as distinct) — made column `NOT NULL` and type `string`.
  - `[medium]` `[patch]` An interaction-write throw inside the shared single-pass loop could abort the remaining tag/calendar work — wrapped each `recordInteraction` call in best-effort try/catch (log + continue) at both callers; repository stays pure (no swallow).
  - `[low]` `[patch]` Empty/unparseable `occurred_at` wrote junk rows — resolved by the canonical-UTC rejection above.
  - `[low]` `[patch]` `interactionRepo` guard inconsistency (`=== undefined` vs `!repo`) — unified to `!this.interactionRepo`.

## Design Notes

**Resolved open questions (from the SM story's "Open Questions for Architect"), decided from code evidence:**

- **Q1 (calendar single-source-of-truth):** Write calendar interactions to `contact_interactions` (satisfies AC2) AND leave the existing `participated_in`→trigger path untouched. Both coexist non-destructively; which one feeds `contact_list_cache.last_interaction_date` is Story 55.5's decision (entangled with the escalated 55.3/55.5 cache-vs-live fork). This story does not resolve or touch that surfacing.
- **Q2 (direction):** Both inbound (`fromEmail`) and outbound (`toEmails`/`ccEmails`) count — any email involving the contact is an interaction.
- **Q3 (fan-out cost):** No existing recipient cap exists to reuse (verified). Introduce a net-new `MAX_INTERACTION_RECIPIENTS = 25` guard to avoid recording mass-mail/newsletter "interactions." Pure helper for testability.
- **Q4 (consumer location):** Fold into the existing `EmailMetadataTagWorkflow.runBatch` pass — `emitHeaders()` returns a single-consumption `AsyncIterable`, so a standalone parallel consumer would require a second mailbox scan (forbidden by "Never").

**Why a dedicated table** (not observations/relations): idempotency needs a UNIQUE natural key `(contact_id, source, source_ref)`; observations are append-only with no such key (would accumulate dupes on re-scan). Reusing `participated_in`/Meeting for email would force fake Meeting entities per message and trigger churn. A flat interaction row keeps AC3's "no full-cache rebuild per message" trivial.

**Latest-per-contact read** must stay cheap — `idx_contact_interactions_latest(contact_id, occurred_at DESC)` lets `getLatestInteraction` be an index seek; 55.5 and 55.2's ranker are the consumers.

## Verification

**Commands:**

- `npm run typecheck` -- expected: passes.
- `npm run lint` -- expected: 0 warnings (`--max-warnings=0`).
- `npm run test:unit -- contact_interactions ContactInteraction EmailMetadataTagWorkflow CalendarSyncService` (or the created test files) -- expected: all green; idempotency/overlap tests prove no dupes.
- `npm run migration:up` then `migration:down` on a scratch DB -- expected: table + indexes create and drop cleanly, sorts after `20260712000000`.

## Auto Run Result

Status: done

**Summary:** Introduced a durable, idempotent, provenance-carrying `contact_interactions` store (net-new table + thin `ContactInteractionRepository`) fed from (1) the existing single Gmail envelope pass — folded into `EmailMetadataTagWorkflow.runBatch`, no second mailbox scan — and (2) the calendar sync path in `CalendarSyncService.processEvent`, reusing existing contact resolution (`resolveContactIdByEmail`, `attendeeLinker`). Backend only; no renderer/IPC changes. `getLatestInteraction` gives 55.5/55.2 a cheap "latest per contact" read. Timestamps are normalized to canonical UTC on write so the latest-interaction sort is correct across Gmail and calendar formats.

**Files changed:**

- `src/database/migrations/20260713010000-add-contact-interactions.ts` (NEW) — table + `UNIQUE(contact_id, source, source_ref)` dedup index + `(contact_id, occurred_at DESC)` latest index; `source_ref NOT NULL`.
- `src/repositories/ContactInteractionRepository.ts` (+`.types.ts`) (NEW) — `recordInteraction` (canonical-UTC normalization + `ON CONFLICT DO NOTHING`), `getLatestInteraction`; tx-participating, no error-swallow.
- `src/services/kg/workflows/email-metadata/interactionRecipientCap.ts` (NEW) — `MAX_INTERACTION_RECIPIENTS = 25` + pure `shouldRecordInteractions`.
- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — records gmail/email interactions inside the existing pass; best-effort per-item isolation; unified interactionRepo guard.
- `src/services/kg/workflows/email-metadata/EmailMetadataTagExtractionRunner.ts`, `src/electron/handlers/migrated/emailTagWorkflowHandlers.ts`, `src/electron/handlers/registerHandlers.ts` — thread/construct the repository.
- `src/plugins/calendar-core/CalendarSyncService.ts` + `src/plugins/calendar/index.ts` — record calendar/meeting interactions beside the untouched `participated_in` write; best-effort isolation.
- 3 test files (repository, gmail workflow, calendar) — 23 tests.

**Review findings:** 5 patches applied (1 high: mixed-format timestamp sort → canonical UTC; 2 medium: NULL `source_ref` idempotency hole → `NOT NULL`, un-isolated write throw → best-effort caller catch; 2 low: junk-timestamp rejection, guard consistency). 2 deferred (cancelled-meeting phantom interaction; soft-delete/merge interaction cleanup) → `deferred-work.md`. 1 rejected (metric-semantics side effect).

**Verification:** `npm run typecheck` pass (main+renderer); eslint on all changed source files clean (0 warnings); the 3 interaction test files 23/23 pass; new tests prove idempotency (incl. NULL-free key), mixed-format/all-day/invalid-timestamp latest correctness, recipient-cap boundary, and best-effort continuation. Two pre-existing branch failures unrelated to this story (`EntityMergeServiceProvenance.test.ts` Story 52.5 survivorship, `dedup-test-surface.test.ts` ADR-009 gate) were confirmed independent of this diff (neither imports any touched file; both predate baseline).

**Residual risks:** (1) `GoogleCalendarConnector` still stores `startAt` without UTC normalization at the source — 55.4 compensates on interaction write, but other consumers of `event.startAt` remain exposed (pre-existing). (2) Deferred lifecycle gaps (cancellation/merge cleanup) mean recency can be transiently overstated until addressed. (3) `followup_review_recommended: true` — the high-severity timestamp-correctness fix touches the core read path and warrants an independent look.

# Architecture: PersonalFLOW sender screening and follow-ups (Spark's must-have features, rebuilt on the knowledge graph)

Input: `replica/spark/recon.md` and the 8 `must` rows of `replica/spark/features.csv`.
Date: 2026-10-19. Status: **design draft**. Nothing here is built yet.

This is not an email client. It adds the parts of Spark's core loop that are relationship features underneath:

- deciding which senders are people worth keeping;
- marking the people who matter most;
- noticing when someone owes you a reply.

It also lines Spark's agent screens up with the agent program that is already planned.

**Code baseline.** File references are to `dev` (3a282fd0a). The working branch `docs/attio-recon` is 84 commits behind it. Tasks (`TaskService`, `TaskReminderScheduler`, `src/types/kg/hiddenKinds.ts`) exist only on the unmerged `feature/attio-m9-{2,3,4}-*` branches. Milestone 1 depends on them landing.

Hard constraints from the architecture spine (`_bmad-output/planning-artifacts/architecture.md`) and accepted ADRs:

- **AD-1.** The graph is the system of record. New state is entity properties, relations, observations or migration-backed **satellites**. There is no mailbox store.
- **AD-17.** Migrations own the schema. The SQL below is a draft for review that ships as files in `src/database/migrations/`. There is deliberately no `replica/spark/schema.sql`.
- **AD-4, AD-5, AD-6.** IPC is factory-registered and Zod-validated, snake_case behind the bridge and camelCase in React, and returns `ServiceResult`.
- **AD-19.** Domain schedulers, not a job table. This design adds **no** scheduler and reuses `TaskReminderScheduler` (ADR-0050).
- **AD-28 / ADR-0051.** Graph writes emit through the `GraphChangePort` after commit.
- **AD-18, AD-21 to AD-25.** The agent surface already has a spine design: per-host grants, Agent Activity, proposals as the change record, and session undo. Spark's agent screens (S21, S22, S26) feed into it and must not fork it.
- **ADR-0046.** Single-user by construction: no owner columns, no row-level security. Access control is the single writer (AD-2) plus Zod at IPC.
- **Privacy (Story 55.4).** `contact_interactions` stores ids, timestamps and opaque refs only, never a subject, body or address. This design keeps that rule.

## Must rows covered

| #   | must row (features.csv)                                | where it lands                                                                                                             | status today                                                              |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| M1  | Classify senders as person / notification / newsletter | `ContactClassifier` consults `sender_rules` first; the effective verdict is shown on screening rows and the contact header | classifier exists (4 `ContactType`s); its verdict is never persisted      |
| M2  | User override of a sender's category that sticks       | `sender_rules.contact_type` (email or domain)                                                                              | none                                                                      |
| M3  | Mark a contact as priority (VIP)                       | entity property `is_vip` + `contact_list_cache.is_vip`                                                                     | none                                                                      |
| M4  | Screen unknown senders (accept / block)                | the existing suggestions inbox **is** the screener; adds split accept/block, bulk actions and a Blocked senders list       | partial: approve/dismiss + `dismissed_email_blocklist` already stick      |
| M5  | Block or accept a whole domain                         | `sender_rules` with `match_kind = 'domain'`                                                                                | none (only the static public-provider list)                               |
| M6  | Follow-up when no reply (waiting-on list)              | `contact_interactions.direction` + `thread_ref`, `FollowUpQueryService`, follow-up tasks that auto-close on a reply        | none: interactions carry no direction or thread                           |
| M7  | Agent activity log view with failed state and undo     | **Story 71-6** (Agent Activity, AD-25) + **79-1** (session undo, AD-24); this doc adds Spark's UX deltas only              | partial: `AuditLogView` in Settings › Privacy shows MCP calls generically |
| M8  | Per-scope agent access levels                          | **Epic 71** per-host grants (`agent_host_grants`, AD-25); this doc adds the level-picker UX only                           | partial: global `mcp_allow_read/write/delete` (to be retired by AD-25)    |

## Stack

There is no new stack. PersonalFLOW's existing stack is the stack: Electron desktop, one encrypted SQLite file, local-first. `package.json` is the version truth.

| layer                            | choice                                                                                                       | why                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| app                              | Electron main (Ledger Process) + React renderer                                                              | already shipped; AD-2 single writer, AD-3 unprivileged renderer            |
| database                         | `better-sqlite3-multiple-ciphers`, encrypted, one file                                                       | AD-1 and AD-17; no second store                                            |
| data access                      | repositories over `IDatabaseAccess`: new `SenderRuleRepository`, `FollowUpQueryRepository`                   | existing pattern; each new repository needs a test (`check:repo-coverage`) |
| domain                           | specialists in `src/services/kg/screening/` and `src/services/kg/followups/`                                 | spine convention: new behaviour goes on a specialist, not a facade         |
| mail input                       | existing Gmail header scan (`GmailScanService` → `EmailMetadataTagWorkflow`); one extra field (`threadId`)   | header-only by design; no body, no Message-ID chain needed                 |
| IPC                              | factory handlers in `src/electron/handlers/migrated/`, Zod schemas, typed clients in `src/renderer/src/ipc/` | AD-4, AD-5                                                                 |
| reminders                        | `TaskReminderScheduler` via `TaskService` (follow-up = a Task with `awaiting_reply`)                         | ADR-0050; AD-19 forbids another loop                                       |
| agent surface                    | Epics 71 / 79 / 81 (AD-21 to AD-25)                                                                          | already designed; avoids a second consent or activity model                |
| payments, email sending, hosting | none                                                                                                         | desktop app; it never sends email (unchanged)                              |

## Schema

**New satellites: 1** (`sender_rules`).
**Changed tables: 1** (`contact_interactions` gains two nullable columns and one index).
**Retired table: 1, in two steps** (`dismissed_email_blocklist`: its rows are copied into `sender_rules` and its reader is switched in the same PR; it is dropped one release later).
**New entity property: 1** (`is_vip` on Contact), mirrored to `contact_list_cache.is_vip`.
**New observation type: 1** (`follow_up_disposition`). It is internal state, so it is excluded like `gap_disposition`.
**New Task property: 1** (`awaiting_reply`, inside the Task entity's properties).
**New entity kinds or relation types: 0.**
**Access rules:** data-layer checks. The single writer (AD-2) and Zod at IPC apply. RLS doesn't apply (single user, SQLite).

Conventions:

- New satellite ids are `TEXT` UUIDs.
- Instants in the new table are `INTEGER` epoch **milliseconds UTC**, matching recent satellites.
- `contact_interactions.occurred_at` stays `TEXT` ISO-8601 UTC as shipped. Comparisons on it must use one canonical format (see the parts that bite).

### Why sender rules are a satellite and not observations (ADR-0044 tension)

ADR-0044 keeps user dispositions as immutable observations on an entity. That doesn't fit here:

- **Most screened senders never become entities.** Blocking `promo@vendor.io` must not create a Contact just to carry an observation, because that is the noise the screener exists to keep out.
- **Domains are not entities either.** `acme.com` maps to a Company only sometimes.
- **The question is a hot-path lookup by address.** The scan asks "is this address or its domain blocked?" for every envelope. A unique index on `(match_kind, match_value)` answers it in one seek; an observation scan does not.

So rules keyed by address live in a satellite. Decisions about a **contact** stay observations or properties: VIP is a property, and follow-up dismissals are observations. A short ADR records the split (open question 1).

### Draft DDL (SQLite; ships as migrations)

```sql
-- Migration A: sender screening rules (M2, M4, M5). Supersedes dismissed_email_blocklist.
CREATE TABLE IF NOT EXISTS sender_rules (
  id            TEXT PRIMARY KEY,
  match_kind    TEXT NOT NULL CHECK (match_kind IN ('email', 'domain')),
  match_value   TEXT NOT NULL,                 -- lowercased address, or a registrable domain without '@'
  screen        TEXT CHECK (screen IN ('accept', 'block')),
  contact_type  TEXT CHECK (contact_type IN
                  ('business_contact', 'personal_contact', 'automated_service', 'mailing_list')),
  reason        TEXT NOT NULL CHECK (reason IN
                  ('user_dismissed', 'user_blocked', 'user_accepted', 'user_reclassified', 'migrated_blocklist')),
  suggestion_id TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  CHECK (screen IS NOT NULL OR contact_type IS NOT NULL),     -- a rule must decide something
  CHECK (screen IS NOT 'block' OR contact_type IS NULL),      -- a blocked sender has no category
  CHECK (match_kind = 'email' OR instr(match_value, '@') = 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sender_rules_match ON sender_rules (match_kind, match_value);
CREATE INDEX IF NOT EXISTS idx_sender_rules_screen ON sender_rules (screen, updated_at DESC);

-- Same migration: move state, and ship the reader switch in the same PR.
INSERT INTO sender_rules (id, match_kind, match_value, screen, reason, suggestion_id, created_at, updated_at)
SELECT id, 'email', lower(trim(email)), 'block',
       CASE WHEN reason = 'user_dismissed' THEN 'user_dismissed' ELSE 'migrated_blocklist' END,
       suggestion_id,
       CAST(strftime('%s', dismissed_at) AS INTEGER) * 1000,
       CAST(strftime('%s', dismissed_at) AS INTEGER) * 1000
FROM dismissed_email_blocklist
WHERE true
ON CONFLICT (match_kind, match_value) DO NOTHING;
-- dismissed_email_blocklist is left in place, unread, and dropped by a later migration (fix forward).
```

```sql
-- Migration B: direction and thread on interactions (M6). Additive, nullable: old rows stay valid.
ALTER TABLE contact_interactions ADD COLUMN direction TEXT
  CHECK (direction IN ('from_contact', 'to_contact', 'co_recipient'));
ALTER TABLE contact_interactions ADD COLUMN thread_ref TEXT;   -- opaque provider thread id (Gmail threadId)
CREATE INDEX IF NOT EXISTS idx_contact_interactions_thread
  ON contact_interactions (contact_id, thread_ref, occurred_at)
  WHERE thread_ref IS NOT NULL;
```

```sql
-- Migration C: VIP mirror for list filter and sort (M3).
ALTER TABLE contact_list_cache ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_contact_list_cache_vip ON contact_list_cache (is_vip) WHERE is_vip = 1;
```

`ON DELETE` decisions:

- **`sender_rules.suggestion_id`:** SET NULL. The rule outlives the suggestion row.
- **`contact_interactions`:** keeps its shipped CASCADE from `entities`.
- **Rules survive contact deletion on purpose.** A blocked address stays blocked. "Remove your data" clears the table.

### Graph shapes (no DDL)

| shape                   | where                                                                            | content                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `is_vip`                | Contact `properties`, written through the property choke point (ADR-0049, draft) | boolean; history via `field_update` observations once ADR-0048 lands                                |
| `follow_up_disposition` | observation on the Contact                                                       | `{ thread_ref, action: 'dismiss' \| 'clear', reverts_id? }`; latest wins, as with `gap_disposition` |
| `awaiting_reply`        | Task `properties`                                                                | `{ contact_id, thread_ref, sent_at }`; set only by `kg:followUp:createTask`                         |

**Internal observation types need one list.** Today only `NOT_GAP_DISPOSITION` keeps internal rows out of `has_observations` filters (`EntityQueryRepository.ts:72`) and delete-impact counts (`EntityLifecycleService.ts:100-104, 175`). Adding `follow_up_disposition` turns that single constant into `INTERNAL_OBSERVATION_TYPES` in `ObservationRepository.ts`, applied at the same sites. That is a small refactor and goes first in milestone 1.

### Sender verdict resolution (M1, M2, M5)

`SenderVerdictResolver.resolve(email)` returns `{ screen, contact_type, rule_id?, source }`, with `source` one of `'email_rule' | 'domain_rule' | 'classifier' | 'none'`. Order:

1. An email rule matches.
2. A domain rule matches. Walk the labels from longest to shortest, so `mail.acme.com` tries `mail.acme.com` and then `acme.com`, stopping at the registrable domain.
3. The classifier verdict (stage 1 rules, stage 2 LLM), unchanged.

It is wired into three places:

- **`GmailScanSkipCache`** (replaces its `blocklist` reason): blocked → skip.
- **`ContactClassifier` / `ContactSuggestionPipeline`:** `contact_type` overrides the classification before `should_create_suggestion` is decided. An `accept` rule forces a suggestion even when the classifier says noise.
- **`SuggestionBlocklistService`:** keeps its public API so that AD-23's "`dismissed_email_blocklist` applies" still holds for agent proposals. Internally it reads and writes `sender_rules`.

Domain rules on public providers (`src/config/publicEmailProviders.ts`) are refused with `PUBLIC_DOMAIN_RULE`. Blocking `gmail.com` would silence half the address book.

### Interaction direction (M6)

`EmailMetadataTagWorkflow.collectParticipants` currently merges from, to and cc into one set. It becomes `collectParticipantRoles(envelope, selfAddresses)`:

| message sender | contact appears in | `direction`    |
| -------------- | ------------------ | -------------- |
| a self address | to or cc           | `to_contact`   |
| this contact   | from               | `from_contact` |
| someone else   | to or cc           | `co_recipient` |

`selfAddresses` comes from a `SelfAddressPort` backed by `UserEmailService` (the User's `has_email` addresses). It is loaded once per batch. Self addresses never become interactions.

`EmailHeaderEnvelope` (`src/plugins/core/types.ts:373`) gains an optional `threadId`. `gmailApiClient.ts:198` already reads it, and `GmailConnector.ts:191` drops it today.

`recordInteraction` changes `ON CONFLICT … DO NOTHING` to fill the new columns only when they are empty:

```sql
INSERT INTO contact_interactions (id, contact_id, source, interaction_type, occurred_at, source_ref, direction, thread_ref)
VALUES (?, ?, 'gmail', 'email', ?, ?, ?, ?)
ON CONFLICT (contact_id, source, source_ref) DO UPDATE SET
  direction  = COALESCE(contact_interactions.direction,  excluded.direction),
  thread_ref = COALESCE(contact_interactions.thread_ref, excluded.thread_ref);
```

Re-scanning a window therefore backfills old rows without moving any timestamp. That keeps Story 55.4's rule that a rescan never moves a timestamp.

### Waiting-on query (M6)

"I wrote to X in thread T, and X has not written in T since":

```sql
WITH last_out AS (
  SELECT contact_id, thread_ref, MAX(occurred_at) AS sent_at
  FROM contact_interactions
  WHERE source = 'gmail' AND direction = 'to_contact' AND thread_ref IS NOT NULL
  GROUP BY contact_id, thread_ref
)
SELECT lo.contact_id, lo.thread_ref, lo.sent_at
FROM last_out lo
JOIN entities e ON e.id = lo.contact_id AND e.deleted_at IS NULL
WHERE lo.sent_at <= :cutoff_iso        -- now - older_than_days
  AND lo.sent_at >= :horizon_iso       -- now - horizon_days; old silence is not "waiting"
  AND NOT EXISTS (
    SELECT 1 FROM contact_interactions r
    WHERE r.contact_id = lo.contact_id AND r.thread_ref = lo.thread_ref
      AND r.direction = 'from_contact' AND r.occurred_at > lo.sent_at)
ORDER BY lo.sent_at ASC
LIMIT :limit;
```

`FollowUpQueryService` then:

- drops items whose latest `follow_up_disposition` for `(contact, thread_ref)` is `dismiss`, using the same read-through-merge rule as ADR-0044;
- sorts VIPs first;
- attaches the open follow-up task, if any.

There are no subjects, because none are stored. A row reads as "You wrote to Ada on 12 Oct, no reply". The open-in-Gmail link is built from `thread_ref` at render time. Showing the subject is open question 3.

## API

### Screening and sender rules (M1, M2, M4, M5)

| method (IPC channel)                                   | what it does                                                                                | who can call | input                                                                                 | output                                       | flow     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------- | -------------------------------------------- | -------- |
| `kg:senderRules:list`                                  | page through rules                                                                          | renderer     | `{ match_kind?, screen?, limit ≤ 200, offset }`                                       | `{ rules[], total }`                         | F03, F04 |
| `kg:senderRules:upsert`                                | create or change one rule; refuses public domains                                           | renderer     | `{ match_kind, match_value, screen?, contact_type? }`                                 | `SenderRule`                                 | F03–F05  |
| `kg:senderRules:delete`                                | remove a rule (unblock)                                                                     | renderer     | `{ id }`                                                                              | `{ deleted: true }`                          | F03      |
| `kg:senderRules:resolve`                               | effective verdict for one address, and why                                                  | renderer     | `{ email }`                                                                           | `{ screen, contact_type, source, rule_id? }` | F04      |
| `suggestion:screen`                                    | accept or block suggestions in bulk, scoped to the sender or its domain, in one transaction | renderer     | `{ suggestion_ids[] ≤ 500, action: 'accept' \| 'block', scope: 'email' \| 'domain' }` | `{ accepted, blocked, rules_written }`       | F02, F03 |
| `suggestion:blockedEmails` / `suggestion:unblockEmail` | kept, re-pointed at `sender_rules`                                                          | renderer     | unchanged                                                                             | unchanged                                    | F03      |

`suggestion:screen` with `accept` runs the existing approval path (`SuggestionWorkflowService`). With `block` it runs the existing dismissal path and writes the rule. Domain scope also dismisses every other pending suggestion from that domain.

### VIP (M3)

| method (IPC channel) | what it does                                                         | who can call | input                    | output       | flow |
| -------------------- | -------------------------------------------------------------------- | ------------ | ------------------------ | ------------ | ---- |
| `kg:contact:setVip`  | set or clear `is_vip`, mirror it to the list cache, emit `kg:change` | renderer     | `{ contact_id, is_vip }` | `{ is_vip }` | F05  |

This is a dedicated channel on purpose. Contact-update Zod schemas are strict and would reject a new key.

### Follow-ups (M6)

| method (IPC channel)        | what it does                                                                   | who can call | input                                                                             | output                                                               | flow |
| --------------------------- | ------------------------------------------------------------------------------ | ------------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---- |
| `kg:followUp:listWaitingOn` | the waiting-on list                                                            | renderer     | `{ older_than_days 1–90 = 3, horizon_days 7–180 = 30, contact_id?, limit ≤ 200 }` | `{ items: [{ contact_id, thread_ref, sent_at, is_vip, task_id? }] }` | F09  |
| `kg:followUp:dismiss`       | "not waiting on this": appends a `follow_up_disposition`                       | renderer     | `{ contact_id, thread_ref }`                                                      | `{ observation_id }`                                                 | F09  |
| `kg:followUp:undoDismiss`   | appends a `clear` that reverses it                                             | renderer     | `{ contact_id, thread_ref }`                                                      | `{ observation_id }`                                                 | F09  |
| `kg:followUp:createTask`    | creates a Task `task_for` the contact, with `awaiting_reply` and `reminder_at` | renderer     | `{ contact_id, thread_ref, remind_at_ms }`                                        | `{ task_id }`                                                        | F09  |

Auto-close: after `EmailMetadataTagWorkflow.runBatch` commits, it hands `FollowUpResolver` the batch's new `from_contact` rows. The resolver completes each open task whose `awaiting_reply` matches `(contact_id, thread_ref)` with an `occurred_at` later than `sent_at`, calling `TaskService.update({ completed: true })`. The task write re-arms `TaskReminderScheduler` through `notifyTaskWrite`, so a reminder that is no longer needed never fires.

### Agent surface (M7, M8): inputs to Epics 71 / 79, not new endpoints

Spark's screens show what a finished agent activity and access UI looks like. They become acceptance input for the planned stories, which keep their spine design:

- **Story 71-6, Agent Activity in plain language (S22):**
  - group by Today / This week / date;
  - one sentence per call ("Claude read 3 contacts", "checked your calendar for 19–26 Oct");
  - entity chips resolved **at render time** from `entity_ids_returned`, with no names stored in the log;
  - a **Failed** badge from `outcome`;
  - filter by access class (read / write / proposal);
  - an entry point from the tray (AD-21 already lists "Agent Activity").
- **Epic 71, per-host grants (S26):**
  - a per-host row showing installed or Active status, as in Spark's "agents on this computer" list (S21);
  - one **level picker** per host that maps to AD-25 tool modes: Off, Read, Propose (default), Direct;
  - a separate toggle for sensitive data classes, which belongs to the redaction rules (AD-22), not to Spark's "meeting notes" toggle.
- **Story 79-1, undo a session:** Spark offers undo per row, but AD-24 limits undo to sessions with direct grants, newest-first, from `before_json`. Keep the spine rule; show "Undo session" on the session group header.
- **Today, before Epic 71:** `src/mcp/audit.ts` logs `{ tool, category, outcome, arg_shape, result_bytes }` without entity ids. AD-25 already adds `entity_ids_returned`. Nothing in this design touches `audit.ts`.

### Background jobs

**None new.** The parts that run on a schedule:

- Gmail header scan, existing; it now fills `direction` and `thread_ref`.
- `TaskReminderScheduler`, from ADR-0050; it fires follow-up reminders.
- `AuditLogService` cleanup, existing; 90-day retention.

The waiting-on list is a query computed on read, so it needs no stored digest and no job.

### Webhooks

None in or out. Gmail is polled by the existing scan (no push), as today.

## The parts that bite

- **Self-address detection decides every direction.** Send-as aliases, Google Workspace domain aliases, group addresses and a second Gmail account the user hasn't linked as a User email all turn outbound mail into `co_recipient` and silently hide waiting-on items. Settings › Accounts must show the self-address list, and the scan should flag a message whose `from` matches the connected account but not any known self address.
- **Backfilling old interactions costs Gmail API quota.** Old rows have `NULL` direction until a rescan. Offer a bounded rescan (last 90 days) behind a button, through the existing scan workflow (Activity Center progress), and don't auto-run it at upgrade.
- **Timestamps are compared as text.** `occurred_at` is ISO text, so `>` and `MAX()` are only correct if every writer uses one format (UTC, `Z`, same precision). Add a writer-side normaliser and a test that rejects offsets.
- **Mass mail.** `MAX_INTERACTION_RECIPIENTS = 25` already drops blasts. Waiting-on should apply a tighter cap: threads where the user wrote to at most 5 people. Otherwise an all-hands email produces 20 follow-ups.
- **Threads change shape.** Gmail threads by subject plus references, and a reply can land in a new thread. A reply in a new thread counts as no reply. Accept it, document it, and let the user dismiss the item.
- **Merges.** When two contacts merge, the loser's `contact_interactions` rows need to count for the survivor. If merge does not re-point them (open question 4), the waiting-on and follow-up readers must read through `merge_history` as ADR-0044 does.
- **Race at auto-close.** A reply can arrive in the same scan batch as the task is created from the renderer. The resolver runs after commit and the task create is its own transaction, so serialise them through the writer (AD-2). A task created after a reply already exists should be refused with `ALREADY_REPLIED`.
- **Rule precedence surprises.** An email-level accept beats a domain block on purpose, because it is how one colleague at a blocked vendor gets through. The resolver must return `source` so the UI can say why a sender was let through.
- **Migrating blocklist state.** A state-moving migration must ship with its reader. If `SuggestionBlocklistService` still reads the old table for one release, newly dismissed senders reappear. Switch the reader and writer in the same PR, and keep the old table read-only until it is dropped.
- **`AuditLog` entities are not hidden.** Nothing keeps `AuditLog` entities out of graph and search surfaces today, and `HIDDEN_ENTITY_TYPES` only lists `Task`. This predates the design, but more agent traffic makes it worse. Add `AuditLog` to `hiddenKinds.ts` when m9 merges, and add it to the exclusion test.
- **GDPR / "remove your data".** `sender_rules` stores addresses of people who are not contacts. It must be covered by data export and by the data wipe, and listed in the privacy panel.
- **Time zones.** "Older than 3 days" is computed in UTC milliseconds; there is no calendar-day logic. Reminder times come from the renderer as absolute milliseconds. `TaskReminderScheduler` already handles sleep, resume and time-zone change.
- **Not applicable:** realtime, multi-tenancy, payment idempotency, email deliverability. The app never sends mail.

## Build order

1. **Vertical slice: "who owes me a reply".** It proves the header pipeline can support a relationship feature.
   - **Screens:** Dashboard "Waiting on" card (Spark S21 "No Reply Yet", S13 Reminders) and a waiting-on chip on the contact page.
   - **Schema:**
     - Migration B (`direction`, `thread_ref`);
     - `threadId` on `EmailHeaderEnvelope`;
     - `SelfAddressPort`;
     - the `INTERNAL_OBSERVATION_TYPES` refactor plus `follow_up_disposition`.
   - **Routes:** `kg:followUp:listWaitingOn`, `kg:followUp:dismiss` and `kg:followUp:undoDismiss`.
   - **Gate:** a scan of a seeded mailbox fixture yields the expected waiting-on rows; a rescan is idempotent and backfills direction.
2. **Follow-up tasks (needs m9 Tasks merged).**
   - **Route:** `kg:followUp:createTask`.
   - **Auto-close:** `FollowUpResolver`.
   - **Field:** `awaiting_reply` on Task.
   - **Reminders:** they fire through the existing scheduler.
   - **Screens:** the "Remind me" button on waiting-on rows, and the task row shows "closes when they reply".
3. **Sender rules (M1, M2, M4, M5).**
   - **Migration A**, with the blocklist reader switch in the same PR.
   - **Resolver:** `SenderVerdictResolver`, wired into the skip cache, classifier and pipeline.
   - **Routes:** `kg:senderRules:*` and `suggestion:screen`.
   - **Screens:**
     - suggestions inbox split Accept ▾ / Block ▾ with an email or domain choice, plus bulk actions (Spark S06, S07);
     - Settings › Senders list with unblock;
     - the verdict line in the contact header ("Classified as mailing list · override").
4. **VIP (M3).**
   - **Migration C.**
   - **Route:** `kg:contact:setVip`.
   - **Screens:** a star toggle in the contact header, a VIP filter in the contacts table, and VIPs first in waiting-on.
5. **Agent screens (M7, M8):** delivered by **Story 71-6, Epic 71 grants and Story 79-1**, with the Spark deltas above added to their acceptance criteria. Nothing is built here outside those stories.
6. **Should rows, in order:**
   - recipes as MCP prompts (Story 32-5 shipped prompts; Epic 81 owns recipes), with "Who owes me a reply", "Prep my next meeting" and "Intros I promised" built on milestones 1–4;
   - a `list-waiting-on` read tool on the agent pack, behind `AgentReadScope`;
   - Meet with (mutual free slots from the calendar plugin);
   - a "since you were away" block on the Dashboard;
   - an ADR for on-device meeting notes before any build.

## Open questions for review

1. **ADR to write: sender rules as a satellite.** It would record that rules keyed by an address live in `sender_rules` while contact decisions stay observations or properties (the ADR-0044 split above). It also needs a decision on whether `suggestion:screen` replaces `suggestion:dismiss` or wraps it.
2. **ADR to write: direction and thread on `contact_interactions`.** This adds a thread id to a table whose header says "opaque refs only". A Gmail thread id is as opaque as the message id already stored, but the rule is written down, so amend it explicitly.
3. **Show subjects or not.** Waiting-on rows without a subject are hard to act on. The options:
   - (a) none (current privacy line);
   - (b) fetch the subject on demand from Gmail at render time and never persist it;
   - (c) store a hash only.

   (b) keeps storage clean but makes a network call per row (AD-11 allowlist, quota).

4. **Merge and `contact_interactions`.** Does `MergeOperationsService` re-point the loser's interaction rows today? If not, read through `merge_history` or re-point on merge. The answer decides whether follow-ups survive a merge.
5. **Outlook mail.** The Outlook plugin syncs contacts only. Waiting-on is Gmail-only until there is an Outlook header scan (Graph `conversationId` would fill `thread_ref`).
6. **Consume Spark's MCP instead of Gmail for some of this?** Spark already knows categories, priority and meeting transcripts for users who run it. As an optional local source it would need a terms check (Spark's ToS counts agent actions as the user's own), a consent entry and a plugin under AD-8. Defer until after milestone 4.

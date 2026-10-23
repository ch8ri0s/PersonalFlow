# Architecture: PersonalFLOW sender screening and follow-ups (Spark's must-have features, rebuilt on the knowledge graph)

Input: `replica/spark/recon.md` and the 8 `must` rows of `replica/spark/features.csv`.
Date: 2026-10-19. Status: **design draft**. Nothing here is built yet.

This is not an email client. It adds the parts of Spark's core loop that are relationship features underneath:

- deciding which senders are people worth keeping;
- marking the people who matter most;
- noticing when someone owes you a reply.

It also lines Spark's agent screens up with the agent program that is already planned.

**Code baseline.** File references are to `dev` (3a282fd0a). The working branch `docs/attio-recon` is 84 commits behind it. Tasks (`TaskService`, `TaskReminderScheduler`, `src/types/kg/hiddenKinds.ts`) exist only on the unmerged `feature/attio-m9-{2,3,4}-*` branches. Milestone 2 (follow-up tasks) depends on them landing.

Hard constraints from the architecture spine (`_bmad-output/planning-artifacts/architecture.md`) and accepted ADRs:

- **AD-1.** The graph is the system of record. New state is entity properties, relations, observations or migration-backed **satellites**. There is no mailbox store.
- **AD-17.** Migrations own the schema. The SQL below is a draft for review that ships as files in `src/database/migrations/`. There is deliberately no `replica/spark/schema.sql`.
- **AD-4, AD-5, AD-6.** IPC is factory-registered and Zod-validated, snake_case behind the bridge and camelCase in React, and returns `ServiceResult`.
- **AD-19.** Domain schedulers, not a job table. This design adds **no** scheduler and reuses `TaskReminderScheduler` (ADR-0050).
- **AD-28 / ADR-0051.** Graph writes emit through the `GraphChangePort` after commit.
- **AD-18, AD-21 to AD-25.** The agent surface already has a spine design: per-host grants, Agent Activity, proposals as the change record, and session undo. Spark's agent screens (S21, S22, S26) feed into it and must not fork it.
- **ADR-0046.** Single-user by construction: no owner columns, no row-level security. Access control is the single writer (AD-2) plus Zod at IPC.
- **Privacy (Story 55.4).** `contact_interactions` stores ids, timestamps and opaque refs only, never a subject, body or address. This design keeps that rule.

## Channel-neutral by design

Email is the first channel, not the only one. Every table, field and route below has to keep working when messages come from Microsoft Teams, Slack, WhatsApp or another chat app, with **no schema change** when a channel is added. Adding a channel means writing a connector, not a migration.

### What is channel-specific and what is not

| concept                         | email form                        | chat form (Teams / Slack / WhatsApp)                                        | neutral name used in this design                |
| ------------------------------- | --------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------- |
| who sent it                     | `From:` address                   | user id, phone number                                                       | **handle** `{ kind, value }`                    |
| who else got it                 | `To:` / `Cc:`                     | chat members, channel members                                               | **audience** + `audience_size`                  |
| the conversation                | Gmail thread / Graph conversation | 1:1 chat, group chat, channel thread (Slack `thread_ts`, Teams reply chain) | **`conversation_ref`**                          |
| one message                     | Message id                        | message id / `ts` / WhatsApp key                                            | `source_ref` (already exists)                   |
| me                              | my addresses and aliases          | my user id per workspace, my phone number                                   | **self identities**, per channel                |
| a whole organisation of senders | domain                            | workspace / tenant, or a business phone prefix                              | **domain** rule (email only for now), see below |
| noise                           | newsletters, notifications        | bots, apps, broadcast lists, large channels                                 | `automated_service`, `mailing_list` (existing)  |

Five rules follow from this table:

1. **`contact_interactions` already fits.** `source` and `interaction_type` are free strings (`ContactInteractionRepository.types.ts:13-16`), so `source = 'teams' | 'slack' | 'whatsapp'` and `interaction_type = 'chat_message' | 'call'` need no migration. Migration B adds only channel-neutral columns: `direction`, `conversation_ref` and `audience_size`. There is no `thread_ref`, `email_*` or `subject` column.
2. **People are resolved by handle, through identities the graph already has.** `Email` (`has_email`), `Phone` (`has_phone`) and `SocialProfile` (`has_social_profile`, with a platform property) already exist. Slack and Teams usually expose a member's email, so most chat senders resolve through `has_email`. WhatsApp resolves through `has_phone` (E.164, via the existing libphonenumber normaliser). A Slack or Teams id without an email becomes a `SocialProfile` with `platform = 'slack' | 'teams'`. **No new entity kind or relation type.**
3. **One envelope, one recorder.** Connectors emit a channel-neutral `MessageEnvelope`. One `InteractionRecorder` turns it into `contact_interactions` rows with direction. Email-only logic stays in the email workflow, which is tag extraction and the job-change hint from a sender's domain.
4. **Timing is per channel.** "No reply after 3 days" is right for email and wrong for chat, where a day of silence already means something. Thresholds are keyed by `interaction_type`, not hard-coded.
5. **A reply anywhere counts, by default.** If I email Ada and she answers on WhatsApp, she has replied. PersonalFLOW models the person, not the mailbox, so the waiting-on rule closes an item on **any** inbound message from that contact, on any channel, after my message. A stricter per-conversation mode stays available as a setting (`reply_scope`).

### `MessageEnvelope` (plugin contract, `src/plugins/core/types.ts`)

```ts
interface MessageEnvelope {
  source: string; // 'gmail' | 'outlook' | 'teams' | 'slack' | 'whatsapp' | …
  interaction_type: 'email' | 'chat_message' | 'call';
  message_ref: string; // stable per-message id → contact_interactions.source_ref
  conversation_ref: string | null; // thread / chat / channel-thread id; null when unknown
  occurred_at: string; // ISO-8601 UTC, normalised by the recorder
  sender: Handle; // { kind: 'email' | 'phone' | 'platform_user', value, platform? }
  audience: Handle[]; // other participants; may be capped by the connector
  audience_size: number; // true size even when `audience` is truncated (large channels)
  conversation_kind: 'thread' | 'direct' | 'group' | 'channel';
}
```

`EmailHeaderEnvelope` is not replaced. The email connectors map it to `MessageEnvelope`, with `to` + `cc` as the audience and the Gmail `threadId` or Graph `conversationId` as `conversation_ref`. `IEmailHeaderEmittingPlugin` keeps working. A new `IMessageEmittingPlugin` is the contract for chat connectors. Like every plugin under AD-8, it receives the `InteractionRecorder` capability and never constructs it.

### How each channel can feed it (verified 2026-10-19; sources and full detail in `channel-feasibility.md`)

| channel      | realistic access                                                                                                                                                                                                    | what it yields                                                                                                                        | catches                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail        | existing header scan                                                                                                                                                                                                | full envelope                                                                                                                         | none new                                                                                                                                                                                                                                                                                                                                                                                        |
| Outlook mail | Microsoft Graph, reusing the Outlook plugin's OAuth (`oauth-core`)                                                                                                                                                  | full envelope (`conversationId`)                                                                                                      | no mail scan exists yet, only contact sync                                                                                                                                                                                                                                                                                                                                                      |
| Teams chats  | Graph delegated `Chat.Read` (user-consentable) on `/me/chats?$expand=members` and `/me/chats/{id}/messages`; same `/common` client as the Outlook plugin plus incremental consent; **work or school accounts only** | 1:1, group and meeting chats; member Entra ids, names and emails; per message sender id, `createdDateTime`, `chatId` (chats are flat) | `body` always comes back, so drop it at the connector; channel messages need admin-consented `ChannelMessage.Read.All`; tenants that limit user consent need publisher verification or admin consent; `$top` ≤ 50, newest first; personal Microsoft accounts have no chat API                                                                                                                   |
| Slack        | user-token OAuth with `im:history`, `mpim:history`, `users:read` + `users:read.email` (`channels:history` / `groups:history` only if asked)                                                                         | DMs, group DMs, threads (`ts`, `thread_ts`), sender user id, member emails via `users.info`                                           | a commercially distributed app not approved for the Marketplace, created or installed from 2025-05-29, gets **1 request/min and ≤ 15 messages per call** on history and replies; per-workspace install with possible owner approval; API Terms treat metadata as API Data: the installing org must authorize storage, retention is minimum-necessary, no LLM training, no bulk export           |
| WhatsApp     | **no official API for personal accounts.** Realistic: the user's own **Export chat** file (ZIP on iOS, Mac, Windows, Web; text on Android), imported locally                                                        | chat name (from the file name), sender as saved in the exporter's contacts or a phone number, timestamps to the minute                | no message ids (derive `message_ref` from a hash of chat, time, sender and line index); date and 12/24-hour format follow the phone's locale and are undocumented; view-once and disappearing messages are missing; batch only. The terms forbid automated access and reverse engineering, so no local-database reading or WhatsApp Web automation; importing your own export is not prohibited |

The design depends only on the envelope. A channel that can't give `conversation_ref` (some exports) still feeds recency and the any-channel reply rule, but not per-conversation waiting-on.

## Must rows covered

| #   | must row (features.csv)                                | where it lands                                                                                                                                               | status today                                                              |
| --- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| M1  | Classify senders as person / notification / newsletter | `ContactClassifier` consults `sender_rules` first; the effective verdict is shown on screening rows and the contact header                                   | classifier exists (4 `ContactType`s); its verdict is never persisted      |
| M2  | User override of a sender's category that sticks       | `sender_rules.contact_type` (email, phone, platform handle or domain)                                                                                        | none                                                                      |
| M3  | Mark a contact as priority (VIP)                       | entity property `is_vip` + `contact_list_cache.is_vip`                                                                                                       | none                                                                      |
| M4  | Screen unknown senders (accept / block)                | the existing suggestions inbox **is** the screener; adds split accept/block, bulk actions and a Blocked senders list                                         | partial: approve/dismiss + `dismissed_email_blocklist` already stick      |
| M5  | Block or accept a whole domain                         | `sender_rules` with `match_kind = 'domain'`                                                                                                                  | none (only the static public-provider list)                               |
| M6  | Follow-up when no reply (waiting-on list)              | `contact_interactions.direction` + `conversation_ref` + `audience_size`, `FollowUpQueryService`, follow-up tasks that auto-close on a reply from any channel | none: interactions carry no direction or thread                           |
| M7  | Agent activity log view with failed state and undo     | **Story 71-6** (Agent Activity, AD-25) + **79-1** (session undo, AD-24); this doc adds Spark's UX deltas only                                                | partial: `AuditLogView` in Settings › Privacy shows MCP calls generically |
| M8  | Per-scope agent access levels                          | **Epic 71** per-host grants (`agent_host_grants`, AD-25); this doc adds the level-picker UX only                                                             | partial: global `mcp_allow_read/write/delete` (to be retired by AD-25)    |

## Stack

There is no new stack. PersonalFLOW's existing stack is the stack: Electron desktop, one encrypted SQLite file, local-first. `package.json` is the version truth.

| layer                            | choice                                                                                                                                      | why                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| app                              | Electron main (Ledger Process) + React renderer                                                                                             | already shipped; AD-2 single writer, AD-3 unprivileged renderer                                   |
| database                         | `better-sqlite3-multiple-ciphers`, encrypted, one file                                                                                      | AD-1 and AD-17; no second store                                                                   |
| data access                      | repositories over `IDatabaseAccess`: new `SenderRuleRepository`, `FollowUpQueryRepository`                                                  | existing pattern; each new repository needs a test (`check:repo-coverage`)                        |
| domain                           | specialists in `src/services/kg/screening/` and `src/services/kg/followups/`                                                                | spine convention: new behaviour goes on a specialist, not a facade                                |
| message input                    | `MessageEnvelope` from any connector → one `InteractionRecorder`; Gmail header scan first, mapped from `EmailHeaderEnvelope` (+ `threadId`) | metadata-only by design; no body on any channel; adding a channel is a connector, not a migration |
| IPC                              | factory handlers in `src/electron/handlers/migrated/`, Zod schemas, typed clients in `src/renderer/src/ipc/`                                | AD-4, AD-5                                                                                        |
| reminders                        | `TaskReminderScheduler` via `TaskService` (follow-up = a Task with `awaiting_reply`)                                                        | ADR-0050; AD-19 forbids another loop                                                              |
| agent surface                    | Epics 71 / 79 / 81 (AD-21 to AD-25)                                                                                                         | already designed; avoids a second consent or activity model                                       |
| payments, email sending, hosting | none                                                                                                                                        | desktop app; it never sends email (unchanged)                                                     |

## Schema

**New satellites: 1** (`sender_rules`).
**Changed tables: 1** (`contact_interactions` gains three nullable, channel-neutral columns and one index).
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

- **Most screened senders never become entities.** Blocking `promo@vendor.io`, a Slack bot or an unknown WhatsApp number must not create a Contact just to carry an observation, because that is the noise the screener exists to keep out.
- **Domains are not entities either.** `acme.com` maps to a Company only sometimes.
- **The question is a hot-path lookup by handle.** Every connector asks "is this handle, or its domain, blocked?" for every envelope. A unique index on `(match_kind, match_value)` answers it in one seek; an observation scan does not.

So rules keyed by a handle live in a satellite. Decisions about a **contact** stay observations or properties: VIP is a property, and follow-up dismissals are observations. A short ADR records the split (open question 1).

### Draft DDL (SQLite; ships as migrations)

```sql
-- Migration A: sender screening rules (M2, M4, M5). Supersedes dismissed_email_blocklist.
CREATE TABLE IF NOT EXISTS sender_rules (
  id            TEXT PRIMARY KEY,
  match_kind    TEXT NOT NULL CHECK (match_kind IN ('email', 'domain', 'phone', 'platform_user')),
  match_value   TEXT NOT NULL,                 -- normalised per kind, see below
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
  CHECK (match_kind <> 'domain' OR instr(match_value, '@') = 0),
  CHECK (match_kind <> 'phone'  OR match_value GLOB '+[1-9]*'),             -- E.164
  CHECK (match_kind <> 'platform_user' OR instr(match_value, ':') > 1)      -- '<platform>:<workspace>/<user id>'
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

`match_value` normalisation lives in one function, `normaliseHandle`, which the resolver and the writer share:

| `match_kind`    | normalised form                                 | example                     |
| --------------- | ----------------------------------------------- | --------------------------- |
| `email`         | trimmed, lowercased                             | `ada@acme.com`              |
| `domain`        | registrable domain, lowercased, no `@`          | `acme.com`                  |
| `phone`         | E.164                                           | `+41791234567`              |
| `platform_user` | `<platform>:<workspace or tenant id>/<user id>` | `slack:T024BE7LD/U012AB3CD` |

The workspace or tenant id is part of the key because Slack and Teams user ids are only unique within one.

```sql
-- Migration B: direction, conversation and audience on interactions (M6).
-- Additive, nullable, channel-neutral: old rows stay valid, and new channels need no further migration.
ALTER TABLE contact_interactions ADD COLUMN direction TEXT
  CHECK (direction IN ('from_contact', 'to_contact', 'co_recipient'));
ALTER TABLE contact_interactions ADD COLUMN conversation_ref TEXT;  -- opaque: Gmail threadId, Graph conversationId,
                                                                    -- Teams chat id, Slack channel+thread_ts, WhatsApp chat hash
ALTER TABLE contact_interactions ADD COLUMN audience_size INTEGER
  CHECK (audience_size IS NULL OR audience_size >= 1);              -- other participants, me excluded
CREATE INDEX IF NOT EXISTS idx_contact_interactions_conversation
  ON contact_interactions (contact_id, conversation_ref, occurred_at)
  WHERE conversation_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contact_interactions_inbound
  ON contact_interactions (contact_id, occurred_at)
  WHERE direction = 'from_contact';                                  -- the any-channel reply check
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

| shape                   | where                                                                            | content                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `is_vip`                | Contact `properties`, written through the property choke point (ADR-0049, draft) | boolean; history via `field_update` observations once ADR-0048 lands                                              |
| `follow_up_disposition` | observation on the Contact                                                       | `{ source, conversation_ref, action: 'dismiss' \| 'clear', reverts_id? }`; latest wins, as with `gap_disposition` |
| `awaiting_reply`        | Task `properties`                                                                | `{ contact_id, source, conversation_ref, sent_at, reply_scope }`; set only by `kg:followUp:createTask`            |

**Internal observation types need one list.** Today only `NOT_GAP_DISPOSITION` keeps internal rows out of `has_observations` filters (`EntityQueryRepository.ts:72`) and delete-impact counts (`EntityLifecycleService.ts:100-104, 175`). Adding `follow_up_disposition` turns that single constant into `INTERNAL_OBSERVATION_TYPES` in `ObservationRepository.ts`, applied at the same sites. That is a small refactor and goes first in milestone 1.

### Sender verdict resolution (M1, M2, M5)

`SenderVerdictResolver.resolve(handle)` takes a `Handle` from any channel and returns `{ screen, contact_type, rule_id?, source }`, with `source` one of `'handle_rule' | 'domain_rule' | 'classifier' | 'none'`. Order:

1. A rule for the exact handle matches (`email`, `phone` or `platform_user`).
2. For email handles only, a domain rule matches. Walk the labels from longest to shortest, so `mail.acme.com` tries `mail.acme.com` and then `acme.com`, stopping at the registrable domain.
3. The classifier verdict, unchanged for email.

Chat channels need their own noise signals in the classifier, all from metadata: the platform's bot or app flag, broadcast lists, channels over the audience cap, and a WhatsApp Business sender label. These are classifier rules, not new schema.

A domain rule does not apply to chat handles. A Slack user whose email is `@acme.com` is screened through that email once the connector resolves it, so a domain block still catches them. A whole-workspace block is deferred (open question 8).

It is wired into three places:

- **The connectors' skip check**, today `GmailScanSkipCache` (it replaces the `blocklist` reason): blocked → skip.
- **`ContactClassifier` / `ContactSuggestionPipeline`:** `contact_type` overrides the classification before `should_create_suggestion` is decided. An `accept` rule forces a suggestion even when the classifier says noise.
- **`SuggestionBlocklistService`:** keeps its public API so that AD-23's "`dismissed_email_blocklist` applies" still holds for agent proposals. Internally it reads and writes `sender_rules`.

Domain rules on public providers (`src/config/publicEmailProviders.ts`) are refused with `PUBLIC_DOMAIN_RULE`. Blocking `gmail.com` would silence half the address book.

### Interaction direction (M6), one recorder for every channel

`EmailMetadataTagWorkflow.collectParticipants` currently merges from, to and cc into one set and records interactions itself. Recording moves to a channel-neutral `InteractionRecorder.record(envelope: MessageEnvelope)` in `src/services/kg/interactions/`. The email workflow and every chat connector call it.

| message sender  | contact appears in                       | `direction`    |
| --------------- | ---------------------------------------- | -------------- |
| a self identity | audience (to/cc, chat or channel member) | `to_contact`   |
| this contact    | sender                                   | `from_contact` |
| someone else    | audience                                 | `co_recipient` |

The rules:

- **Self identities come from a `SelfIdentityPort.forSource(source)`.**
  - Email: the User's `has_email` addresses, from `UserEmailService`.
  - Phone: the User's `has_phone`.
  - Slack / Teams: the connected account's user id, which the connector records at OAuth time as a User `SocialProfile`.

  The port is loaded once per batch. Self identities never become interactions.

- **Handles resolve to contacts through `ContactHandleResolver`.** It generalises `KgContactEmailResolver`: `email` → `has_email`, `phone` → `has_phone` (E.164), `platform_user` → `has_social_profile` with a matching platform. If that fails, it tries the email the platform reported for that user.
- **Audience size is recorded, not a cut-off.** `MAX_INTERACTION_RECIPIENTS = 25` still drops blasts before recording. `audience_size` is stored so that waiting-on can apply a tighter, per-channel cap later without a rescan. For a channel, the size is the member count at fetch time.
- **Email mapping:** `EmailHeaderEnvelope` (`src/plugins/core/types.ts:373`) gains an optional `threadId` and maps to `MessageEnvelope` with `to` + `cc` as the audience. `gmailApiClient.ts:198` already reads the thread id, and `GmailConnector.ts:191` drops it today.

`recordInteraction` changes `ON CONFLICT … DO NOTHING` to fill the new columns only when they are empty:

```sql
INSERT INTO contact_interactions
  (id, contact_id, source, interaction_type, occurred_at, source_ref, direction, conversation_ref, audience_size)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (contact_id, source, source_ref) DO UPDATE SET
  direction        = COALESCE(contact_interactions.direction,        excluded.direction),
  conversation_ref = COALESCE(contact_interactions.conversation_ref, excluded.conversation_ref),
  audience_size    = COALESCE(contact_interactions.audience_size,    excluded.audience_size);
```

Re-scanning a window therefore backfills old rows without moving any timestamp. That keeps Story 55.4's rule that a rescan never moves a timestamp.

### Waiting-on query (M6)

"I wrote to X in conversation C on some channel, and X has not answered since." With `reply_scope = 'contact'` (the default), any inbound message from X on any channel counts. With `'conversation'`, only a message in C counts.

```sql
WITH last_out AS (
  SELECT contact_id, source, interaction_type, conversation_ref, MAX(occurred_at) AS sent_at
  FROM contact_interactions
  WHERE direction = 'to_contact'
    AND conversation_ref IS NOT NULL
    AND interaction_type IN ('email', 'chat_message')        -- calls and meetings are not "waiting"
    AND COALESCE(audience_size, 1) <= :max_audience          -- default 5: 1:1 and small groups only
  GROUP BY contact_id, source, conversation_ref
)
SELECT lo.contact_id, lo.source, lo.interaction_type, lo.conversation_ref, lo.sent_at
FROM last_out lo
JOIN entities e ON e.id = lo.contact_id AND e.deleted_at IS NULL
WHERE lo.sent_at <= CASE lo.interaction_type                 -- per-channel patience
                     WHEN 'chat_message' THEN :cutoff_chat_iso    -- default now - 1 day
                     ELSE :cutoff_email_iso END                   -- default now - 3 days
  AND lo.sent_at >= :horizon_iso                             -- now - horizon_days; old silence is not "waiting"
  AND NOT EXISTS (
    SELECT 1 FROM contact_interactions r
    WHERE r.contact_id = lo.contact_id
      AND r.direction = 'from_contact'
      AND r.occurred_at > lo.sent_at
      AND (:reply_scope = 'contact'
           OR (r.source = lo.source AND r.conversation_ref = lo.conversation_ref)))
ORDER BY lo.sent_at ASC
LIMIT :limit;
```

Meetings and calls count as replies under `'contact'` scope: if you met Ada after emailing her, you aren't waiting on her. They never start a waiting-on item.

`FollowUpQueryService` then:

- drops items whose latest `follow_up_disposition` for `(contact, source, conversation_ref)` is `dismiss`, using the same read-through-merge rule as ADR-0044;
- sorts VIPs first;
- attaches the open follow-up task, if any.

There are no subjects or message text, because none are stored on any channel. A row reads as "You wrote to Ada on Slack on 12 Oct, no reply yet". The open link (Gmail thread, `msteams:` chat, `slack://` thread, WhatsApp chat) comes from a per-connector `ConversationLinkBuilder` at render time. Showing a subject or preview is open question 3.

## API

### Screening and sender rules (M1, M2, M4, M5)

| method (IPC channel)                                   | what it does                                                                                | who can call | input                                                                                  | output                                       | flow     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------- | -------------------------------------------- | -------- |
| `kg:senderRules:list`                                  | page through rules                                                                          | renderer     | `{ match_kind?, screen?, limit ≤ 200, offset }`                                        | `{ rules[], total }`                         | F03, F04 |
| `kg:senderRules:upsert`                                | create or change one rule; normalises the handle; refuses public domains                    | renderer     | `{ match_kind, match_value, screen?, contact_type? }`                                  | `SenderRule`                                 | F03–F05  |
| `kg:senderRules:delete`                                | remove a rule (unblock)                                                                     | renderer     | `{ id }`                                                                               | `{ deleted: true }`                          | F03      |
| `kg:senderRules:resolve`                               | effective verdict for one handle, and why                                                   | renderer     | `{ handle: { kind, value, platform? } }`                                               | `{ screen, contact_type, source, rule_id? }` | F04      |
| `suggestion:screen`                                    | accept or block suggestions in bulk, scoped to the sender or its domain, in one transaction | renderer     | `{ suggestion_ids[] ≤ 500, action: 'accept' \| 'block', scope: 'sender' \| 'domain' }` | `{ accepted, blocked, rules_written }`       | F02, F03 |
| `suggestion:blockedEmails` / `suggestion:unblockEmail` | kept, re-pointed at `sender_rules`                                                          | renderer     | unchanged                                                                              | unchanged                                    | F03      |

`suggestion:screen` with `accept` runs the existing approval path (`SuggestionWorkflowService`). With `block` it runs the existing dismissal path and writes the rule. Domain scope also dismisses every other pending suggestion from that domain.

### VIP (M3)

| method (IPC channel) | what it does                                                         | who can call | input                    | output       | flow |
| -------------------- | -------------------------------------------------------------------- | ------------ | ------------------------ | ------------ | ---- |
| `kg:contact:setVip`  | set or clear `is_vip`, mirror it to the list cache, emit `kg:change` | renderer     | `{ contact_id, is_vip }` | `{ is_vip }` | F05  |

This is a dedicated channel on purpose. Contact-update Zod schemas are strict and would reject a new key.

### Follow-ups (M6)

| method (IPC channel)        | what it does                                                                   | who can call | input                                                                                                                     | output                                                                                               | flow |
| --------------------------- | ------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---- |
| `kg:followUp:listWaitingOn` | the waiting-on list across channels                                            | renderer     | `{ reply_scope: 'contact' \| 'conversation' = 'contact', sources?[], contact_id?, horizon_days 7–180 = 30, limit ≤ 200 }` | `{ items: [{ contact_id, source, interaction_type, conversation_ref, sent_at, is_vip, task_id? }] }` | F09  |
| `kg:followUp:dismiss`       | "not waiting on this": appends a `follow_up_disposition`                       | renderer     | `{ contact_id, source, conversation_ref }`                                                                                | `{ observation_id }`                                                                                 | F09  |
| `kg:followUp:undoDismiss`   | appends a `clear` that reverses it                                             | renderer     | `{ contact_id, source, conversation_ref }`                                                                                | `{ observation_id }`                                                                                 | F09  |
| `kg:followUp:createTask`    | creates a Task `task_for` the contact, with `awaiting_reply` and `reminder_at` | renderer     | `{ contact_id, source, conversation_ref, remind_at_ms }`                                                                  | `{ task_id }`                                                                                        | F09  |

Per-channel patience (`older_than` per `interaction_type`), `max_audience` and the default `reply_scope` are settings in a `followups` category, not request parameters, so the Dashboard card, the contact chip and a future agent tool all agree.

Auto-close: `InteractionRecorder` hands `FollowUpResolver` each committed batch's new `from_contact` rows, **from any connector**. The resolver completes each open task whose `awaiting_reply` matches, meaning same contact and a later `occurred_at`, plus the same `source` and `conversation_ref` when the task's `reply_scope` is `'conversation'`. It calls `TaskService.update({ completed: true })`. The task write re-arms `TaskReminderScheduler` through `notifyTaskWrite`, so a reminder that is no longer needed never fires.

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

- Gmail header scan, existing; it now fills `direction`, `conversation_ref` and `audience_size` through `InteractionRecorder`. Future chat connectors bring their own sync (AD-19: the connector's domain owns its loop) or are import-only (WhatsApp export).
- `TaskReminderScheduler`, from ADR-0050; it fires follow-up reminders.
- `AuditLogService` cleanup, existing; 90-day retention.

The waiting-on list is a query computed on read, so it needs no stored digest and no job.

### Webhooks

None in or out. Gmail is polled by the existing scan (no push), as today.

## The parts that bite

- **Self-identity detection decides every direction.** On email, send-as aliases, Google Workspace domain aliases, group addresses and a second Gmail account not linked as a User email all turn outbound mail into `co_recipient` and silently hide waiting-on items. On chat, the same happens with a second Slack workspace, a second phone number, or a WhatsApp export where your own messages carry your display name instead of your number. Settings › Accounts must list self identities per channel, and each connector should flag a message that comes from the connected account but matches no known self identity.
- **Chat is not email with shorter threads.** A 1:1 chat never ends, so "conversation" means the whole DM. A burst of five messages is one outbound for waiting-on purposes, because `MAX(occurred_at)` per conversation handles it. Reactions and edits must not count as replies; connectors drop them at the envelope. A message that @mentions you in a large channel is not a 1:1 interaction; record it only if `audience_size` is under the cap.
- **The same person on several channels.** Ada's email and her Slack id must resolve to one contact, or "a reply anywhere counts" misses replies. Resolution uses the email Slack and Teams report for a user; anything left unresolved goes to the suggestions inbox like an unknown email sender, where dedup (`DeduplicationConfig`) applies as it does for any new contact.
- **Imported history arrives late and in bulk.** A WhatsApp export can add a year of messages at once. It must not create a flood of waiting-on items or fire reminders for old messages: `horizon_days` bounds the first, and the resolver ignores replies older than the task's `sent_at`. Import runs as a scan workflow with Activity Center progress, not inline.
- **Timestamps from chat sources.** Slack `ts` is epoch seconds with microseconds. Exports use local time without an offset. Everything is normalised to ISO-8601 UTC with `Z` in `InteractionRecorder`, the single writer, before comparison.
- **Backfilling old interactions costs Gmail API quota.** Old rows have `NULL` direction until a rescan. Offer a bounded rescan (last 90 days) behind a button, through the existing scan workflow (Activity Center progress), and don't auto-run it at upgrade.
- **Timestamps are compared as text.** `occurred_at` is ISO text, so `>` and `MAX()` are only correct if every writer uses one format (UTC, `Z`, same precision). Add a writer-side normaliser and a test that rejects offsets.
- **Mass mail and big channels.** `MAX_INTERACTION_RECIPIENTS = 25` already drops blasts. Waiting-on applies a tighter cap through `audience_size` (default 5). Otherwise an all-hands email or a post in a 300-person channel produces dozens of follow-ups.
- **Threads change shape.** Gmail threads by subject plus references, and a reply can land in a new thread. The default `reply_scope = 'contact'` absorbs this, because any later reply from the person closes the item. Under `'conversation'` scope it shows up as no reply; let the user dismiss it.
- **Merges.** When two contacts merge, the loser's `contact_interactions` rows need to count for the survivor. If merge does not re-point them (open question 4), the waiting-on and follow-up readers must read through `merge_history` as ADR-0044 does.
- **Race at auto-close.** A reply can arrive in the same scan batch as the task is created from the renderer. The resolver runs after commit and the task create is its own transaction, so serialise them through the writer (AD-2). A task created after a reply already exists should be refused with `ALREADY_REPLIED`.
- **Rule precedence surprises.** An email-level accept beats a domain block on purpose, because it is how one colleague at a blocked vendor gets through. The resolver must return `source` so the UI can say why a sender was let through.
- **Migrating blocklist state.** A state-moving migration must ship with its reader. If `SuggestionBlocklistService` still reads the old table for one release, newly dismissed senders reappear. Switch the reader and writer in the same PR, and keep the old table read-only until it is dropped.
- **`AuditLog` entities are not hidden.** Nothing keeps `AuditLog` entities out of graph and search surfaces today, and `HIDDEN_ENTITY_TYPES` only lists `Task`. This predates the design, but more agent traffic makes it worse. Add `AuditLog` to `hiddenKinds.ts` when m9 merges, and add it to the exclusion test.
- **GDPR / "remove your data".** `sender_rules` stores email addresses, phone numbers and platform user ids of people who are not contacts. It must be covered by data export and by the data wipe, and listed in the privacy panel.
- **Time zones.** "Older than 3 days" is computed in UTC milliseconds; there is no calendar-day logic. Reminder times come from the renderer as absolute milliseconds. `TaskReminderScheduler` already handles sleep, resume and time-zone change.
- **Not applicable:** realtime, multi-tenancy, payment idempotency, email deliverability. The app never sends mail.

## Build order

1. **Vertical slice: "who owes me a reply".** It proves the header pipeline can support a relationship feature.
   - **Screens:** Dashboard "Waiting on" card (Spark S21 "No Reply Yet", S13 Reminders) and a waiting-on chip on the contact page.
   - **Schema and contracts:**
     - Migration B (`direction`, `conversation_ref`, `audience_size`);
     - `MessageEnvelope`, `InteractionRecorder`, `SelfIdentityPort` and `ContactHandleResolver`, with Gmail as the only producer (mapped from `EmailHeaderEnvelope` + `threadId`);
     - the `INTERNAL_OBSERVATION_TYPES` refactor plus `follow_up_disposition`.
   - **Routes:** `kg:followUp:listWaitingOn`, `kg:followUp:dismiss` and `kg:followUp:undoDismiss`.
   - **Gate:**
     - a scan of a seeded mailbox fixture yields the expected waiting-on rows;
     - a rescan is idempotent and backfills direction;
     - **a contract test feeds hand-written chat `MessageEnvelope`s (a Slack DM, a Teams group chat, a WhatsApp export line) through `InteractionRecorder` and gets correct rows and waiting-on results with no connector code.** This is the proof that the design survives non-email channels before any chat connector exists.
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
5. **A second channel, to prove it for real.** Pick one (open question 9):
   - **Teams chats via Graph** reuses the Outlook plugin's OAuth client and `/common` plumbing, so it is the cheapest live connector to build. It needs `Chat.Read` through incremental consent and works only for work or school accounts; tenants that restrict user consent need publisher verification.
   - **WhatsApp export import** needs no API or vendor approval and covers the channel with no official access.

   Either one is a plugin implementing `IMessageEmittingPlugin`, plus classifier noise rules for that platform. No migration.

6. **Agent screens (M7, M8):** delivered by **Story 71-6, Epic 71 grants and Story 79-1**, with the Spark deltas above added to their acceptance criteria. Nothing is built here outside those stories.
7. **Should rows, in order:**
   - recipes as MCP prompts (Story 32-5 shipped prompts; Epic 81 owns recipes), with "Who owes me a reply", "Prep my next meeting" and "Intros I promised" built on milestones 1–4;
   - a `list-waiting-on` read tool on the agent pack, behind `AgentReadScope`;
   - Meet with (mutual free slots from the calendar plugin);
   - a "since you were away" block on the Dashboard;
   - an ADR for on-device meeting notes before any build.

## Open questions for review

1. **Drafted as [ADR-0055](../../docs/05-implementation/adr/0055-sender-screening-rules-are-a-satellite-keyed-by-handle.md) (Accepted): sender rules as a satellite.** It records that rules keyed by an address live in `sender_rules` while contact decisions stay observations or properties (the ADR-0044 split above). It proposes that `suggestion:screen` wraps `suggestion:dismiss` rather than replacing it, and that all three blocklist readers switch in the migration's PR (`SuggestionBlocklistService`, plus `GmailScanSkipCache` and `ScanSkipCache`, which read the table directly).
2. **Drafted as [ADR-0054](../../docs/05-implementation/adr/0054-interactions-are-channel-neutral-one-envelope-one-recorder.md) (Accepted): interactions are channel-neutral.** It records:
   - `MessageEnvelope` and `InteractionRecorder` as the single interaction write path for every channel;
   - `direction`, `conversation_ref` and `audience_size` on `contact_interactions`;
   - handles resolved through the existing `Email` / `Phone` / `SocialProfile` identities.

   It also amends the table's "opaque refs only" privacy rule explicitly. Two points it adds to this doc: meeting and call rows have `direction = NULL`, so the waiting-on reply check must match them by `interaction_type`, not by `direction`; and the MCP `record-interaction` tool already uses `'message'` where this doc says `'chat_message'`, so one name has to be picked.

3. **Show a subject or preview or not.** Waiting-on rows without one are hard to act on. The options:
   - (a) none (current privacy line);
   - (b) fetch it on demand from the source at render time and never persist it;
   - (c) store a hash only.

   (b) keeps storage clean, but it needs a live API per channel and doesn't work for import-only sources like a WhatsApp export.

4. **Merge and `contact_interactions`.** Answered on `dev`: merges re-home the loser's rows to the survivor and undo moves them back (`src/services/kg/workflows/merge/reassignInteractions.ts`, DW-55 / DW-59), so follow-ups survive a merge without a read-through. Only `follow_up_disposition` observations still need ADR-0044's read-through.
5. **Outlook mail.** The Outlook plugin syncs contacts only. Waiting-on is Gmail-only until there is an Outlook header scan. Graph `conversationId` fills `conversation_ref`, so it is a connector, not a schema change.
6. **Consume Spark's MCP instead of Gmail for some of this?** Spark already knows categories, priority and meeting transcripts for users who run it. As an optional local source it would need a terms check (Spark's ToS counts agent actions as the user's own), a consent entry and a plugin under AD-8. Defer until after milestone 4.
7. **Default `reply_scope`.** ADR-0054 sets `'contact'`: a reply on any channel, or a meeting, closes the item. It matches a person-centred CRM but hides the case "she answered something else and ignored my question". Settled by ADR-0054; `'conversation'` stays available as a setting.
8. **Workspace-level rules for chat.** Should a user be able to block all of an external Slack Connect workspace or Teams tenant? It would add a `workspace` `match_kind`. Deferred until a chat connector exists and shows the need.
9. **Which second channel first.** Teams (live, Graph, admin-consent risk), Slack (live, Marketplace and rate-limit risk), or WhatsApp (import-only, no API risk, the most personal of the three)? Verified in `channel-feasibility.md`:
   - **Slack** doesn't forbid automated access or storing metadata. The real costs are the 1 request/min history limit for non-Marketplace distributed apps, plus the authorization, minimum-retention and no-LLM-training clauses.
   - **WhatsApp** forbids automated or unauthorized access, which is why the design is export-only. Importing your own export raises no terms problem.
   - **Teams** is limited to work or school accounts.

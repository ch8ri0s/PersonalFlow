# ADR-0054: Interactions are channel-neutral: one message envelope, one recorder

**Status:** Accepted
**Date:** 2026-10-19
**PR:** none yet (gates milestone 1 of `replica/spark/architecture.md`)

## Context

The Spark recon asks for a "who owes me a reply" list (waiting-on), with follow-ups that close when the person answers. Today `contact_interactions` (Story 55.4, `src/database/migrations/20260713010000-add-contact-interactions.ts`) answers only "when did I last interact with this contact". It cannot say who wrote to whom or in which conversation:

- **No direction.** `EmailMetadataTagWorkflow.collectParticipants` merges `from`, `to` and `cc` into one set, and `recordEmailInteractions` writes one `('gmail', 'email')` row per resolved contact. Mail I sent to Ada and mail Ada sent to me produce identical rows.
- **No conversation.** `gmailApiClient.ts:198` reads the Gmail thread id and `GmailConnector.ts:191` passes it along, but `EmailHeaderEnvelope` (`src/plugins/core/types.ts:373`) has no field for it, so it is dropped before the workflow.
- **No audience.** `MAX_INTERACTION_RECIPIENTS = 25` (`interactionRecipientCap.ts`) drops blasts, but a 20-person thread and a 1:1 mail are stored the same way, so a waiting-on list would fill up with all-hands mail.

The user also asked that the design survive Microsoft Teams, Slack and WhatsApp, not just email. If each channel adds its own columns (`email_thread_id`, `slack_ts`, …) and its own write path, every new channel becomes a migration plus a second copy of the direction and self-detection logic. The waiting-on rule would then be correct on one channel and wrong on the others.

What already fits, checked on `dev` (ae1af685c):

- `source` and `interaction_type` are free `TEXT` columns (`ContactInteractionRepository.types.ts:10-19`), so new channels need no migration for those.
- The graph already models the identities a chat sender can have: `Email` (`has_email`), `Phone` (`has_phone`) and `SocialProfile` (`has_social_profile`, accepted by `relationSchemas.ts`).
- Idempotency already rests on the unique index `(contact_id, source, source_ref)`, which `recordInteraction` uses with `ON CONFLICT … DO NOTHING`.
- Merges already re-home interaction rows to the survivor (`src/services/kg/workflows/merge/reassignInteractions.ts`, DW-55 / DW-59), and undo moves them back.

Writers of `contact_interactions` on `dev` today: `EmailMetadataTagWorkflow` (Gmail), `CalendarSyncService` (meetings), and the MCP `record-interaction` tool. AD-23 adds agent signal rows (`source = 'agent:<host_id>'`) on proposal approval.

## Decision

### One contract and one write path for message interactions

- **`MessageEnvelope`** is a new plugin contract in `src/plugins/core/types.ts`:

  ```ts
  interface MessageEnvelope {
    source: string;                       // 'gmail' | 'outlook' | 'teams' | 'slack' | 'whatsapp' | …
    interaction_type: 'email' | 'chat_message' | 'call';
    message_ref: string;                  // stable per-message id → contact_interactions.source_ref
    conversation_ref: string | null;      // thread / chat / channel-thread id; null when the source has none
    occurred_at: string;                  // normalised to ISO-8601 UTC with Z by the recorder
    sender: Handle;
    audience: Handle[];                   // other participants; a connector may truncate it
    audience_size: number;                // true count even when `audience` is truncated
    conversation_kind: 'thread' | 'direct' | 'group' | 'channel';
  }
  type Handle = { kind: 'email' | 'phone' | 'platform_user'; value: string; platform?: string };
  ```

  It carries metadata only. Like `EmailHeaderEnvelope` (Epic 46 NFR-EM1), it has no body, snippet, preview or attachment field, and adding one is a review-failing change. Unlike `EmailHeaderEnvelope`, it also has **no subject**.

- **`InteractionRecorder.record(envelopes)`** (`src/services/kg/interactions/`) is the only code that turns a message into `contact_interactions` rows, and the only caller that sets the new columns. The Gmail workflow and every future chat connector call it. Connectors receive it as a capability under AD-8 and never construct it.
- **Email keeps its envelope.** `EmailHeaderEnvelope` gains an optional `threadId` and is mapped to `MessageEnvelope` (`to` + `cc` as the audience, the thread id as `conversation_ref`). `IEmailHeaderEmittingPlugin` keeps working. Email-only logic (tag extraction, the job-change hint) stays in the email workflow. Chat connectors implement a new `IMessageEmittingPlugin`.
- **Event-shaped writers stay as they are.** Calendar meetings (`CalendarSyncService`), the MCP `record-interaction` tool and the AD-23 agent signal rows are not messages: they have no sender and no conversation. They keep calling `ContactInteractionRepository.recordInteraction` and leave the three new columns `NULL`. A guard test asserts that no caller other than `InteractionRecorder` passes `direction`.

### Three nullable, channel-neutral columns

One migration adds them. It is additive, so old rows stay valid:

```sql
ALTER TABLE contact_interactions ADD COLUMN direction TEXT
  CHECK (direction IN ('from_contact', 'to_contact', 'co_recipient'));
ALTER TABLE contact_interactions ADD COLUMN conversation_ref TEXT;   -- opaque, see the privacy amendment
ALTER TABLE contact_interactions ADD COLUMN audience_size INTEGER
  CHECK (audience_size IS NULL OR audience_size >= 1);               -- other participants, me excluded
CREATE INDEX IF NOT EXISTS idx_contact_interactions_conversation
  ON contact_interactions (contact_id, conversation_ref, occurred_at)
  WHERE conversation_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contact_interactions_inbound
  ON contact_interactions (contact_id, occurred_at)
  WHERE direction = 'from_contact';
```

There is no `thread_ref`, `email_*`, `subject` or per-platform column. A new channel is a connector, never a migration.

`direction` is relative to the contact on the row:

| message sender  | contact appears in | `direction`    |
| --------------- | ------------------ | -------------- |
| a self identity | the audience       | `to_contact`   |
| this contact    | the sender         | `from_contact` |
| someone else    | the audience       | `co_recipient` |

`audience_size` is recorded, not used as a cut-off at write time. `MAX_INTERACTION_RECIPIENTS = 25` still drops blasts before recording. Readers apply tighter per-channel caps (waiting-on defaults to 5) without a rescan.

### Fill-only-when-empty upsert

`recordInteraction` changes from `DO NOTHING` to:

```sql
ON CONFLICT (contact_id, source, source_ref) DO UPDATE SET
  direction        = COALESCE(contact_interactions.direction,        excluded.direction),
  conversation_ref = COALESCE(contact_interactions.conversation_ref, excluded.conversation_ref),
  audience_size    = COALESCE(contact_interactions.audience_size,    excluded.audience_size);
```

A rescan backfills the new columns on old rows and never touches `occurred_at`, `interaction_type` or `created_at`. That keeps Story 55.4's rule that a rescan never moves a timestamp. The repository's "a row was inserted" signal (`emitContactInteractionInserted`, used by the relationship-score scheduler) must keep firing on a real insert only, not on a backfill update.

### Handles resolve through identities the graph already has

`ContactHandleResolver` generalises `KgContactEmailResolver`:

| `Handle.kind`   | normalised value                                 | resolves through                                |
| --------------- | ------------------------------------------------ | ----------------------------------------------- |
| `email`         | trimmed, lowercased                              | `has_email` → `Email`                           |
| `phone`         | E.164, via the existing libphonenumber normaliser | `has_phone` → `Phone`                           |
| `platform_user` | `<platform>:<workspace or tenant id>/<user id>`  | `has_social_profile` → `SocialProfile`          |

The workspace or tenant id is part of the key because Slack and Teams user ids are unique only within one. When a `platform_user` does not resolve, the resolver tries the email the platform reported for that user, which is how most Slack and Teams senders will match. A `SocialProfile` for a chat platform stores `platform` and the normalised handle in its properties. **No new entity kind or relation type** is added, so AD-15's closed unions are unchanged. An unresolved sender goes to the suggestions inbox like an unknown email sender, where `DeduplicationConfig` applies.

### Self identities come from a per-source port

`SelfIdentityPort.forSource(source)` returns the set of handles that are "me" for that source:

- email: the User's `has_email` addresses, from `UserEmailService`;
- phone: the User's `has_phone`;
- Slack / Teams: the connected account's user id, which the connector records at OAuth time as a User `SocialProfile`.

The recorder loads it once per batch. A self identity never becomes an interaction row. Settings › Accounts lists self identities per channel, so the user can add a missing alias.

### Default `reply_scope = 'contact'`

The waiting-on rule asks: "I wrote to X in conversation C, and X has not answered since." The default scope is the person, not the mailbox:

- **`'contact'` (default):** any later inbound message from X on any channel closes the item. So does a later meeting or call with X. If I email Ada and she answers on WhatsApp, or we meet, I am not waiting on her.
- **`'conversation'`:** only a later inbound message from X in the same `source` and `conversation_ref` closes it.

The default lives in a `followups` settings category, not in each request, so the Dashboard card, the contact chip and a future agent tool agree. Meeting and call rows carry `direction = NULL` (they come from event-shaped writers), so the reply check under `'contact'` scope matches `direction = 'from_contact' OR interaction_type IN ('meeting', 'call')`, not `direction` alone. Only `email` and `chat_message` rows with `direction = 'to_contact'` and a non-null `conversation_ref` ever **start** an item.

### Amendment to the "opaque refs only" privacy rule

The Story 55.4 header of `20260713010000-add-contact-interactions.ts` says rows store only "the contact id, source, interaction type, timestamp, and an opaque source ref (Gmail messageId / calendar externalId). No subject, body, or email address is ever persisted here." This ADR amends that rule, and the new migration's header restates it in full:

> Rows store the contact id, source, interaction type, timestamp, an opaque per-message ref (`source_ref`), an opaque per-conversation ref (`conversation_ref`), the direction relative to the contact, and the audience size as a count. No subject, body, preview, address, phone number, platform user id or participant list is ever persisted here.

- A `conversation_ref` is as opaque as the `source_ref` already stored: a Gmail `threadId`, a Graph `conversationId`, a Teams chat id, a Slack `channel` + `thread_ts`, or a hash of the chat for a WhatsApp export.
- Direction and audience size are derived facts about a message, not content.
- Participant handles are used during resolution and then discarded. They never reach this table.
- The original migration's comment is not edited, because shipped migrations are fixed forward. The amendment lives in the new migration and in this ADR.

## Consequences

- Adding Teams, Slack or WhatsApp is a plugin that implements `IMessageEmittingPlugin`, plus classifier noise rules for that platform. There is no migration, no new entity kind, and no second copy of the direction logic.
- Milestone 1's gate can prove the design before any chat connector exists: a contract test feeds hand-written `MessageEnvelope`s (a Slack DM, a Teams group chat, a WhatsApp export line) through `InteractionRecorder` and checks the rows and the waiting-on result.
- **Self-identity gaps decide every direction.** A send-as alias, a Workspace domain alias, a second Gmail account, a second Slack workspace or a WhatsApp export that shows my display name instead of my number turns outbound messages into `co_recipient` and hides waiting-on items. Connectors should flag a message that comes from the connected account but matches no known self identity.
- **A wrong direction is sticky.** Fill-only-when-empty means adding a missing alias later does not correct rows already written as `co_recipient`. Correcting them needs an explicit repair: clear `direction` for that source and window, then rescan. That repair is triggered from the self-identity settings, not by every scan.
- **Old rows have `NULL` direction until a rescan**, and a rescan costs Gmail API quota. It is offered as a bounded rescan (last 90 days) behind a button, through the existing scan workflow with Activity Center progress. It does not run automatically at upgrade.
- **Timestamps are compared as text.** `occurred_at` stays ISO-8601 `TEXT` as shipped, so `>` and `MAX()` are correct only when every writer uses one format. `InteractionRecorder` normalises Slack `ts` (epoch seconds with microseconds) and export local times to UTC with `Z`. A test rejects offsets. The event-shaped writers must follow the same format.
- **Merge collisions lose the new columns.** `reassignInteractions` leaves a loser row on the loser when the survivor already holds the same `(source, source_ref)`. If only the loser's copy had a direction, that direction is not carried over. This is rare (the same message resolved to two contacts that are then merged) and is accepted.
- `platform_user` lookups read `SocialProfile` properties, which have no index. That is fine with no chat connector yet. A live Slack or Teams connector should add an expression index in its own migration.
- The interaction-type vocabulary needs one exported constant. The MCP `record-interaction` tool already accepts `'message'` (`recordInteraction.ts:21`). Before milestone 1 ships, either the recorder uses `'message'` or the tool's value is renamed to `'chat_message'`, with existing rows migrated. Two names for one thing would split the per-channel patience settings.
- Showing a subject or preview on waiting-on rows stays out of scope (open question 3 of the architecture doc). This ADR keeps the table metadata-only on every channel.

## Alternatives considered

- **Per-channel columns or tables** (`email_thread_id`, `slack_ts`, a `chat_interactions` table). Rejected: every channel becomes a migration, and the waiting-on query would have to union several shapes.
- **One write path per connector.** Rejected: direction and self-detection would be copied into each connector and drift. The recorder is the one place they are tested.
- **Replacing `EmailHeaderEnvelope` with `MessageEnvelope`.** Rejected: tag extraction and the job-change hint need the subject and email-only fields, and calendar events are already adapted into it. A mapping keeps both contracts honest.
- **Routing calendar, MCP and agent rows through the recorder.** Rejected: they have no sender or conversation, so the recorder would need a second, envelope-less mode. They stay on the repository and leave the columns `NULL`.
- **New entity kinds for chat identities** (`SlackUser`, `WhatsAppNumber`). Rejected: `Email`, `Phone` and `SocialProfile` already cover them, and AD-15 makes every new kind a reviewed change for no gain.
- **`DO UPDATE` that overwrites the new columns.** Rejected: a partial rescan with a missing self identity could downgrade a correct `to_contact` to `co_recipient`. Fill-only-when-empty never makes a row worse, at the cost of the explicit repair above.
- **`reply_scope = 'conversation'` as the default.** Rejected as the default: Gmail can put a reply in a new thread, and a person who answered on another channel, or whom I met, would still show as owing a reply. It stays available as a setting, at the cost of hiding the case "she answered something else and ignored my question".
- **Storing participant handles or a subject hash.** Rejected: either one makes the table a contact-graph or content store, which the Story 55.4 privacy rule exists to prevent.

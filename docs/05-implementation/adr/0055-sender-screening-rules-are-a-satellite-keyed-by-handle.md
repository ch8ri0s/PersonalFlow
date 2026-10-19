# ADR-0055: Sender screening rules are a satellite keyed by handle

**Status:** Proposed
**Date:** 2026-10-19
**PR:** none yet (gates milestone 3 of `replica/spark/architecture.md`)

## Context

The Spark recon's must rows M1, M2, M4 and M5 need four sender decisions to stick:

- accept a sender, so it becomes a suggestion even when the classifier calls it noise;
- block a sender, so the scan skips it;
- override a sender's category (`business_contact`, `personal_contact`, `automated_service`, `mailing_list`);
- do any of these for a whole domain.

ADR-0054 makes senders channel-neutral, so the same decisions apply to a phone number (WhatsApp) or a Slack or Teams user, not only to an email address.

What exists on `dev` (ae1af685c):

- **`dismissed_email_blocklist`** (migrations `20260211000000`, `20260214100000` for `COLLATE NOCASE`, `20260406120000` for `reason`). It has columns `id`, `email`, `dismissed_at` (`TEXT`, `datetime('now')`), `dismissed_by`, `suggestion_id` and `reason`, with a unique index on `email`. It can only block, only email addresses, and only exactly.
- **One writer and three readers.** `SuggestionBlocklistService` (`src/services/kg/workflows/suggestionApproval/`) writes it, from `SuggestionWorkflowService`'s dismiss and bulk-dismiss paths, and reads it for `suggestion:blockedEmails` / `suggestion:unblockEmail`. Two scan caches read it **directly with their own SQL**: `GmailScanSkipCache.loadBlocklist` (`src/plugins/gmail/services/GmailScanSkipCache.ts:166`) and `ScanSkipCache` (`src/services/kg/integrations/scanning/ScanSkipCache.ts:144`). Both preload every row into an in-memory map with skip reason `'blocklist'`.
- **AD-23** states that "`dismissed_email_blocklist` applies" to agent proposals, so the agent path depends on the blocklist's behaviour, not on the table name.
- **`ContactClassifier`** produces one of the four `ContactType`s, but its verdict is never persisted and the user cannot override it.
- **`src/config/publicEmailProviders.ts`** (`PUBLIC_EMAIL_PROVIDERS`, `isPublicEmailProvider`) is the static list of consumer mail domains. `CompanyExtractionService` already computes a registrable base domain.

ADR-0044 settled that **user dispositions** are immutable observations on an entity, read latest-wins. A sender rule looks like a disposition, so this ADR has to say why it is stored differently.

## Decision

### One satellite, `sender_rules`

A migration creates it. It ships in `src/database/migrations/` (AD-17), follows the recent satellite conventions (`TEXT` UUID ids, `INTEGER` epoch milliseconds UTC), and has no owner column (ADR-0046):

```sql
CREATE TABLE IF NOT EXISTS sender_rules (
  id            TEXT PRIMARY KEY,
  match_kind    TEXT NOT NULL CHECK (match_kind IN ('email', 'domain', 'phone', 'platform_user')),
  match_value   TEXT NOT NULL,              -- normalised by normaliseHandle, see below
  screen        TEXT CHECK (screen IN ('accept', 'block')),
  contact_type  TEXT CHECK (contact_type IN
                  ('business_contact', 'personal_contact', 'automated_service', 'mailing_list')),
  reason        TEXT NOT NULL CHECK (reason IN
                  ('user_dismissed', 'user_blocked', 'user_accepted', 'user_reclassified', 'migrated_blocklist')),
  suggestion_id TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  CHECK (screen IS NOT NULL OR contact_type IS NOT NULL),       -- a rule must decide something
  CHECK (screen IS NOT 'block' OR contact_type IS NULL),        -- a blocked sender has no category
  CHECK (match_kind <> 'domain' OR instr(match_value, '@') = 0),
  CHECK (match_kind <> 'phone' OR match_value GLOB '+[1-9]*'),  -- E.164
  CHECK (match_kind <> 'platform_user' OR instr(match_value, ':') > 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sender_rules_match ON sender_rules (match_kind, match_value);
CREATE INDEX IF NOT EXISTS idx_sender_rules_screen ON sender_rules (screen, updated_at DESC);
```

- **One rule per handle.** The unique index makes "accept" and "block" for one handle mutually exclusive. Changing a decision is an upsert on `(match_kind, match_value)`, and unblocking deletes the row.
- **One normaliser.** `normaliseHandle` is shared by the writer and the resolver, and its handle forms match ADR-0054's `ContactHandleResolver`:

  | `match_kind`    | normalised form                                   | example                     |
  | --------------- | ------------------------------------------------- | --------------------------- |
  | `email`         | trimmed, lowercased                               | `ada@acme.com`              |
  | `domain`        | registrable domain, lowercased, no `@`            | `acme.com`                  |
  | `phone`         | E.164, via the existing libphonenumber normaliser | `+41791234567`              |
  | `platform_user` | `<platform>:<workspace or tenant id>/<user id>`   | `slack:T024BE7LD/U012AB3CD` |

  The registrable domain reuses `CompanyExtractionService`'s base-domain logic, moved to a shared helper, so `mail.acme.co.uk` and the domain rule agree on `acme.co.uk`.

- **`ON DELETE` choices.** `suggestion_id` is `SET NULL`, because the rule outlives the suggestion. Rules are not tied to entities, so deleting a contact does not unblock its address.

### Why this is not an ADR-0044 observation

The split is: **decisions about a handle live in `sender_rules`; decisions about a contact stay observations or properties.** VIP (`is_vip`) is a Contact property, and follow-up dismissals are `follow_up_disposition` observations, as ADR-0044 prescribes. Sender rules differ for three reasons:

- **Most screened senders never become entities.** Blocking `promo@vendor.io`, a Slack bot or an unknown WhatsApp number must not create a Contact just to carry an observation. That Contact is exactly the noise the screener exists to keep out, and it would then appear in search, dedup candidates and graph views.
- **Domains are not entities either.** `acme.com` maps to a Company only sometimes, and never for a vendor the user has never dealt with.
- **The lookup is by handle, on the hot path.** Every envelope from every connector asks "is this handle, or its domain, ruled?". The question is keyed by the handle, which an observation (keyed by `entity_id`) cannot answer without first resolving an entity that usually does not exist. The scan caches preload the rules, as they preload the blocklist today, and the unique index serves the single-handle reads (`kg:senderRules:resolve`, upsert).

Rules do not need ADR-0044's history. There is no undo-of-undo and no continuity rule: the latest decision is the row, and the previous state is restored by changing or deleting the row.

### Verdict resolution

`SenderVerdictResolver.resolve(handle)` returns `{ screen, contact_type, rule_id?, source }`, with `source` one of `'handle_rule' | 'domain_rule' | 'classifier' | 'none'`. Order:

1. A rule for the exact handle (`email`, `phone` or `platform_user`).
2. For email handles only, a domain rule. The resolver walks labels from longest to shortest (`mail.acme.com`, then `acme.com`) and stops at the registrable domain.
3. The classifier's verdict, unchanged.

An exact-handle rule beats a domain rule on purpose: an `accept` on one colleague's address is how that person gets through a blocked vendor domain. `source` is returned so the UI can say why. Domain rules do not apply to chat handles directly. A Slack user whose reported email is `@acme.com` is screened through that email once ADR-0054's resolver has it.

It is wired in three places:

- **Scan skip checks** (`GmailScanSkipCache`, `ScanSkipCache`): a `block` verdict skips the sender. This replaces the `'blocklist'` skip reason's source.
- **`ContactClassifier` / `ContactSuggestionPipeline`:** `contact_type` overrides the classification before `should_create_suggestion` is decided, and an `accept` rule forces a suggestion.
- **`SuggestionBlocklistService`:** keeps its public API (`addToBlocklist`, `isEmailBlocked`, `getBlockedEmails`, `removeFromBlocklist`), so AD-23's "the blocklist applies" still holds for agent proposals. Internally it reads and writes `sender_rules` with `match_kind = 'email'`.

### `dismissed_email_blocklist` is superseded by a state-moving migration that ships with its readers

The same migration that creates `sender_rules` copies the blocklist into it:

```sql
INSERT INTO sender_rules (id, match_kind, match_value, screen, reason, suggestion_id, created_at, updated_at)
SELECT id, 'email', lower(trim(email)), 'block',
       CASE WHEN reason = 'user_dismissed' THEN 'user_dismissed' ELSE 'migrated_blocklist' END,
       suggestion_id,
       COALESCE(CAST(strftime('%s', dismissed_at) AS INTEGER), CAST(strftime('%s', 'now') AS INTEGER)) * 1000,
       COALESCE(CAST(strftime('%s', dismissed_at) AS INTEGER), CAST(strftime('%s', 'now') AS INTEGER)) * 1000
FROM dismissed_email_blocklist
WHERE true                                   -- disambiguates INSERT … SELECT … ON CONFLICT in SQLite
ON CONFLICT (match_kind, match_value) DO NOTHING;
```

- **The reader and writer switch lands in the same PR as the migration.** That covers all three readers, not just the service: `SuggestionBlocklistService`, `GmailScanSkipCache.loadBlocklist` and `ScanSkipCache`. If any of them still read the old table for one release, a sender dismissed after the upgrade would reappear in that scan.
- `dismissed_by` is not carried over (ADR-0046, single user). The `COALESCE` keeps a row whose `dismissed_at` does not parse from failing `created_at NOT NULL` and aborting the migration.
- `ON CONFLICT … DO NOTHING` makes the copy safe to re-run.
- The old table stays in place, read by nothing and written by nothing, and a later migration drops it (fix forward). A guard test asserts that no `src/` file outside `src/database/migrations/` names `dismissed_email_blocklist` once the switch lands.
- `suggestion:blockedEmails` and `suggestion:unblockEmail` keep their channel names and shapes, re-pointed at `sender_rules`.
- **`suggestion:screen` wraps the existing paths rather than replacing them.** `suggestion:dismiss` and `suggestion:bulkDismiss` stay, and behave as "block, sender scope". The new bulk `suggestion:screen` (`action: 'accept' | 'block'`, `scope: 'sender' | 'domain'`) runs the existing approval path (`SuggestionWorkflowService`) for `accept` and the existing dismissal path for `block`, writes the rules, and does it all in one transaction.

### Domain rules on public providers are refused

`kg:senderRules:upsert` and `suggestion:screen` with `scope: 'domain'` refuse any domain for which `isPublicEmailProvider` is true, with error code `PUBLIC_DOMAIN_RULE`. The check runs after normalisation, so `googlemail.com` and subdomains of a listed provider are caught too. Blocking `gmail.com` would silence half the address book in one click, and accepting it would let every newsletter sent from a consumer address through. An exact-address rule on a public-provider address is allowed.

## Consequences

- Screening works the same way for email, phone and platform handles. A future chat connector gets block, accept and override with no schema change.
- **`sender_rules` stores addresses, phone numbers and platform user ids of people who are not contacts.** That is new personal data outside the graph. It must be covered by data export and the data wipe ("remove your data" clears the table) and listed in the privacy panel. It is the one place where this design stores a raw handle, and it exists only because the user asked for that handle to be remembered.
- The skip caches still preload every rule into memory once per scan. That is fine at today's blocklist sizes. If rules reach tens of thousands, the caches should switch to per-handle indexed lookups, which the unique index already supports.
- Rule precedence (exact handle over domain) can surprise a user who blocked a domain and still sees one sender from it. The `source` field on the verdict, shown in the contact header and the Senders list, is the mitigation.
- Domain rules apply only to email. A whole Slack Connect workspace or Teams tenant cannot be blocked until a `workspace` `match_kind` is added. That would be a CHECK change, and so a table rebuild, and is deferred until a chat connector shows the need (open question 8 of the architecture doc).
- A rule has no history. "When did I block this?" is answered by `created_at` / `updated_at` only, and an unblock leaves no trace. That is accepted: the history question is about the contact, which ADR-0044 already covers.
- The classifier's own verdict is still not persisted. Only the user's override is. The contact header computes the effective verdict on read.

## Alternatives considered

- **Observations on the Contact (ADR-0044 shape).** Rejected: most screened senders have no Contact, domains are not entities, and the lookup key is the handle. Creating placeholder Contacts would push noise into the graph that the screener exists to keep out.
- **Hidden placeholder entities per handle (an ADR-0050 hidden kind).** Rejected: it adds a kind to AD-15's closed union and drags rules into soft-delete, merge and dedup machinery they do not need, only to store a two-column decision.
- **Widening `dismissed_email_blocklist` in place** (add `match_kind`, `screen`, `contact_type`). Rejected: the table name and `email` column would then lie about their content, and the new CHECKs need a table rebuild anyway. A new table plus a copy is the same migration cost with an honest schema.
- **Switching readers one release after the migration.** Rejected: a state-moving migration whose readers lag lets newly dismissed senders reappear, because the old readers no longer see new writes.
- **Separate tables per decision** (`sender_blocks`, `sender_accepts`, `sender_overrides`). Rejected: a handle could be both blocked and accepted, and the resolver would need precedence rules across tables instead of one row per handle.
- **Allowing public-provider domain rules behind a confirmation.** Rejected: the blast radius is the whole address book, and the useful case (one sender at `gmail.com`) is already served by an exact-address rule.

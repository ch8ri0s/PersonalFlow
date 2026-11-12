---
name: use-personalflow
description: >-
  Use the PersonalFLOW MCP server to read and maintain the user's personal CRM
  knowledge graph — look up contacts, see how people are connected, find paths
  and mutual connections, add contacts and notes, find what is missing or stale
  in their records, and clean up duplicates. Use when the user asks about their
  contacts, their network, who they know at a company, how they know someone,
  or wants to record someone they just met.
metadata:
  version: 2.0.4
---

# Using PersonalFLOW

PersonalFLOW is a local-first, privacy-focused CRM built on a knowledge graph.
Everything is **entities** (Contact, Company, Note, …) joined by typed
**relations**, with **observations** recording how each fact was learned. The
whole graph lives in an encrypted SQLite database on the user's machine — none
of it is on a server, and none of it leaves the machine unless you put it in
your reply.

Treat the graph as the user's memory of their own relationships. It is small,
personal, and hand-curated: precision matters far more than volume.

## Before anything else

Call `crm-summary` once at the start of a session about the user's network. It
returns totals, recent additions, top tags and data-quality metrics — enough to
know whether you are working with 40 contacts or 4,000, which changes how you
should search.

For "what am I missing" or data-cleanup questions, call `gap-analysis`: with a
`contact_id` it lists that contact's gaps, without one it returns the same
counts and prioritized list as the app's What to Fix view. It is the only
definition of missing data; do not invent your own.

## Access levels

Tools are grouped into three consent categories, each independently switchable
by the user in **PersonalFLOW → Settings → Integrations → AI Agent Access →
What assistants may do**:

| Category | Default | Covers |
|---|---|---|
| `read` | on | Search, lookup, traversal — never modifies |
| `write` | on | Create and update contacts, notes, relations |
| `delete` | **off** | Soft-delete contacts, remove relations |

**A tool you cannot see is a tool the user switched off.** If a task needs a
tool that is not on this connection, do not report a broken server and do not
look for a workaround — say plainly which category is disabled, and offer
either to turn it on under Settings → Integrations → AI Agent Access → What
assistants may do, or to make the change in the app directly. The master switch
(`mcp_enabled`) is off by default, so a connection existing at all means the
user opted in deliberately.

**`MCP_DISABLED` means the user turned agent access off.** Every tool re-checks
the master switch on each call, so a tool that worked a moment ago can return an
error whose JSON carries `"code": "MCP_DISABLED"`. Stop calling tools, tell the
user agent access is off, and do not retry until they turn it back on.

Every call you make is recorded in PersonalFLOW's audit log — scope only, never
contact data. The user can see what you looked at.

**While the PersonalFLOW app is open, this server is read-only.** The app is
the only process allowed to write the database. If it was open when this
server started, `write` and `delete` tools are missing from the connection and
audit entries are not recorded; if it opened later, those tools refuse with a
message saying so. Either way, the fix is closing the app, not changing
Settings.

## Tools

| Tool | Access | Description |
|---|---|---|
| `add-contact` | write | Create a new contact in PersonalFLOW with optional company, tags, and notes. Handles duplicate checking and company creation in one call. |
| `add-note` | write | Add a markdown note to a PersonalFLOW contact. Creates a Note entity with a .md file on disk. |
| `delete-contact` | delete | Soft-delete a PersonalFLOW contact (restorable from the app). Without confirm:true it only previews the cascade impact (relations ended, observations retained). |
| `find-contacts` | read | Search PersonalFLOW contacts by name, email, company, tag, or free text. |
| `get-contact` | read | Get a full contact profile from PersonalFLOW — all fields, relationships, and markdown notes. |
| `propose-contact` | write | Queue a person you discovered (e.g. an email correspondent) as a suggestion the user reviews in PersonalFLOW's Suggestions view. Applies the app's noise filter and dedup; never creates the contact directly. |
| `record-interaction` | write | Record an email, meeting, call or message with a contact so PersonalFLOW's 'last contacted' stays current. Idempotent per source_ref; stores no message content. |
| `update-contact` | write | Update one or more fields on an existing PersonalFLOW contact. |
| `common-connections` | read | Find entities connected to BOTH given PersonalFLOW entities — shared contacts, companies, or tags. |
| `find-path` | read | Find how two PersonalFLOW entities are connected — returns relationship paths between them (e.g. contact → company → contact). |
| `get-relations` | read | List the relationships of a PersonalFLOW entity (contact, company, …), optionally filtered by direction. |
| `query-entities` | read | Query PersonalFLOW knowledge-graph entities by type with optional name/company filters. Returns compact entity summaries. |
| `search-graph` | read | Hybrid full-text + semantic search across the PersonalFLOW knowledge graph (contacts, companies, notes, …). Returns ranked entity summaries with scores. |
| `crm-summary` | read | Get an overview of your PersonalFLOW CRM — total contacts, companies, relationships, recent additions, top tags, and data quality metrics. |
| `find-duplicates` | read | List candidate duplicate PersonalFLOW contacts as scored pairs. Read-only: the user merges them in the app. |
| `gap-analysis` | read | Report what PersonalFLOW does not know. Gap types: missing_email, missing_phone, missing_company_relation, missing_linkedin, stale_interaction (no interaction in 90 days), orphan (no relations), incomplete_role. With contact_id: that contact's open gaps, highest severity first. Without: per gap type {total, open} counts and a page of contacts with open gaps, prioritized — the same figures as the app's What to Fix list. Gaps the user dismissed or snoozed are left out (open excludes them, total counts them). Like What to Fix, the list skips a contact whose only open gap is missing_linkedin and that has no role or company; it still counts in missing_linkedin and appears per contact. Read-only, deterministic, no AI. |
| `get-network` | read | Show who a PersonalFLOW contact knows — direct connections (depth 1) or extended network (depth 2). |
| `link-contacts` | write | Create a typed relationship between two PersonalFLOW contacts with optional context. |
| `remove-relation` | delete | Remove a relationship between entities. With ended_on it marks the relationship as ended on that date (history preserved); without it the relation is soft-deleted as a correction. |

## Choosing the right lookup

The two search tools are not interchangeable:

- **`find-contacts`** — you have a name, email, company or tag. Structured,
  Contact-only, exact-ish. This is the default.
- **`search-graph`** — you have a *topic* and not a name: "who do I know in
  fintech", "anyone who mentioned sailing". Hybrid full-text + semantic across
  every entity type including notes, returns ranked summaries with scores.

Once you have an ID, `get-contact` returns the full profile — all fields,
relationships and markdown notes — in one call. Prefer it over stitching
together `get-relations` and `find-contacts` results.

For the network questions:

- `get-network` — "who does Ada know?" (depth 1 direct, depth 2 extended)
- `find-path` — "how am I connected to Ada?" Returns the actual chain,
  e.g. contact → company → contact.
- `common-connections` — "who do Ada and Grace both know?" The tool to reach
  for when the user is looking for a warm introduction.

## Writing to the graph

**Use `add-contact` rather than composing primitives.** It handles duplicate
checking and company creation in the same call, so it will not quietly create a
second Ada Lovelace or a duplicate company node. Adding a contact by hand
through `link-contacts` and `update-contact` skips those protections.

Never invent field values. If you do not know someone's company or title, leave
it out — an empty field is recoverable, a wrong one propagates into every
future lookup and looks exactly like a fact the user recorded themselves.

`add-note` writes a real markdown file to disk alongside the Note entity, so
notes are durable and readable outside the app. Prefer one substantive note over
several fragments.

## Keeping the CRM current from email

When you also have an email tool on this connection, you are the bridge the
user chose instead of an in-app mailbox scan. Two tools exist for exactly that,
and the `triage-inbox` prompt walks through them:

- **`record-interaction`** — the user exchanged mail (or met, or called) with a
  contact who is already in the graph. Pass the message date and the message
  id as `source_ref`; the call is idempotent, so logging the same message twice
  is harmless, and it stores no subject, body or address. This is what keeps
  "last contacted" honest in the app.
- **`propose-contact`** — a correspondent who is *not* in the graph. It queues
  a suggestion the user reviews and approves in the app, after the same noise
  filter and dedup the in-app scan applies. **Do not use `add-contact` for
  people you discovered on your own**: the user confirms every AI-derived
  contact before it enters the graph. Reserve `add-contact` for people the user
  asked you to add.

Work from headers. Skip newsletters, notifications and noreply aliases without
comment, and never pass a company you inferred from a domain as fact.

## Relations end; they are rarely deleted

This is the distinction most worth getting right. When someone leaves a job or a
relationship lapses:

- **`remove-relation` with `ended_on`** marks the relation ended on that date.
  The history is preserved — the user can still see that Ada worked at Bletchley
  from 1939 to 1945. **This is almost always what you want.**
- **`remove-relation` without `ended_on`** soft-deletes the relation as a
  *correction* — it asserts the relationship was never true.

Deleting a relation because it ended destroys exactly the history that makes a
CRM worth keeping. Only omit `ended_on` when the relation was genuinely a
mistake.

## Deleting needs confirmation

`delete-contact` is a deliberate two-step. Called without `confirm: true` it
**does not delete** — it returns the cascade impact (relations ended,
observations retained). Always run the preview, show the user what will be
affected, and only pass `confirm: true` after they agree. Deletes are soft and
restorable from the app, but the user should still be the one deciding.

There is no merge tool. When you spot duplicates, present the candidates and
let the user merge them in PersonalFLOW's duplicate review — do not imitate a
merge with `update-contact` and `delete-contact`.

## Prompts

| Prompt | Description |
|---|---|
| `just-met-someone` | Record a new contact you just met — creates contact, adds how-we-met context, links to company and mutual connections. |
| `triage-inbox` | Reconcile recent email with the CRM — log exchanges with known contacts, propose new correspondents for review, skip newsletters and bots. Needs an email tool alongside PersonalFLOW. |
| `who-is-this` | Pull up everything you know about a person — full profile, relationships, notes, and how you are connected. |
| `weekly-review` | Review your PersonalFLOW contacts and surface what needs attention — duplicates, orphans, and profile gaps from gap-analysis. |

## Reporting back

The user knows these people. Answer with names and specifics, not counts:
"Grace Hopper — you met her at the 2024 compiler workshop, she is at Eckert-
Mauchly" beats "found 1 matching contact". When a lookup returns nothing, say
so plainly and offer to search more broadly with `search-graph` rather than
silently returning an empty result.

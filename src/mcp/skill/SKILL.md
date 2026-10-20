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

Every tool has a class. Today the user switches two consent categories in
**PersonalFLOW → Settings → AI Agent Access**:

| Category | Default | Covers |
|---|---|---|
| `read` | on | `read` tools — search, lookup, traversal; never modifies |
| `write` | on | `write` and `propose-only` tools — create, update, end, propose |

No tool deletes a contact or a relation, and none merges contacts: those
happen in the app. `update-contact` can remove values you list — the emails,
phones and tags you pass replace the existing ones.

**Every tool in the table below is always listed, whatever the user allowed.**
Consent is checked on each call: a tool in a switched-off category answers
with an error saying it was disabled in Settings. When that happens, do not
report a broken server and do not look for a workaround — say plainly which
category is off, and offer either to raise it in Settings → AI Agent Access or
to make the change in the app directly. A tool name that is not in the table
is refused with `NOT_AVAILABLE_TO_HOSTS`. The master switch (`mcp_enabled`) is
off by default, so a connection existing at all means the user opted in
deliberately.

Every call you make is recorded in PersonalFLOW's audit log — scope only, never
contact data. The user can see what you looked at.

**While the PersonalFLOW app is open, this server is read-only.** The app is
the only process allowed to write the database. Non-read tools then refuse
with a message saying so, and audit entries are not recorded. The fix is
closing the app, not changing Settings.

## Tools

| Tool | Class | Description |
|---|---|---|
| `find-contacts` | read | Search PersonalFLOW contacts by name, email, company, tag, or free text. |
| `get-contact` | read | Get a full contact profile from PersonalFLOW — all fields, relationships, and markdown notes. |
| `add-contact` | write | Create a new contact in PersonalFLOW with optional company, tags, and notes. Handles duplicate checking and company creation in one call. |
| `update-contact` | write | Update one or more fields on an existing PersonalFLOW contact. |
| `add-note` | write | Add a markdown note to a PersonalFLOW contact. Creates a Note entity with a .md file on disk. |
| `record-interaction` | write | Record an email, meeting, call or message with a contact so PersonalFLOW's 'last contacted' stays current. Idempotent per source_ref; stores no message content. |
| `propose-contact` | propose-only | Queue a person you discovered (e.g. an email correspondent) as a suggestion the user reviews in PersonalFLOW's Suggestions view. Applies the app's noise filter and dedup; never creates the contact directly. |
| `get-network` | read | Show who a PersonalFLOW contact knows — direct connections (depth 1) or extended network (depth 2). |
| `link-contacts` | write | Create a typed relationship between two PersonalFLOW contacts with optional context. |
| `remove-relation` | write | End a relationship between entities on the date it ended (ended_on, required). History is preserved for point-in-time queries. Deleting a relation is done in the app, not here. |
| `find-duplicates` | read | List candidate duplicate PersonalFLOW contacts as scored pairs. Read-only: the user merges them in the app. |
| `crm-summary` | read | Get an overview of your PersonalFLOW CRM — total contacts, companies, relationships, recent additions, top tags, and data quality metrics. |
| `gap-analysis` | read | Report what PersonalFLOW does not know. Gap types: missing_email, missing_phone, missing_company_relation, missing_linkedin, stale_interaction (no interaction in 90 days), orphan (no relations), incomplete_role. With contact_id: that contact's open gaps, highest severity first. Without: per gap type {total, open} counts and a page of contacts with open gaps, prioritized — the same figures as the app's What to Fix list. Gaps the user dismissed or snoozed are left out (open excludes them, total counts them). Like What to Fix, the list skips a contact whose only open gap is missing_linkedin and that has no role or company; it still counts in missing_linkedin and appears per contact. Read-only, deterministic, no AI. |
| `search-graph` | read | Hybrid full-text + semantic search across the PersonalFLOW knowledge graph (contacts, companies, notes, …). Returns ranked entity summaries with scores. |
| `query-entities` | read | Query PersonalFLOW knowledge-graph entities by type with optional name/company filters. Returns compact entity summaries. |
| `get-relations` | read | List the relationships of a PersonalFLOW entity (contact, company, …), optionally filtered by direction. |
| `find-path` | read | Find how two PersonalFLOW entities are connected — returns relationship paths between them (e.g. contact → company → contact). |
| `common-connections` | read | Find entities connected to BOTH given PersonalFLOW entities — shared contacts, companies, or tags. |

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

## Relations end; they are not deleted here

When someone leaves a job or a relationship lapses, call **`remove-relation`
with `ended_on`**: it marks the relation ended on that date and keeps the
history — the user can still see that Ada worked at Bletchley from 1939 to
1945. `ended_on` is required; a call without it is refused with
`INVALID_INPUT` and changes nothing.

If a relation was simply wrong (it was never true), do not end it: tell the
user, who corrects it in the app.

## No deletes, no merges

There is no delete tool and no merge tool. When the user wants a contact
removed, or you spot duplicates, present what you found and let the user act
in PersonalFLOW — deleting there, or merging in the duplicate review. Do not
imitate a merge or a delete with `update-contact`.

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

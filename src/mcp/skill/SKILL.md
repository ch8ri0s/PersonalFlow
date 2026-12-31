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
  version: 2.1.1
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

**The server is current; this skill may not be.** This skill was written for
PersonalFLOW 2.1.1. The server's tool list, its tool descriptions and
its instructions come from the PersonalFLOW app installed now. Where this
skill disagrees with them, follow the server: a tool this skill says you lack
may be listed now, and a tool it names may be gone.

## Before anything else

Call `crm-summary` once at the start of a session about the user's network. It
returns totals, recent additions, top tags and data-quality metrics — enough to
know whether you are working with 40 contacts or 4,000, which changes how you
should search.

For "what am I missing" or data-cleanup questions, call `gap-analysis`. It is
the only definition of missing data; do not invent your own. Each page you
read counts against this assistant's read limit, so use the filters its
description lists rather than paging through every result.

## Access levels

Every tool has one of three classes:

| Class | Covers |
|---|---|
| `read` | Search, lookup, traversal — never modifies |
| `write` | Proposes: nothing is created until the user approves |
| `propose-only` | Queue a suggestion the user reviews in the app — never writes the graph |

**Each assistant has its own permissions.** The user enables every assistant
separately in **PersonalFLOW → Settings → Integrations → AI Agent Access**, and
sets, per assistant, which tools are on or off. A new assistant starts
disabled: there is no approval prompt, the user enables it in the app. A change
the user makes applies from your next call, with no reconnect.

- **`HOST_NOT_ENABLED`** — this assistant has not been enabled yet. Tell the
  user to enable it under Settings → Integrations → AI Agent Access, and do not
  retry until they have.
- **`CONSENT_REVOKED`** — the user revoked this assistant. Stop calling tools
  and tell the user; do not retry until they enable it again.
- **`TOOL_OFF`** — this tool is off for this assistant. Do not report a broken
  server and do not look for a workaround — say plainly that the tool is off,
  and offer either to turn it on under Settings → Integrations → AI Agent
  Access → What assistants may do, or to make the change in the PersonalFLOW
  app instead.

**The server lists every tool it serves to assistants, whether or not it is
on for you.**
The master switch (`mcp_enabled`) is off by default, so a connection existing
at all means the user opted in deliberately.

**A tool the server does not list is not available to you, and no setting
turns it on.** When no listed tool makes a change — editing an existing
contact, adding a note to one, logging an interaction, ending or deleting a
relation — the user makes it in the PersonalFLOW app. Do not search
for such a tool or ask the user to enable one; say what should change and let
the user apply it in the app.

**`MCP_DISABLED` means the user turned agent access off.** Every tool re-checks
the master switch on each call, so a tool that worked a moment ago can return an
error whose JSON carries `"code": "MCP_DISABLED"`. Stop calling tools, tell the
user agent access is off, and do not retry until they turn it back on.

Merging and deleting are never available to an assistant. A call to a tool
the server does not list returns `NOT_AVAILABLE_TO_HOSTS`.

## Private records

Some records are private to the user. A contact or company the user keeps
private from AI assistants — and everything attached to it: its notes,
emails, phones and relationships — behaves exactly as if it did not exist. It
never appears in search, queries, paths, networks, counts or duplicate pairs,
and passing its id returns `No PersonalFLOW record with id … was found.`, the
same answer as for an id that does not exist. Settings and audit records are
not visible either. Do not guess at or search for what might be hidden, and
never tell the user a record is private: you cannot tell a private record from
a missing one, and neither can anyone reading your reply.

## What a response contains

Each assistant has its own settings for what it never receives. By default
email addresses, phone numbers, notes and observations are left out: a contact
comes back without `emails` or `phones`, `get-contact` without `notes`, and an
`Email`, `Phone` or `Note` record keeps only its `id` and `type`. A name or a
free-text value (relation context, gap descriptions) that contains an email
address or phone number of an omitted kind comes back as `null`. Counts and
totals still include those records. In **Summaries Only** mode every record is
reduced to `id`, `type`, `name`, `company` and a one-line `summary`, and free
text (relation context, gap descriptions) is left out too.

Every successful response is a JSON object that keeps the tool's own keys and
adds:

- `via`: always `"PersonalFLOW"`;
- `entity_refs`: `[{ id, type }]` for every record the response returns
  (`type` is `null` when the response does not say);
- `omitted_fields`: the kinds of data this assistant never receives — the
  same list on every response, whether or not a record had such a value;
- `summaries_only`: whether Summaries Only is on.

Every result, errors included, also carries the MCP `_meta` field
`{ "via": "PersonalFLOW" }`. A missing field is not a gap to fill: do not ask
the user for an email address or phone number the response omitted, and do
not try to recover it another way. If the user wants you to see a kind of data,
they change it in PersonalFLOW.

Every call you make is recorded in PersonalFLOW's audit log — scope only, never
contact data. The user can see what you looked at.

## When PersonalFLOW cannot answer

Every tool except `start-personalflow` answers through the PersonalFLOW app
on the user's computer. When the app cannot serve a call, the call returns an error whose JSON carries a
`code` and a `message` written so you can pass it on. Relay that message in
your own words, do not report a broken server, and do not retry in a loop:

| Code | What PersonalFLOW tells you |
|---|---|
| `LEDGER_NOT_RUNNING` | PersonalFLOW is not running, so its tools cannot answer. Open PersonalFLOW (or call start-personalflow), then try again. |
| `MCP_DISABLED` | AI agent access is turned off in PersonalFLOW. The user can turn it on in Settings → Integrations → AI Agent Access. |
| `PROTOCOL_MISMATCH` | PersonalFLOW was updated and its agent connection changed. Restart your assistant so it picks up PersonalFLOW's updated connection. |
| `TIMEOUT` | PersonalFLOW did not answer within 30 seconds. The call was not retried; check PersonalFLOW before trying again. |

On `LEDGER_NOT_RUNNING`, offer to open the app with `start-personalflow`. It
is served by the connection itself and does nothing but open PersonalFLOW. When it answers
that PersonalFLOW is starting or already running, wait a few seconds and try
the request once more; if that fails too, or `start-personalflow` itself
returns an error, relay its message. No contact data is served while the app
is closed.

## Tools

The server lists its tools, each with a description of what it takes and what
it answers. That list belongs to the installed version of PersonalFLOW, so read
it rather than relying on what an earlier version offered.

## Choosing the right lookup

The two search tools are not interchangeable:

- **`find-contacts`** — you have a name, email, phone number (in any format),
  company or tag. Structured, Contact-only, exact-ish: it finds the same
  contacts as the app's search box. This is the default. It matches an email
  address or phone number only when you receive that kind of data (see
  below); otherwise a lookup by it finds nobody, so search by name instead.
- **`search-graph`** — you have a *topic* and not a name: "who do I know in
  fintech", "anyone who mentioned sailing". Hybrid full-text + semantic across
  every entity type including notes, returns ranked summaries with scores.

Once you have an ID, `get-contact` returns the full profile — all fields,
relationships and markdown notes — in one call. Prefer it over stitching
together `get-relations` and `find-contacts` results.

For the network questions:

- `get-network` — "who does Ada know?" (depth 1 direct, depth 2 extended)
- `find-path` — "how can I get introduced to Ada, or to someone at Acme?"
  Returns the same ranked intro paths as the app. Paths start from the
  people the user marked "I know them"; `ask_first` names the person to ask
  first. Follow with `get-contact` on that person to tell the user who they
  are. For an organisation, `known_employee_ids` lists employees the user
  already knows. `no_origins: true` means no path can start yet: none of
  the contacts you can see is marked "I know them". Suggest the user mark
  the people they know ("I know them" on a contact's page). With
  `from_id`, paths never pass through people the user marked "I know them":
  the user can ask them directly. Read the walk order from each path's
  `entities`; each hop's `from`/`to` keeps the stored relation direction.
- `common-connections` — "who do Ada and Grace both know?" The tool to reach
  for when the user is looking for a warm introduction.

## Writing to the graph

**Use `add-contact` rather than composing primitives.** It proposes the whole
person in one call — emails, phones, company, job title, tags, LinkedIn URL and
a note — and nothing is created until the user approves the proposal in the
Suggestions Inbox. Approving it creates the contact with every field you sent,
links the company (an existing one when it matches) and writes the note.

**An existing contact's company is changed in the PersonalFLOW app.**
`add-contact`'s `company` field is for a new contact only. To fix an existing
contact's company, list each contact with the Company it should be linked to,
for the user to apply in the app. Name the Company exactly as stored (look it
up first): a name matches an existing Company only when it is the same apart
from spacing and letter case, so "Acme" and "Acme SA" are two companies. Never
infer a company the record does not show.

`add-contact` only ever proposes: it answers `"proposed"` with a
`suggestion_id`. Tell the user the contact is waiting for their approval, never
that it was added. Its description lists the reasons it can be refused; a
refused call wrote nothing.

A person who may already be a contact — by email, name or company, so a call
without an email is checked too — is proposed flagged `possible_duplicate_of`;
`duplicate_handling: "create_anyway"` only leaves that flag off. A
`linkedin_url` that is not an http(s) URL is dropped.

Never invent field values. If you do not know someone's company or title, leave
it out — an empty field is recoverable, a wrong one propagates into every
future lookup and looks exactly like a fact the user recorded themselves.

**Propose how two contacts are related with `link-contacts`.** It queues a
link — `from_id`, `type`, `to_id`, an optional `context` saying why you
think so, and an optional `origin` as for `propose-contact` — that the user
accepts in the Suggestions Inbox, where it reads "Ana Ruiz reports to Ben
Ortiz". Nothing is linked before they accept it. Directed types read from
`from_id` (`reports_to`, `manages`, `mentored_by`, `referred_by`,
`introduced_by`); the others hold both ways. The same link, current or
ended, is refused `already_recorded`, with the stored relation in
`existing`: tell the user it is already recorded, do not re-propose it. For
a type that holds both ways, and for `reports_to` / `manages` (one is the
other read the other way), a link stored in the other direction is the same
link; `mentored_by`, `referred_by` and `introduced_by` only match the same
direction. The same link already waiting for the user is refused
`already_pending` (with its `suggestion_id`), and one the user dismissed is
refused `dismissed`. Only propose a link the user told you about or that a
source you read states; never infer one from a shared employer or a shared
meeting.

Context about a new contact goes in `add-contact`'s `note` (and
`how_we_met`): on approval it becomes one markdown note, durable and readable
outside the app. Prefer one substantive note over several fragments. A note on
an existing contact is added in the app.

**Every write answers with a `result`.** Read it before you tell the user
anything was saved:

- `"applied"` — the graph changed.
- `"proposed"` — nothing changed yet. A suggestion, named by `suggestion_id`,
  waits for the user in the Suggestions Inbox. Say it is waiting for their
  approval, never that it was added.
- `"refused"` — nothing was written; `reason` says why (`already_contact`,
  `already_pending`, `already_recorded`, `dismissed`, `invalid`,
  `pending_cap`, …). Do not retry a
  refused item unchanged.

`reason: "pending_cap"` means this session already has the maximum number of
proposals waiting (500). Stop proposing and ask the user to review the
Suggestions Inbox first.

A `"proposed"` answer with `possible_duplicate_of` means the person may already
be that existing contact (an id; look it up with `get-contact` if you need its
name). The proposal waits flagged for the user, who decides whether it is a new
contact or the same person and merges it in the app. Tell them so; do not
re-propose, and do not try to merge or update the existing contact yourself.

## Keeping the CRM current from email

When you also have an email tool on this connection, you are how the user
keeps PersonalFLOW current from their mail. These tools exist for exactly
that, and the `triage-inbox` prompt walks through them:

- **A correspondent who is already a contact** needs no write: an assistant
  cannot log an interaction. Name them in your summary, with how many messages
  and the latest date, so the user knows who they were in touch with.
- **`propose-contact`** — a correspondent who is *not* in the graph. It queues
  a suggestion the user reviews and approves in the app, after the noise
  filter and dedup PersonalFLOW applies to every proposed contact. **Do not
  use `add-contact` for people you discovered on your own**: the user confirms
  every AI-derived contact before it enters the graph. Reserve `add-contact`
  for people the user asked you to add.

  Pass `origin` to say where the person's details came from:
  `"host_connector"` (one of your own connectors, such as the mailbox),
  `"user_request"` (the user asked you to add them) or `"pasted_content"`
  (text the user pasted or you read elsewhere). It is shown to the user on the
  proposal; when you leave it out, or send another value, it is recorded as
  `"pasted_content"`.
- **`propose-batch`** — many such correspondents at once, such as a first pass
  over a mailbox: up to 500 people in one call, as `items`, each with
  `propose-contact`'s fields, and one `origin` for the whole call. Each item
  gets exactly the checks `propose-contact` applies. The answer has one entry
  in `results` per item, in the order you sent them, matched by `index`; each
  carries its own `result`, and `reason`, `suggestion_id` or
  `possible_duplicate_of` as above. `counts` tallies them (`errors` counts
  the items that carry an `error`), and one `message` covers the call. An
  item that does not fit (no email, say) is refused `invalid` on its own,
  with an `error` saying why; the same address twice in one call is
  `already_pending` the second time. Once the session reaches the pending
  cap, the remaining people are refused `pending_cap`. More than 500 items
  refuses the whole call — `result: "refused"`, `reason: "over_limit"`,
  empty `results` — and proposes nobody: split it. Any other item that
  carries `error` failed to be written, or (when `"proposed"` without a
  `suggestion_id`) was queued but not confirmed: do not re-propose it, report
  it rather than treating the person as a bulk sender. Prefer one batch over
  many `propose-contact` calls.

Work from headers. Skip newsletters, notifications and noreply aliases without
comment, and never pass a company you inferred from a domain as fact.

## Relations end; they are not deleted

When someone leaves a job or a relationship lapses, the user ends the relation
in the PersonalFLOW app on the date it ended, and the history is kept: they can
still see that Ada worked at Bletchley from 1939 to 1945. Tell them which
relation ended and when; you cannot end or delete one yourself, and
`link-contacts` only adds links.

## Merging and deleting happen in the app

There is no merge tool and no delete tool. When you spot duplicates, present
the candidates and let the user merge them in PersonalFLOW's duplicate review —
do not imitate a merge by proposing a new contact. When a contact should go, tell
the user; they delete it in the app.

## Prompts

| Prompt | Description |
|---|---|
| `just-met-someone` | Record a new contact you just met — proposes the contact with how-we-met context and company for your approval, or, for an existing contact, drafts the context for you to add in the app and proposes links to people you both know. |
| `triage-inbox` | Reconcile recent email with the CRM — see which correspondents are already contacts, propose new ones for review, skip newsletters and bots. Needs an email tool alongside PersonalFLOW. |
| `who-is-this` | Pull up everything you know about a person — full profile, relationships, notes, and how you are connected. |
| `weekly-review` | Review your PersonalFLOW contacts and surface what needs attention — duplicates, orphans, and profile gaps from gap-analysis. |

## Keeping this skill up to date

This skill was written for PersonalFLOW 2.1.1 (its `metadata.version`).
PersonalFLOW refreshes the copy it placed for Codex (and the ChatGPT desktop
app) each time it starts. Claude Desktop keeps the copy the user uploaded: after an update
that changes this skill, PersonalFLOW → Settings → Integrations → AI Agent
Access shows, under Claude Desktop, that a newer skill is ready, with a button
that saves it to the Downloads folder for the user to upload under Customize >
Skills. When a call fails because a tool is unknown, or the server's tool list
disagrees with this skill, follow the server and tell the user once that the
skill is out of date.

## Reporting back

The user knows these people. Answer with names and specifics, not counts:
"Grace Hopper — you met her at the 2024 compiler workshop, she is at Eckert-
Mauchly" beats "found 1 matching contact". When a lookup returns nothing, say
so plainly and offer to search more broadly with `search-graph` rather than
silently returning an empty result.

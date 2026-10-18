# Recon map: Attio (web, plus iOS/Android/macOS clients)

Scope: whole-product survey (data model, records, lists, views, email/calendar, enrichment, automation, AI, reports, admin)
For: PersonalFLOW gap analysis. This is not a standalone clone. The goal is to borrow UX patterns and features that fit a single-user, local-first, knowledge-graph desktop CRM.
Date: 2026-10-17
Method: clean-room, **public sources only**. That means the help center, developer docs, pricing, changelog, legal pages and review sites, read one page at a time. No login, no JS bundles, no network capture. Everything is paraphrased. `[?]` marks an inference or a gap in the docs.

> **Why public-only.** The user chose to include their own Attio account. Attio's terms limit customers to internal business use and forbid derivative works (Services Agreement cl. 4.1(a), 4.4(c)) and reverse engineering (cl. 4.4(a)). The Acceptable Use Policy (cl. 4.12 and 4.13) bans competing or benchmarking _Integrations_. PersonalFLOW is a CRM, so we followed the replica rule and dropped the account step. Any future Attio API importer would be an "Integration" under cl. 4.12 and 4.13. Check the legal pages yourself before relying on this; it is not legal advice.

Raw research notes (session scratch, not committed): `attio-help.md` (help center), `attio-api.md` (public API), `attio-market.md` (pricing, changelog, terms, reviews).

## Sources

| #   | source                  | URL                                                                                            | notes                                                                                                                                                 |
| --- | ----------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | help center             | https://attio.com/help                                                                         | About 75 articles: data model, records, lists, views, email and calendar, call intelligence, workflows, sequences, Ask Attio, imports, apps, settings |
| 2   | public API docs         | https://docs.attio.com (index: /llms.txt)                                                      | REST reference, attribute types, value history, upsert, merge, filtering, webhooks (34 events), SDK, SQL, MCP                                         |
| 3   | pricing                 | https://attio.com/pricing                                                                      | Free / Plus $35–44 / Pro $79–99 / Enterprise; object, record and report caps; credits                                                                 |
| 4   | changelog               | https://attio.com/changelog                                                                    | Apr 2025 to Sep 2026: call recorder, then dev platform, then AI (Ask Attio, MCP, agentic workflows, formula attributes)                               |
| 5   | marketing site          | https://attio.com                                                                              | Pitches "agentic revenue" and "Universal Context": one graph that people and agents share                                                             |
| 6   | legal                   | https://attio.com/legal/services-agreement, /legal/acceptable-use, /legal/terms-and-conditions | Terms constraints above                                                                                                                               |
| 7   | app stores              | iOS App Store, Google Play (com.attio)                                                         | iOS rating 3.5 from 30 ratings; iPad runs the phone layout; Android redesigned in May 2026                                                            |
| 8   | reviews                 | G2 (about 4.4–4.5), Capterra (3.8, n=8), Reddit                                                | Praise: flexible model, fast setup, UI. Complaints: reporting, dedup, credits, "last interaction" counts email only, mobile                           |
| 9   | third-party walkthrough | supademo.com/blog/how-to-set-up-attio-for-beginners                                            | Onboarding order only; unconfirmed                                                                                                                    |

## Core loop

Email and calendar sync auto-creates People and Companies with interaction history. You then shape that data into objects, attributes and **lists** (pipelines with entry-level stages), and work it from table or kanban **views** and a 360° **record page**.

PersonalFLOW's equivalent: sources (Gmail headers, calendar, Apple/Outlook contacts, LinkedIn) feed a deduplicated knowledge graph that you explore by contact, company and network.

## Screens

| ID  | screen                                        | route / how to reach                 | purpose                     | key components                                                                                                                                                                                                    | states seen                                          |
| --- | --------------------------------------------- | ------------------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| S01 | Sign-in                                       | app.attio.com                        | Authenticate                | Google SSO, email one-time code, SAML (Enterprise)                                                                                                                                                                | expired code, bounce error, mobile code-only         |
| S02 | Onboarding wizard [?]                         | sign up                              | Create a workspace          | name, handle, logo, connect mailbox or skip, use case, invite                                                                                                                                                     | pending verification                                 |
| S03 | App shell                                     | always                               | Navigation                  | sidebar (Home, Notifications, Tasks, Notes, Emails, Calls, Reports, Sequences, Workflows, Favorites with folders, Records, Lists, Chats); page ⋮, Ask Attio button, help ?                                        | permission-dependent menus                           |
| S04 | Home                                          | sidebar                              | Daily start page            | upcoming meetings (Prep, Ask Attio), my tasks due or overdue, AI chat box                                                                                                                                         | empty (no meetings or tasks)                         |
| S05 | Command palette                               | ⌘K                                   | Quick actions               | 30+ actions, upcoming meetings with RSVP and recorder toggle, Tab hands the query to the AI                                                                                                                       | no results                                           |
| S06 | Search                                        | `/`                                  | Find records                | matches name, email, domain, phone, ID, socials                                                                                                                                                                   | email and meeting bodies not searchable              |
| S07 | Notifications inbox                           | sidebar                              | Alerts and requests         | Notifications tab, Requests tab (email access, delegation) with Accept/Deny                                                                                                                                       | empty                                                |
| S08 | Object all-records page                       | Records → object                     | Browse an object            | view dropdown, Filter, Sort, View settings, Import/Export, + New, Share                                                                                                                                           | unsaved view changes bar; read-only                  |
| S09 | Table view                                    | view → Table                         | Spreadsheet work            | column reorder/resize/hide, lookup columns, calculation footer, hover preview/comment, range copy-paste, presence per cell                                                                                        | enriched cells lilac; formula frozen after downgrade |
| S10 | Kanban view                                   | view → Kanban                        | Pipeline board              | status columns, configurable cards, multi-select drag, time-in-stage (red past target), per-stage totals, confetti, "No status" column                                                                            | requires a status attribute; collapsed               |
| S11 | Record preview panel                          | hover row/card → preview             | Peek                        | highlights, recent activity, tasks, previous/next, expand                                                                                                                                                         | —                                                    |
| S12 | Record page                                   | click a record                       | 360° view                   | header actions (email, list, note, workflow, task, sequence); Details sidebar plus Lists section; tabs Overview (6 highlights), Activity, Emails, Calls, Files, Notes, Tasks, relationship tabs; Comments sidebar | configure needs admin                                |
| S13 | Configure page mode                           | record ⋮ → Configure page            | Per-object layout           | highlights picker, tab add/remove/reorder, sections, action order                                                                                                                                                 | some tabs locked                                     |
| S14 | Activity tab and Log activity                 | record → Activity                    | Timeline and manual logging | event-type toggles, log call or custom activity, log meeting                                                                                                                                                      | beta, Plus+                                          |
| S15 | Merge dialog                                  | record ⋮ → Merge                     | Dedup                       | pick a duplicate, swap precedence (right side wins), merge                                                                                                                                                        | People/Companies only; new ID minted                 |
| S16 | "Updates required" dialog                     | saving an edit that breaks a rule    | Validation                  | required-field inputs                                                                                                                                                                                             | closing discards the edit                            |
| S17 | List page                                     | Lists → list                         | Pipeline workspace          | same views plus list attributes, Share, + Add (`e`)                                                                                                                                                               | no access hides the list                             |
| S18 | Create list flow                              | + next to Lists                      | New list                    | template gallery or scratch → object → name → view → access                                                                                                                                                       | —                                                    |
| S19 | List settings                                 | list ⋮                               | Configure a list            | parent object, emoji, attributes, permissions, templates, import history                                                                                                                                          | changing the parent object loses data                |
| S20 | Object settings                               | Workspace settings → Objects         | Schema                      | tabs Attributes, Configuration (nouns, icon, slug), Permissions, Rules, Templates, Import history                                                                                                                 | admin only                                           |
| S21 | Create attribute modal                        | Attributes → Create, or from a view  | Add a field                 | name, description, type picker, AI autofill, required/unique/default                                                                                                                                              | option delete can't be undone                        |
| S22 | Formula editor                                | attribute → Formula                  | Computed field              | function panel, `{` insert, autosuggest, record preview, inline errors with AI Fix, AI composer                                                                                                                   | Pro+                                                 |
| S23 | Activities and schemas                        | Settings → Data → Activities         | Custom event types          | schemas with inheritance, attributes                                                                                                                                                                              | Pro+ beta                                            |
| S24 | Templates settings                            | object/list → Templates              | Creation forms              | ordered attribute picker; shown as tabs on the create form                                                                                                                                                        | Pro+                                                 |
| S25 | CSV import wizard                             | Import/Export → Import CSV           | Bulk create/update          | upload → map (auto-map, create attribute, dedup policy) → review values → preview per object → run with progress                                                                                                  | draft, running, cancelled, failed; background        |
| S26 | Import history                                | settings                             | Resume or manage imports    | drafts, share draft link, cancel/delete                                                                                                                                                                           | —                                                    |
| S27 | Reports / dashboards                          | sidebar → Reports                    | Analytics                   | dashboard list, draggable report tiles                                                                                                                                                                            | empty: "Create first report"                         |
| S28 | Report builder                                | dashboard → + Add report             | Build a chart               | type (Insight, Historical, Funnel, Time in stage, Stage changed), source, metric, group by, segment by, filters, chart type, goal line                                                                            | unsaved edits are private                            |
| S29 | Report drill-down                             | click a data point                   | Underlying records          | contributing records, calculated table, CSV export                                                                                                                                                                | —                                                    |
| S30 | Emails (drafts / templates / outbox / failed) | sidebar → Emails                     | Outgoing mail               | queued previews, cancel, failure reasons                                                                                                                                                                          | no inbox or sent folder                              |
| S31 | Email composer                                | `c`, record header                   | Send one or many            | to/cc/bcc, alias, template, `{` variables with fallbacks, signature, mass-send toggle                                                                                                                             | recipient caps                                       |
| S32 | Record Emails tab                             | record → Emails                      | Synced threads              | thread list, AI summaries and labels, share, request access, open ticks                                                                                                                                           | metadata-only or subject-only visibility             |
| S33 | Calls list and call page                      | sidebar → Calls                      | Recordings                  | player, transcript (click to seek), speakers and talk time, summary, insight templates, chapters, share link                                                                                                      | Pro+; processing/failed                              |
| S34 | Insight template editor                       | Calls → Insight Templates            | Define AI call outputs      | presets per role, sections (prompt and format), preview on a past call                                                                                                                                            | draft, published, archived                           |
| S35 | Notes page and note editor                    | sidebar → Notes, `n`                 | Rich notes                  | slash blocks, @members and @records, linked calendar event, templates, co-editing                                                                                                                                 | —                                                    |
| S36 | Tasks page and create-task modal              | sidebar → Tasks, `t`                 | Tasks                       | natural-language due date, @record, @assignee, sort/filter/group, show completed                                                                                                                                  | empty                                                |
| S37 | Workflows list and builder                    | sidebar → Workflows                  | Automations                 | canvas, block library (B), inspector, `{x}` variables, publish/enable, version history                                                                                                                            | draft, live, disabled; invalid block flagged         |
| S38 | Workflow run viewer                           | workflow → Runs                      | Debugging                   | executed path, block inputs/outputs, loop stepper, agent log, four retry modes                                                                                                                                    | completed, failed, in progress                       |
| S39 | Sequences list, editor and recipients         | sidebar → Sequences                  | Email cadences              | steps and waits, sending window, exit criteria, delegated sender, recipient timeline, OOO pause                                                                                                                   | Pro+                                                 |
| S40 | Ask Attio chat and settings                   | Home box, Tab from ⌘K, sidebar Chats | AI assistant                | page-context chip, model switcher, `/` prompt library, approval cards for writes, history                                                                                                                         | out of credits; web-search permission                |
| S41 | Account settings                              | workspace menu                       | Personal                    | profile, mailbox connect and sync progress, visibility, blocklist, notification matrix, recorder, AI                                                                                                              | sync errors (admin approval)                         |
| S42 | Workspace settings                            | workspace menu (admin)               | Admin                       | members and teams, billing and credits, objects, lists, email policy, apps, security (SSO, SCIM), migrate CRM, export workspace                                                                                   | admin only                                           |
| S43 | App marketplace                               | settings → Apps                      | Integrations                | search, listing, install or request install                                                                                                                                                                       | uninstalling breaks workflows that use the app       |
| S44 | Chrome extension                              | browser toolbar                      | CRM overlay                 | Gmail and Meet participant match, domain → company, quick edit, add to list                                                                                                                                       | no incognito                                         |
| S45 | Mobile app                                    | iOS 26+/Android 13+                  | On the go                   | home tasks, record tabs, create, calls with PiP                                                                                                                                                                   | email-code login only                                |

## Flows

```
F01 First-run setup [third-party source]
    S01 -> S02 (name, handle, connect mailbox, use case, invite) -> S04
    happy path clicks: ~8–10
    edge: work email required [?], sync backfill duration, "In sync" email
F02 Connect a mailbox later
    S41 -> provider OAuth
    happy path clicks: 4
    edge: Entra admin approval, shared inboxes can't sync, auto-create mode not retroactive
F03 Create a record
    S05 (Add object) -> form/template -> save   (or S08 + New)
    happy path clicks: 3
    edge: duplicate warning on email/domain, rule-required fields, read-only member
F04 Work a record
    S08 -> S12 -> n / t / c / e (note, task, email, add to list)
    happy path clicks: 1 + 1 key
    edge: email body hidden until shared (request access)
F05 Create a list / pipeline
    S18 (template or scratch -> object -> name -> view -> access) -> S17
    happy path clicks: 5
    edge: one object per list, unique name, duplicate entry prompt
F06 Build a kanban pipeline view
    S17 -> view -> + Create new -> Kanban -> pick status -> S10
    happy path clicks: 5
    edge: status attribute required, "No status" column, time-in-stage target
F07 Filter and save a view
    S08 -> Filter -> attribute/condition/value -> group -> Save for everyone | Save as new
    happy path clicks: 5
    edge: unsaved changes are local only; Discard
F08 Bulk edit
    S09 select cells -> ⌘C -> ⌘V   (bulk delete: select -> More -> Delete -> confirm)
    happy path clicks: 3
    edge: type mismatch; delete is permanent (no trash)
F09 Merge duplicates
    S12 ⋮ -> S15 -> pick duplicate -> swap -> merge
    happy path clicks: 4–5
    edge: People/Companies only, one pair at a time, new record ID, right side wins
F10 CSV import
    S08 -> S25 (upload -> map -> review -> preview -> run) -> S26
    happy path clicks: 7–8
    edge: 100k rows / 100 cols / 100 MB, no unique key warning, blanks don't overwrite, no undo [?]
F11 Create a custom object
    S42 -> S20 -> + New -> nouns/slug -> S21
    happy path clicks: 5
    edge: Pro+, slug permanent, delete permanent
F12 Create a relationship attribute
    S20 -> S21 -> Relationship -> both objects -> cardinality -> both names
    happy path clicks: 8
    edge: objects only (not lists), full access on both sides
F13 Add a validation rule
    S20 -> Rules -> + Add -> condition/requirements -> save
    happy path clicks: 7
    edge: skipped for API, enrichment and sync; violators fixed on next edit via S16
F14 Send a mass email
    S17 select rows -> Send email -> S31 template -> mass-send -> send -> S30
    happy path clicks: 6
    edge: 10/50 recipients, 12/hour and 200/day per mailbox, Free watermark
F15 Create and run a sequence
    S39 steps -> settings -> publish -> enable -> enroll
    happy path clicks: 10+
    edge: Pro+, mandatory unsubscribe, reply exit always on, OOO pause, 1,000 max per enroll
F16 Record a call
    S41 auto-record -> bot joins meeting -> S33
    happy path clicks: 3 (one-time) then 0
    edge: bot must be admitted, leaves after 10 min, no built-in consent notice
F17 Build and publish a workflow
    S37 new -> trigger -> blocks -> variables -> publish -> enable
    happy path clicks: 8+
    edge: invalid blocks block publishing, in-flight runs keep the old version, credits
F18 Debug a failed run
    S37 -> S38 -> red block -> inputs/outputs -> retry from failed
    happy path clicks: 5
F19 Build a report
    S27 -> S28 (type, source, metric, group, filters, chart) -> save -> S29
    happy path clicks: 8–10
    edge: plan caps, notes and tasks can't be reported on, deleted records drop out
F20 Run an AI attribute
    S21 AI autofill -> prompt -> column -> Run -> confirm credit cost
    happy path clicks: 7
    edge: never auto-runs; 1 credit per record (web agent 10)
F21 Ask the AI to act
    S05 prompt + Tab -> S40 answer -> approve card
    happy path clicks: 2–3
    edge: same permissions as the user; emails drafted, never sent; credits
F22 Share a list privately
    S17 -> Share -> workspace No access -> add member/team
    happy path clicks: 4
    edge: grants are additive only
F23 Invite a teammate
    S42 -> Members -> Invite -> email + level + team
    happy path clicks: 4
    edge: seat cap
F24 Request a teammate's email
    S32 -> Request access -> owner accepts in S07
    happy path clicks: 3 + 1
F25 Export a view / workspace
    S08 -> Save for everyone -> Export CSV/Excel   (or S42 -> Export workspace data)
    happy path clicks: 3
    edge: enriched cells export blank; zip excludes emails, meetings and recordings
```

## Components

| component                                      | variants                                                                                                 | states                      | used on                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------- |
| ⋮ overflow menu                                | page-level, item-level                                                                                   | permission-dependent items  | S08–S39                                        |
| View switcher + "Create new"                   | Table, Kanban; drag order (top one is the default)                                                       | —                           | S08, S17                                       |
| Filter builder                                 | chips, AND/OR groups, advanced conditions, special operands (current user, in list, status "was" + date) | empty, invalid              | S08, S17, S28, S37, S13 rules, S33             |
| Sort menu                                      | multi-sort, drag reorder                                                                                 | —                           | views, S36, S37, S33                           |
| View settings panel                            | columns/card fields, stage config, event toggles, show completed/archived                                | —                           | views, S14, S36, S37                           |
| Save bar for shared config                     | Save for everyone / Save as new / Discard; Publish / Publish changes / Discard                           | dirty, clean                | views, S28, S37, S39, S34                      |
| Access / share dialog                          | Full, Read & write, Read only, No access × workspace/team/member                                         | additive grants only        | objects, lists, dashboards, workflows, prompts |
| Record preview side panel                      | highlights, activity, tasks, prev/next                                                                   | loading                     | S09, S10                                       |
| Calculation footer                             | count, sum, avg, min, max, empty/filled                                                                  | —                           | S09, S10                                       |
| Attribute type picker / create-attribute modal | same modal from a view or from settings                                                                  | AI autofill on/off          | S21                                            |
| Variable inserter `{`                          | attribute (with fallback, yellow when missing), AI variable, workflow `{x}`                              | missing fallback            | S31, S39, S22, S37                             |
| @-mention picker                               | members, records                                                                                         | —                           | S35, S36, comments                             |
| Approval card                                  | proposed record/task change with required fields                                                         | pending, approved, rejected | S40                                            |
| Status pill / select chips                     | color-coded                                                                                              | archived option             | tables, cards, details                         |
| Enriched-value marker                          | sparkle icon + lilac cell                                                                                | —                           | S09, S12                                       |
| Presence                                       | avatars, named cell outline                                                                              | —                           | S35, S12, S09                                  |
| Favorites star + folders                       | toggle                                                                                                   | —                           | most lists of things                           |
| Templates gallery                              | lists, notes, emails, records, insight, prompts                                                          | —                           | creation flows                                 |
| Keyboard layer                                 | ⌘K, `/`, n, t, c, e, ?, Tab-to-AI, canvas V/H/B                                                          | —                           | global                                         |
| Progress tracker                               | sync, import, run, outbox                                                                                | in progress, failed, done   | S41, S25, S38, S30                             |
| Danger-zone confirm                            | permanent delete                                                                                         | —                           | objects, records, lists, options               |

## Inferred data model

(From the public API docs. Confidence is from the docs, not a guess, unless marked.)

```
Workspace        tenant; every id is composite and starts with workspace_id
                 evidence: docs /users-and-workspaces    confidence: high
WorkspaceMember  first_name, last_name, email_address, access_level (admin|member|suspended)
                 confidence: high
Actor            {type: workspace-member|api-token|system|app, id}
                 stamped on every attribute value, note, task, list, meeting
                 confidence: high
Object           api_slug, singular_noun, plural_noun; standard people, companies (always on),
                 deals, users, workspaces (optional); custom objects
                 confidence: high
Attribute        target (object|list|activity), api_slug, title, type (17 types:
                 text, number, checkbox, currency, date, timestamp, rating, select, status,
                 record-reference, actor-reference, location, domain, email-address,
                 phone-number, personal-name*, interaction*),
                 is_required, is_unique (new data only), is_multiselect, is_system, is_writable,
                 is_archived, default_value {static|dynamic}, relationship {inverse attr},
                 config (currency, allowed_objects)       (* = system-only)
                 confidence: high
SelectOption /   title, is_archived; status adds target_time_in_status (ISO duration),
StatusOption     celebration_enabled; a write never creates an option implicitly
                 confidence: high
Record           record_id, object, created_at, created_by, web_url,
                 values{attr: [ValueEnvelope]}           -- always an array
                 confidence: high
ValueEnvelope    active_from, active_until (null = current), created_by_actor, type payload
                 history read with show_historic; history replace (beta, migrations, fires no events)
                 none for enriched, interaction or formula values
                 confidence: high (write-path retirement mechanics: medium)
List             api_slug, name, parent_object (1), workspace_access, member_access[]
                 own entry-scoped attributes (e.g. pipeline stage)
                 confidence: high
ListEntry        entry_id, list, parent_record_id, entry_values{attr: [ValueEnvelope]}
                 a record may appear multiple times in one list
                 confidence: high
Note             one parent record, title, content (plaintext|markdown), meeting_id?,
                 tags [member|record], created_at (backdatable)
                 confidence: high
Task             content (≤2000), deadline_at, is_completed, completed_at,
                 linked_records[] (many), assignees[]
                 confidence: high
Thread/Comment   on a record or list entry; author member; resolved_at/by
                 confidence: high (thread creation rule: medium)
Meeting          title, start/end (tz or all-day), participants[] (email, status, organizer),
                 linked_records[] (≤50); create never deduplicates
                 confidence: high
CallRecording    child of Meeting; status processing|completed|failed; transcript segments
                 (speech, start/end, speaker)
                 confidence: high
ActivityType     extends interactions|calls|emails; activity records share the record value map,
                 timestamp required, participants/linked_records matched by email/domain/phone
                 confidence: high (newer surface)
Interaction      derived, read-only attributes on people/companies: first/last email,
(attribute)      first/last/next calendar, strongest_connection_user; connection strength
                 = recency × frequency [?]
                 confidence: high for fields, guess for scoring
Webhook          target_url, subscriptions[{event_type, filter}], status, secret;
                 34 event types, thin payloads (ids + actor), HMAC-SHA256, at-least-once,
                 10 retries over ~3 days
                 confidence: high
Workflow         UI-only; triggers + blocks; SDK adds trigger/step blocks; no REST CRUD
                 confidence: medium
```

Relationships: Workspace 1-n Object, Object 1-n Attribute, Object 1-n Record, Record n-n Record (relationship = paired record-reference attributes with synced inverse), List n-1 Object, List 1-n ListEntry, ListEntry n-1 Record, Record 1-n Note, Task n-n Record, Record/Entry 1-n Thread 1-n Comment, Meeting n-n Record, Meeting 1-n CallRecording, ActivityType 1-n ActivityRecord n-n Record.

Key semantics:

- **Upsert ("assert")** by `matching_attribute`, rejected on multiple matches.
- **Inline find-or-create** of referenced records (email → person, domain → company).
- **Person creation auto-links a company** from the email domain.
- **Merge** mints a new ID, keeps the primary's values and fills gaps from the secondary.
- **Filter language** has `$eq`, `$in`, `$not_empty`, string and range operators and `$and`/`$or`/`$not`, but no `$neq`. Multi-hop path filters can cross from an entry to its parent record.
- **Limits** are 100 reads/s and 25 writes/s, plus a complexity-score budget on queries.

## Mapping to PersonalFLOW

The `clone` column in `features.csv` holds **PersonalFLOW's status today**: `yes`, `partial` or `no`. `skip` means it doesn't fit a single-user, local-first product. Evidence comes from a code inventory run on 2026-10-17. Highlights:

| Attio concept                                      | PersonalFLOW today                                                                                        | Gap                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Objects + custom objects                           | fixed `ENTITY_KINDS` (`src/services/kg/entityType.ts`) on a generic entities/relations/observations store | No UI or API to define a type. The storage could carry one.                                                                                        |
| Typed attributes (17 types)                        | hard-coded fields; `customFields` is type-only (`src/renderer/src/types/domain/contact.ts`)               | The biggest structural gap                                                                                                                         |
| ValueEnvelope history (`active_from/until`, actor) | employment temporality (`valid_to`, `is_current`), field provenance, merge provenance                     | No per-field history UI (Story 74-10). The universal observation log (Epic 40) is backlog. PersonalFLOW's observations table fits this model well. |
| Lists with entry attributes                        | tags only                                                                                                 | No pipelines or stages                                                                                                                             |
| Table + kanban + saved views + filter builder      | virtualized table, graph view, URL filters (company, stale)                                               | No kanban, no saved views, no AND/OR builder                                                                                                       |
| Record page tabs + Activity timeline               | 4 tabs (Info, Company, Notes, LinkedIn), last-interaction date                                            | No per-record timeline (Story 11-3) and no meeting history (11-1)                                                                                  |
| Interaction attributes + connection strength       | `contact_interactions`, `last_interaction` column/sort, co-attendance scoring                             | No strength score (11-2); no first or next interaction                                                                                             |
| Merge (People/Companies, new ID, primary wins)     | explainable Fellegi-Sunter matcher, per-field survivorship, reversible merge + undo, batch review         | **PersonalFLOW is ahead**                                                                                                                          |
| Hard delete, no trash                              | soft-delete semantics in the KG layer                                                                     | **PersonalFLOW is ahead**                                                                                                                          |
| Notes (block editor, @mentions)                    | markdown notes with `[[wiki-links]]`, stored as Obsidian-compatible `.md`                                 | Comparable; PersonalFLOW lacks @record mention parity [?]                                                                                          |
| Tasks                                              | none                                                                                                      | Gap                                                                                                                                                |
| Workflows / sequences / reports                    | none (WorkflowExecutionService unwired; `/reports` redirects to `/network`)                               | Gap                                                                                                                                                |
| Ask Attio (approval cards) + MCP                   | AI chat sidebar with extraction-and-confirm, NL graph query, local LLM, MCP server with consent and audit | Comparable. PersonalFLOW is local-first; its propose-and-approve front end (Epics 69–84) is backlog.                                               |
| Email tab (threads on the record)                  | Gmail header signals only; no bodies stored                                                               | Gap, by privacy design so far                                                                                                                      |
| Enrichment (third-party)                           | LinkedIn capture/DMA, job-change detection                                                                | Different approach: user-sourced, not purchased                                                                                                    |

Unreachable PersonalFLOW work found during inventory:

- Story 55.2's reconnect suggestions have no renderer consumer.
- `AIAssistantPanel` (which holds the calendar card and report insights) is never mounted.

## Feature matrix

See `features.csv`. 57 rows. Must: 12, should: 19, could: 16, skip: 10. PersonalFLOW today: 5 yes, 13 partial, 29 no.

## Out of scope (cannot or should not be cloned)

- **Attio's enrichment data.** It comes from a third-party provider, the terms forbid exporting it, and buying data conflicts with PersonalFLOW's privacy stance.
- **The app marketplace and its partner integrations** (Clay, Fivetran, Hightouch, Aircall, …). That network belongs to Attio.
- **Import2 migration service.** It's a partner deal.
- **Multi-user workspace features:** teams, seats, access levels, SCIM/SSO, email sharing and request-access, presence and co-editing, comments, delegated sending. PersonalFLOW is single-user by construction (ADR-0046).
- **Hosted AI credits and model routing** as a business model. PersonalFLOW uses local or user-keyed providers.
- **A meeting-bot call recorder** that joins Zoom, Meet or Teams as a participant. It needs hosted infrastructure and consent handling, and doesn't fit a desktop app. A local recorder could be a later idea.
- **Attio's branding, copy, illustrations and screenshots.** None of it is reused; patterns only.

## Size

- **Attio surface:** screens 45, flows 25, entities 19.
- **Hard parts for PersonalFLOW to adopt:**
  1. A typed custom-attribute system on the KG, with field types, validation and migration of the hard-coded fields.
  2. Per-value temporal history with actor stamps, surfaced in the UI. That would be Epic 40 plus Story 74-10.
  3. Lists with entry-scoped attributes, kanban and saved views with a filter builder.
  4. A unified activity timeline that merges email headers, meetings, notes, merges and field changes.
- **Size:** XL as a whole, so rescope it. The "custom attributes + lists + kanban + saved views" slice alone is L (a quarter). The activity timeline, a connection-strength score and tasks are each M.

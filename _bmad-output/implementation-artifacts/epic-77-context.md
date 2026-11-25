# Epic 77 Context: Agents Propose, I Decide

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Every graph write an AI assistant (Assistant Host) makes becomes a proposal row in `ai_suggestions` that the user reviews, unless the user granted Direct Write, in which case the same proposal is approved automatically through the same applier. Proposals carry Provenance (which host, which session, where the data came from), a proposed person who may already be a contact is flagged rather than duplicated, an assistant can propose up to 500 people in one call, and merges can only ever be proposed. This keeps pasted or untrusted content from changing the user's records unseen and makes every agent change reversible from recorded before-values.

## Stories

- Story 77.6: Every suggestion kind has exactly one handler, with before-values recorded (lands first)
- Story 77.1: Every agent proposal says which agent sent it, and asking first becomes the default
- Story 77.2: A proposed person who may already be a contact is flagged, not duplicated
- Story 77.3: Propose up to 500 people in one call
- Story 77.4: Adding and editing contacts wait for my approval
- Story 77.5: Notes and relationships wait for my approval
- Story 77.7: Assistants propose merges

## Requirements & Constraints

- **Proposal-first.** No agent write path exists beside proposals. `direct` mode = the proposal is created and auto-approved in the same applier/transaction; a proposal row is always created first. Clearing a non-empty field or shrinking a list is always a proposal under any grant. Direct is grantable only for additive kinds on an existing in-scope contact (`add-note` → `add_observation`, `record-interaction` → `interaction`); `add-contact`, `update-contact`, `link-contacts` and ending a relation stay propose-only under any grant.
- **Provenance stamp** `{ host_id, session_id, tool, origin, at }` lives in `payload.provenance`, never in entity properties. `origin` ∈ `user_request | pasted_content | host_connector`; absent/unknown → `pasted_content`; it is display-only and never changes a check. `source_context = 'agent:<host_id>'`. Legacy `mcp-agent` rows are read as "an assistant (before upgrade)" and not rewritten. Field-level provenance on a contact ("via {host}, {date} · accepted by you") is derived from approved proposals only.
- **Confidence** of agent proposals is fixed; the agent's own value stays in the payload and never triggers auto-approval.
- **Pending cap** per `(host, session)` (one constant); over cap → `refused` / `pending_cap`, audited. `dismissed_email_blocklist` applies (`dismissed`).
- **One result-code module** (`src/mcp/catalog/writeResults.ts`): per item or per field `applied | proposed | refused`, closed reason list (`dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `tool_off`, `not_available_to_hosts`, `pending_cap`), suggestion id when `proposed`. A test fails if any write tool returns a code outside it. `propose-contact`'s old status is kept in `legacy_status` for one release.
- **Duplicates:** scored with the review threshold read from `DeduplicationConfig.ts` (never copied), inside `AgentReadScope` (Sensitive and system entities never matched or named). Exact email match → `refused` / `already_contact`. Dedup failure still queues the proposal, unflagged, logged without the address.
- **Batch:** 1–500 items, one result per item in input order; >500 refuses the whole call with `over_limit` before processing; 200 items < 5 s with the main event loop within the 70.4 budget; counts as one write call for rate limits.
- **Merge and delete never execute from a host.** `merge-contacts`, `delete-contact` and the delete branch of `remove-relation` are not registered; calls to unregistered names are refused with `not_available_to_hosts`.
- **Ledger down:** every data tool returns `LEDGER_NOT_RUNNING` from the proxy. Off tools return `TOOL_OFF`. Tool names stay unchanged for host-catalog stability.
- Approving any suggestion must do exactly what it says; existing console approvals must behave as before with their tests passing.

## Technical Decisions

- **Proposal contract:** suggestion kinds are a **closed union with exactly one applier each**, checked exhaustively at compile time. Approving a kind with no applier **throws** — this replaces today's fallback to Contact in `mapSuggestionTypeToEntityType`. No new proposal table.
- **One approval path:** `SuggestionWorkflowService` (shared by console and auto-approval) owns the transaction. In one transaction it reads before-values, runs the applier, and writes `ai_suggestion_audit` with the action, the `entity_id` of every row created or changed, and the new `before_json` column. Every changed row is reachable from its proposal; the proposal carries `session_id`. For agent proposals the actor `agent:<host_id>` goes in `created_by` / `updated_by`. No general change-log table.
- **Undo (consumer is Epic 79):** session undo reverts only auto-approved (`direct`) proposals, newest-first, from `before_json`; console approvals are kept. A target is "kept" if another actor later updated it or created a dependent row.
- **Change events:** services emit through the injected `GraphChangePort`; a committed proposal or approval emits a `suggestion` change alongside the applier's entity changes. The dispatcher does not broadcast.
- **The single Cut 1 migration (owned by 77.6; no other story rebuilds these tables):** (1) widens the `ai_suggestions` kind CHECK to the agent kinds, (2) adds `before_json` to `ai_suggestion_audit`, (3) lets `contact_interactions` accept the `agent:<host_id>` source. Purely additive tables (`agent_host_grants`, `entity_sensitivity`) belong to the stories that need them (71.3, 72.1), not this migration.
- **Agent kinds named in the planning docs:** `new_contact`, `update_contact`, `add_observation`, `new_relation`, `end_relation`, `interaction`, plus "the envelope-derived kinds the Agent Sensor produces". Developer note (from the current schema, not the planning docs): of the named kinds only `end_relation` and `interaction` are missing from today's `ai_suggestions` CHECK; `job_change` already exists.
- **`interaction` kind:** payload holds date, channel, topic (≤120, single line), next step (≤200, single line) and Provenance. Its applier, in one transaction, creates an observation (`observation_type = 'interaction'`, observer `agent:<host_id>`) holding channel/topic/next step, and writes a metadata-only `contact_interactions` signal row with `source = 'agent:<host_id>'` and `source_ref` = the observation id. `contact_interactions` gets no topic, next-step or provenance column. Rows from the shipped `record-interaction` (`source: 'agent'`) stay as they are. The applier/tool wiring is Story 78.1's; 77.6 only makes the kind and source acceptable.
- **Agent Sensor:** an in-bound plugin in `PluginRegistry` implementing `IEmailHeaderEmittingPlugin` / `IScanCapablePlugin` (receives capabilities via `PluginContext`, constructs no core service); the Agent Surface implements no plugin contract. `emit-envelope` (propose-only) reaches it through a pack service. An Envelope is a header-like record (`from`, `to[]`, `date`, `subject_hash` — no subject text ever). Every write it causes — tag link, interaction or job-change hint — is an `agent:<host_id>` proposal with a ledger-minted `source_ref`, never agent-supplied. Built in Story 78.3. **The planning docs do not enumerate the envelope-derived suggestion kind names**; they only say tag links, interactions and job-change hints. No tag-link suggestion kind is named anywhere.
- **Ending a relation:** only closed temporal types (employment/education class), date within `[valid_from, today]`; structural relations (`has_email`, `has_phone`, `tagged_with`) and out-of-range dates → `invalid`.
- **Merge proposals:** `propose-merge` creates or reuses a pending group in `duplicate_groups` with `detection_method = 'agent:<host_id>'` (not `duplicate_suggestions`), separate per-host merge grant line (off/propose, default off, never direct), full profile only. A console merge archives pending agent proposals targeting the loser. ADR-013 records the `find-duplicates` + `propose-merge` migration path.
- **Tool classes:** write (`add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction`, `remove-relation` end branch; modes off/propose/direct, default propose); propose-only (`propose-contact`, `propose-batch`, `emit-envelope`); merge (`propose-merge`); `dismiss-proposal` (accept happens only in the console). Every write-class tool except `record-interaction` gets its kind in 77.5. Newly enabled hosts default write tools to `propose`.
- Tools receive only the `AgentSurfaceServices` projection (adds suggestion workflow, `ContactSuggestionPipeline`, the blocklist, contact interactions, Agent Sensor service); never repositories or `IDatabaseAccess`.

## UX & Interaction Patterns

- Suggestions Inbox card shows "via {host}, from {origin}" in text; a **From agents** filter (source starts with `agent:`) combines with type filters.
- Possible duplicate card: "Possible duplicate of {name}" with **Open existing**, **Keep as new**, **Merge into existing** (opens the console's merge review; merge never runs from the card or the agent).
- Inferred company shown on the card (company hint or non-public email domain; public domains infer nothing); on acceptance the company is linked or created in the same action.
- `update_contact` card shows current vs proposed values side by side; the user keeps a subset; removals are shown explicitly. A proposal whose contact was deleted/merged says so and offers only dismiss.
- Note proposals render the full text as untrusted plain text (no links, no markdown).
- Agent Activity renders unregistered calls as "{host} tried {tool} — not available to assistants".

## Cross-Story Dependencies

- Order: **77.6 first**, then 77.1, then 77.2 ∥ 77.3, then 77.4 ∥ 77.5 ∥ 77.7.
- Upstream: Epic 80 (`GraphChangePort`, live Inbox — done), 70.2 (agent commands on app services / dispatcher), 70.5 (`LEDGER_NOT_RUNNING`), 71.3 (per-host grants, `agent_host_grants`, default `propose`), 72.5 (`AgentReadScope`), 71.8 (rate limits), 70.4 (event-loop budget).
- Downstream: Epic 78 (78.1 `interaction` applier, 78.3 Agent Sensor) and Epic 79 (79.1 session undo from `before_json`, 79.2 Direct grants) depend on 77.6's migration and approval path. When the Evidence Ledger write path (Epic 74 / Story 75.7) ships, appliers for `new_contact`/`update_contact` record fields via `recordFact` with agent evidence, after the proposal row is created.

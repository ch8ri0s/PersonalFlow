# Epic 77 Context: Agents Propose, I Decide

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Every graph write an AI assistant (Assistant Host) makes becomes a proposal row in `ai_suggestions` that the user reviews in the Suggestions Inbox, unless the user granted Direct Write, in which case the same proposal is approved automatically through the same applier. Proposals carry Provenance (which host, which session, which tool, and where the data came from), a proposed person who may already be a contact is flagged rather than duplicated, an assistant can propose up to 500 people in one call, and merges can only ever be proposed. This keeps pasted or untrusted content from changing the user's records unseen and keeps every agent change attributable and reversible. Status: 77.6 is done (merged #1093); 77.1 is current. The owner split 77.1 on 2026-11-26: the contact-detail-page provenance line ("via {host}, {date} · accepted by you") is deferred to a follow-up in `deferred-work.md`; the Inbox card text and the **From agents** filter stay in 77.1.

## Stories

- Story 77.6: Every suggestion kind has exactly one handler, with before-values recorded (done)
- Story 77.1: Every agent proposal says which agent sent it, and asking first becomes the default (current; contact-page half deferred)
- Story 77.2: A proposed person who may already be a contact is flagged, not duplicated
- Story 77.3: Propose up to 500 people in one call
- Story 77.4: Adding and editing contacts wait for my approval
- Story 77.5: Notes and relationships wait for my approval
- Story 77.7: Assistants propose merges

## Requirements & Constraints

- **Proposal-first.** No agent write path exists beside proposals. `direct` = the proposal is created and auto-approved through the same applier and transaction. Clearing a non-empty field or shrinking a list is always a proposal. Newly enabled hosts default write tools to `propose`.
- **Provenance stamp** `{ host_id, session_id, tool, origin, at }` lives in `payload.provenance`, never in entity properties. `source_context = 'agent:<host_id>'`. Legacy `mcp-agent` rows are read as "an assistant (before upgrade)" and never rewritten.
- **Origin** is declared per call: `user_request | pasted_content | host_connector`; absent or unknown is stored as `pasted_content` (least trusted). It is displayed only and never changes any check or raises trust.
- **Confidence** of agent proposals is fixed; the agent's own value stays in the payload and never triggers auto-approval. Auto-approval happens only under a `direct` grant.
- **Pending cap** per `(host, session)`, one constant; over the cap the item is `refused` / `pending_cap` and the call is audited.
- **One result-code module** (`src/mcp/catalog/writeResults.ts`) for every agent write tool: per item or per field `applied | proposed | refused`, a reason from a closed list (`dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `tool_off`, `not_available_to_hosts`, `pending_cap`), and the suggestion id when `proposed`. An agent must never be told a value was written while it waits in the Inbox. `propose-contact`'s current statuses map onto it, with the old status in `legacy_status` for one release. A test fails if any write tool returns a code outside the module.
- **Ledger down:** data tools return `LEDGER_NOT_RUNNING` from the proxy. Off tools return `TOOL_OFF`. Shipped tool names stay unchanged for host-catalog stability.
- **Live Inbox:** a committed proposal emits a `suggestion` change through the graph change port so an open Inbox shows it.
- **Duplicates (77.2):** review threshold read from `DeduplicationConfig.ts`, never copied; scoring runs inside `AgentReadScope` (Sensitive and system entities never matched or named); exact email match → `already_contact`; a scoring failure still queues the proposal, unflagged, logged without the address.
- **Batch (77.3):** 1–500 items, one result per item in input order; >500 refuses the whole call with `over_limit`; 200 items in under 5 s within the event-loop budget; one write call for rate limits.
- **Merge and delete never execute from a host.** Unregistered names are refused with `not_available_to_hosts`.

## Technical Decisions

- **What 77.6 shipped (build on it, do not redo it):** suggestion kinds are a closed union with exactly one applier each; approving a kind with no applier throws. `SuggestionWorkflowService` owns the approval transaction (before-values, applier, audit row with `before_json` and every created or changed `entity_id`). For `agent:<host_id>` sources the applier writes `created_by` / `updated_by = agent:<host_id>`, `reviewed_by` stays the user; `mcp-agent` rows keep the user as actor. The generic applier strips `payload.provenance` before creating an entity. An agent allowlist (`AGENT_MAY_PROPOSE`, a `Record<SuggestionKind, boolean>` in `suggestionKinds.ts`) lets agent sources resolve only to `contact`, `tag_link` or `job_change_hint`; each later story that adds an agent kind decides it in that map (77.4, 77.5, 78.1). The Cut 1 migration is done; no other story rebuilds the three suggestion tables. `duplicate_groups` is rebuilt by 77.7.
- **77.1 routing:** `propose-contact` goes through the ledger dispatcher (validation → rate limit keyed by `(host_id, session_id)` → consent gate → tool → response filter → audit) and the pack's `ContactSuggestionPipeline`. The dispatcher already supplies `host_id` / `session_id` (audit tuple since 71.2); the dispatcher itself does not broadcast.
- **Tools see only `AgentSurfaceServices`** (built from the `ElectronAdapter` registry; includes the suggestion workflow, `ContactSuggestionPipeline`, the blocklist), never repositories or `IDatabaseAccess`.
- **Field-level provenance is derived from approved proposals**, never stored on entities. This is why the stamp must be in `payload.provenance`; the deferred contact-page display reads it later.
- **Tool classes:** write (`add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction`, `remove-relation` end branch; off/propose/direct); propose-only (`propose-contact`, `propose-batch`, `emit-envelope`); merge (`propose-merge`, own grant line, default off, never direct); `dismiss-proposal` (accept only in the console).
- **Ending a relation (77.5):** only temporal employment/education types, date within `[valid_from, today]`; structural relations and out-of-range dates → `invalid`.
- **Merge proposals (77.7):** a pending group in `duplicate_groups` with `detection_method = 'agent:<host_id>'`; a console merge archives pending agent proposals that target the loser.

## UX & Interaction Patterns

- **77.1:** an agent proposal card in the Suggestions Inbox shows "via {host}, from {origin}" as text (legacy rows: "an assistant (before upgrade)"). A **From agents** filter lists only suggestions whose source starts with `agent:` and combines with the existing type filters. All strings via i18n keys.
- Deferred from 77.1: contact detail page fields from approved agent proposals show "via {host}, {date} · accepted by you".
- 77.2: "Possible duplicate of {name}" with **Open existing**, **Keep as new**, **Merge into existing** (opens the console merge review; never merges from the card); inferred company shown, public email domains infer nothing.
- 77.4: `update_contact` card shows current vs proposed values side by side, removals explicit; a deleted/merged target offers only dismiss.
- 77.5: note text renders as untrusted plain text (no links, no markdown). Agent Activity shows "{host} tried {tool} — not available to assistants".

## Cross-Story Dependencies

- Order: 77.6 (done) → 77.1 → 77.2 ∥ 77.3 → 77.4 ∥ 77.5 ∥ 77.7. 77.2 and 77.3 reuse 77.1's result-code module and provenance stamp.
- Upstream: Epic 80 (graph change port, live Inbox — done), 70.2 (dispatcher), 70.5 (`LEDGER_NOT_RUNNING`), 71.3 (per-host grants, default `propose`), 71.8 (rate limits), 72.5 (`AgentReadScope`).
- Downstream: Epic 78 (needs 77.6 and 77.1), Epic 79 (session undo from `before_json`, Direct grants), Story 75.7 (appliers record fields via `recordFact` once the Evidence Ledger ships), the deferred contact-page provenance follow-up (reads 77.1's stamp). DW-290 (no host attribution in data) closes when 77.1 lands.

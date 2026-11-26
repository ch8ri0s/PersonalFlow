---
title: 'Story 77.1 — Every agent proposal says which agent sent it, and asking first becomes the default'
type: 'feature'
created: '2026-11-26'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-77-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `propose-contact` runs only on the headless MCP path. There it is stamped with a generic `mcp-agent` source and the scorer's confidence, and ledger hosts are refused it (`NOT_AVAILABLE_TO_HOSTS`). The user cannot see which assistant suggested a contact or where the information came from. Each write tool also returns its own result shape.

**Approach:**
- **Routing:** serve `propose-contact` to ledger hosts through the dispatcher and the pack's `ContactSuggestionPipeline`.
- **Provenance:** stamp each proposal with the host-keyed provenance AD-24 requires, fix its confidence, and cap pending proposals per host and session.
- **Results:** introduce one write-result module that every agent write tool returns through.
- **Inbox:** show "via {host}, from {origin}" on the card and add a **From agents** filter.

## Boundaries & Constraints

**Always:**
- **Stamp.** A dispatcher-routed proposal stores `payload.provenance = { host_id, session_id, tool, origin, at }` and `source_context = agent:<host_id>`. It is never written to entity properties; the 77.6 `createEntityApplier` already strips `payload.provenance`. The handler gets the caller through an optional `caller` on `AgentToolCallContext`, which the dispatcher fills from its call context.
- **Origin.** It is an optional `origin` input: one of `user_request`, `pasted_content` or `host_connector`. Absent or unknown values are stored as `pasted_content`. It is displayed only and never changes a check.
- **Confidence.** Agent proposals store one fixed confidence constant. The scorer's or agent's value stays in the payload as `agent_confidence`. Nothing auto-approves on confidence; agent writes are auto-approved only under a `direct` grant, which arrives in 79.2.
- **Pending cap.**
  - It is one constant, applied per `(host_id, session_id)`.
  - The pending count and the insert run in one repository transaction, counted on `source_context` plus `json_extract(payload,'$.provenance.session_id')`.
  - Over the cap, the item is `refused` with reason `pending_cap`, and the dispatcher audits the call with that reason. Add `pending_cap` to the agent call audit reasons.
- **Write results.** New `src/mcp/catalog/writeResults.ts` is the only source of result codes:
  - per item or field: `applied`, `proposed` or `refused`;
  - a closed reason list: `dismissed`, `already_contact`, `already_pending`, `invalid`, `over_limit`, `human_owned`, `tool_off`, `not_available_to_hosts`, `pending_cap`;
  - `suggestion_id` when the result is `proposed`.

  `propose-contact`'s old statuses map onto it, with the old value kept in `legacy_status` for one release. Every write tool (add-contact, update-contact, add-note, record-interaction, link-contacts, remove-relation, propose-contact) returns through it. A test fails if any write tool returns a code outside the module.
- **Serving.** `LEDGER_SERVED_CLASSES` gains `propose-only`, so `propose-contact` reaches ledger hosts. Its mode comes from the 71.3 grant, which defaults to `propose`. Write-class tools stay unserved until 77.4 and 77.5. When the ledger is down, the proxy keeps returning `LEDGER_NOT_RUNNING` (70.5), and a test pins this.
- **Live.** A proposal committed through the dispatcher emits the existing `suggestion` graph change, so an open Inbox updates.
- **Legacy.** Existing `mcp-agent` rows are not rewritten. They read as "an assistant (before upgrade)".
- **Inbox.**
  - An agent card shows "via {host}, from {origin}" as text, using the host and origin i18n keys.
  - A **From agents** filter selects `source_context` starting `agent:` (a new prefix option through `suggestion:list` and its schema). It combines with the type, status and confidence filters and is saved with the other filters.
  - en/fr parity, stable keys, no new `check:components` violation.

**Never:**
- The contact-page provenance line (split off on 2026-11-26; see deferred-work).
- Batch proposals (77.3), duplicate flagging (77.2), write-tool proposal routing (77.4, 77.5), merges (77.7) or Direct (79.2).
- Removing the headless path (70.8).
- A schema migration. `payload` is JSON and already holds provenance.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Ledger proposal | enabled `claude-code`, new email, `origin: user_request` | `proposed` + `suggestion_id`; row `source_context = agent:claude-code`, provenance stamped, fixed confidence; Inbox updates live | N/A |
| No origin | origin absent or `"foo"` | stored as `pasted_content` | N/A |
| Existing contact | email of a contact | `refused` / `already_contact`, `legacy_status: already_contact` | N/A |
| Pending/dismissed | email already pending or dismissed | `refused` / `already_pending` or `dismissed`, `legacy_status: already_pending_or_dismissed` | N/A |
| Noise | filtered as noise | `refused` / `invalid`, `legacy_status: filtered_as_noise` | N/A |
| Cap | (host, session) at the cap | `refused` / `pending_cap`; call audited `pending_cap`; no row | N/A |
| Cap per session | same host, other session | proposal accepted | N/A |
| Tool off | grant mode `off` | `TOOL_OFF` from the gate (unchanged) | N/A |
| Ledger down | app not running | proxy `LEDGER_NOT_RUNNING` | N/A |
| Inbox card | agent and legacy rows | "via Claude Code, from user request" / "via an assistant (before upgrade)" | N/A |
| Filter | From agents + type contact | only `agent:` rows of that type | N/A |

</frozen-after-approval>

## Open Questions

1. **Pending cap value.** No document sets the number. Options:
   - (a) 50 per (host, session): generous for a conversation, still bounding a runaway.
   - (b) 200: fewer refusals, but up to 200 cards per session in the Inbox.
   - (c) 500: matches the planned `propose-batch` size, so one batch could fill it.
2. **Fixed confidence value.** The Inbox has a confidence filter and sort, so this decides where agent proposals land. Options:
   - (a) 0.5: middle of the list, visible under "medium" filters.
   - (b) 0: always last and hidden by any confidence filter, effectively "unrated".
   - (c) Exclude agent proposals from the confidence filter and sort and show "unrated". The most honest option, but it touches the filter logic.

## Code Map

- **Tool:** `src/mcp/catalog/entries.ts` `PROPOSE_CONTACT` :225-268 (add `origin`). Handler `src/mcp/plugins/contacts/tools/proposeContact.ts` `createProposeContactHandler` :230; the old statuses are at :191, :212, :223, :260, :274 and :296; `AGENT_PROPOSAL_SOURCE = 'mcp-agent'` is at :51; pipeline call at :283.
  - Keep the headless path working: no `caller` means the legacy `mcp-agent` stamp.
  - Projection: `toolProjections.ts` :150.
- **Context:** `src/mcp/catalog/handlerTypes.ts` `AgentToolCallContext` :46-48 (add optional `caller`). The dispatcher calls `handlerFor(entry)(call.args, { scope })` at `agentDispatcher.ts` :328; pass the caller. `AgentDispatchContext` is at `dispatcherSeams.ts` :28.
- **Serving:** `src/electron/main/agentDispatcher/ledgerCatalog.ts` `LEDGER_SERVED_CLASSES` :21. `returnedEntityIds.ts` :86 (`propose-contact`: none).
- **Pipeline/storage:** `ContactSuggestionPipeline.ts` (payload :270-292, confidence :290). `AISuggestionCRUDRepository.create` :88 has no transaction; `createMany` :111 does. Add a capped create in one transaction. `AISuggestionQueryRepository.findWithOptions` :73-76 matches exactly; add a prefix option.
- **Kinds:** `src/services/kg/workflows/suggestionApproval/suggestionKinds.ts` (`isAgentSource` :70); `SuggestionWorkflowService.ts` `approvalActor` :54-67 (legacy `mcp-agent`).
- **Audit:** `src/shared/agentSurface/agentCallAudit.ts` `AGENT_CALL_EXTRA_REASONS` :32-38 (add `pending_cap`); `agentCallAuditor.ts` :119.
- **Write tools:** add-contact, update-contact, add-note, record-interaction, link-contacts, remove-relation (each currently returns its own shape) → `writeResults.ts`.
- **Inbox:** `src/renderer/src/components/suggestions/SuggestionCard.tsx` (raw source at :341-343), `SuggestionsInbox.tsx` (toolbar :139-190), `useSuggestionsInbox.ts` (filters persisted under `personalflow:suggestions:filters` :19; query options at ~:330). IPC: `suggestionHandlers.ts` `suggestion:list` :314-329, `suggestionSchemas.ts` :23. Live: `useSuggestions.ts` :493-499.
  - Host labels: reuse a shared host-name map if one exists on dev; otherwise add i18n keys under `suggestions.agentSource.*`.
- **Tests:** `proposeContact.test.ts`, `ContactSuggestionPipeline.test.ts`, `SuggestionCard.test.tsx`, `SuggestionsInbox.test.tsx`, `suggestionKinds.test.ts`, `agentDispatcher` / `ledgerCatalog` / `agentCallAuditor` / `returnedEntityIds` tests, `catalogBindings` / `catalogEntries` / `registerCatalog` tests, `catalogSnapshot.parity.test.ts`, `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`. Regenerate the skill docs if the catalog snapshot changes.

## Tasks & Acceptance

**Execution:**
- [ ] `src/mcp/catalog/writeResults.ts` + all seven write tools -- one result module; a guard test over every write tool.
- [ ] `handlerTypes.ts`, `agentDispatcher.ts`, `ledgerCatalog.ts`, `entries.ts`, `proposeContact.ts` -- caller context, `origin`, `propose-only` served, provenance stamp, fixed confidence, legacy statuses.
- [ ] `AISuggestionCRUDRepository` / facade, `agentCallAudit.ts` -- capped create in one transaction; `pending_cap` refusal audited.
- [ ] `suggestionSchemas.ts`, `suggestionHandlers.ts`, `AISuggestionQueryRepository` -- the `agent:` prefix filter.
- [ ] `SuggestionCard.tsx`, `SuggestionsInbox.tsx`, `useSuggestionsInbox.ts`, locales -- "via {host}, from {origin}" and the From agents filter.
- [ ] Tests -- every I/O matrix row; the integration test through the ledger; live emit; a legacy row reads as before upgrade.

**Acceptance Criteria:**
- Given an enabled host calling `propose-contact` through the running app, when the proposal commits, then the open Inbox shows a card "via {host}, from {origin}" without a reload, and the stored row carries the provenance stamp and the fixed confidence.
- Given any agent write tool, when its result is returned, then every code comes from `writeResults.ts`.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/mcp tests/unit/electron/main tests/unit/services/kg/workflows tests/unit/components/suggestions tests/unit/repositories tests/unit/architecture tests/unit/shared` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

## Spec Change Log

## Review Triage Log

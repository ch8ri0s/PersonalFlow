---
title: 'Story 72.4: Choose what agents never see'
type: 'feature'
created: '2026-11-23'
status: 'draft'
baseline_commit: 'c7840d58e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-72-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-72-sensitive-contacts-private.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-72-5-sensitive-and-system-entities-are-invisible-to-agents.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-71-3-approve-each-agent-the-first-time-it-connects.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every assistant receives every field the tools emit. `find-contacts` returns email addresses, `get-contact` returns phones and the joined note text, and `search-graph` / `query-entities` / `common-connections` return Email, Phone and Note entities whose `name` is the address, the number or the note title. The per-host settings `redacted_fields` and `summaries_only` are stored since 71.3 (`agent_host_grants`, defaults `email, phone, notes, observations` / off) but nothing reads them: the dispatcher's response filter is the 70.2 pass-through. Responses carry no entity-ref declaration and no "via PersonalFLOW" marker. Because of this the 69.9 consent dialog lists what assistants receive today, not what they never receive (DW-288).

**Approach:** One response filter, keyed by tool name, runs on both agent paths after the tool:

- **Ledger:** the `AgentResponseFilter` seam.
- **Headless:** `registerCatalog` `gated()`, for the `legacy-unnamed` grant.

It reads the calling host's grant for this call and applies these steps in order:

1. Summaries Only projection, when the grant has it on.
2. Field redaction.
3. Provenance stripping.
4. The typed envelope plus the marker.

Field redaction lives only in that filter. Once it ships, the 69.9 consent dialog and the demystifier sample are rebuilt from its real output.

## Boundaries & Constraints

**Always:**

- **Vocabulary.** The redaction kinds are a closed set `email | phone | notes | observations`, in `src/shared/agentSurface/agentHostGrant.ts`. Grant writes (service schema and IPC `featureSchemas`) accept only these kinds.
- **What each kind removes**, in success payloads only:
  - `email`: record keys `emails` / `email`, the `name` of an `Email` record, and `propose-contact`'s top-level `email`.
  - `phone`: `phones` / `phone`, and the `name` of a `Phone` record.
  - `notes`: `get-contact.notes`, and the `name` of a `Note` record.
  - `observations`: any `observations` key. No tool emits one today.
  - The record and its `id` / `type` stay, so counts, totals and pages are unchanged.
- **Unknown keys are dropped.** Each tool declares its record locations and the allowlisted keys of each record kind in one map, exhaustive over `AgentToolName` (the same pattern as `RETURNED_ENTITY_ID_EXTRACTORS`). A key a tool does not declare is dropped, so a new field is hidden until someone classifies it.
- **Summaries Only.**
  - Each entity record is reduced to `id, type, name, company` plus a rule-based `summary`. `summary` is built from `job_title` and `company`, falling back to the type name. It is built in the filter, with no service or Intelligence call.
  - Redaction then applies on top, so an `Email` record's `name` is still dropped when `email` is redacted.
  - What happens to non-record data is decided by OQ5.
- **Freshness.** The filter uses the grant snapshot the gate read for this same call: the ledger gate's cache, cleared on every committed grant write, or the headless gate's fresh read. A saved change applies to the next call. It is audited `consent_change` by the existing `AgentHostGrantService.updateGrant`.
- **Malformed values.** A malformed stored `redacted_fields` (not JSON, not a string array, or containing an unknown kind) or `summaries_only` (not 0/1):
  - no longer makes the repository throw;
  - makes the filter apply the defaults (`DEFAULT_REDACTED_FIELDS` / off);
  - is logged once per host and raw value (no PII);
  - leaves the call itself running.
- **Provenance.** Host-identifying keys are stripped anywhere in a success payload, including relation `properties`: `created_by`, `updated_by`, `host_id`, `authored_by`, `source_host`, `agent_host`, `source_context`, `session_id`. No host is named today (DW-290), so all of them are stripped.
- **Errors.** Error results (`isError`) are never redacted or projected.
- **Composition with 72.5.** The 72.5 scope, the D2 `company: null` rule and the pre-tool id check are untouched. `entity_ids_returned` is still read post-filter, so it holds only the refs the host saw.
- **Never wider.** The filter can only remove data or add envelope keys. Green field: no upgrade or backfill path.

**Never:**

- No field redaction in `src/services/**`, `src/repositories/**` or `src/mcp/plugins/**`. An architecture test pins this.
- No untrusted-text wrapping or pattern stripping (72.3).
- No per-host editing UI (OQ1).
- No change to scope or gates, no new `AgentErrorCode` / `AuditEventType`, no migration.
- No LLM call anywhere on the path.

## I/O & Edge-Case Matrix

| Scenario             | Input / State                                           | Expected                                                     | Error handling |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------ | -------------- |
| Default host         | new grant, `find-contacts`                              | contacts have no `emails`; `omitted_fields` = the four kinds | —              |
| Email entity         | `search-graph` hits an `Email` record, `email` redacted | `{id, type:"Email"}` without `name`; `total` unchanged       | —              |
| Phone                | `get-contact`, defaults                                 | no `phones`, no `notes`; `stats` kept                        | —              |
| Nothing redacted     | `redacted_fields: []`                                   | today's keys, plus the envelope                              | —              |
| Summaries Only       | `get-contact`, on                                       | `contact` = `{id,type,name,company,summary}`                 | —              |
| Change between calls | user saves `summaries_only: true`                       | next call is projected; audit row `consent_change`           | —              |
| Malformed value      | `redacted_fields = 'x'`                                 | defaults applied; one log line; call served                  | logged once    |
| Headless             | `legacy-unnamed`, `add-contact`                         | echoed contact redacted like reads                           | —              |
| Error                | not-found id                                            | text unchanged, `_meta` marker only                          | —              |
| Undeclared key       | handler adds `foo` to a record                          | `foo` absent                                                 | —              |

</frozen-after-approval>

## Open Questions

1. **Editing UI.** Should this story let the user change redaction and Summaries Only?
   - **A (recommended).** No UI. The 71.4 host matrix owns editing. The settings are already writable through `kg:privacy:updateAgentHostGrant` (audited), and every host gets the safe defaults.
   - **B.** A minimal editor in the 69.9 panel for the `legacy-unnamed` host only. The user can choose now, at the cost of a second editor that 71.4 later replaces.
2. **Envelope and marker shape.**
   - **A (recommended).** Additive keys at the top level of the existing JSON: `via: "PersonalFLOW"`, `entity_refs: [{id, type}]`, `omitted_fields`, `summaries_only`. Every result, errors and gate refusals included, carries MCP `_meta: { via: "PersonalFLOW" }`. No text prefix. Today's keys, the 72.5 not-found text and the audit extractors are unchanged.
   - **B.** Nest the payload under `data`. This breaks every host prompt and the SKILL docs.
   - **C.** The security spec's inline prefix `[via PersonalFLOW] ` before the JSON text. The text is then no longer parseable JSON.
3. **What `omitted_fields` lists.**
   - **A (recommended).** Always the host's configured redaction kinds. It never reveals whether this contact has a phone or a note.
   - **B.** Only the kinds actually removed from this response. More precise, but it is a presence oracle.
4. **`summary` outside Summaries Only.** FR-12 says a new host gets "name, company, role and summary".
   - **A (recommended).** `summary` appears only in Summaries Only. Default mode returns today's profile keys minus the redacted kinds.
   - **B.** Add the rule-based `summary` to every entity record in every mode.
5. **Summaries Only for non-record data.**
   - **A (recommended).** Keep ids, counts, totals, relation `type`/`from`/`to`/`direction`, `confidence`, `match_reasons` and gap `gap_type`/`severity`. Drop every free text: relation `context` / `properties`, gap `description` / `recommended_action`, `notes`, `created_at`, LinkedIn URL.
   - **B.** In Summaries Only, refuse tools that return no entity records (`get-relations`, `find-path`, `gap-analysis`). Stricter, but those tools break.
6. **72.5 residual R6: email domains.** A visible contact whose employer is private can reveal that company through its email domain when the host does not redact `email`.
   - **A (recommended).** Accept it as a named residual with a DW entry. `email` is redacted by default, and un-redacting it is the user's explicit choice.
   - **B.** Also drop such a contact's emails whatever the grant. That needs a scope rule in `AgentReadService`, a widening of 72.5.

## Code Map

- **Grant storage (71.3).**
  - `src/repositories/AgentHostGrantRepository.ts`: `decodeRedactedFields` throws today. Make it lenient: return `null` when malformed, and likewise for `summaries_only`.
  - `.types.ts`: `AgentHostGrantRow`.
  - `src/services/kg/privacy/AgentHostGrantService.ts`: schema `:64-75` (tighten to the enum); `toView` `:342`; `updateGrant` already audits `consent_change` and notifies.
  - `src/electron/validation/featureSchemas.ts:152`: the IPC mirror of the schema.
  - `src/shared/agentSurface/agentHostGrant.ts:40`: `DEFAULT_REDACTED_FIELDS`. Add `REDACTION_FIELDS`, type `RedactionField`, and `parseRedactionSettings`.
- **Ledger.**
  - `src/electron/main/agentDispatcher/dispatcherSeams.ts`: `AgentResponseFilter.apply(ctx, entry, result)`; `passThroughResponseFilter`.
  - `agentDispatcher.ts`:
    - `runTool` runs the tool, then `filter.apply`.
    - Refusals return before the filter: add the `_meta` marker in one final step that every return passes through.
  - `hostGrantGate.ts`: the snapshot cache is internal. Extract it into a shared snapshot reader used by both gate and filter.
  - `installAgentDispatcher.ts`: inject the filter.
- **Headless.**
  - `src/mcp/catalog/registerCatalog.ts` `gated()`: filter after `handler(args, { scope })`; marker on every return.
  - `src/mcp/hostGrantGate.ts`: expose the snapshot the check read.
- **Payload shapes.** All successes go through `textResponse` (`src/mcp/utils.ts:7`). Errors go through `errorResponse` / `recordNotFoundResponse` / `agentErrorResult`, all with `isError`.
  - Record mappers: `mapEntityToContact` (`:106`: `id, first_name, last_name, company, job_title, tags, emails`, plus optional `phones, linkedin_url, created_at`) and `mapEntitySummary` (`:119`).
  - Per-tool shapes: see `RETURNED_ENTITY_ID_EXTRACTORS` (`returnedEntityIds.ts`) and the handlers in `src/mcp/plugins/*/tools/`. `get-contact` emits `notes` (joined) and `relationships[].context`; `get-relations` emits relation `properties`; `get-network` emits `relationship.context`; `propose-contact` emits top-level `email`.
- **Result type.** `AgentToolResult` (`src/mcp/catalog/handlerTypes.ts:30`): add an optional `_meta`.
- **Renderer (DW-288).**
  - `src/renderer/src/components/settings/panels/MCPSettingsSection.parts.tsx`: `RECEIVES_ITEMS`; add a never-receives list.
  - `agentAccessDemystifierFixture.ts`: rebuild from filtered output.
  - Drift test `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx`.
  - i18n `en.json:1380` / `fr.json:1072`.
- **Docs.** `src/mcp/skill/SKILL.template.md`, then `npm run mcp:skill:gen`.
- **Reuse, don't duplicate.** `AgentReadScope` / `AgentReadService` stay as they are. No LLM path exists on the agent pack (AD-22 excludes Intelligence).

## Tasks & Acceptance

**Execution:**

- [ ] `src/shared/agentSurface/agentHostGrant.ts`
  - Add `REDACTION_FIELDS`, `RedactionField` and `parseRedactionSettings(raw)` returning `{ redacted_fields, summaries_only, malformed }`.
  - Pure; it is the single source for every layer.
- [ ] `AgentHostGrantRepository.ts` and its `.types.ts`
  - Lenient decode for the two columns.
  - Repository test cases for the malformed values.
- [ ] `AgentHostGrantService.ts` and `featureSchemas.ts`
  - Enum-validated `redacted_fields`.
  - `toView` resolves malformed values to the defaults.
- [ ] `src/mcp/catalog/responseFilter/` (new)
  - `toolProjections.ts`: exhaustive over `AgentToolName`; record locations, record kind and allowlisted keys.
  - `redaction.ts`: the kind → key rules.
  - `summaries.ts`: the projection and the one-line rule.
  - `provenance.ts`: the denylist.
  - `envelope.ts`: `entity_refs`, `via`, `omitted_fields`, `summaries_only`, `_meta`.
  - `applyResponseFilter(entry, result, settings)`: pure, never throws into the caller. If it throws, the call returns the generic failure, never the raw data.
- [ ] `hostGrantGate.ts`, a shared snapshot module and `dispatcherSeams.ts`
  - `createGrantResponseFilter`, which reads the call's snapshot.
  - Marker on every dispatcher return.
- [ ] `registerCatalog.ts` and `src/mcp/hostGrantGate.ts`
  - The same filter and marker on the headless path.
- [ ] Renderer `MCPSettingsSection.parts.tsx` and the fixture, plus en/fr
  - Add the never-receives list ("by default").
  - Rebuild the demystifier sample from `applyResponseFilter` output under the defaults.
  - Move the drift test to the real filter.
  - Close DW-288.
- [ ] `SKILL.template.md` plus regeneration
  - Document the envelope keys and the omitted fields.
- [ ] Tests, red first
  - Per-tool filter unit tests over each tool's real fixture, for each kind, for Summaries Only and for undeclared keys.
  - Dispatcher and headless wiring.
  - Malformed value: logged once.
  - Next call after `updateGrant`.
  - Architecture test `agent-response-filter.test.ts`: no import of the filter, and no `redacted_fields` / `summaries_only` reference, under `src/services`, `src/repositories` or `src/mcp/plugins`, except the grant service, repository and state files. The agent pack holds no Intelligence member.
  - Integration test over real SQLite: default host, then Summaries Only, both pack builders.

**Acceptance Criteria:**

- Given a new grant, when it is created, then `redacted_fields` = email, phone, notes, observations, and `find-contacts` / `get-contact` return no email, phone or notes.
- Given a redacted kind, when a tool would return it, then it is omitted and `omitted_fields` names it.
- Given Summaries Only, when any tool reads, then only `id, type, name, company, summary` cross for each entity record, and no service beyond the tool's own reads is called.
- Given the codebase, when the architecture tests run, then redaction exists only in the response filter.
- Given a saved change, when the host's next call runs, then it uses the new settings, and a `consent_change` audit row exists.
- Given a malformed stored value, when the filter loads it, then the defaults apply and one log line is written.
- Given any response, when it is returned, then it carries `_meta.via`, and a success also declares `entity_refs` (every returned entity) and has no host-provenance key.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/mcp tests/unit/electron/main tests/unit/architecture tests/unit/repositories tests/unit/services/kg/privacy tests/unit/renderer/components/settings` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:repo-coverage && npm run check:components && node scripts/validate-ipc-contracts.cjs` -- expected: clean (known `TS7016` on `database.types.ts` excepted)

## Implementation Notes

## Spec Change Log

## Review Triage Log

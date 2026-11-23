---
title: 'Story 72.4: Choose what agents never see'
final_revision: f1a9a1601bab1ab2041925f036b834f435c034d8
type: 'feature'
created: '2026-11-23'
status: 'done'
baseline_commit: 'c7840d58eea4e20c066f4a0dee31ee4226b735ad'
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

## Decisions

**User decisions (2026-11-23, "Recommandations" on questions 1–6, then "Oui, amende"):**

- **D1 No editing UI.** The 71.4 host matrix owns editing. The settings stay writable through `kg:privacy:updateAgentHostGrant`, which is audited. Stated consequence, not a gap: until 71.4 ships, users get only the defaults and cannot edit them in the app.
- **D2 Envelope and marker.** Success payloads keep today's keys at the top level and gain `via: "PersonalFLOW"`, `entity_refs: [{id, type}]`, `omitted_fields` and `summaries_only`. Every result carries MCP `_meta: { via: "PersonalFLOW" }`, including errors and gate or scope refusals. There is no text prefix, so the text stays parseable JSON and the 72.5 not-found text is unchanged.
- **D3 `omitted_fields`** always lists the host's configured redaction kinds, never only the kinds actually removed. A per-response list would reveal whether a contact has a phone or a note.
- **D4 `summary`** appears only in Summaries Only. Default mode returns today's profile keys minus the redacted kinds.
- **D5 Summaries Only for non-record data.**
  - Kept: ids, counts, totals, relation `type` / `from` / `to` / `direction`, `confidence`, `match_reasons`, and gap `gap_type` / `severity`.
  - Dropped, as free text: relation `context` / `properties`, gap `description` / `recommended_action`, `notes`, `created_at` and `linkedin_url`.
- **D6 Email domains (72.5 R6)** are accepted as residual R1, with a DW entry. `email` is redacted by default, and un-redacting it is the user's explicit choice.
- **D7 Malformed values (epic AC amended 2026-11-23).**
  - A malformed `redacted_fields` resolves to the four default kinds.
  - A malformed `summaries_only` resolves to ON, the strict side.
  - The error is logged once per host and raw value.
  - The epic AC is amended in this PR with the note "amended by user decision 2026-11-23".
- **D8 Free text never carries a redacted kind (user decision 2026-11-23, "Retire ces valeurs", after a security finding on PR #1078).**
  - **Pre-pass (both detectors).** NFKC; then delete every default-ignorable code point (`\p{Default_Ignorable_Code_Point}`: format characters, variation selectors, fillers such as U+3164), `\p{Cf}` and combining marks (`\p{M}`), so none ends a run or counts toward the separator cap; then map the full stops U+3002, U+FF61 and U+FF0E to `.`. Iteration is by code point, so astral digits count. After the third security round the detectors were simplified to fail closed by construction (orchestrator's call, inside the user's decision).
  - **Email.** While `email` is redacted, any free-text value becomes `null` when it has an `@` with at least one non-space character before it and a `.` somewhere in the non-space run after it. There is no finer parsing, and the whole value is dropped, never partially masked.
  - **Phone.** While `phone` is redacted, any free-text value becomes `null` when it has a run of 8 or more `\p{Nd}` digits, in any script. Digits in a run are joined only by non-letter, non-digit characters (any whitespace, punctuation or symbol), at most 2 in a row. A letter, a string edge or a longer stretch of separators ends a run. There is no upper bound.
    - The only exemption is a run that is exactly one date (`2026-11-23`, `23.11.2026`, `11/23/2026`) or exactly one ISO time (`09:30`, `09:30:00`, `09:30:00.000`, with HH < 24, MM < 60, SS < 60 and at most 3 fraction digits).
    - So `2026-11-01T09:30:00.000Z` is kept: the letters split it into a date run and a time run.
    - The exemption never applies to a run directly after `+`, and never to a date followed by more digits.
  - It is applied at the `freeText` shape level, at any depth, string values inside free-form `properties` bags included. The fields covered today are relation `context` (get-contact, get-network, link-contacts), get-relations `properties`, record-interaction `source_ref`, gap `description` / `recommended_action`, `notes` while that kind is not redacted, `linkedin_url` and `created_at`.
  - Name-bearing keys (`name`, `first_name`, `last_name`, `display_name`, the Summaries Only `name`) follow the same email and phone rule.
  - Counts, record structure and `omitted_fields` (D3) are unchanged.

**Named residuals (accepted):**

- **R1 (D6):** for a contact whose employer is private, the email domain can name that company when the host does not redact `email`. Tracked as a DW entry.
- **R2:** an agent can confirm a value it already knows by searching on it (for example `find-contacts` with an email address). The value itself is never returned.
- **R3:** `gap-analysis` signals such as `missing_email` / `missing_phone` reveal whether a value exists, not the value.
- **R4:** no proxy consumes ledger results until 70.5, so `_meta` surviving the ledger hop end to end is not exercised by a real host.
- **R5 (D8):** documented residuals, not further patches.
  - **Stopping rule (orchestrator, 2026-11-23, after four security rounds):** the detectors exist to catch contact details a person wrote into free text by accident or habit. Deliberate obfuscation of a value inside the user's own data is out of scope, because whoever obfuscates it already knows it. It is a documented residual: further detector findings of that class are listed here, not patched.
  - **Misses (accidental or obfuscated):** spelled-out numbers, digits interleaved with letters or homoglyphs, numbers split across fields or across more than 2 separators, obfuscated addresses (`kim at example dot org`, `kim @ example.org`) and numbers under 8 digits.
  - **Over-matches** (strict side, the value is dropped): any other run of 8 or more digits. That includes year ranges (`2018-2024`), a date followed by a time (`2026-11-23 09:30`), a date beside a count (`11/23/2026, 3 people`), lists of numbers joined by punctuation (`2018-2024; 12 projects`), ISO timestamps with an offset (`…+01:00`), account and card numbers, epoch and compact timestamps, and long numeric URL slugs. On the email side, any `x@y.` token.
  - **Kept:** single years, short counts, a lone date, a lone ISO time, and a lone `Z` ISO timestamp.
- **R6 (D8):** the `notes` kind does not reach free text. Relation context, gap texts and `source_ref` are note-like, and they still pass in default mode when they carry no address or number. User-written strings outside `freeText` and name-bearing keys are not scanned either: record `company`, `job_title`, `tags`, and crm-summary `top_tags`.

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
  - Non-record data follows D5.
- **Freshness.** The filter uses the grant snapshot the gate read for this same call: the ledger gate's cache, cleared on every committed grant write, or the headless gate's fresh read. A saved change applies to the next call. It is audited `consent_change` by the existing `AgentHostGrantService.updateGrant`.
- **Malformed values.** A malformed stored `redacted_fields` (not JSON, not a string array, or containing an unknown kind) or `summaries_only` (not 0/1):
  - no longer makes the repository throw;
  - makes the filter apply `DEFAULT_REDACTED_FIELDS` for `redacted_fields`, and Summaries Only ON for `summaries_only` (D7);
  - is logged once per host and raw value (no PII);
  - leaves the call itself running.
- **Provenance.** Host-identifying keys are stripped anywhere in a success payload, including relation `properties`: `created_by`, `updated_by`, `host_id`, `authored_by`, `source_host`, `agent_host`, `source_context`, `session_id`. No host is named today (DW-290), so all of them are stripped.
- **Errors.** Error results (`isError`) are never redacted or projected.
- **Composition with 72.5.** The 72.5 scope, the D2 `company: null` rule and the pre-tool id check are untouched. `entity_ids_returned` is still read post-filter, so it holds only the refs the host saw.
- **Never wider.** The filter can only remove data or add envelope keys. Green field: no upgrade or backfill path.

**Never:**

- No field redaction in `src/services/**`, `src/repositories/**` or `src/mcp/plugins/**`. An architecture test pins this.
- No untrusted-text wrapping or pattern stripping (72.3).
- No per-host editing UI (D1).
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
| Malformed value      | `redacted_fields = 'x'`; `summaries_only = 7`           | four default kinds; Summaries Only ON; call served           | logged once    |
| Headless             | `legacy-unnamed`, `add-contact`                         | echoed contact redacted like reads                           | —              |
| Error                | not-found id                                            | text unchanged, `_meta` marker only                          | —              |
| Undeclared key       | handler adds `foo` to a record                          | `foo` absent                                                 | —              |

</frozen-after-approval>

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

- [x] `src/shared/agentSurface/agentHostGrant.ts`
  - Add `REDACTION_FIELDS`, `RedactionField` and `parseRedactionSettings(raw)` returning `{ redacted_fields, summaries_only, malformed }`.
  - Pure; it is the single source for every layer.
- [x] `AgentHostGrantRepository.ts` and its `.types.ts`
  - Lenient decode for the two columns.
  - Repository test cases for the malformed values.
- [x] `AgentHostGrantService.ts` and `featureSchemas.ts`
  - Enum-validated `redacted_fields`.
  - `toView` resolves malformed values to the defaults.
- [x] `src/mcp/catalog/responseFilter/` (new)
  - `toolProjections.ts`: exhaustive over `AgentToolName`; record locations, record kind and allowlisted keys.
  - `redaction.ts`: the kind → key rules.
  - `summaries.ts`: the projection and the one-line rule.
  - `provenance.ts`: the denylist.
  - `envelope.ts`: `entity_refs`, `via`, `omitted_fields`, `summaries_only`, `_meta`.
  - `applyResponseFilter(entry, result, settings)`: pure, never throws into the caller. If it throws, the call returns the generic failure, never the raw data.
- [x] `hostGrantGate.ts`, a shared snapshot module and `dispatcherSeams.ts`
  - `createGrantResponseFilter`, which reads the call's snapshot.
  - Marker on every dispatcher return.
- [x] `registerCatalog.ts` and `src/mcp/hostGrantGate.ts`
  - The same filter and marker on the headless path.
- [x] Renderer `MCPSettingsSection.parts.tsx` and the fixture, plus en/fr
  - Add the never-receives list ("by default").
  - Rebuild the demystifier sample from `applyResponseFilter` output under the defaults.
  - Move the drift test to the real filter.
  - Close DW-288.
- [x] `SKILL.template.md` plus regeneration
  - Document the envelope keys and the omitted fields.
- [x] Tests, red first
  - Per-tool filter unit tests over each tool's real fixture, for each kind, for Summaries Only and for undeclared keys.
  - Dispatcher and headless wiring.
  - Malformed values: `redacted_fields` → four defaults, `summaries_only` → ON, logged once.
  - `_bmad-output/planning-artifacts/epics/epic-72-sensitive-contacts-private.md` -- amend the malformed-value AC (D7) with the note "amended by user decision 2026-11-23".
  - `deferred-work.md` -- one DW entry for R1 (email domains).
  - Next call after `updateGrant`.
  - Architecture test `agent-response-filter.test.ts`: no import of the filter, and no `redacted_fields` / `summaries_only` reference, under `src/services`, `src/repositories` or `src/mcp/plugins`, except the grant service, repository and state files. The agent pack holds no Intelligence member.
  - Integration test over real SQLite: default host, then Summaries Only, both pack builders.

**Acceptance Criteria:**

- Given a new grant, when it is created, then `redacted_fields` = email, phone, notes, observations, and `find-contacts` / `get-contact` return no email, phone or notes.
- Given a redacted kind, when a tool would return it, then it is omitted and `omitted_fields` names it.
- Given Summaries Only, when any tool reads, then only `id, type, name, company, summary` cross for each entity record, and no service beyond the tool's own reads is called.
- Given the codebase, when the architecture tests run, then redaction exists only in the response filter.
- Given a saved change, when the host's next call runs, then it uses the new settings, and a `consent_change` audit row exists.
- Given a malformed stored `redacted_fields`, when the filter loads it, then the four default kinds apply; given a malformed `summaries_only`, then Summaries Only is ON; either way one log line is written per host and value (D7).
- Given any response, when it is returned, then it carries `_meta.via`, and a success also declares `entity_refs` (every returned entity) and has no host-provenance key.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/mcp tests/unit/electron/main tests/unit/architecture tests/unit/repositories tests/unit/services/kg/privacy tests/unit/renderer/components/settings` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:repo-coverage && npm run check:components && node scripts/validate-ipc-contracts.cjs` -- expected: clean (known `TS7016` on `database.types.ts` excepted)

**Environment:**

- Work only inside the git worktree `/Users/olivier/Projects/PersonalFlow/.claude/worktrees/agent-ad0a02c162ab7ce7a` (branch `feature/72-4-choose-what-agents-never-see`). Use absolute paths under it; never write under `/Users/olivier/Projects/PersonalFlow/src` or any other path of the main checkout or other worktrees.
- `node_modules` is a symlink to the main checkout: never run `npm install`, never commit the symlink. Run unit tests with `SKIP_REBUILD=true npx vitest run …`.
- Write the red test first for each surface, see it fail for the right reason, then implement. Assert real values (keys present and absent, counts unchanged).
- Read the nested `CLAUDE.md` of each layer before editing it (`src/services/`, `src/repositories/`, `src/electron/`, `src/renderer/`, `tests/`). Files stay under 500 lines (split, never a lint override); options object above 4 parameters; type-only imports of services in production code; all UI strings through i18n (en and fr). `*.snap` files are gitignored: avoid new snapshots, or report them.
- Do not commit, push, or edit `sprint-status.yaml` or `deferred-work.md` (the orchestrator does). Do not edit a shipped migration.
- Known environmental noise to leave alone and report: `npm run typecheck` error `src/types/services/database.types.ts(5,49): TS7016 … 'better-sqlite3-multiple-ciphers'`; unit failures in `dependency-cve-floor`, `sqlite-types-resolution`, `sqlite-prebuild-packaging`, `verify-native-modules`, `ChatMessageRepository`, `OfflineQueueRepository`, `OfflineQueueService`. Any other failure is yours. If real-SQLite integration tests cannot load the native module, say so rather than reporting them as passed.
- Diff coverage on changed lines must reach 80% from unit tests alone (integration tests do not count toward it).

## Implementation Notes

- 2026-11-23, build (base `c7840d58e`):
  - **Vocabulary.** `REDACTION_FIELDS`, `RedactionField`, `isRedactionField` and `parseRedactionSettings` in `agentHostGrant.ts`; `DEFAULT_REDACTED_FIELDS` is now typed `RedactionField[]`. `parseRedactionSettings` accepts the decoded array or its JSON text and the 0/1 integer or a boolean.
  - **Storage.** `AgentHostGrantRow.redacted_fields` / `summaries_only` are `| null` when malformed (a well-formed array with an unknown kind is kept as is; `parseRedactionSettings` judges kinds). `upsert` takes the new non-null `AgentHostGrantWrite`. `updateGrant` rewrites a malformed column it leaves alone as its strict resolution (defaults / ON), so the effective settings never widen; `toView` shows the resolution.
  - **Filter.** `src/mcp/catalog/responseFilter/`: `shapes.ts` (the declaration vocabulary and the entity-record allowlist), `toolProjections.ts`, `redaction.ts`, `summaries.ts`, `provenance.ts`, `envelope.ts`, `settings.ts` (the logging resolver), `applyResponseFilter.ts`. The payload's own key order is kept. An unknown tool, a non-JSON or non-object payload, or any throw returns the generic failure plus the marker.
  - **Log once (D7).** One resolver per ledger install / per headless server, keyed by host, column and raw value. The repository hands over `null` for a value it could not decode, so two different undecodable raw values of one column log once; values that decode (unknown kinds, other integers) are keyed by their value. The line names the host and the column only.
  - **Ledger.** `hostGrantSnapshots.ts` holds the cache (moved out of the gate) and a per-call `WeakMap` keyed by the dispatch context: the gate remembers the snapshot it admitted a call with and `createGrantResponseFilter` (in `dispatcherSeams.ts`) reads exactly that one; with none it applies the strictest settings. `installAgentDispatcher` wires both with one store. The dispatcher marks every return in a final step; audits read the unmarked result. The `passThroughResponseFilter` default is kept for pipeline tests only.
  - **Headless.** `ToolGate` gains an optional `admit()` (verdict plus the grant row it read); `createHeadlessHostGate` implements it from the same fresh read. `gated()` filters with that row; a gate without `admit` gets the strictest settings. `installMcpEnabledGate` and the unavailable-tool refusal also carry the marker. `_meta` is verified to survive the MCP SDK and the ledger socket.
  - **Renderer.** The consent dialog lists what an assistant reads and, under `agent-access-consent-never`, one line per default kind; `receivesEmail` / `receivesNoteTitles` are removed (en, fr). The demystifier sample is the filter's real output under the defaults; the drift test runs `applyResponseFilter` over `mapEntityToContact`.
  - **Tests updated deliberately.** Result-equality assertions gained the marker (dispatcher, scope, tool tests); the shared tool-test `allow_gate` admits with an open grant (nothing redacted, Summaries Only off) so handler tests keep pinning full payloads; integration tests that pin full payloads seed the legacy grant with `redacted_fields: []` through the audited writer; the single-writer test names `hostGrantSnapshots.ts` as the ledger reader.
  - **Epic AC (D7)** was already amended in `efbf59a91`. `deferred-work.md` (R1 entry, DW-288 close) is left to the orchestrator.

- 2026-11-23, review pass 1 patches (see Review Triage Log): email-shaped values in name-bearing keys (`personName` flag) become null under `email` redaction; redacted-kind keys are denied at any depth; headless `gated()` catches throws (generic failure plus marker) and marks SDK-produced results; the repository returns `{ malformed: <raw> }` for a malformed redaction column, so the resolver logs once per host, column and raw value (supersedes the `null` note above); `updateGrant` audits `repaired` columns; both grant schemas refuse duplicate kinds; get-contact inline contacts carry `type`, link-contacts endpoints default to Contact. Orchestrator: DW-288 closed, DW-313 (R1) and DW-314 written; `origin/dev` merged (2167e46dc).
- Pre-existing, not caused here: `src/renderer/src/pages/__tests__/Companies.test.tsx` (4 page-view tests) fails on this branch; `Companies.tsx` has no `analytics:page` call and no file it imports is touched by this change.

- 2026-11-23, D8 (orchestrator, after the user's decision): `containsPhoneNumber` and `dropTextCarryingRedactedKind` in `responseFilter/redaction.ts`; `projectValue` applies it to every `freeText` value after provenance stripping, and the name-bearing mask now uses it (email and phone). Red first: `tests/unit/mcp/catalog/responseFilter/freeTextRedaction.test.ts` (21 field cases failed with a stub detector, plus the record-name case and the 8 detector matches). SKILL template and generated docs gained one sentence; the demystifier sample (`find-contacts`) is unchanged; the consent copy promises no more than this (it names kinds, not detection), so it is unchanged.

- 2026-11-23, D8 hardening (two security leads, forwarded by the orchestrator): (1) `isPhoneRun` no longer lets a run above 15 digits through (fail closed); (2) both detectors NFKC-normalise first, and the phone scanner takes any `\p{Nd}` digit and any whitespace, dash, `.`, `/` or bracket as a separator (single-character regexes only, still linear). Red first: 10 new tests failed before the change (a number beside other digit groups, a run above 15 digits, full-width digits, no-break / narrow / thin spaces, slashes, Arabic-Indic digits, a non-breaking hyphen, a full-width `＠`); the kept-text cases and `23/11/2026` / `2026-11-23 09:30` stay green.

- 2026-11-23, D8 round 3 (three more security leads; orchestrator: simplify so the detectors fail closed by construction): the detectors moved to `responseFilter/textDetectors.ts` (re-exported by `redaction.ts`). One shared pre-pass (NFKC, delete `\p{Cf}` / U+034F / variation selectors, map U+3002 / U+FF61 / U+FF0E to `.`), iteration by code point; email = `@` with a non-space before it and a `.` after it in the same non-space run; phone = 8 or more `\p{Nd}` digits joined by at most 2 non-letter, non-digit characters in a row, no upper bound, exempt only when the whole run is one date or one ISO time and not after `+`. Red first: 14 tests failed against the previous detector (soft hyphen, zero-width space, variation selector, U+034F, astral Adlam digits, `+`-prefixed date, date followed by digits, two ideographic full stops, and the five documented over-matches); all 174 response-filter tests pass after. The kept list now holds single years, short counts, a lone date / time / `Z` timestamp; what now over-matches is listed in R5.

- 2026-11-23, D8 round 4 (last): the pre-pass deletes `\p{Default_Ignorable_Code_Point}`, `\p{Cf}` and `\p{M}` (the runtime's V8 accepts the property name); `isLoneTime` requires HH < 24, MM < 60, SS < 60 and at most 3 fraction digits. Red first: a Hangul filler inside a number, a clock with a phone-sized fraction and an impossible clock failed before; the Mongolian variation selector and combining-mark cases already passed (marks counted as separators) and now pin the deletion. Stopping rule written into R5.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-23): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG), plus two leads from an automated security review forwarded by the orchestrator (SEC). No intent gap, no bad_spec: patches were applied by the implementation subagent, red first; deferrals written as DW-313 (R1) and DW-314.

| #   | Finding                                                                                                                                                                                                                                   | Verdict | Evidence                                                                                                                                                                     | Route                                                                                                                                            |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `gap-analysis` `contacts[].display_name` falls back to the contact's first email, and any record `name` / `first_name` / `last_name` can be an address, so an email crosses under `email` redaction and in Summaries Only (BH, EC, SEC 1) | high    | `gapReview.ts` `displayNameOf` ends with `firstEmailOf(properties)`; `toolProjections.ts` declared `display_name: v`                                                         | patch — applied (email-shaped values in name-bearing keys become null when `email` is redacted)                                                  |
| 2   | Gap `description` / `recommended_action` may embed a name or an email (SEC 1)                                                                                                                                                             | false   | Every gap text is a fixed string in `GapAnalysisService.ts` (`signal(...)` callers, lines ~198-330); the only interpolation is `Last interaction was ${daysSince} days ago.` | reject                                                                                                                                           |
| 3   | Nested free-form values (relation `properties`, `value()` bags) keep `email` / `phone` / `notes` keys of redacted kinds; only `observations` was denied (SEC 2, EC)                                                                       | medium  | `filterPayload` built `denied` from `PROVENANCE_KEYS` plus `observations` only                                                                                               | patch — applied (every redacted kind's keys denied at any depth)                                                                                 |
| 4   | Headless `gated()`: a throw from the gate, the lazy handler factory or the handler reaches the MCP SDK with its raw message and no `_meta`; SDK-produced results (argument validation) carry no marker (BH, EC)                           | medium  | No try/catch around `admitCall` / `handler`; `installUnavailableToolRefusal` returned `sdkCallTool`'s result unmarked; D2 says every result carries the marker               | patch — applied                                                                                                                                  |
| 5   | Filter failures are silent: `applyResponseFilter` returns the generic failure without logging, and shape drift drops values without a trace (BH)                                                                                          | low     | True, but the module is shared with the headless server (stdout is the transport) and a logging hook adds surface; a failure fails closed                                    | reject                                                                                                                                           |
| 6   | "Unknown keys are dropped" stops at `value()` bags (`tags`, `top_tags`, `counts`, `latest_interaction`, `match_reasons`, relation `properties`) (BH, EC)                                                                                  | low     | Today these hold scalars or fixed keys; finding 3's deep deny removes redacted-kind keys inside them                                                                         | reject                                                                                                                                           |
| 7   | Tool error texts interpolate service error messages, which the filter never redacts (BH)                                                                                                                                                  | medium  | Pre-existing in the handlers (`Error: ${error.message}` etc.); the approved spec exempts `isError` from redaction                                                            | defer — DW-314                                                                                                                                   |
| 8   | Inline records without `type` (get-contact `relationships[].contact`, link-contacts `from`/`to`, get-network fallback) declare `type: null` and summarise as "Record"; name redaction by type cannot fire there (BH)                      | low     | `isNetworkRelation` keeps `has_*` targets out, so no Email/Phone/Note reaches those positions today; the type gap is real                                                    | patch — applied (get-contact adds the entity type; link-contacts positions default to Contact); get-network's missing-entity fallback left as is |
| 9   | Malformed values log once per host and column, not per raw value: the repository collapses every undecodable value to `null` (BH, EC)                                                                                                     | low     | Deviation from the frozen "logged once per host and raw value"                                                                                                               | patch — applied (repository keeps the raw value for a malformed column; never printed)                                                           |
| 10  | `updateGrant` rewrites a malformed column it did not touch, without recording it (BH, EC)                                                                                                                                                 | medium  | `writeUpdate` resolved `stored` and upserted it; the audit payload carried only the update                                                                                   | patch — applied (`repaired` columns in the `consent_change` metadata)                                                                            |
| 11  | Grant schemas accept duplicate kinds (`.max(length * 2)`) and the audit records them raw (BH)                                                                                                                                             | low     | Both schema copies; direct correction                                                                                                                                        | patch — applied (`.max(REDACTION_FIELDS.length)` plus uniqueness)                                                                                |
| 12  | `SKILL.md` `metadata.version` not bumped (BH)                                                                                                                                                                                             | false   | Rendered from `package.json` by `scripts/generate-mcp-skill.ts` (same rejection as 72.5 #19)                                                                                 | reject                                                                                                                                           |
| 13  | R1 DW entry and DW-288 closure missing from the diff (BH)                                                                                                                                                                                 | false   | Orchestrator-owned per the spec's Environment section; written in this PR (DW-313, DW-288 closed)                                                                            | reject                                                                                                                                           |
| 14  | Consent and demystifier descriptions omit observations (BH)                                                                                                                                                                               | low     | Direct copy correction, en and fr                                                                                                                                            | patch — applied                                                                                                                                  |
| 15  | The install test cannot tell a shared snapshot store from a missing one (strictest fallback passes the same assertions) (VG)                                                                                                              | medium  | Pre-verified by VG: `installAgentDispatcher.test.ts` asserts marker, no email, default `omitted_fields` only                                                                 | patch — applied (asserts `summaries_only: false`, profile keys present, an open grant passes the email)                                          |
| 16  | The ledger's malformed-setting `logger.warn` reporter is untested (VG)                                                                                                                                                                    | low     | Pre-verified by VG; rides with #15                                                                                                                                           | patch — applied                                                                                                                                  |

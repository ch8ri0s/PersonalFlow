---
title: 'Story 77.3 — Propose up to 500 people in one call'
type: 'feature'
created: '2026-11-27'
status: 'done'
baseline_commit: '5c388e5969638f42cd5efc93e54d2f5ebb303c90'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-77-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-77-2-a-proposed-person-who-may-already-be-a-contact-is-flagged-not-duplicated.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An assistant going through a mailbox can only call `propose-contact` once per person, so a first import is hundreds of calls, each paying its own scans.

**Approach:** Add a `propose-batch` tool (class `propose-only`) that takes 1–500 people and returns one 77.1 result per item, in input order. Each item gets the same checks as `propose-contact`, including the 77.2 duplicate flag. Per-call scans run once per batch, not once per item.

## Boundaries & Constraints

**Always:**

- **Input.**
  - `{ items: [...], origin? }`, where each item has `propose-contact`'s fields. `origin` applies to the whole call.
  - The catalog schema is loose (`items` an array of unknowns, `min(1)`, no `max`). The handler then:
    - refuses the whole call with `refused` / `over_limit` before processing anything when there are more than 500 items;
    - validates each item with `propose-contact`'s item schema, and refuses only that item as `invalid`.
- **Per item, in input order:**
  - the same rules as `propose-contact`: `already_contact` with the contact id; a hidden owner reads `dismissed`; `already_pending` with `suggestion_id`; company inference; the 77.2 `possible_duplicate_of`; pipeline noise is `invalid`; `pending_cap`;
  - a dismissed email is `dismissed`. Both tools check dismissed suggestions and the `dismissed_email_blocklist` (FR-25).
  - A repeat of an earlier email in the same batch is `already_pending`, pointing at the first occurrence's `suggestion_id` when it has one.
- **Result.**
  - `{ results: [{ index, email, result, reason?, suggestion_id?, contact?, possible_duplicate_of? }], counts: { proposed, refused_by_reason } }`.
  - Compact JSON, with one shared message for the call, not one per item.
  - `results.length` always equals `items.length`.
  - Every code comes from `writeResults.ts`.
- **One shared per-item path.** `propose-contact` and `propose-batch` share one per-item function, so the two can't drift. `propose-contact`'s responses stay byte-compatible except for the blocklist check.
- **Speed.**
  - The pending (all sources) and dismissed sets are fetched once per batch.
  - Items are processed one after another, yielding to the event loop between items (`yieldToEventLoop`). No `Promise.all` over items.
  - 200 items complete in under 5 s on a test database with 2,000 contacts, and event-loop lag stays within the 70.4 budget (p95 ≤ 50 ms).
  - A 500-item batch finishes well inside the proxy's 30 s call timeout.
- **Audit and limits.**
  - One call is one write for rate limits. The limiter sees one call; nothing new to build.
  - The audit records returned contact and duplicate ids, plus the reason `pending_cap` if any item was capped.
  - `LEDGER_NOT_RUNNING` comes from the generic proxy relay; nothing new is needed there.
- **Mode.** A mode of `off` refuses with `TOOL_OFF` through the existing gate. The tool never writes the graph, only suggestion rows.
- **Pending cap (decided 2026-11-27).** `AGENT_PENDING_CAP` rises from 50 to 500 for all agent proposals, so it matches the batch limit; still per (host, session), counting pending + deferred. Update the 77.1 skill doc / tests that assert 50.

**Never:**

- Writing entities directly, or auto-approving.
- Raising the 1 MiB frame limit or the 30 s timeout.
- Changing dedup thresholds or the scorer.
- Accepting more than 500 items, even partially.

## I/O & Edge-Case Matrix

| Scenario         | Input / State                                                      | Expected Output / Behavior                                                                                                                    | Error Handling |
| ---------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Mixed batch      | 5 items: new, existing contact, pending, dismissed, near-duplicate | 5 results in order: `proposed`, `refused/already_contact`, `refused/already_pending`, `refused/dismissed`, `proposed`+`possible_duplicate_of` | N/A            |
| Over limit       | 501 items                                                          | whole call `refused/over_limit`; no rows written                                                                                              | refused        |
| Malformed item   | item 3 has no email                                                | item 3 `refused/invalid`; others processed                                                                                                    | per item       |
| Repeat in batch  | same email at 1 and 4                                              | 1 `proposed`; 4 `refused/already_pending` with 1's `suggestion_id`                                                                            | per item       |
| Blocklisted only | email in `dismissed_email_blocklist`, dismissed row archived       | `refused/dismissed`                                                                                                                           | per item       |
| Hidden owner     | email owned by a Sensitive contact                                 | `refused/dismissed`, contact never named                                                                                                      | per item       |
| Cap reached      | cap reached mid-batch                                              | earlier items `proposed`; later `refused/pending_cap`; audit reason `pending_cap`                                                             | per item       |
| Mode off         | `propose-batch` off for the host                                   | `TOOL_OFF`                                                                                                                                    | refused        |
| Empty            | `items: []`                                                        | `INVALID_INPUT`                                                                                                                               | refused        |
| Speed            | 200 new items, 2,000 contacts                                      | < 5 s; lag p95 ≤ 50 ms                                                                                                                        | N/A            |

</frozen-after-approval>

## Code Map

- **Tool:** `src/mcp/plugins/contacts/tools/proposeContact.ts`.
  - Handler :413-527.
  - Helpers: `toDiscoveredContact` :238, `findExistingContact` :279, `findPendingSuggestionId` :306 (10k scan; replace per item with the batch prefetch), `inferCompanySafely` :117, `possibleDuplicateOf` :172, `pipelineOutcome` :355, `proposalSource` :394.
  - Factor out `proposeOne(item, ctx) → WriteItemResult`; `writeResultResponse` moves to the callers.
  - Put the batch handler in this file (or amend `catalogBindings.test.ts` :33-37, whose `aiSuggestionRepository` allowlist "may only shrink").
- **Pipeline:** `src/services/kg/integrations/ContactSuggestionPipeline.ts`.
  - `loadExistingPending` :225-256 runs two 10k scans per call.
  - Returns counters only (:36-40) and never adds rows it created to its dedup set.
  - Add per-item outcomes aligned to the input, and an optional prefetched pending/dismissed set. Keep the Gmail callers unchanged.
- **Blocklist:** `SuggestionBlocklistService.ts` :31-80 (`isBlocked`, table `dismissed_email_blocklist`, written on dismiss at `SuggestionWorkflowService.ts` :405). Read it once per batch.
- **Codes:** `src/mcp/catalog/writeResults.ts`.
  - `over_limit` and `invalid` already exist (:38-48).
  - Add `'propose-batch'` to `AGENT_WRITE_TOOLS` (:53).
  - Add a batch body validator next to `isWriteItemResult` (:120), and make `writeResultAuditReason` (:149) report `pending_cap` for batches.
  - Guard test: `writeResults.guard.test.ts` (`HANDLER_FILES`, `TOOL_FIXTURES`).
- **Catalog:**
  - `src/mcp/catalog/entries.ts` (model on `PROPOSE_CONTACT` :226-279; add to `AGENT_CATALOG` :478).
  - Total maps that fail to compile without the new tool: `handlers.ts` :39-58, `responseFilter/toolProjections.ts` :44 (model :158-167, with `arr`/`obj`/`ref`), `returnedEntityIds.ts` :45.
  - Served automatically by `LEDGER_SERVED_CLASSES` (`ledgerCatalog.ts` :22).
  - Regenerate with `npm run mcp:snapshot:gen` and `npm run mcp:skill:gen`. Document the tool in `SKILL.template.md`.
- **Event loop:** `src/utils/yieldToEventLoop.ts`. Pattern: `DuplicateScanService.ts` :287 and its yield test. Budget: `tests/performance/agentBurst.perf.test.ts` :56.
- **Pending cap:** `AGENT_PENDING_CAP` `src/shared/agentSurface/agentProposal.ts` :32; `createWithinPendingCap` `AISuggestionCRUDRepository.ts` :143-176.
- **Tests to extend:**
  - `proposeContact.test.ts`
  - `writeResults.guard.test.ts`
  - `catalogEntries.test.ts` (tool count and class table)
  - `registerCatalog.test.ts` :221
  - `toolRelay.test.ts`
  - `catalogSnapshot.parity.test.ts`
  - `collectSkillCatalog`, `skillSync` and `renderSkill` tests
  - `applyResponseFilter.test.ts` and `toolFixtures.ts`
  - `returnedEntityIds.test.ts`
  - `ContactSuggestionPipeline.test.ts`
  - `AISuggestionRepository.agentProposals.test.ts`
  - `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`
  - a new perf test beside `agentBurst.perf.test.ts`

## Tasks & Acceptance

**Execution:**

- [x] `ContactSuggestionPipeline.ts`: per-item outcomes and a prefetched-sets option.
- [x] `proposeContact.ts`: a shared `proposeOne`, the blocklist check, and the `propose-batch` handler with prefetch, the in-batch repeat set and yielding.
- [x] `writeResults.ts`, `entries.ts`, `handlers.ts`, `toolProjections.ts`, `returnedEntityIds.ts`: tool registration, batch result validation and audit.
- [x] Snapshot, skill template and regenerated files.
- [x] Tests: every matrix row; `propose-contact` unchanged; ledger integration (mixed batch, Sensitive hiding, mode off); perf test.

**Acceptance Criteria:**

- Given 1–500 items, when `propose-batch` runs, then it returns one result per item in input order with 77.1 codes, and `possible_duplicate_of` where 77.2 flags one.
- Given 501 items, when called, then the whole call is `refused/over_limit` and nothing is written.
- Given 200 new items, when the batch runs, then it completes in under 5 s with event-loop lag p95 ≤ 50 ms.

## Verification

**Commands:**

- `CI=true npx vitest run tests/unit/mcp tests/unit/services tests/unit/repositories tests/unit/electron tests/unit/architecture tests/unit/shared` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp tests/integration/kg` -- expected: green
- the new perf test -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: clean

## Implementation Notes

- **Tool file split:** the handler lives in `tools/proposeBatch.ts` (the catalog guards need one file per tool name, and `proposeContact.ts` would pass the 500-line limit). It runs every item through `proposeContact.ts`'s exported `proposeOne`, so the two tools share one per-item path. `catalogBindings.test.ts` gained `DELEGATES_TO` (`propose-batch` → `propose-contact`) for the requires-vs-reads check; the non-service allowlist is unchanged (the `aiSuggestionRepository` reach stays attributed to `propose-contact`).
- **Blocklist:** a new `AgentSurfaceServices` member `suggestionBlocklist` (`Pick<SuggestionBlocklistService, 'findBlockedEmails'>`), wired in `buildAgentSurfaceServices` and `headlessInit`, declared in both tools' `requires`. `findBlockedEmails` reads the batch's addresses in one `IN (…)` per 500; a read error degrades to "not blocked".
- **Prefetch, once per call:** pending contact suggestions from every source (newest first: address → id), dismissed contact suggestions, and the blocklist. Right before each write, pending/deferred contact rows created since the prefetch started are re-checked for that one address (new `findWithOptions` filters `payloadEmail`, `createdSince`), so a card another call, host or the Gmail scan queued during the batch answers `already_pending` instead of a second card (review fix). `propose-contact` uses the same prefetch for its one address, so its responses are unchanged except that a blocklisted address now answers `dismissed` (the pipeline's own dismissed answer, word for word). Dismissed / blocklisted is checked after `already_pending` and before company inference and scoring; the answer is the one the pipeline gave before, it just skips the scoring work.
- **Pipeline:** `processDiscoveredContacts` takes a fifth `options` argument (`{ existing }`, a prefetched dedup set that replaces its two 10k scans) and returns `data.outcomes`, one per input contact (`created` with id, `duplicate`, `noise`, `pending_cap`, `failed`). Gmail callers pass nothing and behave as before. The tool reads `outcomes[0]` and falls back to the counters for stubs that omit it.
- **Batch answer:** compact JSON `{ results, counts: { proposed, refused_by_reason, errors }, message }`; items carry only `index`, `email`, `result`, `reason`, `suggestion_id`, `contact`, `possible_duplicate_of`, `error`. `writeBatchResponse`, `countBatchResults` and `isWriteBatchResult` live in `writeResults.ts`; `writeResultAuditReason` reports `pending_cap` for a batch with any capped item and `over_limit` for a batch refused whole (new audit reason in `agentCallAudit.ts`). Over the limit, the call keeps the batch shape: `result: 'refused'`, `reason: 'over_limit'`, empty `results`, zeroed `counts` (no rows written, nothing scanned).
- **Published item schema:** each item is `z.union([z.object(PROPOSE_ITEM_FIELDS), z.unknown()])`, so hosts see the item fields (email required) while any item still reaches the handler, which validates it again and refuses only that one `invalid`, with `error` = the first schema issue (`path: message`, no values). A dynamic `catch` cannot be published as JSON Schema.
- **Pending cap inside a batch:** after the first `pending_cap` item, later new people are refused `pending_cap` without running.
- **A failed write inside a batch** (the pipeline wrote nothing, or an item threw) has no write-result code. Such an item answers `refused` / `invalid` with an `error` text saying why; the skill doc tells the agent to report it, never to treat the person as a bulk sender. A row written whose id could not be read back answers `proposed` without `suggestion_id`, with an `error` (the batch validator accepts that one id-less form). `counts.errors` and a message clause name the items carrying an `error`; the response filter treats `error` as free text. A pipeline that cannot load fails the whole call before anything runs (errors, as `propose-contact` does).
- **Repeats:** the second occurrence of an address in one call answers `already_pending` with the first occurrence's `suggestion_id` when it had one (proposed or already pending); a repeat of an address whose first occurrence was refused otherwise carries no id.
- **Provenance:** batch proposals are stamped `tool: 'propose-batch'`; `origin` is the call's.
- **Limits:** `PROPOSE_BATCH_MAX_ITEMS = 500` sits in `agentProposal.ts` beside `AGENT_PENDING_CAP = 500`, two separate policies; in `writeResults.ts` the batch limit formed a type-import cycle with the catalog.
- **Audit ids:** `propose-contact` now also records an `already_contact` answer's contact id, as `propose-batch` does.
- **Snapshot formatting:** `catalogSnapshot.json` is committed in prettier formatting; the generator emits expanded arrays, so after `npm run mcp:snapshot:gen` run prettier on it to keep unrelated tools out of the diff.
- **Headless empty batch:** through the ledger dispatcher an empty `items` answers `INVALID_INPUT`; on the headless MCP server the SDK validates the schema first (as for every tool) and answers its own input-validation error.
- **Audit coalescing:** a capped batch is audited `refused` / `pending_cap`, but the auditor coalesces refusals per `(host, reason)` in a 10 s window, so a second capped call inside the window adds to the first row's count rather than writing its own.
- **Benchmark** (`tests/performance/proposeBatch.perf.test.ts`, runs with `PF_AGENT_DISPATCH_PERF`, added to the nightly `agent-dispatch-perf` job): the base also holds 3,000 pending and 3,000 dismissed suggestions and 3,000 blocklisted addresses, and each batch includes already-contact, pending, dismissed and blocklisted people. Locally, 2,000 contacts: 200 items in about 1.1 s, lag p95 about 14 ms (max 33 ms); 500 items in about 3.2 s, lag p95 about 15 ms; both runs assert the lag budget. The fixture's people need `sent_count` > 0: send-only addresses are filtered as noise. `agentBurst.perf.test.ts` now keeps to read tools; it had failed since 77.1 served `propose-contact` without an argument builder.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-27; blind hunter = BH, edge-case hunter = EC, verification gap = VG):

| #   | Source | Finding                                                                                                                                                                                | Verdict | Route / evidence                                                                                                                                             |
| --- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | BH, EC | Prefetched sets bypass the pipeline's write-time pending scan, so a same-address proposal written by another call/host/Gmail during a multi-second batch creates a second pending card | medium  | patch — `proposeOne` re-checks pending/deferred rows created since the call's reads (`payloadEmail` + `createdSince` filters) before each write              |
| 2   | EC     | `over_limit` refusal audited without a reason                                                                                                                                          | low     | patch — `writeResultAuditReason` → `over_limit`                                                                                                              |
| 3   | BH, EC | After the first `pending_cap`, later items still run the full per-item path                                                                                                            | medium  | patch — short-circuit remaining new items to `pending_cap`                                                                                                   |
| 4   | BH     | `AGENT_PENDING_CAP = PROPOSE_BATCH_MAX_ITEMS` ties two policies                                                                                                                        | low     | patch — own constant (500), own comment                                                                                                                      |
| 5   | BH     | `items: z.array(z.unknown())` publishes `"items": {}`; hosts see no item fields                                                                                                        | medium  | patch — union of the item object and unknown: fields advertised, a bad item still per-item `invalid` (dispatcher test)                                       |
| 6   | BH     | `catalogSnapshot.json` reformatted across unrelated tools                                                                                                                              | low     | patch — regenerated; diff is only the propose-batch lines                                                                                                    |
| 7   | BH     | propose-contact audit omitted the `already_contact` contact id that propose-batch records                                                                                              | low     | patch — aligned                                                                                                                                              |
| 8   | BH     | Benchmark seeded no pending/dismissed/blocklist rows and asserted lag only at 200                                                                                                      | medium  | patch — 3k pending, 3k dismissed, 3k blocklist, every refusal path; lag p95 asserted at 200 and 500 (≈14/15 ms)                                              |
| 9   | BH     | `over_limit` answer had a different top-level shape from batch answers                                                                                                                 | low     | patch — adds `results: []` and zeroed `counts`                                                                                                               |
| 10  | VG     | Row written but id not read back reported `refused/invalid`, "wrote nothing"                                                                                                           | medium  | patch — `proposed` without `suggestion_id`, with `error`                                                                                                     |
| 11  | BH     | Failed writes tallied under `invalid` with nothing in counts/message                                                                                                                   | medium  | patch — `counts.errors` + message clause                                                                                                                     |
| 12  | BH     | Schema-invalid item carried no explanation                                                                                                                                             | low     | patch — `error` from the first issue (path: message, no values)                                                                                              |
| 13  | VG     | Item `error` projected with `v` (address could leak) and untested through the response filter                                                                                          | medium  | patch — free-text projection; failed item in fixtures, survives DEFAULTS/NOTHING                                                                             |
| 14  | VG     | Dead `prefetch.pending.set` line                                                                                                                                                       | low     | patch — deleted                                                                                                                                              |
| 15  | BH, EC | A repeat answers `already_pending` even when the first occurrence was refused                                                                                                          | low     | rejected — the frozen rule and the epic AC prescribe `already_pending` for the second occurrence; the first occurrence's real answer is in the same response |
| 16  | EC     | Pending scan limited to 10k rows across sources                                                                                                                                        | low     | rejected — pre-existing (77.1 `findPendingSuggestionId`); the write-time re-check (#1) narrows the window                                                    |
| 17  | BH     | SKILL template hard-codes "500"                                                                                                                                                        | low     | rejected — limits fixed by decision; a placeholder needs generator work for no current drift                                                                 |
| 18  | BH     | Tracker in-progress vs spec in-review                                                                                                                                                  | low     | rejected — both flip together at step 5 (repo convention)                                                                                                    |
| 19  | BH     | One pipeline run per item → 500 start/created log pairs and activities                                                                                                                 | low     | rejected — logs are debug-level noise; no user-visible effect shown                                                                                          |
| 20  | BH     | Items parsed twice; no deadline against the 30 s proxy timeout                                                                                                                         | low     | rejected — negligible cost; measured 500 items ≈3.2 s                                                                                                        |

---
title: 'Story 71.2: Every agent action is recorded with who, what and the outcome'
final_revision: 3aa669733a93d2329334fa7987832fbfa06a9f02
type: 'feature'
created: '2026-11-18'
status: 'done'
baseline_commit: 'b2dbfc759cbf8afce06fc894ec1d3c9d71ce9c76'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-70-2-agent-commands-run-on-the-app-s-own-services.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The 70.2 dispatcher audits each call in the interim 69.3 shape: arg key names, sizes and a free-text outcome. That shape has no `params_hash`, no returned entity ids and no coalescing. "What did Claude look at?" has no answer, and the outcome vocabulary can drift.

**Approach:** Replace the interim auditor with one that writes the AD-25 tuple `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }` as `data_access` / `action: 'agent_call'`. `outcome` and `reason` come from one closed constants module. `params_hash` is an HMAC keyed per install in `safeStorage`. Refusals coalesce per `(host, reason)` in 10 s windows.

## Boundaries & Constraints

**Always:**

- A row holds exactly the tuple plus `action`; a summary row adds `coalesced: n`. Every value is safe by construction: a catalog tool name, closed-union values, ledger-minted ids, uuid-shaped entity ids and a hex HMAC. Caller text, arg key names, error text and sizes are never stored. An unserved name is stored as `tool: null`.
- The first refusal in a window is written before the call returns (the write side of NFR-4). `integration` stays `'mcp'`.
- **Fail closed (decided).** If the audit sink or the HMAC key is unavailable, the call is refused before the tool runs and the refusal is logged. A write that fails after the tool ran is logged only, because the data has already left.
- **Reason union (decided).** `outcome` is `succeeded | refused | failed`. `reason` is null on success; otherwise it is one of `AGENT_ERROR_CODES` plus `queue_full`, `session_ceiling`, `invalid`, `tool_error` and `internal_error`. This deviates from security spec §0.11 item 5 in two ways:
  - It adds `tool_error` and `internal_error`. The spec has no value for a failure after the tool ran.
  - It drops the lowercase `not_available_to_hosts`. That would duplicate `NOT_AVAILABLE_TO_HOSTS`, which entered `AGENT_ERROR_CODES` in 69.3, and two members for one meaning invite drift.
- **"Before upgrade" (decided).** This story ships a pure, tested `classifyAgentAuditEntry`; 71.6 renders the label. The classifier keys on `metadata_json.action`, not on `integration`, because 70.1 hello rows and the user's `consent_change` rows also carry `'mcp'`. Accepted consequence: headless MCP server calls have no `action`, so they read as "before upgrade" until 70.8.
- **Prerequisite:** the separate `keychain.ts` guard PR (`setPassword` refuses to save after a failed load) is on dev. A refusal from `setPassword` is treated as "HMAC key unavailable", so the call fails closed.

**Never:** a new `AuditEventType`, migration, IPC channel or setting. No edits to `src/utils/keychain.ts`, to the headless `src/mcp/server.ts` audit shape, or to retention (71.6). No limiter (71.8), grants (71.3), redaction or scope (72.4/72.5), UI, or proxy (70.5). `catalog` requests stay unaudited.

## I/O & Edge-Case Matrix

| Scenario                | Input / State                | Row                                                                                |
| ----------------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| Read succeeds           | `find-contacts` → 3 contacts | `succeeded`, `null`, 3 ids (after filter)                                          |
| Gate refuses            | `TOOL_OFF`                   | `refused`, `TOOL_OFF`, `[]`                                                        |
| Same refusal ×5 in 10 s | same host + reason           | 1 row now + 1 summary `coalesced: 4` at window end; other host/reason → own window |
| Unavailable name        | `name: '<sentinel>'`         | `refused`, `NOT_AVAILABLE_TO_HOSTS`, `tool: null`                                  |
| Bad args / envelope     | schema fails                 | `refused`, `INVALID_INPUT` (envelope: `tool: null`)                                |
| Untyped tool error      | handler `isError` text       | `failed`, `tool_error`, not coalesced                                              |
| Tool or seam throws     | handler/limiter/gate         | `failed`, `internal_error`, not coalesced                                          |
| Key or sink unavailable | keychain refuses / no sink   | tool never runs; generic `isError`; logged                                         |
| Ledger stops            | open windows                 | each pending summary written once                                                  |

</frozen-after-approval>

## Code Map

- `src/electron/main/agentDispatcher/dispatcherSeams.ts:44-188`: `AgentCallOutcome`, `AgentCallAuditor`, and the interim auditor (delete it).
- `src/electron/main/agentDispatcher/agentDispatcher.ts:135-281`: `checkSeam`, `refuse`, `runTool`, the audit calls. Throws report `failed` today.
- `src/electron/main/agentLedger/refusalCoalescer.ts`: reuse `RefusalCoalescer` as is. `ledgerAudit.ts` shows the write-and-swallow pattern; the 70.1 rows stay unchanged.
- `src/electron/main/agentLedger/{ledgerCallHandler.ts:18-21,agentLedgerServer.ts:177-182}`: the handler interface, and `stop()`.
- `src/mcp/audit.ts:153-275`: the dispatcher-only `context`, `recordInvalidAgentCall` and unavailable paths.
- `src/shared/agentSurface/agentSurfaceTypes.ts:47-123`: `AGENT_ERROR_CODES`, `readAgentErrorCode`. Pure; the proxy imports it.
- `src/mcp/plugins/*/tools/*.ts`: payload ids appear under `id`, `contact_id`, `from`/`to` and a nested `contact`. A generic parser is unsafe.
- `src/utils/keychain.ts` (`getPassword`/`setPassword`), the AD-12 store. `EntityCreateService.ts:303`: ids are uuid v4.
- `tests/unit/electron/main/agentDispatcher/{agentDispatcher.test.ts:530,dispatcherTestKit.ts}`: the sentinel test and the recording sink.

## Tasks & Acceptance

**Execution:**

- [x] `src/shared/agentSurface/agentCallAudit.ts` -- pure: `AGENT_CALL_ACTION`, `AGENT_CALL_OUTCOMES`, `AGENT_CALL_REASONS`, `AgentCallAuditRecord`, `classifyAgentAuditEntry` (`agent_call` | `agent_session` | `before_upgrade` | `not_agent`; `consent_change` → `not_agent`) -- one union for 71.6 to import.
- [x] `src/electron/main/agentDispatcher/paramsHash.ts` -- `canonicalJson` (keys sorted recursively) and `createParamsHasher({ keychain })`. It loads or creates a 32-byte key under one fixed service/account and caches it in memory; a load or save failure means "key unavailable". It returns the hex `hmac-sha256(key, canonicalJson({ tool, arguments }))`.
- [x] `src/electron/main/agentDispatcher/returnedEntityIds.ts` -- `Record<AgentToolName, extractor>`, total at compile time. A read tool lists every entity whose name or properties appear in its payload; write/propose tools return `[]` until 77.6. It keeps only uuid-shaped values, dedupes, and caps at 500.
- [x] `src/electron/main/agentDispatcher/agentCallAuditor.ts` -- `createAgentCallAuditor({ getAuditLog, hasher, now?, schedule? })`. Exposes `ready()` (sink present and key loaded) for the pre-check, `record()` (maps outcome → record, coalesces `refused`, `logEvent('data_access', …, { integration: 'mcp' })`, description built from tuple fields only) and `flush()`.
- [x] `dispatcherSeams.ts`, `agentDispatcher.ts`, `installAgentDispatcher.ts` -- delete the interim auditor. Add status `threw` for tool and seam throws, and an optional `reason` on the outcome (the 71.8/70.4 seam). Run the `ready()` pre-check after validation and before the limiter. Wire the new auditor and pass `flush` through.
- [x] `src/electron/main/agentLedger/{ledgerCallHandler.ts,agentLedgerServer.ts}` -- add an optional `flush?(): void`; `stop()` calls `callHandler().flush?.()`.
- [x] `src/mcp/audit.ts` -- remove the dispatcher-only paths. Headless output stays byte-identical.
- [x] Tests: `tests/unit/electron/main/agentDispatcher/*`, `tests/unit/shared/agentSurface/agentCallAudit.test.ts`, `tests/unit/architecture/agentAuditWriter.test.ts` -- cover every matrix row (fake clock for coalescing), HMAC properties, each served tool's extractor, the classifier and the single-writer rule.

**Acceptance Criteria:**

- Given any dispatcher `call`, when it ends, then one row (or one coalesced window) carries every tuple field with `event_type: 'data_access'` and `action: 'agent_call'`, and `AuditEventType` is unchanged.
- Given a record, when it is built, then `outcome`/`reason` are typed from `agentCallAudit.ts`, and an out-of-union literal fails typecheck (`@ts-expect-error`) and the audit test.
- Given two keys, then the same args hash differently. Given one key, then a different key order hashes the same. No export contains key material.
- Given every served tool, when called with a sentinel in every string param, as the tool name and as an arg key, then no row contains a sentinel (NFR-6).
- Given files outside `src/electron/main/agentDispatcher/` (including `src/shared/agentSurface/**`), then none writes an `agent_call` row (AD-2).
- Given existing `integration: 'mcp'` rows without `action`, then the classifier returns `before_upgrade`; `consent_change` rows return `not_agent`.

## Design Notes

Example row: `{ action:'agent_call', at, host_id:'claude-code', session_id, profile:'full', tool:'find-contacts', outcome:'succeeded', reason:null, entity_ids_returned:['…'], params_hash:'9f…' }`. A summary row has `coalesced: n` and the latest `at`, with `session_id`/`tool`/`params_hash` null because it spans calls.

Outcome mapping:

- typed code → `refused`
- `threw` → `failed` / `internal_error`
- untyped `isError` → `failed` / `tool_error`
- otherwise → `succeeded`

71.4 owns auditing the ledger's revoked-session short-circuit (`ledgerConnection.ts:261-264`) and the post-handler revoke swap (`:277-280`); the swap stays `succeeded` because the tool ran.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/electron/main tests/unit/mcp tests/unit/shared tests/unit/architecture` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green, headless unchanged
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:repo-coverage` -- expected: clean

**Environment:** work only inside this git worktree. Use relative paths; never write under the main checkout. `node_modules` resolves from the main checkout. Run tests with `npx vitest run …` directly, never through the `npm run test:unit` / `test:integration` wrappers or `native-cache-manager`. Do not commit, push, or edit `sprint-status.yaml`.

## Implementation Notes

- 2026-11-18, planning: base `e1fe264dc8212383135ec3fcd3281040a039330b`. `epic-71-context.md` compiled fresh. The 69.3 deferral "untyped handler error has no `error_code`" (`deferred-work.md:2679-2683`) closes for the ledger path via `tool_error`; headless stays as is. No 70.2 deferral belongs to 71.2. Olivier's decisions of 2026-11-18 (fail closed, reason union, classifier only, keychain guard as a separate prerequisite PR) are recorded in the frozen block.

- 2026-11-18, build:
  - **Auditor is required:** `createAgentDispatcher` has no interim auditor default now. The integration test and the perf benchmark pass `testAuditor` (the real auditor over an in-memory keychain).
  - **Key loading:** `record()` loads the HMAC key itself. Validation refusals (bad envelope, unserved name, bad args) are audited before the readiness check, so the first call can be one of them. If the key is still unavailable, the row is not written and the miss is logged. A malformed stored key counts as unavailable and is never overwritten.
  - **Summary rows:** they carry the `profile` and `at` of the latest folded call, tracked beside the unchanged `RefusalCoalescer`.
  - **Entity ids:** extractors read only ids that appear in the payload. `get-contact` lists the contact and its related contacts, but not the note or contact-method entities whose text it returns, because their ids are not in the payload.
  - **`audit.ts`:** `recordAgentCall` is back to the pre-70.2 private `recordInvocation`. Headless output is unchanged.
  - **Tests:** `dependency-cve-floor.test.ts` (3 tests) fails locally because the shared `node_modules` versions are behind the floors. It is unrelated to this change.

- 2026-11-18, review pass 1: 8 patched (findings 3, 12, 13, 14, 17, 18, 19, 20), 4 deferred to `deferred-work.md` (5, 6, 16, 21), 9 rejected.
- 2026-11-18, final verification on the merged base `b2dbfc759`:
  - typecheck, lint, check:circular, check:repo-coverage, check:components and check:sprint-status are clean.
  - Unit tests (`tests/unit/electron/main`, `mcp`, `shared`, `architecture`): 1267 passed, 3 failed. All 3 failures are environmental: `dependency-cve-floor.test.ts` reads the main checkout's shared `node_modules`.
  - `tests/integration/mcp`: 41 passed. `npm run test:mcp`: 328 passed.
  - `npm run build:electron` builds, and the main bundle contains the auditor.
  - `src/electron/main/agentDispatcher/` is not on the Stryker `mutate` allowlist, so the mutation gate does not apply.
  - The status stays `in-review` while the PR is open (orchestrator rule), instead of step-05's `done`.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-18): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| #   | Finding                                                                                                              | Verdict | Evidence                                                                                                                        | Route  |
| --- | -------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | `invalid` reason is dead and duplicates `INVALID_INPUT` (BH)                                                         | false   | The decided union in the frozen block keeps `invalid` for Story 72.3 (injection), a different meaning from a schema failure     | reject |
| 2   | `status: 'invalid'` is no longer read by `classify()` (BH)                                                           | low     | The typed `INVALID_INPUT` code carries the meaning; no caller diverges. Unlikely to bite                                        | reject |
| 3   | `ready?()` is optional and a missing one counts as ready, which bypasses fail-closed (BH)                            | low     | Only the production auditor exists today, but a future wrapper would skip the pre-check silently. The fix is a type-only change | patch  |
| 4   | A broken store makes every validation refusal retry the keychain with no backoff (BH)                                | low     | Needs a corrupted `credentials.enc` and an authenticated local proxy. A backoff adds state                                      | reject |
| 5   | A malformed stored key disables agents permanently, with no remedy (BH)                                              | medium  | `paramsHash.ts` never overwrites it, which is deliberate. It needs reset UX                                                     | defer  |
| 6   | Summaries flushed at ledger stop are not awaited (BH, VG)                                                            | low     | Same pattern as the 70.1 `LedgerAuditor.flush()`. Quit does not await the stop either                                           | defer  |
| 7   | A summary row takes the profile of its latest folded call (BH)                                                       | low     | It needs two sessions of different profiles from one host within 10 s                                                           | reject |
| 8   | `AgentCallAuditRecord.tool` / `profile` are `string`, not the closed unions (BH)                                     | low     | The shared module must stay import-free (proxy-safe); `AgentToolName` and `AgentProfile` live in `src/mcp/catalog`              | reject |
| 9   | A typed error returned by a tool that ran is coalesced as a refusal (BH)                                             | false   | No served read tool returns `agentErrorResult` (only `removeRelation`, which is unserved)                                       | reject |
| 10  | The single-writer architecture test is narrow (BH)                                                                   | low     | A heuristic guard; widening it adds false positives without a named writer                                                      | reject |
| 11  | The sentinel test misses most extractor paths (BH)                                                                   | false   | Extractors keep only uuid-shaped strings, so caller text cannot pass; `returnedEntityIds.test.ts` covers the filter             | reject |
| 12  | `epic-71-context.md` lists the pre-decision union (BH)                                                               | low     | 71.6 will read it; a direct doc correction                                                                                      | patch  |
| 13  | Unused `settle()` test helper (BH)                                                                                   | low     | A direct deletion                                                                                                               | patch  |
| 14  | The dispatcher docblock and step numbering are stale (BH)                                                            | low     | A direct correction                                                                                                             | patch  |
| 15  | No key version alongside `params_hash` (BH)                                                                          | low     | The key never rotates in this story                                                                                             | reject |
| 16  | The extractors are checked only against hand-copied fixtures, except `find-contacts` (VG)                            | medium  | Pre-verified gap; the fixtures match today's code                                                                               | defer  |
| 17  | The `memoryKeychain` `failLoad` throws, unlike the real keychain (VG)                                                | low     | The real `getPassword` returns null and `setPassword` then rejects. A direct test-kit correction                                | patch  |
| 18  | An own `__proto__` key sets the prototype in `sortKeys`, so different args collide (EC)                              | low     | Verified: plain-object assignment of `__proto__`. Direct fix with `Object.create(null)`                                         | patch  |
| 19  | Deep nesting makes recursive `sortKeys` throw RangeError, and the row is lost (EC)                                   | medium  | A wire frame of up to 1 MiB allows very deep arrays; `classify()` throws inside `record()`                                      | patch  |
| 20  | `getAuditLog` closes over a non-null `pack.auditLogService`, so the "no sink" branch never fires after teardown (EC) | low     | `AgentSurfaceServices.auditLogService` is non-null (`catalog/types.ts:78`). A one-line guard through `getServices()`            | patch  |
| 21  | `get-contact` omits note and contact-method entities whose content it returns (EC)                                   | medium  | Their ids are not in the payload. Fixing it changes the tool payload or this spec                                               | defer  |

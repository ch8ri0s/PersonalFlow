---
title: "Story 70.2 — Agent commands run on the app's own services"
final_revision: e1fe264dc8212383135ec3fcd3281040a039330b
type: 'feature'
created: '2026-11-17'
status: 'done'
baseline_commit: 'da9b5f12c71d7a2b85304a23ad34b6c2860d2791'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-70-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Since 70.1, the ledger authenticates agent sessions, but every `catalog` and `call` gets `TOOL_OFF` "not served yet" (`ledgerCallHandler.ts:27-32`). The tools can only run in the headless server, which opens its own database and builds its own service container (`headlessInit.ts`). Two tools also reach past the services into raw `db`: `crm-summary` runs SQL directly and `update-contact` builds a `TagNormalizationService` (`catalogBindings` allowlist, exit 70.2).

**Approach:** One builder in the composition root makes the agent service pack from `ElectronServices`. One dispatcher in main replaces the ledger's default handler. It runs every call through Zod validation → rate limit → consent gate → tool → response filter → audit. Rate limit, gate, filter and audit are injected seams with interim defaults. Stories 71.8, 71.3, 72.4/72.5 and 71.2 later replace those defaults without changing the dispatcher. `crm-summary` and `update-contact` move behind service methods.

**Decisions (Olivier, 2026-11-17, step-02 checkpoint):**

- **Size:** keep the spec whole (about 2,600 tokens; one goal).
- **Go live (Q1):** the dispatcher is installed and serves whenever `mcp_enabled` is on, behind the interim class gate. Grants, redaction and the sensitive-entity filter (71.3, 72.4, 72.5) plug into the seams later.
- **Write-class tools (Q2):** the ledger does not list them. A call to one gets `NOT_AVAILABLE_TO_HOSTS`. A single constant, `LEDGER_SERVED_CLASSES = ['read']`, defines what is served; 77.6 widens it.
- **Pack additions (Q3):** each is deferred to the story that binds its tool: suggestion workflow, `ContactSuggestionPipeline` and blocklist → 77.6; contact interactions → 78.1; Agent Sensor → its own story; `JobChangeHintService` → the first story with a tool that uses it. This amends the epic AC: in 70.2 the pack holds only the services the served and interim tools use.
- **Benchmark (Q4):** measured over the ledger socket with `LedgerTestClient`: 10k contacts, a read in ≤ 2 s, dispatch overhead ≤ 50 ms p95 over the in-process handler. It runs in a new nightly macOS job that does not gate PRs. The proxy end-to-end number moves to 70.5.
- **Headless path (Q5):** `headlessInit` / `McpAdapter` and their casts stay until 70.8. Only the tool-facing types drop `ServiceContainer`. The "replaces `McpAdapter.bootstrap()`" and "casts gone" clauses apply to the agent path.

## Boundaries & Constraints

**Always:**

- **Pipeline order is fixed and tested:** validate → rate limit → gate → tool → filter → audit. Every outcome is audited, including refusals and throws. The dispatcher never broadcasts. Services emit through `GraphChangePort`.
- **Validation:**
  - The envelope `{ name: string, arguments?: object }` is parsed strictly.
  - A name outside the served set gets `NOT_AVAILABLE_TO_HOSTS`, and only the name's shape is audited (69.3 rule).
  - Arguments that fail `entry.input` get `INVALID_INPUT`, and the handler is never called.
- **Interim gate (default until 71.3):**
  - `mcp_enabled` is re-read on every call and fails closed: off or unreadable gives `MCP_DISABLED`.
  - Then the 69.3 class gate applies: `CLASS_TO_GATE_CATEGORY`, `INTERIM_EXTRA_GATES`, `checkGate`. A refusal gives `TOOL_OFF`.
- **Other interim defaults:** the rate limiter allows every call (71.8). The response filter passes results through unchanged (72.4/72.5). The audit writes the existing 69.3 `data_access` shape plus `host_id`, `session_id`, `profile` and `at`, never raw values. 71.2 replaces it with the AD-25 tuple.
- **`catalog`:** returns the session profile's served entries as `{ name, title, description, inputSchema, annotations }`. `inputSchema` is the JSON Schema the headless `tools/list` publishes for the same tool.
- **Handlers:** handlers are the 69.3 `AGENT_TOOL_HANDLERS` factories, bound lazily, one instance per tool. A handler that throws gives a generic `isError` result with no error text, is audited as `failed`, and leaves the connection open.
- **Fail-closed tests:** each guard needs a test that fails if the guard is removed:
  - `mcp_enabled` is re-read on every call: a session opened while it was on gets `MCP_DISABLED` once it is off or unreadable;
  - the served-class filter;
  - per-entry Zod re-validation before the handler runs;
  - no handler error text reaches the agent;
  - no argument value appears in any audit entry.
- **Test-first:** write each failing test, see it fail, then implement. Early on, build the main bundle (`npm run build:electron` or the repo's equivalent) to prove main can bundle the `src/mcp/catalog` handlers.
- **Services the tools get:** the builder's output and nothing else. It holds service members only, plus the two remaining interim reaches: `repositoryManager` for `record-interaction` (exit 78.1) and `aiSuggestionRepository` for `propose-contact` (exit 77.6). The `catalogBindings` allowlist shrinks from four pairs to these two.

**Never:**

- **Other stories' work:** no proxy or `start-personalflow` (70.5), no global queue bound, yielding or heavy-tool chunking (70.4), no grants, migration or `agent_host_grants` (71.3). Also no real rate limits (71.8), no redaction or `AgentReadScope` (72.4/72.5), and no AD-25 audit tuple or `params_hash` (71.2).
- **No dependency on Story 72.1** (unmerged PR #1052).
- **Interfaces:** no new renderer IPC channel, no setting, no `AuditEventType` member, and no change to the ledger wire or to `hello`.
- **No second dispatch site.** The headless server keeps its own registration path until 70.8.

## I/O & Edge-Case Matrix

| Scenario         | Input / State                                                           | Expected Output / Behavior                                                 | Error Handling                          |
| ---------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| Happy read       | `call {name:'find-contacts', arguments:{query:'Ann'}}`, read consent on | handler result returned; one audit `succeeded` with host, session, profile | N/A                                     |
| Catalog          | `catalog`, profile `full`                                               | served entries, inputSchema equal to headless `tools/list`                 | N/A                                     |
| Slim profile     | profile `slim`                                                          | empty catalog; any call `NOT_AVAILABLE_TO_HOSTS`                           | audited                                 |
| Unknown name     | `name:'delete-contact'`                                                 | `NOT_AVAILABLE_TO_HOSTS`                                                   | audited, name shape only                |
| Write-class name | `name:'add-note'` (or any `write` / `propose-only` entry)               | not in `catalog`; call gets `NOT_AVAILABLE_TO_HOSTS`, handler never runs   | audited, name shape only                |
| Bad args         | `find-contacts` with `limit:'x'`                                        | `INVALID_INPUT`, handler not called                                        | audited `invalid`                       |
| Bad envelope     | `params: 42` or no `name`                                               | `INVALID_INPUT`                                                            | audited, no tool                        |
| Master switch    | `mcp_enabled` false or unreadable at call time                          | `MCP_DISABLED`                                                             | fails closed                            |
| Read consent off | `mcp_allow_read` false                                                  | `TOOL_OFF`                                                                 | audited                                 |
| Limiter refuses  | stub limiter returns refusal                                            | `RATE_LIMITED`; gate and tool never run                                    | audited                                 |
| Handler throws   | stub handler throws                                                     | generic `isError` result, no message leak                                  | audited `failed`; connection stays open |

</frozen-after-approval>

## Code Map

- `src/electron/main/agentLedger/ledgerCallHandler.ts:12-32`: the `AgentLedgerCallHandler` interface and the `notServedYetCallHandler` it replaces. Do not change it. `agentLedgerLifecycle.ts:135` `setAgentLedgerCallHandler` is the install point.
- `ledgerConnection.ts:257-288`: already handles revoke before and after the handler, calls on one connection running in order (queue at L86), and handler throws (`INTERNAL_ERROR`). The dispatcher catches its own throws so that `INTERNAL_ERROR` stays a last resort.
- `src/main/index.ts:409-418`: `startAgentLedger` in the services-ready hook. Install the dispatcher right after it from `getElectronServices()` (`serviceManager.ts:338`).
- `src/mcp/catalog/registerCatalog.ts:38-62,92-108`: `CLASS_TO_GATE_CATEGORY`, `INTERIM_EXTRA_GATES` and `gated`. Extract the gate loop into an exported `runInterimClassGate(entry, gate)` and reuse it, so the logic is not duplicated. `index.ts:28-43`: `getCatalogEntry`, `catalogForProfile`. `handlers.ts`: `AGENT_TOOL_HANDLERS`.
- `src/mcp/catalog/handlerTypes.ts:24-31`: `InterimNonServiceReach = Pick<ServiceContainer,…>`. Redefine it without `ServiceContainer` and without `db`.
- `src/mcp/catalog/types.ts:62-74`: `AgentSurfaceServices`. Add `crmSummaryService` and `tagNormalizationService`.
- `src/mcp/consent.ts`:
  - L111: `readMcpEnabled`; L152: `loadToolGate`; L191: `checkGate`;
  - L213-218: the `MCP_DISABLED` messages to reuse.
  - The writer-lock path is null in main, because only `server.ts:75` sets it.
- `src/mcp/audit.ts:153-183,197-215`: `recordInvocation` (private) and `recordUnavailableToolCall`. Export one `recordAgentCall` that both the headless wrapper and the dispatcher's default auditor use.
- `src/mcp/plugins/maintenance/tools/crmSummary.ts:37-104`: four raw-SQL helpers. The orphan predicate must stay equal to `GapRollupRepository` (`gapRollupParity.test.ts`).
- `src/mcp/plugins/contacts/tools/updateContact.ts:198-215`: the `new TagNormalizationService(services.db, …)`.
- `src/mcp/headlessInit.ts:62-140`: `toServiceContainer`. Add the two new members here so `ServiceContainer` still satisfies the pack (`types.ts:69-73`).
- `src/core/composition/types.ts:222-232`: `ElectronServices`.
  - `duplicateDetectionService` lives in `csvImport`: pick that member, not the group.
  - `InsightsService` exists only inside `IntelligenceServiceFacade.ts:168`. The builder constructs its own from `db`, `kgCore` and `graphChangePort`, as `headlessInit.ts:144-161` does, so the pack never touches `IntelligenceServices`.
- `tests/unit/architecture/composition-root-gate.test.ts:43-68`: already admits `src/core/composition/`. Add a call-site guard: `buildAgentSurfaceServices(` may only be called from the dispatcher installer.
- Existing reaches from `src/mcp` into repositories, database or `main/db`, for the shrink-only allowlist: `consent.ts:29` (exit 70.8), `types.ts:22-24` (70.8), `headlessInit.ts:23-25` (70.8).
- `tests/unit/electron/main/agentLedger/ledgerTestClient.ts`: the real-UDS client for integration and the benchmark. `tests/unit/mcp/catalog/catalogBindings.test.ts:36`: the allowlist to shrink.

## Tasks & Acceptance

**Execution:**

- [x] `src/repositories/CrmSummaryRepository.ts`, `src/services/kg/intelligence/CrmSummaryService.ts` -- move the four `crm-summary` queries behind `getCrmSummaryCounts(): ServiceResult<…>`, with the same SQL and results. The repo-coverage gate needs a repository test.
- [x] `src/mcp/catalog/{types,handlerTypes,registerCatalog}.ts`, `src/mcp/plugins/maintenance/tools/crmSummary.ts`, `src/mcp/plugins/contacts/tools/updateContact.ts`, `src/mcp/headlessInit.ts`, `src/mcp/types.ts` -- add the pack members, drop `db` from tool-facing types, rewire both tools, export `runInterimClassGate`. Headless builds the new members.
- [x] `src/mcp/audit.ts` -- export `recordAgentCall`, which carries the optional `host_id`, `session_id`, `profile` and `at`. Headless audit entries keep their current fields.
- [x] `src/core/composition/agentSurface/buildAgentSurfaceServices.ts` -- `ElectronServices` → `AgentHandlerServices`, with no `as any`.
- [x] `src/electron/main/agentDispatcher/{dispatcherSeams,agentDispatcher,ledgerCatalog,installAgentDispatcher}.ts` -- the seams with their interim defaults, the pipeline, the served catalog and JSON Schema, and the installer. Wire it in `src/main/index.ts`.
- [x] `tests/unit/electron/main/agentDispatcher/*.test.ts` -- every I/O matrix row, the pipeline order (spies), a catalog JSON Schema parity test against headless `tools/list`, and a real-UDS integration test: `hello`, then `catalog` and a read `call` against a seeded DB.
- [x] `tests/unit/architecture/agent-surface-boundary.test.ts` -- `src/mcp/**` and `src/electron/main/agentDispatcher/**` import nothing from `repositories`, `database` or `main/db`, apart from the shrink-only allowlist. The builder, dispatcher and tool files contain no `as any`. `AgentSurfaceServices` keys contain no db, repository, intelligence, integration or csv member. Shrink `catalogBindings` to 2 pairs.
- [x] `tests/performance/agentDispatch.perf.test.ts`, `.github/workflows/nightly-tests.yml` -- the 10k-contact benchmark over the ledger socket (read ≤ 2 s; dispatch ≤ 50 ms p95 over the in-process handler). Add one new non-gating nightly job on the existing macOS runner label (`vars.PF_MACOS_RUNS_ON`, default `["self-hosted","pf-macos"]`), with native modules built, running only this file. Leave every other job unchanged.

**Acceptance Criteria:**

- Given `mcp_enabled` is on and the app window is open, when an authenticated session calls a served read tool, then it gets live data, the same as the in-process service returns (FR-1 read).
- Given `npm run test:mcp` and `tests/integration/mcp`, when they run, then they stay green: the headless server behaves the same.
- Given the audit entries the dispatcher writes, when sentinel strings are passed in every argument, then no entry contains a sentinel.

## Design Notes

The seam signatures (71.x and 72.x implement these):

```ts
interface AgentRateLimiter {
  check(ctx, entry): Promise<AgentErrorResult | null>;
}
interface AgentCallGate {
  check(ctx, entry): Promise<AgentErrorResult | null>;
}
interface AgentResponseFilter {
  apply(ctx, entry, result): Promise<AgentToolResult>;
}
interface AgentCallAuditor {
  record(ctx, outcome: AgentCallOutcome): Promise<void>;
}
```

`createAgentDispatcher({ services, limiter?, gate?, filter?, auditor? })` returns an `AgentLedgerCallHandler`. An omitted seam uses its interim default. The auditor never throws into the pipeline.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/electron/main tests/unit/mcp tests/unit/architecture` -- expected: green
- `npm run test:mcp && npx vitest run tests/integration/mcp` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:repo-coverage` -- expected: clean
- `npm run build:electron` (or the repo's main-bundle build) -- expected: builds, which proves main can bundle the catalog handlers

**Environment:** this worktree's `node_modules` is an overlay. It symlinks the main checkout's packages and holds node-ABI copies of the two SQLite packages. Run tests with `npx vitest run …` directly. Never use the `npm run test:unit` / `test:integration` / `test:e2e` wrappers or `native-cache-manager`: they switch the shared native ABI under the user's running app. Do not commit, push, or edit `sprint-status.yaml`.

## Implementation Notes

- 2026-11-17, planning: `epic-70-context.md` (compiled 2026-10-28) is older than `architecture.md`, which changed on 2026-11-13. Step-01 A.2 therefore marks it invalid. It was kept anyway, with the orchestrator's agreement. The only architecture change since compile is two version rows (Node ≥22.14, better-sqlite3-multiple-ciphers ^13). The other planning edits that day were status flips in epics 11, 40 and 80 and in the epics index. None of them changes Epic 70 content.
- 2026-11-17, planning: deferrals moved to other stories are recorded in `deferred-work.md`: benchmark through the proxy and `start-personalflow` → 70.5; pack additions → 77.6, 78.1 and the Agent Sensor story; global 32-call bound → 70.4.

- 2026-11-17, build (implementation subagent `impl-70-2`):
  - **Builder:** `buildAgentSurfaceServices` is async (it awaits `InsightsService.initialize()`). `installAgentDispatcher` reads `getElectronServices` by default, which keeps `src/main/index.ts` under its 500-line limit. It installs at services-ready whatever `mcp_enabled` says; the per-call gate decides.
  - **Catalog:** the `inputSchema` comes from the SDK's own `toJsonSchemaCompat` with the options headless `tools/list` uses. The parity test confirms it matches.
  - **Audit:** `catalog` requests are not audited; every `call` outcome is. A malformed envelope is audited through the new `recordInvalidAgentCall`.
  - **Casts:** the "no `as any` in tool files" check removed about 20 casts from every tool file. The change is type-only. The remaining narrow casts are `as EntityType` in `queryEntities`/`searchGraph` and one `as unknown as` in `defaultAgentHandlerFactory` (arguments are always parsed first).
  - **Interim reaches:** `InterimRepositoryReach` lives in `src/mcp/types.ts`, the file that already imports the repository types (exit 70.8).
  - **Main bundle:** `npm run build:electron` builds, and `dist-electron/main/index.js` contains the dispatcher and the catalog handlers.
  - **Guard tests:** each of the five fail-closed guards was removed in turn, and tests failed every time. Only the repository test was written red-first; the dispatcher tests were written right after the code.
  - **Real-socket test:** `tests/integration/mcp/agentDispatcherLedger.integration.test.ts` runs in the `node-db` project (sequential, real SQLite), beside the other MCP integration tests. It was moved there from `tests/unit/` after PR review (2026-11-17); on PRs it runs in the related-integration job, not the unit job.
  - **Nightly job:** the new `agent-dispatch-perf` job has not run in CI yet.

- 2026-11-17, review pass 1 patches:
  - The benchmark is gated on `PF_AGENT_DISPATCH_PERF`, so only the new nightly job runs it.
  - Overhead is the p95 of paired per-call differences.
  - A throw from the limiter or the gate fails closed: it returns the generic result and is audited as `failed`.
- 2026-11-17, final verification:
  - **Gates:** typecheck, lint, check:repo-coverage, check:components, check:circular, check:graph-change-ratchet and check:sprint-status are clean. test:mcp passes (327), as do `tests/integration/mcp` (36) and `build:electron`. The benchmark with `PF_AGENT_DISPATCH_PERF=1` passes.
  - **Full unit suite (`test:ci:unit`):** 20308 passed and 2 failed, with no unhandled errors.
  - **The 2 failures:** `sqlite-prebuild-packaging.test.ts` and `verify-native-modules.test.ts` read the installed SQLite driver. The shared `node_modules` holds `better-sqlite3-multiple-ciphers` 12.11.1, while the lockfile pins 13.0.3, so the v13 `prebuilds/` and `lib/win32-x64.js` they assert on are absent. This is environmental and unrelated to this change; CI installs from the lockfile.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-17): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG). Duplicate findings are merged by root cause.

| #   | Finding                                                                                                                          | Verdict | Evidence                                                                                                                                                                                                                        | Route  |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | The benchmark also runs in the Linux `performance` job and in the gating `full-tests` job (BH, EC, VG)                           | high    | `vitest.config.ts:14,211` include `tests/performance/**/*.perf.test.*`. `test:perf` runs after `npm ci --ignore-scripts` (no native SQLite), and `test:ci:full` runs everything. The spec asks for one non-gating job           | patch  |
| 2   | A throw from the limiter or the gate (including `loadToolGate`) is never audited and gives `INTERNAL_ERROR` (BH, EC×2)           | medium  | `agentDispatcher.ts` awaits `limiter.check` / `gate.check` outside a try. Today's defaults barely throw, but the 71.3 and 71.8 seams will. This contradicts "every outcome is audited"                                          | patch  |
| 3   | Benchmark overhead is p95 minus p95, not a paired p95; the "cold read" label is wrong (BH)                                       | low     | Fix is a direct correction in test code                                                                                                                                                                                         | patch  |
| 4   | A tool's own `isError` text (e.g. `crm-summary`'s `Error: ${counts.error}`, the SQLite message) reaches the host (BH, VG)        | medium  | Pre-existing: every tool returns `errorResponse(error.message)`, and headless did the same before. The dispatcher hides throws as the spec requires. Scrubbing returned text belongs to the 72.4 response filter                | defer  |
| 5   | Nothing tests the `installAgentDispatcher()` call in `src/main/index.ts` or the real `ElectronServices` pack end to end (VG, BH) | medium  | No harness loads `registerServiceHandlers`; the 70.1 `startAgentLedger` wiring beside it is untested the same way (existing deferral). The builder is type-checked against `ElectronServices`. Owner: the 70.5 end-to-end story | defer  |
| 6   | `CrmSummaryRepository` filters `deleted_at` only in the orphan count (BH)                                                        | low     | Pre-existing SQL, moved verbatim as the spec requires                                                                                                                                                                           | defer  |
| 7   | Audit records `succeeded` when a revoke landing mid-call swaps the result for `CONSENT_REVOKED` (BH, EC)                         | low     | A rare race: the tool did run. The fix needs plumbing from the ledger into the auditor. 71.2 owns the audit record                                                                                                              | reject |
| 8   | `crm-summary` runs synchronous whole-table queries on the main thread (BH)                                                       | low     | The frozen intent gives yielding and heavy-tool chunking to 70.4                                                                                                                                                                | reject |
| 9   | A second `InsightsService` is built at every startup, even with `mcp_enabled` off (BH)                                           | low     | One object plus `initialize()`. Making it lazy adds branches for negligible cost                                                                                                                                                | reject |
| 10  | The dispatcher is never uninstalled; after teardown `getElectronServices` warns on every call (BH)                               | low     | The ledger stops on `before-quit` before services are torn down, so no call reaches a torn-down tree in normal use                                                                                                              | reject |
| 11  | `catalog` is neither gated nor audited (BH)                                                                                      | false   | 69.3's rule is that a tool that is off stays listed and is refused when called. With `mcp_enabled` off the ledger unbinds (70.1). The spec audits calls                                                                         | reject |
| 12  | The nightly benchmark can regress unnoticed (BH)                                                                                 | low     | Non-gating was Olivier's decision (Q4). A failed step still shows in the nightly run                                                                                                                                            | reject |
| 13  | The boundary test checks relative imports only and misses `<any>` (BH)                                                           | low     | `src/mcp` and the dispatcher use relative imports only, and no alias reaches those layers today. Adding alias handling adds complexity for a case nobody writes                                                                 | reject |
| 14  | The spec's Environment note is session-specific, and the status went `in-review` with an empty log (BH)                          | low     | The fix would edit this build's spec. The workflow sets `in-review` before the review runs                                                                                                                                      | reject |
| 15  | The strict envelope refuses MCP `_meta` (EC)                                                                                     | false   | The ledger wire is internal and not MCP (AD-21). This story defines the envelope, and no proxy exists yet; 70.5 maps `tools/call` onto it                                                                                       | reject |
| 16  | A failed install is not retried; the ledger stays "not served yet" (EC)                                                          | low     | The installer runs at services-ready, where services exist by definition. Only a builder throw leaves the default, and that is logged. A retry would add state for an undemonstrated case                                       | reject |

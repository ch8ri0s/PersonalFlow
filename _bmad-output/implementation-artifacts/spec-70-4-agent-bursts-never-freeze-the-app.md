---
title: 'Story 70.4 — Agent bursts never freeze the app'
final_revision: db4043904030fb89f9ee08abe5cfbc1d3d8c528f
type: 'feature'
created: '2026-11-24'
status: 'done'
baseline_commit: 'd85f7213ee196716e21dcbf1be1ef548d32c9a9f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-70-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every authenticated frame goes through one unbounded promise chain per connection (`ledgerConnection.ts:121-129`). An assistant can pipeline any number of calls, and they all wait in memory (open 70.1 DW). Heavy reads block main for one long synchronous stretch: the duplicate pair loop (`DuplicateScanService.ts:262`), the `find-path` BFS (`RelationshipNetworkService.ts:185`) and the four `crm-summary` statements. Nothing yields to the event loop between calls.

**Approach:** One ledger-wide call queue. Each session gets its own FIFO lane: calls run one at a time, in order, with a `setImmediate` yield between them. A single constant caps pending calls (queued plus executing) at 32 across all sessions. A call over the cap is answered at once with `RATE_LIMITED` / `queue_full` and a retry hint, and it is never queued. When a connection closes, its lane is dropped. Heavy tools yield in chunks on the ledger's one SQLite connection.

**Decisions (Olivier, 2026-11-24, "Recommandations": option A on each question; D1–D9 in Design Notes stand):**

- **Q1 Burst client:** the scripted burst client keeps at most 32 calls in flight and sends the next one when a reply arrives, so all 60 complete. A separate test pipelines 60 calls on one session and asserts exactly 28 `queue_full`.
- **Q2 Ceilings:** 70.4 ships yielding only. Binding the heavy tools to the per-session ceilings is delivered by Story 71.8 (new DW entry). Epic story 70.4's AC is amended in place ("amended by user decision 2026-11-24"), and story 71.8 gets a matching line.
- **Q3 Lag check:** the p95 ≤ 50 ms check runs in the nightly macOS `agent-dispatch-perf` job, which does not gate PRs. PRs are gated by structural tests.
- **Q4 Size:** the spec stays whole.
- **D4 residual:** one host can take all 32 slots. Named residual, with a DW entry pointing at 71.8.

## Boundaries & Constraints

**Always:**

- `MAX_PENDING_AGENT_CALLS = 32` is the only bound. A slot is taken when a call is admitted and released when it finishes or is dropped. After any mix of outcomes (success, throw, refusal, drop), the count is back at 0.
- Over the bound, the call is refused at once: limiter, gate, scope and tool never run. The refusal goes through the dispatcher's auditor as `refused` / `queue_full`. The auditor's existing `(host, reason)` 10 s window (`refusalCoalescer.ts`) writes one record, then one summary count.
- A call reaches the dispatcher unchanged: the pipeline, the revoke check (`ledgerConnection.ts:262`) and the marker stay as they are.
- The heavy tools keep their results byte-for-byte. Only where the yields fall changes. Everything runs on main's single connection: no `utilityProcess`, no `worker_threads`, no second database opener.
- The shared duplicate scan returns the same pairs in the same order with and without yielding (a test proves it). Every caller of a method made async is updated.
- No yield happens inside an open SQLite transaction or while a prepared-statement iterator is open. Each chunked tool reads its rows fully before its first yield. Design Notes record what a write that lands between chunks does to the result.
- A test fails if a disconnect leaks queue slots.
- Write each test first and watch it fail. PR-gating tests are structural (deferreds, yield spies, fake clocks), never wall-clock.

**Never:**

- No per-host rate limits, entity, byte or traversal ceilings, or session expiry (71.8). No tray, shutdown `notify` or reconnect (70.6).
- No change to `hello`, the protocol version, the proxy's retry or timeout behaviour, or the dispatcher's gate order.
- No splitting of a single SQL statement, and no change to the scan's `timeout_ms` semantics.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                         | Expected                                                                            | Error handling                                       |
| ----------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| In order          | 3 pipelined calls on one session                      | started strictly one after another, answered 1,2,3; ≥1 event-loop turn between each | N/A                                                  |
| Two sessions      | calls on sessions A and B                             | each lane is FIFO; lanes interleave at yields                                       | N/A                                                  |
| Bound             | 32 pending, a 33rd call (any session)                 | `RATE_LIMITED`, reason `queue_full`, retry hint; not queued                         | audited once per host per 10 s, then a summary count |
| Disconnect        | call 1 executing, 2..5 queued, socket closes          | 1 completes and is audited; 2..5 never run; slots released                          | dropped calls logged (count only)                    |
| Revoked mid-queue | revoke lands while calls are queued                   | each later call → `CONSENT_REVOKED` as today                                        | unchanged                                            |
| Non-call frame    | `status` / `catalog` / garbage while calls are queued | answered at once, never queued, not counted                                         | unchanged errors                                     |
| Heavy scan        | `find-duplicates`, one block of n contacts            | same pairs as before; yields ≥ ⌊pairs/250⌋ times                                    | N/A                                                  |

</frozen-after-approval>

## Code Map

- `src/electron/main/agentLedger/ledgerConnection.ts`:
  - L121-129: the `enqueue` chain. Keep it for the pre-auth stages only.
  - L228-288: `handleSessionFrame` / `dispatch`. A `call` goes to the queue; every other frame is answered inline.
  - L343-353: `onClosed` / `forget`. Drop the session's lane here.
- `agentLedgerServer.ts:208-216`: builds the connection deps. It owns the one queue instance.
- `ledgerCallHandler.ts`: add `refuseBusy(context, params)`.
- `src/electron/main/agentDispatcher/agentDispatcher.ts:305-393`: implements `refuseBusy`. The envelope is parsed leniently and the served entry looked up; the result is `withAgentMarker`'d.
- `dispatcherSeams.ts:38-59`: the `AgentCallOutcome` union. Add the `busy` kind.
- `agentCallAuditor.ts:80-120`: `classify`. `busy` → `refused` / `queue_full`, with the tool's name, or null when the tool is not served. The coalescing at L135-237 is reused as is.
- `src/shared/agentSurface/agentSurfaceTypes.ts:95`: `agentErrorResult`. Add an optional `retry_after_ms` to `AgentErrorBody`. `agentCallAudit.ts:33` already reserves `queue_full`.
- `src/services/kg/workflows/DuplicateScanService.ts:184-276`: `processBlocks` / `processBlockPairs` become async and yield every 250 pairs. Precedent: `deduplication/orchestration/ComparisonService.ts:46,218`. The app's scan uses the same code.
- `src/services/kg/relationship/RelationshipNetworkService.ts:171-208`: yield every 64 dequeued nodes.
- `src/repositories/CrmSummaryRepository.ts`, `src/services/kg/intelligence/CrmSummaryService.ts:42`, `src/services/kg/agentSurface/AgentReadService.ts` (`getCrmSummaryCounts`), `src/mcp/plugins/maintenance/tools/crmSummary.ts:46`: make the counts async and yield between the four statements.
- `src/mcp/plugins/maintenance/tools/gapAnalysis.ts:69-70`: `Promise.all` becomes two sequential passes with a yield between them.
- `src/mcp/proxy/ledgerClient.ts:20`: comment only ("answered in order").
- Tests to reuse: `tests/unit/electron/main/agentLedger/ledgerTestClient.ts` (real UDS) and `agentLedgerServer.test.ts`; `tests/unit/electron/main/agentDispatcher/dispatcherTestKit.ts`; the seed and harness in `tests/performance/agentDispatch.perf.test.ts`. Its `Last<i>` seed puts all 10k contacts in one block (about 50M pairs), so the burst needs its own varied-surname seed.

## Tasks & Acceptance

**Execution:**

- [x] `src/utils/yieldToEventLoop.ts` -- one `setImmediate` helper (from `node:timers`) -- every yield site shares it, and tests spy on it.
- [x] `src/electron/main/agentLedger/agentCallQueue.ts` (+ unit test) -- the lanes, the bound, the yield between calls, `dropSession` -- the core of AC 1, 2 and 5.
- [x] `ledgerConnection.ts`, `agentLedgerServer.ts`, `ledgerCallHandler.ts` -- route `call` frames into the queue, answer other frames inline, drop the lane on close -- wiring.
- [x] `agentDispatcher.ts`, `dispatcherSeams.ts`, `agentCallAuditor.ts`, `agentSurfaceTypes.ts` -- `refuseBusy`, the `busy` outcome, `retry_after_ms` -- the audited refusal.
- [x] `DuplicateScanService.ts`, `RelationshipNetworkService.ts`, the crm-summary chain, `gapAnalysis.ts` -- chunked yields -- AC 3.
- [x] tests: every matrix row; result-equality and yield-count tests for each heavy tool; a real-UDS test with 33 concurrent calls and a disconnect mid-burst; an architecture test that bans `utilityProcess` / `worker_threads` / DB openers under `agentLedger`, `agentDispatcher` and the chunked files.
- [x] `tests/performance/agentBurst.perf.test.ts`, `.github/workflows/nightly-tests.yml` -- a 10k varied-surname seed, 60 mixed reads (all served read tools, heavy ones included), `monitorEventLoopDelay` p95 ≤ 50 ms with the max reported, every call answered. Gated by `PF_AGENT_DISPATCH_PERF` and added to the existing job.
- [x] `deferred-work.md` -- close the two 70.4-owned entries (70.1 unbounded queue; 70.2 32-call bound). Add DW-323 (heavy tools bound by the per-session ceilings → 71.8, Q2) and DW-324 (one host can take all 32 slots → 71.8, D4). Re-check for id collisions before the PR.
- [x] `_bmad-output/planning-artifacts/epics/epic-70-agents-keep-working.md`, and the epic file that holds Story 71.8 -- amend 70.4's AC 3 in place: the "bounded by the per-session ceilings (71.8)" clause is delivered by 71.8, "amended by user decision 2026-11-24". Add the matching line to 71.8 (heavy tools `find-duplicates`, `crm-summary`, deep `find-path` bound by its ceilings) if it does not say so already. Nothing else is relaxed.

**Acceptance Criteria:**

- Given an authenticated session, when calls are pipelined, then they execute one at a time, in order, and yield between calls.
- Given 32 pending calls, when another arrives, then it gets `RATE_LIMITED` / `queue_full` with a retry hint, is not queued, and refusals are audited at most once per host per 10 s.
- Given a heavy tool, when it runs, then it yields in chunks on main's single connection, and its result equals today's result.
- Given the 10k fixture and the nightly job, when 60 mixed reads burst, then the event-loop lag p95 is ≤ 50 ms and every call is answered.
- Given a proxy that disconnects mid-burst, when calls of its session are queued, then they never run, and the executing call completes.

## Design Notes

Decisions not dictated by the epic:

- **D1:** the queue sits at the ledger layer (`agentCallQueue.ts`), one instance per server. The refusal and the disconnect drop need connection state, and the dispatcher module has none.
- **D2:** non-call frames are answered inline. So a `catalog` or `status` reply can overtake an earlier call's reply. This is safe: the proxy matches replies by id and sends only `call`. It also closes the 70.1 unbounded-queue DW.
- **D3:** a dropped call is not audited. The closed reason vocabulary has no value for it, and no one receives an answer. A debug log records the count only.
- **D4:** there is no global execution limit and no per-host share: one host can take all 32 slots. Residual; if wanted, 71.8 adds it.
- **D5:** the proxy's 30 s `TIMEOUT` includes time spent in the queue. A proxy that times out closes the connection, which drops its queued calls (consistent with D3).
- **D6:** the retry hint is `retry_after_ms: 1000` plus the text "PersonalFLOW is busy with other assistant calls. Retry in a few seconds."
- **D7:** chunk sizes: 250 pairs and 64 BFS nodes. `monitorEventLoopDelay` p95 underweights a few long stalls, so the benchmark also logs the max.
- **D8:** the yields live in the shared services, so the app's own duplicate scan yields too, with identical results. `gap-analysis` is outside the epic's list of heavy tools and only gets the tool-level change (two sequential passes with a yield between them).
- **D9:** the burst benchmark is a new file in the existing nightly job. It uses its own 10k seed with varied surnames. The client runs in-process over the real UDS. Lag is measured in the process that hosts the ledger, the dispatcher and SQLite.
- **Writes between chunks:** a write committed by the app or an earlier call can land at a yield. It never lands inside a statement, because better-sqlite3 runs each `.all()` / `.get()` to completion and no yield happens inside a transaction.
  - The duplicate scan reads its contacts once, before the pair loop. It scores that snapshot, so a contact edited or deleted mid-scan is scored as it was read. The agent handler then re-reads the contacts of the pairs it shows; the implementer verifies what the app's `persist` path does with a contact deleted mid-scan and records it here.
  - `find-path` reads each node's relations when it dequeues that node, so a path can mix states from before and after the write.
  - The four crm-summary counts can come from consecutive states.
  - No case corrupts data, because the reads write nothing.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/electron/main tests/unit/mcp tests/unit/architecture tests/unit/services/kg` -- green
- `npx vitest run tests/integration/mcp` -- green
- `PF_AGENT_DISPATCH_PERF=1 npx vitest run tests/performance/agentBurst.perf.test.ts` -- p95 ≤ 50 ms locally
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:components && npm run check:sprint-status` -- clean

**Environment:**

- This worktree's `node_modules` is a symlinked overlay, shared with other sessions. Run tests directly with `npx vitest run …`.
- Never use the `npm run test:unit` / `test:integration` / `test:e2e` wrappers or `native-cache-manager`. They switch the shared native ABI.
- Do not install dependencies. Do not commit, push, or edit `sprint-status.yaml`.

## Implementation Notes

- **Persist path, contact deleted mid-scan (verified 2026-11-24).** The app deletes contacts softly (`is_current = 0`); the row stays. The app's scan (`DuplicateDetectionService.runFullScan`, `persist` defaults to true) scores its snapshot, then `storeDuplicateSuggestions` upserts each pair into `duplicate_suggestions`. The foreign keys (`contact1_id` / `contact2_id` → `entities(id) ON DELETE CASCADE`, migration `20260209000000`) still resolve for a soft-deleted row, so the pair is stored as `pending` and `getDuplicateSuggestions` returns it (it does not filter on `is_current`). This was already the outcome for a delete committed between the scan's read and its write; the yields widen that window, they do not create it. A hard delete (no service path does one; only a CASCADE could) would make the insert fail the FK check (connections enable `foreign_keys`), and `safeExecute` would turn the whole scan into a failure result. The agent tool runs with `persist: false` and writes nothing.
- **Queue placement.** `tryEnqueue` starts an idle lane's first call synchronously; the yield falls between two calls of a lane, after a slot is released. A lane is deleted once it drains, and on drop when nothing runs.
- **Revoke and over-cap.** A revoked session's calls already queued answer `CONSENT_REVOKED` at execution time (the unchanged `dispatch` check). A call that arrives on a revoked session is answered `CONSENT_REVOKED` at once in `admitCall`: never queued, never refused `queue_full`, never told to retry, and `refuseBusy` is not called, even when the queue is full.
- **`refuseBusy` is optional** on `AgentLedgerCallHandler`, so the pre-70.2 default handler and test doubles keep working; without it the ledger answers the bare `queueFullResult()` (unaudited). A `refuseBusy` that throws still yields the bare refusal.
- **`writeFrame`** now also skips a socket whose writable side has ended: the call that completes after its connection closed (matrix row "Disconnect") would otherwise raise "write after end".
- **Local benchmark (2026-11-24, Apple Silicon, `PF_AGENT_DISPATCH_PERF=1`).** 60 calls in 19.4 s; event-loop lag p95 14.9 ms, max 171.8 ms. Slowest service time per tool: `find-duplicates` 3.3 s (about 150k pairs, yielding), `gap-analysis` 369 ms, `crm-summary` 218 ms. The max is one whole-graph statement (a gap rollup or a crm-summary count), which the spec forbids splitting. The first seed (surname prefixes with about 80 values, 700 email domains) put about 600k pairs in each scan and took 150 s for the same burst (p95 14.5 ms); the seed now has 324 name prefixes and 3000 domains.
- **Benchmark logging.** The shared test setup swallows `console.info`, so the burst benchmark reports with `console.log`. The 70.2 benchmark (`agentDispatch.perf.test.ts`) still logs with `console.info`, so its numbers never reach the nightly log; not changed here.

- **DW ids (2026-11-24, before the PR).** DW-318 and DW-319 were already taken on dev (Story 72.5 entries), and dev now runs to DW-321; an open branch holds DW-322. This story's entries are therefore DW-323 (heavy tools bound by the 71.8 ceilings), DW-324 (one host can take all 32 slots) and DW-325 (persisted scan stores suggestions for contacts deleted mid-scan).
- **Story 71.8 hand-over line** (orchestrator, 2026-11-24): it names the heavy tools (`find-duplicates`, `find-path`, `crm-summary`, `gap-analysis`) bound by 71.8's per-session ceilings, with no reason code.
- **Final verification (2026-11-24, after merging origin/dev `ed98fd8c6`):**
  - Affected unit suites: 416 files, 6257 tests pass.
  - `tests/integration/mcp` plus `gapRollupParity`: 79 pass.
  - Related dedup, findPath and relationship integration suites: 210 pass, 8 skipped.
  - `typecheck`, `lint`, `check:circular`, `check:components` and `check:sprint-status` are clean.
  - Local `diff-coverage` against origin/dev: 100% of 107 changed lines.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-24): Blind Hunter (BH), Edge Case Hunter (EC) and Verification Gap (VG). Duplicate findings are merged by root cause.

| #   | Finding                                                                                                                          | Verdict | Evidence                                                                                                                                 | Route                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | A revoked session whose call hits a full queue gets `RATE_LIMITED` with a retry hint, audited `queue_full` (BH, EC, VG)          | medium  | `admitCall` checked the cap before `session.revoked`; `dispatch` checks revoked first                                                    | patch: revoked checked first, answered `CONSENT_REVOKED` inline, never queued; real-socket test |
| 2   | The nightly burst step is skipped when the dispatch benchmark step fails, and the 15 min job timeout cannot fit both suites (VG) | medium  | No `if:` on the step; budgets are 180 s + 600 s plus the 70.2 suite                                                                      | patch: `if: ${{ !cancelled() }}`, `timeout-minutes: 30`                                         |
| 3   | `gap-analysis` runs the whole-graph review pass after the rollup failed (BH)                                                     | low     | Sequential reads, but the error was checked after both                                                                                   | patch: return the rollup error before the yield; test                                           |
| 4   | Rollup and review page can now come from consecutive graph states, and nothing says so (BH)                                      | low     | One yield between the two reads                                                                                                          | patch: comment in `graphGaps`                                                                   |
| 5   | The busy audit hashes `(null, params)` for an unserved name, while `unavailable` hashes `(name, args)` (BH)                      | low     | `classify` `busy` case                                                                                                                   | patch: hash input matches the non-busy path; test                                               |
| 6   | The frame that arrives with the hello proof, and the `writableEnded` guard, have no test (BH)                                    | medium  | Changed lines under the 80% diff-coverage gate                                                                                           | patch: two tests                                                                                |
| 7   | A yield test title says "at least" but asserts equality (BH)                                                                     | low     | `DuplicateScanService.yield.test.ts`                                                                                                     | patch                                                                                           |
| 8   | Up to 32 concurrent heavy scans (one per session) each hold a full contact snapshot (BH)                                         | low     | Lanes of different sessions run concurrently (D4)                                                                                        | patch: sentence added to DW-324                                                                 |
| 9   | Each refused frame still hashes params and runs the audit path, without limit (BH)                                               | low     | Real, but every other refusal costs the same, and the old unbounded queue ran the whole pipeline per frame; the fix reorders the auditor | reject                                                                                          |
| 10  | `catalog` is fire-and-forget and unbounded (BH)                                                                                  | false   | `ledgerCatalog` is synchronous inside `Promise.resolve`; each call settles in microtasks and nothing accumulates                         | reject                                                                                          |
| 11  | The proxy's 30 s timeout counts queue wait (BH)                                                                                  | low     | Accepted design D5                                                                                                                       | reject                                                                                          |
| 12  | The benchmark uses one session and a 32-call window, never multi-session or `queue_full` (BH)                                    | low     | Owner decision Q1; the 60-pipelined/28-refused case is a unit test                                                                       | reject                                                                                          |
| 13  | The first long stretch (`getAllContacts`, each gap pass) is not chunked, and the max is not asserted (BH)                        | low     | The spec forbids splitting a single statement; the max is logged (D7)                                                                    | reject                                                                                          |
| 14  | crm-summary counts can come from consecutive states (BH, EC)                                                                     | false   | Documented in the code and in Design Notes ("Writes between chunks")                                                                     | reject                                                                                          |
| 15  | The architecture scan misses indirect workers and keeps a hand-made file list (BH)                                               | low     | No such pattern exists; the fix adds machinery for an unwritten case                                                                     | reject                                                                                          |
| 16  | The p95 AC is checked only nightly, without gating (BH)                                                                          | low     | Owner decision Q3                                                                                                                        | reject                                                                                          |
| 17  | A handler that never settles holds its slot forever (EC)                                                                         | low     | Needs 32 hung handlers to block; a hung handler already blocked its own connection before 70.4; an execution timeout adds new behaviour  | reject                                                                                          |
| 18  | Abort and timeout are not checked at a chunk yield inside a block (EC)                                                           | false   | The spec's Never: no change to the scan's `timeout_ms` semantics                                                                         | reject                                                                                          |
| 19  | A persisted app scan can store a suggestion for a contact deleted mid-scan (VG)                                                  | low     | Pre-existing (soft delete; `getDuplicateSuggestions` does not filter `is_current`); the yields only widen the window                     | defer: DW-325                                                                                   |

---
title: 'Story 70.4 — Agent bursts never freeze the app'
type: 'feature'
created: '2026-11-24'
status: 'draft'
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

## Boundaries & Constraints

**Always:**

- `MAX_PENDING_AGENT_CALLS = 32` is the only bound. A slot is taken when a call is admitted and released when it finishes or is dropped. After any mix of outcomes (success, throw, refusal, drop), the count is back at 0.
- Over the bound, the call is refused at once: limiter, gate, scope and tool never run. The refusal goes through the dispatcher's auditor as `refused` / `queue_full`. The auditor's existing `(host, reason)` 10 s window (`refusalCoalescer.ts`) writes one record, then one summary count.
- A call reaches the dispatcher unchanged: the pipeline, the revoke check (`ledgerConnection.ts:262`) and the marker stay as they are.
- The heavy tools keep their results byte-for-byte. Only where the yields fall changes. Everything runs on main's single connection: no `utilityProcess`, no `worker_threads`, no second database opener.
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

## Open Questions

1. **Burst client vs the 32 bound (AC 4).** The AC says "60 calls as fast as possible … every call completes". If all 60 are pipelined on one session, 28 of them get `queue_full`. Options:
   - **A:** the scripted client keeps at most 32 calls in flight and sends the next one when a reply arrives, so all 60 succeed. Pipelining all 60 and getting exactly 28 `queue_full` is a separate unit test.
   - **B:** pipeline all 60 and count a `queue_full` reply as "completes".
   - **C:** split the 60 across two sessions of 30.
   - _Recommend A._
2. **"Bounded by the per-session ceilings (71.8)" (AC 3).** 71.8 is in the backlog; no ceilings exist (`allowAllRateLimiter`). Options:
   - **A:** 70.4 ships yielding only, and a DW hands the binding to 71.8. That clause of the AC then stays open until 71.8, which is an intent gap.
   - **B:** add interim work budgets now: a cap on visited nodes for `find-path` (partial result plus `truncated`), and the duplicate-scan timeout checked inside a block. This changes results and the app's own scan.
   - _Recommend A._
3. **Where the ≤ 50 ms p95 lag check runs (AC 4).** Options:
   - **A:** in the existing nightly macOS `agent-dispatch-perf` job, which does not gate PRs (same choice as 70.2 Q4). PRs are gated by structural tests.
   - **B:** in a PR-gating Linux job. It would flake on slow self-hosted runners.
   - _Recommend A._
4. **Spec size.** About 2,700 tokens (1,700 words) for one goal. _Recommend keeping it whole._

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

- [ ] `src/utils/yieldToEventLoop.ts` -- one `setImmediate` helper (from `node:timers`) -- every yield site shares it, and tests spy on it.
- [ ] `src/electron/main/agentLedger/agentCallQueue.ts` (+ unit test) -- the lanes, the bound, the yield between calls, `dropSession` -- the core of AC 1, 2 and 5.
- [ ] `ledgerConnection.ts`, `agentLedgerServer.ts`, `ledgerCallHandler.ts` -- route `call` frames into the queue, answer other frames inline, drop the lane on close -- wiring.
- [ ] `agentDispatcher.ts`, `dispatcherSeams.ts`, `agentCallAuditor.ts`, `agentSurfaceTypes.ts` -- `refuseBusy`, the `busy` outcome, `retry_after_ms` -- the audited refusal.
- [ ] `DuplicateScanService.ts`, `RelationshipNetworkService.ts`, the crm-summary chain, `gapAnalysis.ts` -- chunked yields -- AC 3.
- [ ] tests: every matrix row; result-equality and yield-count tests for each heavy tool; a real-UDS test with 33 concurrent calls and a disconnect mid-burst; an architecture test that bans `utilityProcess` / `worker_threads` / DB openers under `agentLedger`, `agentDispatcher` and the chunked files.
- [ ] `tests/performance/agentBurst.perf.test.ts`, `.github/workflows/nightly-tests.yml` -- a 10k varied-surname seed, 60 mixed reads (all served read tools, heavy ones included), `monitorEventLoopDelay` p95 ≤ 50 ms with the max reported, every call answered. Gated by `PF_AGENT_DISPATCH_PERF` and added to the existing job.
- [ ] `deferred-work.md` -- close the two 70.4-owned entries (70.1 unbounded queue; 70.2 32-call bound); new entries start at DW-318.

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

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/electron/main tests/unit/mcp tests/unit/architecture tests/unit/services/kg` -- green
- `npx vitest run tests/integration/mcp` -- green
- `PF_AGENT_DISPATCH_PERF=1 npx vitest run tests/performance/agentBurst.perf.test.ts` -- p95 ≤ 50 ms locally
- `npm run typecheck && npm run lint && npm run check:circular && npm run check:components && npm run check:sprint-status` -- clean

## Implementation Notes

## Spec Change Log

## Review Triage Log

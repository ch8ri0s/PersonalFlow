---
title: 'Story 71.8 — Runaway agents are stopped (per-host rate limits and ceilings)'
type: 'feature'
created: '2026-11-25'
status: 'done'
baseline_commit: '1d9d7b29dac18f293d5494ab7d74b26148f9c3bb'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The dispatcher's rate-limit seam is still `allowAllRateLimiter` ("until 71.8"). A misbehaving or compromised assistant can call as fast as it likes and pull the whole network, one page at a time. Reconnecting also wipes nothing today, only because nothing is counted.

**Approach:** Replace the seam with a real per-host limiter in Electron main.

- **Budget:** each host gets one per-minute budget, shared by all its sessions: 60 read and 20 write calls.
- **Ceilings:** each host has ceilings on distinct entities returned (500), response bytes (2 MB) and relation traversals (50).
- **Reconnect:** a reconnect continues from the host's counts.
- **Refusal:** excess calls are refused with `RATE_LIMITED` and a retry-after hint, or with reason `session_ceiling`.
- **Failure:** the limiter fails closed.

## Boundaries & Constraints

**Always:**

- **Where it runs.** The check stays at the existing seam: after validation, before the consent gate (`agentDispatcher.ts` limiter step).
  - Counting happens after a call through a new post-call hook, so ceilings use the real filtered response.
  - A successful call is counted but writes no audit row of its own.
- **Budget.**
  - Read-class tools draw on the read budget. Write and propose-only tools draw on the write budget.
  - One call is one unit, so a future `propose-batch` counts as one write.
  - The window is a sliding minute per host.
  - A refusal carries `retry_after_ms` in the existing error body, rounded up to whole seconds: when the oldest counted call leaves the window.
- **Ceilings.**
  - Distinct entity ids come from `extractReturnedEntityIds` (the same ids 71.2 audits), unioned per host.
  - Bytes are the UTF-8 length of the filtered response.
  - A traversal is a call to `get-relations`, `find-path`, `common-connections` or `get-network`, or any call with `include_relations: true`.
  - A host at or over any ceiling is refused before the call. The call that crosses a ceiling completes, since a ceiling cannot be known before the call runs.
  - The heavy tools (`find-duplicates`, `find-path`, `crm-summary`, `gap-analysis`) are bound like every other tool, with a test for each.
- **Refusal audit.** Refusals carry `reason`: `RATE_LIMITED` for the budget, `session_ceiling` for a ceiling. `refuse()` must set `AgentCallOutcome.reason`. A hit is audited at most once per minute per `(host, reason)`, so the refusal coalescer window for these two reasons is 60 s.
- **Fail closed.** If the limiter store throws, the call is refused as `RATE_LIMITED`, not `internal_error`, and audited with that reason.
- **Constants.** Limits, ceilings and the traversal tool set live in one constants module.
- **Testability.** The clock is injectable (the `now` pattern in `dispatcherTestKit.ts`).

**Decisions:**

- **Ceiling reset (Olivier, 2026-11-25).** A rolling 24-hour window per host. Each count leaves the window 24 hours after it was recorded, and all counts clear on app restart (the store is in memory). A host refused for a ceiling gets `retry_after_ms` set to when enough of its counts leave the window.
- **Spec size:** keep whole (Olivier, 2026-11-25), about 1,900 tokens, one PR.

**Never:**

- A per-session budget, or anything that resets on reconnect.
- A change to `hello`, the audit row shape, the consent gate order, or the 70.4 queue.
- New UI. 71.6 already renders `RATE_LIMITED` and `session_ceiling` sentences.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                   | Expected Output / Behavior                                                      | Error Handling                                             |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Under budget      | host makes 59 reads in a minute                 | all run; no limiter audit row                                                   | N/A                                                        |
| Read budget       | 61st read within 60 s                           | `RATE_LIMITED`, `retry_after_ms` > 0; one audit row with reason `RATE_LIMITED`  | further hits in the same minute are coalesced into one row |
| Write budget      | 21st write; reads still under                   | write refused, reads still run                                                  | N/A                                                        |
| Shared budget     | 2 sessions of one host, 40 reads each           | together capped at 60; another host is unaffected                               | N/A                                                        |
| Reconnect         | host at 60 reads disconnects and reconnects     | still refused until the window frees                                            | N/A                                                        |
| Entity ceiling    | host's distinct returned ids reach 500          | next call refused, reason `session_ceiling`; the crossing call completed        | N/A                                                        |
| Bytes ceiling     | cumulative filtered bytes ≥ 2 MB                | next call refused, `session_ceiling`                                            | N/A                                                        |
| Traversal ceiling | 50 traversal calls                              | 51st traversal refused; a non-traversal read still runs if under other ceilings | N/A                                                        |
| Heavy tool        | `find-duplicates` after the bytes ceiling       | refused, `session_ceiling`                                                      | N/A                                                        |
| Store throws      | fault injected through the limiter interface    | `RATE_LIMITED`, audited `RATE_LIMITED`, never runs the tool                     | N/A                                                        |
| Window frees      | 60 s after the oldest counted call              | the next read runs                                                              | N/A                                                        |
| Ceiling window    | 24 h after the host's earliest counted entities | their counts leave; calls run again if under every ceiling                      | N/A                                                        |

</frozen-after-approval>

## Code Map

- **Pipeline:** `src/electron/main/agentDispatcher/agentDispatcher.ts`.
  - `dispatch()` :340. The limiter check is at :384 (`checkSeam('limiter', …)`), before the gate at :388. `runTool` :322-338, audit :403.
  - `refuse()` :305-319 never sets `reason`: fix it.
  - `checkSeam` :175-189 maps a throwing seam to a failure. The limiter must instead fail closed as `RATE_LIMITED`; update the test at `agentDispatcher.test.ts` :436-465.
- **Seam:** `dispatcherSeams.ts`. `AgentRateLimiter` :73-78, `allowAllRateLimiter` :113, `AgentCallOutcome.reason?` :67-71. Add a post-call `record(ctx, entry, result)` (or equivalent) for ceilings.
  - Inject the real limiter in `installAgentDispatcher.ts` :49-71; it is the option `limiter?` at :91 / :256.
- **Errors:** `src/shared/agentSurface/agentSurfaceTypes.ts`: `RATE_LIMITED` :64, `retry_after_ms` :85, `agentErrorResult` :105-118. Model the result on `queueFullResult()` :131-135.
- **Reasons and coalescing:** `src/shared/agentSurface/agentCallAudit.ts` :32-38 (`session_ceiling`); `agentCallAuditor.ts` `classify()` :117-119; `src/electron/main/agentLedger/refusalCoalescer.ts` (`REFUSAL_COALESCE_WINDOW_MS` :11, `admit` :58). Make the window per reason.
- **Counting:** `returnedEntityIds.ts` `extractReturnedEntityIds` :104. Its cap is 500 per call, which is fine for a 500 ceiling. The filtered result is `content[0].text` from `runTool`. Tool classes: `src/mcp/catalog` (`entry.class`).
- **State:** a new per-host store `Map<AssistantHostId, …>`, owned by the dispatcher install and independent of `agentSessionRegistry.ts`, which drops sessions on disconnect.
- **Tests:** `tests/unit/electron/main/agentDispatcher/agentDispatcher.test.ts` (limiter block :478, ordering :676), `dispatcherTestKit.ts` (`now`/scheduler :121-143), `agentCallAuditor.test.ts`, `tests/unit/electron/main/agentLedger/refusalCoalescer*`, and the integration test `tests/integration/mcp/agentDispatcherLedger.integration.test.ts`.
- **Deferred:** DW-323 (heavy tools bound by ceilings) is closed by this story. DW-324 (a per-host queue share) stays open.

## Tasks & Acceptance

**Execution:**

- [x] new `src/electron/main/agentDispatcher/agentRateLimiter.ts` (+ constants module) -- per-host sliding-minute budgets, ceilings, injectable clock and store -- the limiter.
- [x] `dispatcherSeams.ts`, `agentDispatcher.ts`, `installAgentDispatcher.ts` -- post-call record hook; `refuse()` sets the reason; the limiter fails closed; real limiter injected.
- [x] `refusalCoalescer.ts`, `agentCallAuditor.ts` -- 60 s window for `RATE_LIMITED` / `session_ceiling`.
- [x] Tests -- every I/O matrix row; the heavy tools; another host unaffected; the integration test through the ledger; DW-323 closed in `deferred-work.md`.

**Acceptance Criteria:**

- Given a host flooding reads, when it exceeds 60 in a minute, then it is refused with a retry hint and the audit shows one `RATE_LIMITED` row for that minute, while another host's calls run.
- Given a host that pulled 500 distinct entities, when it reconnects, then its next call is still refused with reason `session_ceiling`.

## Verification

**Commands:**

- `CI=true npx vitest run tests/unit/electron/main tests/unit/shared/agentSurface tests/unit/architecture` -- expected: green
- `CI=true npx vitest run --project node-db tests/integration/mcp/agentDispatcherLedger.integration.test.ts` -- expected: green
- `npm run typecheck && npm run lint && npm run check:circular` -- expected: clean

## Implementation Notes

- Constants: `src/electron/main/agentDispatcher/agentRateLimits.ts` (limits, ceilings, 24 h ceiling window, traversal tool set, 60 s limiter audit window). "2 MB" is taken as 2 × 1024 × 1024 bytes.
- Budget units are taken at admission, inside `check` (before the gate), not in the post-call hook: this keeps concurrent calls from overrunning the budget. A consequence is that a call the gate then refuses (e.g. `HOST_NOT_ENABLED`, `MCP_DISABLED`) still uses one unit of its host's budget. A call the limiter refuses takes no unit. Ceilings are counted only by the post-call `record(ctx, entry, { args, result })` hook, for every call whose tool ran, over the filtered result.
- A re-seen entity id keeps the time it was first counted; it leaves the ceiling window 24 h after that and is counted again if returned later.
- The seam's `check` now takes the validated arguments (for `include_relations: true`) and returns `{ result, reason }` so the dispatcher can audit `session_ceiling`. A `session_ceiling` refusal carries the `RATE_LIMITED` code with a retry hint (`session_ceiling` is not an agent error code).
- A limiter throw fails closed in the dispatcher (`checkLimiter`) as `RATE_LIMITED` with `retry_after_ms` of one budget window; a throwing `record` is logged only (the result has been produced), and the next `check` then fails closed.
- `createAgentDispatcher` keeps an allow-all default limiter for pipeline/perf tests (like the pass-through filter); production injects the real one in `installAgentDispatcher`.
- The coalescer window is per reason (`refusalCoalesceWindowMs`); `windowMs` still accepts a fixed number.
- Write budget is unit-tested at limiter level only: write/propose-only tools are not served to ledger hosts until 77.6 (`LEDGER_SERVED_CLASSES`).

## Spec Change Log

## Review Triage Log

Layers: blind hunter (BH), edge-case hunter (EC), verification gap (VG). Review iteration 0.

| #   | Layer      | Finding                                                                                                                          | Verdict             | Evidence                                                                                                                                                                                   | Route                             |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| 1   | BH         | Calls refused by the gate or scope still spend budget; a not-enabled or MCP-off host gets RATE_LIMITED with a useless retry hint | medium              | unit taken at admission before the gate; installAgentDispatcher test pins "60 × MCP_DISABLED then RATE_LIMITED"                                                                            | patch (release on later refusal)  |
| 2   | BH, EC     | Concurrent calls can each cross a ceiling                                                                                        | medium (unverified) | ceilings counted post-call; per-session lanes are serial, so overshoot is one crossing call per open session (≤ 32 queue slots); fix needs per-host in-flight reservation, a design choice | defer DW-353                      |
| 3   | BH, EC     | Wall-clock `Date.now` stepping back leaves future timestamps that never prune                                                    | low                 | `pruneTimes` assumes monotonic time; fix is a direct default change                                                                                                                        | patch (monotonic default)         |
| 4   | BH, EC, VG | `include_relations: true` branch unreachable today                                                                               | false               | spec Always mandates it; no current tool declares it; tested at limiter level for when one does                                                                                            | reject                            |
| 5   | BH, EC     | Failed calls count toward ceilings                                                                                               | low                 | conservative: errors still cost the host; needs 50 failing traversals in 24 h to matter                                                                                                    | reject                            |
| 6   | BH         | Ledger coalescer imports the dispatcher's limiter window and makes it the global default; map hard-codes reasons                 | low                 | hello coalescer inherits dispatcher reasons; `AGENT_LIMITER_REASONS` unused at runtime, so the lists can drift                                                                             | patch (auditor passes `windowMs`) |
| 7   | BH         | `refusalOutcome` repeats the auditor's code→reason fallback                                                                      | low                 | redundant but consistent; no named harm                                                                                                                                                    | reject                            |
| 8   | BH         | `SeamRefusal.threw` doc contradicts `checkLimiter`                                                                               | low                 | doc says set when the seam failed; limiter returns false on purpose                                                                                                                        | patch                             |
| 9   | BH         | Tracker in-progress vs spec in-review; DW-323 closed before merge                                                                | false               | tracker and spec flip together in step 5; closing DW entries in the story PR is the 71.4/71.6 convention                                                                                   | reject                            |
| 10  | BH         | No test for "concurrent calls cannot overrun the budget"                                                                         | low                 | all budget tests await calls one by one                                                                                                                                                    | patch                             |
| 11  | BH         | Limit overrides of 0 or negative give NaN retry hints                                                                            | false               | overrides exist only in tests; production uses the constants                                                                                                                               | reject                            |
| 12  | VG         | Traversal tool set pinned by a self-referential loop                                                                             | medium              | mutation (drop `find-path`, misspell `common-connections`) passed all 355 tests                                                                                                            | patch                             |
| 13  | VG         | No test lets bytes or traversal counts age out of the 24 h window                                                                | medium              | mutation (remove the bytes decrement and traversal prune) passed all tests                                                                                                                 | patch                             |
| 14  | VG         | A `record` failure outside the store loses that call's counts                                                                    | low                 | needs `extractReturnedEntityIds` or byte measuring to throw; logged                                                                                                                        | reject                            |
| 15  | EC         | Window boundary can show two rows inside one 60 s span                                                                           | low                 | per-window semantics: one row plus one summary per window                                                                                                                                  | reject                            |

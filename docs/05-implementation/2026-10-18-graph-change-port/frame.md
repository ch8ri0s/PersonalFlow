# Frame — Graph-change port with after-commit delivery (Story 80.1)

> One slice. One Frame doc. Max one page.
> Framed non-interactively from Story 80.1 [spec][\_bmad-output/planning-artifacts/epics/epic-80-every-change-shows-up-live.md#Story 80.1] under AD-28 and AD-16 [spec][\_bmad-output/planning-artifacts/architecture.md#AD-28]. Gaps are surfaced, not asked.

**Tribe:** PersonalFLOW _(personal CRM, local-first desktop — universal six no-gos, no sector pack)_

**Why this slice now (item 6, Epic 77 entry).** Story 77.6 depends on Epic 80, 70-2, 71-3 and 72-5. On `origin/dev` at `3a282fd0a` every one of those stories is `backlog` with no implementation commits [spec][\_bmad-output/implementation-artifacts/sprint-status.yaml#L675-L769]. The program build order puts `70.7 ∥ 80.1 ∥ 69.3` first [spec][program-assistant-front-end.md#Build Order]. 70.7 is Olivier's (ADR-013 acceptance). 80.1 has no dependency and needs no decision, so it is the earliest unblocked story in 77.6's chain.

---

## Gaps (surfaced at framing)

> Gap G1: AC-1 says "no file under `src/services/**` imports `electron`". Two files already do on dev: `src/services/NetworkStatusService.ts` (`net`) and `src/services/update/SimpleVersionCheckService.ts` (`app`). Moving them is outside this slice. The lint rule ships with those two files as named, listed exceptions with an exit condition. Clearing them is a follow-up.

> Gap G2: the renderer `Change` type carries one `entityId`. AC-4 asks for "one broadcast carrying the merged ids". This slice adds an optional `entityIds: string[]` beside `entityId` (first id kept for compatibility). No renderer consumer reads `entityIds` yet; 80.4 is the first.

> Gap G3: the spine says "the 14 current direct `broadcastKgChange` call sites"; the epic says 32 calls in 17 files. The ratchet baseline is measured by the script on this branch, not taken from either note.

## 1. Outcome

A PersonalFLOW user's open views receive a `kg:change` only for writes that committed, once per `(entity_type, operation)` per tick, because services emit through an injected `GraphChangePort` that buffers inside a `TransactionManager` scope and the Electron adapter coalesces the broadcast.

## 2. Appetite

2 engineer-days. Re-Frame trigger: the AsyncLocalStorage scope cannot be made to hold across `await`s in `TransactionManager.withTransaction` by end of day 1.

### 2a. Loop budget

```yaml
loop_budget:
  engineer_days: 2
  max_tokens: 1_500_000
  max_iterations: 40
  wall_clock: "1 Bolt / 8h"
  reframe_trigger: "day 2 AM"
  on_breach: escalate
```

## 3. No-gos

- **Accessibility** — N/A: no UI in this slice. Enforced by: `git diff --stat origin/dev -- src/renderer/src/components` empty.
- **Privacy** — the port carries ids and types only, no field values. Enforced by: the `GraphChange` type has exactly `entity_type`, `operation`, `entity_ids` (typecheck + unit test on the payload shape).
- **Audit trail** — N/A: no state mutation is added. Enforced by: no migration in the diff (`git diff --stat origin/dev -- src/database/migrations` empty).
- **Domain conformance** — `entityType` reaches the renderer lowercase. Enforced by: adapter unit test.
- **Performance** — 500 same-key emissions in one tick produce one broadcast. Enforced by: adapter unit test with a counted broadcast spy.
- **Backward compatibility** — existing `kg:change` listeners keep working: payload keeps `entityType`, `operation`, `entityId`. Existing direct call sites are untouched (80.2/80.3 migrate them). Enforced by: existing `kgChangeBroadcast.test.ts` passes unchanged; `npm run typecheck`.
- **Ratchet fails closed (slice-specific)** — missing, empty or unparsable baseline fails. Enforced by: ratchet script unit tests.

## 4. Out of scope

- Migrating any existing `broadcastKgChange` or plugin `sendToRenderer('kg:change')` call site to the port — Stories 80.2 and 80.3.
- Making any service method emit — 80.2/80.3.
- Inbox subscription and removal of the 30 s poll — 80.4.
- Moving `NetworkStatusService` / `SimpleVersionCheckService` out of `src/services/**` (G1).
- The `kg:attribute:value:set` entry point from item 2 — not wired here.

## 5. Open questions (for the contract)

- OQ-1: tick boundary for coalescing — `setImmediate` (macrotask) vs `queueMicrotask`. Proposal: `setImmediate`, so emissions separated by awaits on resolved promises still merge.
- OQ-2: nested scope semantics on inner rollback (SQLite SAVEPOINT): drop the inner buffer, keep the outer one. Proposal: yes — matches `NestedTransactionStack`.
- OQ-3: where the port lives in the composition — `InfrastructureServices.graphChangePort`, set from `CoreBootstrapOptions.graphChangePort`, no-op by default.

---

## Squad

- **Slice owner:** Olivier (`oschaer@gmail.com`)
- **Contract pair (beat 2):** workflow subagent + `softcom-check` audit
- **Reviewer:** Olivier (PR review; a human merges)
- **Date framed:** 2026-10-18

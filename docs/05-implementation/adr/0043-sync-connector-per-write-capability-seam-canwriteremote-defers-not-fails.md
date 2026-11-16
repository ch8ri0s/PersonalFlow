# ADR-0043: Sync connectors gate remote writes per call through `canWriteRemote()`; a declined write is deferred, not failed

**Status:** Accepted
**Date:** 2026-10-16
**PR:** #966

## Context

The Apple Contacts engine pass is bidirectional, and it runs whenever the user has granted `mac_contacts` **read** consent (`src/plugins/apple-contacts/index.ts#runEngineOnce`). Its upload half reached the user's real Apple Contacts through `AppleSyncConnector.upload` / `deleteRemote`. `composeAppleSyncEngine` handed the raw `MacContactsBridge` to the connector as its write port, and `decideLocalOnly` always seeds the remote side. Nothing on that path read `macContacts.writeBackEnabled`. A user who had never turned write-back on could therefore get PersonalFLOW-only contacts and local deletions pushed into Apple Contacts. This violated FR32 (DW-160).

Several constraints applied:

- **Reads must keep flowing (FR33).** Gating the whole pass on `writeBackEnabled` would also stop importing Apple changes.
- **Gates re-read on every call.** This is the Epic 62 rule: a toggle or a revocation must land on the very next write, so nothing can be captured when the engine is composed.
- **The engine had been treated as frozen** since the connector contract settled (ADR-0023, ADR-0025, and ADR-0041's "nothing under `src/services/kg/sync/**` may change"). Any change had to be additive and provider-neutral, with no Apple vocabulary inside `SyncEngine.ts`, and every existing engine and contract test had to keep passing unchanged.
- **The engine's existing outcomes all fit badly.** A thrown error counts as a per-item failure, holds the cursor, and quarantines the item after repeated runs. A successful return records a base row, which marks the ident as synced.

## Decision

Add a fourth outcome to the engine's remote-write path: **deferred**.

- **Optional per-write seam on the connector contract.** `SyncConnector.canWriteRemote?(): Promise<boolean>` lives in `src/services/kg/sync/SyncConnector.types.ts`. The engine awaits it immediately before **every** `upload()` and `deleteRemote()` it decides on. These are the `COPY_LOCAL_TO_REMOTE` and `DELETE_REMOTE` branches, now in `SyncEngine.copyLocalToRemote` / `deleteFromRemote` via `deferRemoteWrite`. The contract tells implementers to re-read their inputs on each call and never cache them.
- **`false` defers that one write.**
  - The connector is not called.
  - No `sync_status` base row is upserted or tombstoned.
  - The item is not counted as failed and its failure counter does not grow, so repeated deferral can never quarantine it.
  - The cursor still advances.
  - The ident stays un-synced and the decision table re-decides it on the next run.
  - Like any non-throwing outcome, a deferral runs `onItemSuccess` and breaks an existing consecutive-failure streak.
- **A rejecting check is a per-item failure,** handled like any other throw.
- **Absent check means the connector writes unconditionally.** Every connector that predates this ADR behaves exactly as before.
- **The run summary counts deferrals.** `SyncRunSummary.deferred: number` is required, and the engine is its only producer.
- **Apple implements the seam on the write port, not the pass.** `src/plugins/apple-contacts/sync/AppleRemoteWriteGate.ts` provides two pieces:
  - `isAppleRemoteWriteAllowed` reads `macContacts.writeBackEnabled` first and requires a strict `=== true`. Only then does it consult the `mac_contacts` consent gate, which must answer exactly `'allow'`. It fails closed on an unwired port, a `{ success: false }` read, a throw, or any non-`allow` decision, and it never throws.
  - `gateAppleWritePort` wraps the raw port and exposes the same live check as `isWriteAllowed()`. `AppleSyncConnector.canWriteRemote()` delegates to it.

  As defence in depth for direct `connector.upload()` callers such as the write-back queue, the wrapped `create` / `update` / `delete` also refuse on their own. They throw `AppleRemoteWriteRefusedError` without touching the raw port.
- **The decision table stays pure.** `syncDecisionTable.ts` is unchanged, and the capability check is not one of its inputs.

## Consequences

- **The engine is no longer strictly frozen.** It is extensible through optional, provider-neutral seams on `SyncConnector`, and `isFullResync` (ADR-0025) set the precedent. Future engine changes should follow the same shape: an optional method, absent means existing behavior, and existing contract tests pass unchanged.
- **Read-only consent and write consent are now separable for any two-way connector.** The Outlook contact sync (ADR-0041) and future connectors can gate their own write consent by implementing `canWriteRemote()`, without touching `SyncEngine.ts` or the plugin capability.
- **Deferred work builds up silently and flushes on enable.** A local change or local delete deferred while write-back was off is written, without preview, on the first run after write-back is re-enabled. No UI surface shows the backlog today. Only an info log line per pass appears when `deferred > 0`.
- **Known residual edge cases:**
  - **Flip window.** A toggle or a revocation can land between the engine's `canWriteRemote()` and the gated port's own re-check. That item then fails for one run instead of being deferred. No write happens, and the next run defers it, which also resets the streak.
  - **Deferred resurrection.** An Apple-side delete combined with a PersonalFLOW edit loses the remote-delete event once the cursor advances. The later allowed upload ends in the pre-existing `update`-on-missing-card failure. This is not a regression versus the ungated path.
- **Tests that prove "zero Apple writes" must open the gate.** Integration suites that assert Apple writes, or a conflict-hold "zero writes", must seed `macContacts.writeBackEnabled: true` and consent `'allow'`. Otherwise the new gate makes their proof vacuous: the suite passes because of the gate rather than the mechanism under test.
- **`canWriteRemote()` takes no arguments today.** A connector that needs per-ident or per-operation decisions can add an optional parameter later, and existing implementers stay assignable.

## Alternatives considered

- **Gate the whole engine pass on `writeBackEnabled`.** Rejected. It also stops the read half, which breaks FR33.
- **Have the gated port return `null` or a synthetic remote id to signal "skip".** Rejected. `null` throws inside the engine, so it is counted as a failure and the item is eventually quarantined. A fake id records a base row, which marks the ident as synced and permanently loses the write.
- **Make write capability an input to the pure decision table.** Rejected. The check has to be live per call, and making it an input would turn a pure, exhaustively tested table into one that depends on I/O state.
- **A new provider-neutral "deferral" error type that the engine catches.** Rejected for now. A pre-write predicate already meets every required property (stay local, not synced, no failure, no cursor hold) with no new catch branch. Such an error would only be needed to also turn the flip-window failure into a deferral.

# ADR-0045: An empty full resync is held unless the connector proves the remote is empty (`confirmsGenuineEmpty`)

**Status:** Accepted
**Date:** 2026-10-16
**PR:** #969

## Context

ADR-0025 made `SyncConnector.isFullResync()` an authoritative signal. On a full resync, any previously-synced ident that the stream does not reassert is swept, and the StorageEmpty rail (NFR-AR4) stops guarding the remote side. ADR-0025 recorded the residual risk as a deferred consequence (DW-46). If a full resync transiently lists **zero** remote items (an empty page, a throttled or half-provisioned mailbox, provider eventual consistency), every previously-synced ident gets tombstoned, and the rail meant to stop exactly that is switched off.

The Apple (53.5) and Outlook (Epic 54) connectors now run against real accounts, so the risk is no longer theoretical. From the event stream alone, the engine cannot tell a genuinely emptied account from a glitch: both look like "full mode, zero events". The engine must also stay provider-neutral (ADR-0025, ADR-E2), so it cannot fix this with a Graph- or Apple-specific branch.

## Decision

- Under a full resync, `SyncEngine.checkStorageEmpty` (now `async`) separates a **partial** remote listing from an **empty** one.
  - A partial listing sweeps the idents it omits, unchanged from ADR-0025.
  - An empty listing, while the base snapshot still holds remote-present rows, aborts the run with a new `SyncAbortReason`, `'full-resync-empty'` (always `side: 'remote'`). The semantics match `storage-empty`: nothing is written and the cursor is withheld (`newToken` is undefined), so the next run walks the remote again.
- The connector contract gains an optional capability, `SyncConnector.confirmsGenuineEmpty?(): boolean | Promise<boolean>`. The engine consults it lazily, and only in that one shape. Only a strict `true` allows the sweep. An absent method, `false`, or a promise that resolves `false` all abort. A rejected promise rejects the run before any write.
- No connector implements it. Apple and Outlook can only *observe* emptiness again, not *prove* it, and the doc comment forbids implementing it on a second observation.
- `StorageEmptyAbort.reason` widens from the literal `'storage-empty'` to the `SyncAbortReason` union, and the interface keeps its name. The Outlook runner and the Apple plugin log `reason` and `side`. The renderer-facing `OutlookSyncCompleted.aborted` stays a boolean, and the existing user-facing message ("Outlook unexpectedly returned no contacts, so nothing was changed") is reused, with no new i18n key.
- The local side is never resync-authoritative, so its StorageEmpty check is unchanged.

## Consequences

- This closes the data-loss gap that ADR-0025 deferred. A transient empty listing now produces a held run, and the next run converges with zero loss.
- The default fails closed. A new connector gets the safe behavior without doing anything, and opting into the sweep is a deliberate act that needs contract tests. This follows the "capability seam, safe default" shape of `canWriteRemote` (ADR-0043).
- The accepted cost: if a user really does empty their remote account, local records are **not** removed. Every run is held until some connector can prove the emptiness or the user acts. A false hold is preferred over a false mass-delete.
- Contract fixtures now pin hold-then-converge. The fake Graph-delta and Apple change-history connectors each gain a one-shot transiently empty full listing, and the real Apple and Outlook contract suites assert that neither opts in. A test whose fixture relied on the unsafe sweep (an Apple local-origin restart on a fresh, empty bridge) was rewritten to restart on the same bridge with the persisted cursor.
- `checkStorageEmpty` is async now, so any rail added later inherits an awaited code path.

## Alternatives considered

- **Keep trusting `isFullResync()` unconditionally** (the ADR-0025 status quo): rejected, because one transient empty response tombstones the whole source.
- **A size heuristic** ("the base was large and the resync came back empty, so require confirmation"), floated in ADR-0025: not adopted. The chosen rule holds *any* zero listing against a non-empty base. It needs no tuning threshold and also protects small accounts.
- **Confirming by re-listing** (the remote looks empty twice): rejected in the contract doc. A second observation can share the glitch's cause, so it is not proof.

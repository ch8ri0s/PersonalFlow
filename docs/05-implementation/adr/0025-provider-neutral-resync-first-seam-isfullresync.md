# ADR-0025: Provider-neutral resync-first seam (`isFullResync`) — initial sync and recovery are one code path

**Status:** Accepted
**Date:** 2026-07-13
**PR:** #628

## Context

The provider-agnostic sync engine (ADR-0023) carries a StorageEmpty abort rail (NFR-AR4): if a source that previously held remote items suddenly reports zero, the engine aborts rather than mass-deleting the local graph, protecting against a transient empty read. But legitimate recovery flows also present as "the remote side just went empty relative to the base snapshot": Microsoft Graph answers a stale `deltaLink` with `410 Gone`/`syncStateNotFound` and forces a full re-enumeration from an empty token; Apple `CNChangeHistory` raises `changeHistoryExpired`/`changeHistoryInvalidAnchor`, or emits a `DropEverythingEvent`, then re-enumerates. On such a run the engine *should* treat a previously-synced ident that no event mentions as authoritatively gone (guarded mark-and-sweep) — the opposite of the rail's default "assume unchanged, do not delete."

The engine must distinguish these two look-alike situations without learning any provider's vocabulary, and Epic 54 / Story 53.5 must add real connectors without editing `SyncEngine.ts` (the ADR-E2 promise). Story 53.3's fake Graph-delta and Apple-change-history contract fixtures exercise the full matrix and forced this seam to be pinned down.

## Decision

Add a single provider-neutral boolean seam to the connector contract: `SyncConnector.isFullResync?(): boolean`, read by the engine **after** draining `listChanges()` (mirroring `getNewToken()`).

- When it returns `true`, the just-drained stream is treated as an **authoritative full enumeration**: the absence of an event for a previously-synced ident is a guarded "gone" signal (mark-and-sweep), and the StorageEmpty rail does **not** treat the resulting remote-count-to-zero as the glitch it otherwise guards. The local side is never resync-authoritative, so its StorageEmpty check is unaffected.
- Initial sync and recovery resync are therefore the **same code path** — an empty-token first run, a post-`410` run, and a post-`DropEverything` run all produce an identical reconciliation trace. There is no separate "reimport" routine.
- Both a *throwing* trigger (Graph `410`, Apple `expireToken` — the connector throws out of/around `listChanges()`, the caller re-runs, `isFullResync()` reports `true` on the re-run) and a *non-throwing* trigger (Apple `DropEverything` switches mode silently) report through this one boolean. No sentinel event, no capability flag, no provider branch in the engine.
- The seam is optional: connectors that don't implement it (the 53.1/53.2 fakes) are treated as always-incremental, so existing behavior is unchanged.

## Consequences

- Real connectors (Apple 53.5, Outlook Epic 54) implement resync recovery entirely by reporting `isFullResync()` — they must pass the Story 53.3 contract matrix in `tests/unit/services/kg/sync/contract/` without modifying `SyncEngine.ts`.
- Because resync collapses onto the ordinary decision table, the recovery path inherits idempotent replay, tombstone propagation, and zero-duplicate/zero-data-loss (local-only items survive and upload) for free — no second implementation to keep in sync.
- **Residual data-loss vector (deferred):** the engine trusts `isFullResync()` unconditionally. A connector that reports a full resync while transiently returning zero remote items would mass-sweep every previously-synced ident *with the StorageEmpty rail intentionally disabled*. There is no secondary guard (e.g. a `confirmsGenuineEmpty()` capability, or a "base was large but resync returned empty → require confirmation" heuristic). Out of 53.3's scope but worth a small provider-neutral hardening story before Epic 54 ships a real connector (logged in `deferred-work.md`).
- The seam is verified by a non-trivial three-trigger equivalence test that is mutation-proven (deleting the sweep branch fails it), not a degenerate all-unchanged pass.

## Alternatives considered

- **A sentinel `DropEverything`/resync event in the delta stream** — rejected: it leaks a provider-shaped signal into the engine's event vocabulary and forces every connector to synthesize it; a post-drain boolean keeps the engine event-kind-agnostic.
- **A static `ConnectorCapabilities.resyncFromEmptyToken` flag** — rejected: capability is per-*run*, not per-connector; the same connector is incremental on most runs and full-resync only right after a `410`/expiry, which a static flag cannot express.
- **A separate reimport code path for recovery** — rejected: duplicates the vdirsyncer decision table and offers no guarantee the two paths converge identically; collapsing resync onto the normal table is the whole point.

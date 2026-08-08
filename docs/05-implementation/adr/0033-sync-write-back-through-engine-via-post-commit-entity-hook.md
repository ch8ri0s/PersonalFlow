# ADR-0033: Sync write-back flows through the engine via a post-commit plugin entity-change hook

**Status:** Accepted
**Date:** 2026-07-19
**PR:** #680

## Context

Epic 53 promised bidirectional Apple Contacts sync, but a 2026-07-18 audit found the KG→Apple direction was wired-dead: the sync engine's decision table (copy/delete/conflict, vdirsyncer-style) only ever saw changes originating on the Apple side, and the `EntityEventEmitter` contract declared a `deleted` event that no code path emitted. Two design pressures shaped the fix: (1) plugins may not import services or repositories directly (`IPluginContext` is the only host surface, enforced by ESLint), so any KG-change signal had to enter through the plugin contract; (2) a bespoke "push to Apple" path outside the engine would duplicate conflict detection and break echo suppression, and Epic 54 (Outlook/Graph) is meant to inherit the engine core without reopening it (ADR-E2).

## Decision

KG→source write-back is routed **through the existing sync engine, not around it**:

- `PluginContext` gains `onEntityChange(listener) => unsubscribe` (`src/plugins/core/types.ts`), delivering normalized post-commit entity mutations (`created`/`updated`/`deleted`, with pre- and post-mutation snapshots). `PluginContextFactory` wires it from the main-process `EntityEventEmitter` behind a per-listener fan-out registry, since the underlying `EntityService.onEntityEvent` has no per-listener removal; the returned closure unsubscribes exactly one listener, so plugin unload/rollback cannot leak.
- Events fire **post-commit only** (Story 45.1 semantics), so a plugin never dirties its connector's local side for a KG write that rolled back. `EntityServiceFacade.deleteEntity` now snapshots the entity before delegating and emits the previously-declared-but-never-fired `deleted` event after success.
- The Apple plugin's `AppleWriteBackTap` consumes the hook by **projecting mapped KG fields onto the `'apple'` source record** — it does not talk to the transport. The engine's decision table then computes copy/delete/conflict exactly as it does for inbound changes, and uploads carry `transactionAuthor` for echo suppression. Deletes become tombstones; unlinked contacts and unmapped-field edits are no-ops.
- As a companion engine change (the one sanctioned by ADR-E2 before freezing the core), `sync_status` gains `failure_count`/`quarantined_at`: five consecutive failed runs quarantine a poison item, exclude it, and **advance the cursor** so one bad ident cannot pin the connector forever. The quarantine predicate is `quarantined_at IS NOT NULL` — no wall-clock comparisons — and the behavior is locked into both provider contract fixtures so Graph inherits it.

## Consequences

- Any future connector (Outlook first) gets bidirectional write-back by writing a tap that projects onto its own source record; conflict policy, echo suppression, and quarantine come free from the engine. No connector should ever grow a bespoke push path.
- `onEntityChange` is now part of the plugin contract surface: hosts must wire it in `PluginContextFactory`, and plugins must invoke the unsubscribe on unload.
- KG schema gaps become visible sync limitations rather than faked diffs — postal addresses ship Swift transport only, with the KG-side diff deliberately absent until an address schema story lands.
- Quarantined items require an explicit user retry (`macContacts:retryQuarantined`); cursor advancement means they are not retried implicitly by later runs.

## Alternatives considered

- **Bespoke push path from IPC handlers to the Apple transport** — rejected: duplicates the decision table, bypasses conflict policy, and reopens the engine for every new provider (the pre-story dead write-back code took this shape).
- **Plugins subscribing to `EntityService.onEntityEvent` directly** — rejected: violates the `IPluginContext`-only boundary and leaks listeners across plugin reloads because the emitter has no per-listener removal.
- **Time-based quarantine expiry** — rejected in favor of `quarantined_at IS NOT NULL` + explicit retry: wall-clock decisions are untestable deterministically and silently re-poison runs.

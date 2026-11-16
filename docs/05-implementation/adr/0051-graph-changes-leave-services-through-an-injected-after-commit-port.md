# ADR-0051: Graph changes leave services through an injected, after-commit port

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #984

## Context

Renderer views learn about writes through `kg:change` broadcasts. Before this change, 37 call sites in 18 files called `broadcastKgChange(` or `sendToRenderer('kg:change')` directly, some from inside services. That had three problems:

- Services needed Electron to reach the renderer, which ties them to one composition (MCP headless, CLI and scripts have no renderer).
- A broadcast fired from inside `TransactionManager.withTransaction` reached the renderer before COMMIT. If the transaction then rolled back or was retried, views refetched state that never existed.
- Bulk writes produced one broadcast per row. Each one triggered a renderer refetch.

The architecture spine's AD-28 (amending AD-16) asked for a single outward channel. Story 80.1 implements it before any call site migrates (80.2/80.3).

## Decision

- Services emit `{ entity_type, operation, entity_ids }` (ids and types only, never field values) through a `GraphChangePort` (`src/services/kg/graphChange/`). The port is injected through `InfrastructureServices.graphChangePort`. Services never import Electron. ESLint `no-restricted-imports` on `src/services/**` enforces this, with two pre-existing files as named exceptions.
- `TransactionManager` opens one `AsyncLocalStorage` scope per transaction attempt, in both the async and the sync paths. `withAfterCommitDelivery` buffers emissions in the current scope. A nested scope that commits hands its buffer to its parent. The outermost commit delivers the buffer. A rollback, including a failed COMMIT caught in the same `catch`, discards it. Outside any scope, an emission is delivered synchronously.
- The Electron adapter (`src/electron/graphChange/ElectronGraphChangePort.ts`) lowercases `entityType` and coalesces emissions per event-loop turn (`setImmediate`). It sends one broadcast per `(entity_type, operation)` with the ids merged. The `kg:change` payload gains an optional `entityIds`, and `entityId` stays the first id.
- Electron injects `createAppGraphChangePort()`. Every other composition gets `NOOP_GRAPH_CHANGE_PORT`. Tests use a recording port.
- A fail-closed ratchet (`scripts/check-graph-change-ratchet.cjs`, baseline 37) stops new direct emitters and forces the baseline down as call sites migrate.

## Consequences

- Views see only committed changes, at most once per type/operation per tick. Retried attempts do not leak emissions from the attempt that rolled back.
- Services can be tested and composed without Electron. Each service write method's test should assert its emission through the recording port.
- The scope follows async chains, not the SQLite connection. Two transactions started from unrelated async chains are separate scopes even when SQLite nests the second as a SAVEPOINT of the first, so each delivers on its own release. After-commit delivery therefore guarantees nothing across interleaved transactions. Those transactions must still be serialised.
- Follow-up work: migrate the 37 direct emitters (80.2/80.3, lowering the baseline each time), make the renderer read `entityIds` (80.4), and move `NetworkStatusService` and `SimpleVersionCheckService` out of `src/services/` to clear the lint exceptions.

## Alternatives considered

- **Keep direct `broadcastKgChange` calls and add a "flush after commit" at each call site.** Rejected. It is scattered and depends on each call site doing it. It also leaves Electron imports in services.
- **Tie buffering to the SQLite transaction depth counter rather than async context.** Not adopted. The counter is shared by unrelated async chains, so it cannot attribute an emission to the transaction that produced it.
- **Coalesce on a timer (debounce) instead of the tick boundary.** Rejected in favour of `setImmediate` (frame OQ-1). It keeps same-turn latency and still merges bulk writes.

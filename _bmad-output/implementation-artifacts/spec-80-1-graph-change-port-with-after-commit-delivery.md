---
title: 'Story 80.1 — Graph-change port with after-commit delivery'
type: 'feature'
created: '2026-10-18'
status: 'done'
final_revision: 'adf97097f0d05593c088179822ba9181f37aa67f'
route: 'softcom-native'
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-80-every-change-shows-up-live.md'
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/docs/05-implementation/2026-10-18-graph-change-port/frame.md'
  - '{project-root}/docs/05-implementation/2026-10-18-graph-change-port/facts.yaml'
---

## Intent

Story 80.1 as written in `epic-80-every-change-shows-up-live.md`, under AD-28 and AD-16. This file is the tracker artifact. The slice docs are the Softcom frame, contract-check report and fact ledger in `docs/05-implementation/2026-10-18-graph-change-port/` (AC-001..AC-014).

## What shipped

- `src/services/kg/graphChange/`: `GraphChangePort`, `NOOP_GRAPH_CHANGE_PORT`, `createRecordingGraphChangePort`, `withAfterCommitDelivery`, and an `AsyncLocalStorage` transaction scope.
- `TransactionManager.withTransaction` / `withTransactionSync` open one scope per attempt. The buffer is delivered after the outermost COMMIT and dropped on ROLLBACK.
- `src/electron/graphChange/ElectronGraphChangePort.ts`: calls `broadcastKgChange`, lowercases `entityType`, and coalesces per tick per `(entity_type, operation)` with merged `entityIds`.
- Composition: `CoreBootstrapOptions.graphChangePort` and `InfrastructureServices.graphChangePort`. The default is the no-op port. `serviceManager` injects the Electron port.
- Gates: `scripts/check-graph-change-ratchet.cjs` with a baseline of 37 direct emitters, and an ESLint ban on `electron` imports under `src/services/**` (two files predate it and are listed exceptions).

## Not in this story

- Migrating call sites (80.2, 80.3).
- The Inbox subscription (80.4).

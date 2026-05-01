---
epicNumber: 42
title: 'Offline Rebuild & Forensics Tool'
status: 'draft'
dependencies: []
sourceFile: 'epics-observation-sourced.md'
---

## Epic 42: Offline Rebuild & Forensics Tool

Given an entity ID, an offline admin command walks that entity's observation history through the strategy registry and produces a rebuilt entity that can be diffed against the live cache. Used for forensics ("did this contact actually get edited last Tuesday?"), dedup re-runs, and recovery from cache corruption.

**FRs covered:** FR-OS7, FR-OS8

### Story 42.1: Build EntityRebuildService with Divergence Report

As a PersonalFLOW maintainer debugging a suspicious contact,
I want a pure function that takes an entity ID and returns a rebuilt entity plus a divergence report against the live cache,
So that I can answer "did this contact actually get edited last Tuesday?" and "does the entity cache match what the audit log says?" without running a full dedup re-pass.

**Acceptance Criteria:**

**Given** a new module at `src/services/kg/workflows/rebuild/EntityRebuildService.ts`
**When** the story ships
**Then** it exports a class `EntityRebuildService` with a method `rebuild(entityId: string): Promise<RebuildResult>` and no constructor dependencies beyond repositories and the `FieldStrategyRegistry` from Epic 41

**Given** the type `RebuildResult = { entityId: string, rebuiltEntity: Partial<Entity>, liveEntity: Partial<Entity>, divergences: Array<{ field: string, live: unknown, rebuilt: unknown, reason: string }>, observationCount: number, walkedFrom: number, walkedTo: number }`
**When** `rebuild` returns
**Then** the result conforms exactly to this shape

**Given** an entity with N observations in `observations` for the given entity_id
**When** `rebuild(entityId)` is called
**Then** it fetches all observations ordered by `observed_at ASC`, groups them by field, and feeds each field's observation sequence into `FieldStrategyRegistry.resolve(field).merge(candidates)` to produce the rebuilt value

**Given** an entity with no observations (pre-audit entity per Story 39.3)
**When** `rebuild(entityId)` is called
**Then** `rebuiltEntity` is empty, `observationCount` is 0, and `divergences` contains one row per live field with `reason: 'no_observations_for_field — entity predates audit log'`

**Given** a rebuilt field value differs from the live cache value
**When** the divergence is recorded
**Then** `reason` is one of `value_mismatch`, `live_missing`, `rebuilt_missing`, `no_observations_for_field`, or `strategy_needs_manual`

**Given** `rebuild` runs against an entity with 10,000 observations
**When** the call completes
**Then** it does so in < 500ms on the dev DB (smoke check — forensics tooling, not hot path)

**Given** Story 42.1 ships before Story 42.2
**When** a maintainer wants to test the function
**Then** they can invoke it directly from a unit test without needing IPC or the running Electron app

**Given** unit tests for `EntityRebuildService.rebuild`
**When** the test suite runs
**Then** there are tests for each of: entity with observations matching live cache (zero divergences), entity with observations diverging from live cache (divergences reported per field), entity with no observations (pre-audit case), entity not found (error case), entity with multi-value field observations correctly reconstructing the set, and entity with a `needs_manual` field correctly reporting `strategy_needs_manual`

**Requirements covered:** FR7, FR8, NFR5
**Depends on:** Story 41.1 (FieldStrategyRegistry must exist)

### Story 42.2: Expose Rebuild & Diff via Admin IPC Handler

As a PersonalFLOW maintainer running the app in dev mode,
I want to invoke `EntityRebuildService.rebuild` from DevTools console via an IPC call,
So that I can diagnose a suspicious contact without writing a one-off script or restarting the app.

**Acceptance Criteria:**

**Given** a new IPC handler file under `src/electron/handlers/migrated/` following the factory pattern
**When** the handler is registered
**Then** it exposes channel `kg:system:rebuildEntity` accepting `{ entityId: string }` and returning the full `RebuildResult` shape from Story 42.1

**Given** the handler exists
**When** a maintainer calls it from DevTools console as `await window.kg.system.rebuildEntity({ entityId: 'some-id' })`
**Then** it returns a valid `RebuildResult` object

**Given** the handler is called with an invalid or non-existent entity_id
**When** the service throws
**Then** the handler returns a well-formed error via the existing `ServiceResult` pattern (not an unhandled exception in the main process)

**Given** the handler is NOT invoked during normal entity reads, listings, searches, merges, or syncs
**When** the full unit + integration test suite runs
**Then** no non-admin code path imports or calls `EntityRebuildService` (verifiable via a dependency-graph test or grep check in CI)

**Given** the handler exists but the app has no UI surface for it
**When** a non-developer user interacts with the app
**Then** they cannot reach the rebuild command from any menu, button, or keyboard shortcut — it is DevTools-console-only in this story

**Given** integration tests for the handler
**When** the test suite runs
**Then** there are tests for each of: valid entity returns RebuildResult, invalid entity returns ServiceResult error, and handler registration (the channel exists and is callable)

**Requirements covered:** FR7, FR8, NFR5
**Depends on:** Story 42.1

---

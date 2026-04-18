# Story 36.1: Apple Contacts Plugin Extraction

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want Apple Contacts integration code moved to `src/plugins/apple-contacts/` and loaded via PluginRegistry,
so that Apple Contacts is the third proven connector plugin with a commercial license boundary and can be excluded on non-macOS platforms.

## Acceptance Criteria

**AC1: Plugin File Structure**

- **Given** Apple Contacts extraction is complete
- **When** I inspect `src/plugins/apple-contacts/`
- **Then** it contains:
  - `index.ts` (implements `IConnectorPlugin`)
  - `services/` — `AppleContactsSyncService.ts`, `AppleContactsWriteBack.ts`, `AppleContactsContactMethodSync.ts`, `AppleContactsFormatConversion.ts`, `AppleContactsCompanyHandler.ts`, `AppleContactsImportSync.ts`, `AppleContactsPerformance.ts`, `AppleContactsAutoSyncScheduler.ts`, `MacContactsChangeDetector.ts`, `MacContactsChangeService.ts`, `ConflictDetectionService.ts`, `WriteBackQueueService.ts`
  - `repositories/` — `AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts`
  - `types/` — `AppleContactsSyncService.types.ts`
  - `native/` — `MacContactsBridge.ts`, `AppleScriptTemplates.ts`
  - `agent/` — `AppleContactsSyncAgent.ts`
  - `connector/` — `AppleContactsConnector.ts`
  - `handlers/` — `macContactHandlers.ts`
- **And** all files have commercial license headers (`LicenseRef-PersonalFLOW-Commercial`)

**AC2: Plugin Load and IPC Registration**

- **Given** Apple Contacts plugin is loaded
- **When** the app starts on macOS with `settings.plugins.appleContacts.enabled = true`
- **Then** PluginRegistry calls Apple Contacts' `onLoad(context)`
- **And** Apple Contacts registers its IPC handlers (`macContacts:*`, 30+ channels)
- **And** bidirectional sync works end-to-end (import, change detection, write-back, auto-sync)

**AC3: Plugin Disabled State**

- **Given** Apple Contacts plugin is disabled
- **When** the app starts with `settings.plugins.appleContacts.enabled = false`
- **Then** no `macContacts:*` IPC handlers are registered
- **And** no auto-sync scheduler is started
- **And** the renderer receives an error if it tries to call `macContacts:*` channels
- **And** the rest of the app functions normally

**AC4: Platform Detection**

- **Given** the app runs on a non-macOS platform (Windows/Linux)
- **When** the plugin attempts to load
- **Then** the plugin detects the platform and skips initialization gracefully
- **And** the plugin reports `status: 'disabled'` with reason `'platform-unsupported'`

**AC5: ESLint Boundary**

- **Given** Apple Contacts plugin files exist
- **When** ESLint runs
- **Then** zero violations — all dependencies come through `IPluginContext` / `ElectronConnectorContext`
- **And** no direct imports from `src/services/**` or `src/repositories/**`
- **And** `import type` from core is allowed (type boundary only)

**AC6: Zero Test Regression**

- **Given** Apple Contacts extraction is complete
- **When** `npm test` runs
- **Then** all existing tests pass (zero regression)
- **And** Apple Contacts tests pass from their new location
- **And** `npm run typecheck` and `npm run lint` pass

## Tasks / Subtasks

- [ ] Task 1: Shared type extraction (AC: #5, #6)
  - [ ] 1.1: Audit `AppleContactsSyncService.types.ts` for types used by non-Apple code (check consumers: `DataSourceScanOrchestrator`, `ContactSuggestionPipeline`, renderer components). If any shared types exist, extract them to a shared location BEFORE moving files
  - [ ] 1.2: Apple-specific types stay with the plugin

- [ ] Task 2: Create `src/plugins/apple-contacts/index.ts` — IConnectorPlugin implementation (AC: #1, #2, #3, #4)
  - [ ] 2.1: Implement `IConnectorPlugin` with `name: 'apple-contacts'`
  - [ ] 2.2: Platform guard at top of `onLoad()`: `if (process.platform !== 'darwin') { logger.info('Apple Contacts plugin skipped: not macOS'); return; }` — sets plugin status to disabled with reason
  - [ ] 2.3: `onLoad(context)`: cast `IPluginContext` to `ElectronConnectorContext`, construct `AppleSyncStateRepository`, `ChangeQueueRepository`, `WriteBackQueueRepository` using `context.db`
  - [ ] 2.4: `onLoad(context)`: construct `MacContactsBridge`, `AppleContactsSyncService`, `MacContactsChangeDetector`, `MacContactsChangeService`, `WriteBackQueueService`, `ConflictDetectionService`, `AppleContactsAutoSyncScheduler`
  - [ ] 2.5: `onLoad(context)`: construct `AppleContactsConnector`, register on `context.connectorRegistry`
  - [ ] 2.6: `onLoad(context)`: register all `macContacts:*` IPC handlers via `context.factory.register()`
  - [ ] 2.7: `onLoad(context)`: construct and register `AppleContactsSyncAgent` (bidirectional sync orchestrator)
  - [ ] 2.8: `onUnload()`: stop auto-sync scheduler, unregister handlers, cleanup resources
  - [ ] 2.9: `healthCheck()`: verify `MacContactsBridge` is accessible and platform is macOS

- [ ] Task 3: Move service files to `src/plugins/apple-contacts/services/` (AC: #1)
  - [ ] 3.1: Move `src/services/kg/integrations/AppleContactsSyncService.ts`
  - [ ] 3.2: Move `src/services/kg/integrations/AppleContactsWriteBack.ts`
  - [ ] 3.3: Move `src/services/kg/integrations/AppleContactsContactMethodSync.ts`
  - [ ] 3.4: Move `src/services/kg/integrations/AppleContactsFormatConversion.ts`
  - [ ] 3.5: Move `src/services/kg/integrations/AppleContactsCompanyHandler.ts`
  - [ ] 3.6: Move `src/services/kg/integrations/AppleContactsImportSync.ts`
  - [ ] 3.7: Move `src/services/kg/integrations/AppleContactsPerformance.ts`
  - [ ] 3.8: Move `src/services/kg/integrations/AppleContactsAutoSyncScheduler.ts`
  - [ ] 3.9: Move `src/services/kg/integrations/MacContactsChangeDetector.ts`
  - [ ] 3.10: Move `src/services/kg/integrations/MacContactsChangeService.ts`
  - [ ] 3.11: Move `src/services/kg/integrations/ConflictDetectionService.ts`
  - [ ] 3.12: Move `src/services/kg/integrations/WriteBackQueueService.ts`

- [ ] Task 4: Move repositories to `src/plugins/apple-contacts/repositories/` (AC: #1)
  - [ ] 4.1: Move `src/repositories/AppleSyncStateRepository.ts`
  - [ ] 4.2: Move `src/repositories/ChangeQueueRepository.ts`
  - [ ] 4.3: Move `src/repositories/WriteBackQueueRepository.ts`
  - [ ] 4.4: Repositories construct using `context.db` (IDatabaseAccess) from `ElectronConnectorContext` — verify `BaseRepository` pattern works from plugin location

- [ ] Task 5: Move types, native bridge, agent, connector (AC: #1)
  - [ ] 5.1: Move `src/services/kg/integrations/AppleContactsSyncService.types.ts` → `src/plugins/apple-contacts/types/`
  - [ ] 5.2: Move `src/electron/native/MacContactsBridge.ts` → `src/plugins/apple-contacts/native/`
  - [ ] 5.3: Move `src/electron/native/AppleScriptTemplates.ts` → `src/plugins/apple-contacts/native/`
  - [ ] 5.4: Move `src/services/kg/agents/AppleContactsSyncAgent.ts` → `src/plugins/apple-contacts/agent/`
  - [ ] 5.5: Move `src/services/kg/integrations/connectors/AppleContactsConnector.ts` → `src/plugins/apple-contacts/connector/`

- [ ] Task 6: Move IPC handler (AC: #1, #2)
  - [ ] 6.1: Move `src/electron/handlers/migrated/macContactHandlers.ts` → `src/plugins/apple-contacts/handlers/`
  - [ ] 6.2: Refactor handler registration: replace direct service construction with services received from `onLoad()` context
  - [ ] 6.3: Ensure all 30+ `macContacts:*` channels are registered via `factory.register()` from the plugin

- [ ] Task 7: Update all internal imports (AC: #5)
  - [ ] 7.1: Convert all `src/services/**` and `src/repositories/**` value imports to use `ElectronConnectorContext` interface references
  - [ ] 7.2: `import type` from core is allowed (type boundary) — value imports from core are NOT
  - [ ] 7.3: Update relative imports between Apple Contacts files to use new paths
  - [ ] 7.4: Verify: logger import from `../../utils/logger` is allowed (utility, not service)

- [ ] Task 8: Update integration bootstrap (AC: #2, #3)
  - [ ] 8.1: In `src/electron/initialization/integration-services.ts` — remove ALL Apple Contacts direct construction (AppleContactsSyncService, MacContactsChangeDetector, MacContactsChangeService, AppleSyncStateRepository, AppleContactsAutoSyncScheduler, WriteBackQueueService, etc.)
  - [ ] 8.2: In `src/electron/handlers/registerHandlers.ts` — remove direct macContactHandlers import/registration
  - [ ] 8.3: Wire PluginRegistry to load Apple Contacts plugin during boot (after core services, alongside Gmail and LinkedIn)
  - [ ] 8.4: Remove `appleSyncService` and `macContactsChangeService` from `IntegrationServices` return type

- [ ] Task 9: Update license headers (AC: #1)
  - [ ] 9.1: All files in `src/plugins/apple-contacts/` get `// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial`
  - [ ] 9.2: Core files retain EUPL headers

- [ ] Task 10: Update test imports (AC: #6)
  - [ ] 10.1: Update all 30+ Apple Contacts test files to reference new file locations:
    - `tests/unit/services/integrations/AppleContacts*.test.ts` (6 files)
    - `tests/unit/services/integrations/MacContacts*.test.ts` (2 files)
    - `tests/unit/services/ConflictDetection*.test.ts` (2 files)
    - `tests/unit/services/WriteBackQueueService.test.ts`
    - `tests/unit/repositories/AppleSyncStateRepository.test.ts`
    - `tests/unit/repositories/ChangeQueueRepository.test.ts`
    - `tests/unit/repositories/WriteBackQueueRepository.test.ts`
    - `tests/unit/handlers/macContactHandlers*.test.ts` (2 files)
    - `tests/unit/electron/MacContactsBridge.test.ts`
    - `tests/unit/connectors/AppleContactsConnector.test.ts`
    - `tests/unit/hooks/useMacContactsChanges.test.ts`
    - `tests/unit/components/settings/panels/AppleContacts*.test.tsx` (4 files)
    - `tests/unit/components/settings/ConflictResolutionDialog.test.tsx`
    - `tests/integration/AppleContactsSync.integration.test.ts`
    - `tests/integration/apple-contacts-*.test.ts` (3 files)
    - `tests/benchmarks/AppleSyncStateRepository.benchmark.ts`
  - [ ] 10.2: Ensure test mocking still works through plugin boundary
  - [ ] 10.3: Add new test: Apple Contacts plugin loads via PluginRegistry with mock context

- [ ] Task 11: Verify all checks pass (AC: #6)
  - [ ] 11.1: `npm run typecheck` passes
  - [ ] 11.2: `npm run lint` passes with zero warnings (ESLint plugin boundary check)
  - [ ] 11.3: `npm test` passes — zero regressions across all test suites

## Dev Notes

### Architecture Decision: Follow Gmail/LinkedIn Extraction Pattern

This extraction follows the exact pattern proven in Epics 34 and 35:

1. **Plugin implements `IConnectorPlugin`** (from `src/plugins/core/types.ts`)
2. **Cast `IPluginContext` to `ElectronConnectorContext`** for Electron-specific services (DB access, IPC factory, secure storage, connectorRegistry)
3. **Services receive dependencies from `onLoad()`** — no direct construction from imports
4. **ESLint boundary** blocks `src/services/**` and `src/repositories/**` value imports
5. **`import type` is allowed** — type-only imports from core don't create runtime coupling

### Key Difference from Gmail/LinkedIn: Repository DB Access

Apple Contacts is the first plugin with repositories that need direct database access. The `ElectronConnectorContext` already provides `db: IDatabaseAccess` (added in Story 34.4). Pattern:

```typescript
// In AppleContactsPlugin.onLoad():
const ctx = context as ElectronConnectorContext;
const appleSyncStateRepo = new AppleSyncStateRepository(ctx.db);
const changeQueueRepo = new ChangeQueueRepository(ctx.db);
const writeBackQueueRepo = new WriteBackQueueRepository(ctx.db);
```

Repositories extend `BaseRepository` which accepts `IDatabaseAccess` in constructor — this works from any file location.

### Key Difference: Platform-Specific Plugin

Apple Contacts ONLY works on macOS. The plugin must detect platform at load time:

```typescript
async onLoad(context: IPluginContext): Promise<void> {
  if (process.platform !== 'darwin') {
    logger.info('Apple Contacts plugin: skipping on non-macOS platform');
    return; // Plugin stays in 'registered' state, never transitions to 'loaded'
  }
  // ... normal initialization
}
```

### Key Difference: Largest IPC Handler Set

`macContactHandlers.ts` registers 30+ channels across 7 handler groups:

- `registerStatusHandlers` — `macContacts:getStatus`, `macContacts:getPermissionStatus`, `macContacts:viewContacts`
- `registerPermissionHandlers` — `macContacts:requestPermission`
- `registerSyncHandlers` — `macContacts:import`, `macContacts:sync`, `macContacts:syncContactToApple`
- `registerSyncStateHandlers` — `macContacts:getSyncStates`, `macContacts:resetAllImports`, `macContacts:deleteSyncState`
- `registerAutoSyncHandler` — `macContacts:setAutoSync`
- `registerChangeDetectionHandlers` — `macContacts:detectChanges`, `macContacts:getDetectedChanges`, `macContacts:acceptChange`, `macContacts:ignoreChange`, `macContacts:acceptAllChanges`, `macContacts:getChangeStats`
- `registerWriteBackHandlers` — `macContacts:getWriteBackStatus`, `macContacts:processWriteBackQueue`, `macContacts:getConflicts`, `macContacts:resolveConflict`, `macContacts:resolveAllConflicts`, `macContacts:retryFailedWriteBacks`

All must be registered in `onLoad()` via `factory.register()` and unregistered in `onUnload()`.

### Existing Infrastructure to Reuse (DO NOT Reinvent)

| Component                    | Location                                                       | Reuse Pattern                                                         |
| ---------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------- |
| `IConnectorPlugin` interface | `src/plugins/core/types.ts`                                    | Implement in `index.ts`                                               |
| `ElectronConnectorContext`   | `src/plugins/core/ElectronConnectorContext.ts`                 | Cast `IPluginContext` to access Electron-specific services            |
| `PluginRegistry`             | `src/plugins/core/PluginRegistry.ts`                           | Register plugin for lifecycle management                              |
| `PluginContextFactory`       | `src/plugins/core/PluginContextFactory.ts`                     | Builds `ElectronConnectorContext` from `ElectronServices`             |
| `BaseRepository`             | `src/repositories/BaseRepository.ts`                           | Repositories extend this, accepts `IDatabaseAccess`                   |
| `BaseDataConnector`          | `src/services/kg/integrations/connectors/BaseDataConnector.ts` | `AppleContactsConnector` extends this                                 |
| `IPCHandlerFactory`          | `src/electron/handlers/ipcHandlerFactory.ts`                   | `factory.register()` pattern for IPC channels                         |
| Gmail plugin                 | `src/plugins/gmail/index.ts`                                   | Reference implementation for plugin pattern                           |
| LinkedIn plugin              | `feature/35-1-linkedin-plugin-extraction` branch               | Reference for `ElectronConnectorContext` cast + HTTP/IPC registration |

### Renderer Components — NOT Moved

The 4 renderer components stay in their current locations:

- `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx`
- `src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx`
- `src/renderer/src/components/settings/panels/WriteBackSettings.tsx`
- `src/renderer/src/components/settings/panels/ConflictResolutionDialog.tsx`

Renderer components communicate via IPC channels (`window.electron.ipcRenderer.invoke('macContacts:*')`) and don't import backend services directly. They stay in the renderer tree as-is (same pattern as Gmail/LinkedIn renderer components).

### Naming Conventions

- **Backend**: `snake_case` — `sync_state`, `change_queue`, `write_back`
- **Frontend**: `camelCase` — `syncState`, `changeQueue`, `writeBack`
- **File names**: PascalCase for classes, camelCase for handlers

### Testing Strategy

- 30+ existing test files cover Apple Contacts functionality comprehensively
- Main work is updating import paths — NOT rewriting tests
- Add one new test: plugin loads via PluginRegistry with mock `ElectronConnectorContext`
- Integration tests (`tests/integration/apple-contacts-*.test.ts`) may need mock adjustments for the plugin wrapper
- Benchmark test (`tests/benchmarks/AppleSyncStateRepository.benchmark.ts`) — update import path only

### ElectronConnectorContext Dependencies Needed

| Service/Property         | Used By                             | Notes                                                           |
| ------------------------ | ----------------------------------- | --------------------------------------------------------------- |
| `db: IDatabaseAccess`    | All 3 repositories                  | Direct DB access for sync state, change queue, write-back queue |
| `entityService`          | AppleContactsSyncService, SyncAgent | Contact CRUD                                                    |
| `relationshipService`    | AppleContactsCompanyHandler         | Employment links                                                |
| `searchService`          | AppleContactsSyncService            | Duplicate detection during import                               |
| `transactionManager`     | AppleContactsSyncService            | Atomic multi-entity operations                                  |
| `settings`               | AppleContactsAutoSyncScheduler      | Auto-sync interval config                                       |
| `factory`                | macContactHandlers                  | IPC handler registration                                        |
| `connectorRegistry`      | AppleContactsConnector              | Data connector registration                                     |
| `contactWorkflowService` | AppleContactsSyncService            | Contact creation workflow                                       |
| `activityRegistry`       | macContactHandlers                  | Activity tracking for sync operations                           |
| `auditLogService`        | ConflictDetectionService            | Audit logging for conflict resolution                           |

### Project Structure Notes

New directory: `src/plugins/apple-contacts/`

```
src/plugins/apple-contacts/
├── index.ts                          # IConnectorPlugin implementation
├── services/
│   ├── AppleContactsSyncService.ts
│   ├── AppleContactsWriteBack.ts
│   ├── AppleContactsContactMethodSync.ts
│   ├── AppleContactsFormatConversion.ts
│   ├── AppleContactsCompanyHandler.ts
│   ├── AppleContactsImportSync.ts
│   ├── AppleContactsPerformance.ts
│   ├── AppleContactsAutoSyncScheduler.ts
│   ├── MacContactsChangeDetector.ts
│   ├── MacContactsChangeService.ts
│   ├── ConflictDetectionService.ts
│   └── WriteBackQueueService.ts
├── repositories/
│   ├── AppleSyncStateRepository.ts
│   ├── ChangeQueueRepository.ts
│   └── WriteBackQueueRepository.ts
├── types/
│   └── AppleContactsSyncService.types.ts
├── native/
│   ├── MacContactsBridge.ts
│   └── AppleScriptTemplates.ts
├── agent/
│   └── AppleContactsSyncAgent.ts
├── connector/
│   └── AppleContactsConnector.ts
└── handlers/
    └── macContactHandlers.ts
```

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Epic 36, Story 36.1]
- [Source: _bmad-output/implementation-artifacts/34-2-gmail-plugin-extraction.md — Gmail extraction pattern]
- [Source: src/plugins/core/types.ts — IConnectorPlugin, IPluginContext interfaces]
- [Source: src/plugins/core/ElectronConnectorContext.ts — Electron-specific context with db, factory, etc.]
- [Source: src/plugins/gmail/index.ts — Reference plugin implementation]
- [Source: src/electron/initialization/integration-services.ts — Current Apple Contacts bootstrap to replace]
- [Source: src/electron/handlers/migrated/macContactHandlers.ts — 30+ IPC channels to move]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

- Agent encountered network error after ~20 min (188 tool uses); resumed from existing worktree state to complete test fixes
- `legacyBridge` test expected Apple services to pass through — updated to expect `null` (managed by plugin), matching Gmail/LinkedIn pattern
- Pre-existing failure in `useCompaniesLogic.test.ts` (IPC proxy `{}` vs `[]` for zero-arg calls) — fails on clean dev base, NOT caused by this story, deferred

### Completion Notes List

- All 22 source files moved to `src/plugins/apple-contacts/` with commercial license headers
- Plugin `index.ts` implements `IConnectorPlugin` with platform guard (`process.platform !== 'darwin'`)
- 3 repositories constructed via `context.db` from `ElectronConnectorContext`
- 30+ `macContacts:*` IPC channels registered through plugin
- `integration-services.ts` and `legacyBridge.ts` updated — Apple services set to `null`, plugin owns lifecycle
- 30+ test files updated to reference new plugin paths
- `npm run typecheck` passes, `npm run lint` passes with zero warnings
- `npm test`: 13,852 passing, 140 skipped, 8 todo, 1 pre-existing failure (unrelated to this story)

### File List

**Created:**

- `src/plugins/apple-contacts/index.ts` (plugin entry point)
- `src/plugins/apple-contacts/services/` (12 service files)
- `src/plugins/apple-contacts/repositories/` (3 repository files)
- `src/plugins/apple-contacts/types/AppleContactsSyncService.types.ts`
- `src/plugins/apple-contacts/native/` (MacContactsBridge, AppleScriptTemplates, helpers/)
- `src/plugins/apple-contacts/agent/AppleContactsSyncAgent.ts`
- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts`
- `src/plugins/apple-contacts/handlers/macContactHandlers.ts`

**Modified:**

- `src/core/composition/legacyBridge.ts` (Apple services → null, managed by plugin)
- `src/core/composition/types.ts`
- `src/electron/connectorInit.ts`
- `src/electron/handlers/registerHandlers.ts`
- `src/electron/initialization/integration-services.ts`
- `src/electron/serviceManager.ts`
- `src/main/index.ts`
- `src/services/kg/integrations/connectors/index.ts`
- 30+ test files (import paths updated)
- `tests/unit/core/composition/legacyBridge.test.ts` (Apple services expected null)

**Deleted:** (moved to plugin)

- All files under the old `src/services/kg/integrations/Apple*`, `MacContacts*`, `ConflictDetection*`, `WriteBackQueue*` paths
- `src/repositories/AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts`
- `src/electron/native/MacContactsBridge.ts`, `AppleScriptTemplates.ts`, `helpers/`
- `src/services/kg/agents/AppleContactsSyncAgent.ts`
- `src/services/kg/integrations/connectors/AppleContactsConnector.ts`
- `src/electron/handlers/migrated/macContactHandlers.ts`

### Change Log

- 2026-04-16: Implemented Story 36-1 — Apple Contacts Plugin Extraction. Moved 22 source files and updated 30+ test files. Platform-guarded plugin integration with `ElectronConnectorContext`. Zero regressions caused by this story.

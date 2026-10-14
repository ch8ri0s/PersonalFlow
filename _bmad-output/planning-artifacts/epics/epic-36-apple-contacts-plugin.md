---
epicNumber: 36
title: 'Apple Contacts Plugin Extraction'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 36: Apple Contacts Plugin Extraction

Apple Contacts bidirectional sync (16 services + 3 repositories + native bridge + sync agent + connector + IPC handler + 4 renderer components) isolated as a platform-specific connector plugin, cleanly excludable on non-macOS platforms.

**FRs covered:** FR-P1 (IPlugin interface), FR-P4 (dynamic IPC registration), FR-P7 (Apple Contacts extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint), NFR-P3 (no direct core imports), NFR-P5 (EUPL boundary)

**Dependency:** Epics 34 + 35 (proven plugin pattern + mature ElectronConnectorContext)

**Key challenges:**

- 3 repositories (`AppleSyncStateRepository`, `ChangeQueueRepository`, `WriteBackQueueRepository`) need direct DB access — `ElectronConnectorContext.db` already supports this
- Native bridge (`MacContactsBridge`, `AppleScriptTemplates`) is platform-specific — must stay accessible from plugin but may remain in `src/electron/native/` or move to plugin
- Bidirectional sync agent (`AppleContactsSyncAgent`) orchestrates multiple services
- 30+ IPC channels on `macContacts:*` prefix — largest handler set of any plugin
- 4 renderer components are tightly coupled to Apple-specific IPC channels

---

### Story 36.1: Apple Contacts Plugin Extraction

As a developer,
I want Apple Contacts integration code moved to `src/plugins/apple-contacts/` and loaded via PluginRegistry,
So that Apple Contacts is the third proven connector plugin with a commercial license boundary and can be excluded on non-macOS platforms.

**Acceptance Criteria:**

**Given** Apple Contacts extraction is complete
**When** I inspect `src/plugins/apple-contacts/`
**Then** it contains:

- `index.ts` (implements `IConnectorPlugin`)
- `services/` — `AppleContactsSyncService.ts`, `AppleContactsWriteBack.ts`, `AppleContactsContactMethodSync.ts`, `AppleContactsFormatConversion.ts`, `AppleContactsCompanyHandler.ts`, `AppleContactsImportSync.ts`, `AppleContactsPerformance.ts`, `AppleContactsAutoSyncScheduler.ts`, `MacContactsChangeDetector.ts`, `MacContactsChangeService.ts`, `ConflictDetectionService.ts`, `WriteBackQueueService.ts`
- `repositories/` — `AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts`
- `types/` — `AppleContactsSyncService.types.ts`
- `native/` — `MacContactsBridge.ts`, `AppleScriptTemplates.ts`
- `agent/` — `AppleContactsSyncAgent.ts`
- `connector/` — `AppleContactsConnector.ts`
- `handlers/` — `macContactHandlers.ts`
  **And** all files have commercial license headers (not EUPL)

**Given** Apple Contacts plugin is loaded
**When** the app starts on macOS with `settings.plugins.appleContacts.enabled = true`
**Then** PluginRegistry calls Apple Contacts' `onLoad(context)`
**And** Apple Contacts registers its IPC handlers (`macContacts:*`)
**And** bidirectional sync works end-to-end (import, change detection, write-back, auto-sync)

**Given** Apple Contacts plugin is disabled
**When** the app starts with `settings.plugins.appleContacts.enabled = false`
**Then** no `macContacts:*` IPC handlers are registered
**And** no auto-sync scheduler is started
**And** the renderer receives an error if it tries to call `macContacts:*` channels
**And** the rest of the app functions normally

**Given** the app runs on a non-macOS platform (Windows/Linux)
**When** the plugin attempts to load
**Then** the plugin detects the platform and skips initialization gracefully
**And** the plugin reports `status: 'disabled'` with reason `'platform-unsupported'`

**Given** Apple Contacts plugin files exist
**When** ESLint runs
**Then** zero violations — all dependencies come through `IPluginContext` / `ElectronConnectorContext`
**And** no direct imports from `src/services/**` or `src/repositories/**`

**Given** Apple Contacts extraction is complete
**When** `npm test` runs
**Then** all existing tests pass (zero regression)
**And** Apple Contacts tests pass from their new location

**Tasks:**

- [ ] 1.1: Create `src/plugins/apple-contacts/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes `AppleContactsSyncService` + repositories + sync agent, registers all `macContacts:*` IPC handlers. Detect non-macOS and skip.
- [ ] 1.2: Move `src/services/kg/integrations/AppleContacts*.ts` (8 service files) → `src/plugins/apple-contacts/services/`
- [ ] 1.3: Move `src/services/kg/integrations/MacContacts*.ts` (2 files) → `src/plugins/apple-contacts/services/`
- [ ] 1.4: Move `src/services/kg/integrations/ConflictDetectionService.ts` → `src/plugins/apple-contacts/services/`
- [ ] 1.5: Move `src/services/kg/integrations/WriteBackQueueService.ts` → `src/plugins/apple-contacts/services/`
- [ ] 1.6: Move `src/repositories/AppleSyncStateRepository.ts`, `ChangeQueueRepository.ts`, `WriteBackQueueRepository.ts` → `src/plugins/apple-contacts/repositories/`
- [ ] 1.7: Move `src/services/kg/integrations/AppleContactsSyncService.types.ts` → `src/plugins/apple-contacts/types/`
- [ ] 1.8: Move `src/electron/native/MacContactsBridge.ts`, `AppleScriptTemplates.ts` → `src/plugins/apple-contacts/native/`
- [ ] 1.9: Move `src/services/kg/agents/AppleContactsSyncAgent.ts` → `src/plugins/apple-contacts/agent/`
- [ ] 1.10: Move `src/services/kg/integrations/connectors/AppleContactsConnector.ts` → `src/plugins/apple-contacts/connector/`
- [ ] 1.11: Move `src/electron/handlers/migrated/macContactHandlers.ts` → `src/plugins/apple-contacts/handlers/`
- [ ] 1.12: Update all internal imports within moved files to use relative paths
- [ ] 1.13: Replace direct service/repository imports with `ElectronConnectorContext` interface references — repositories use `context.db` for database access
- [ ] 1.14: Update `integration-services.ts` to load Apple Contacts via PluginRegistry instead of direct initialization
- [ ] 1.15: Update license headers — EUPL on core, commercial on plugin files
- [ ] 1.16: Update test imports to reference new file locations
- [ ] 1.17: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 36.2: Apple Contacts Plugin End-to-End Validation

As a developer,
I want comprehensive validation that Apple Contacts plugin extraction works correctly,
So that I have confidence the plugin pattern handles complex bidirectional sync with repositories.

**Acceptance Criteria:**

**Given** Apple Contacts plugin is extracted
**When** validation runs
**Then** all tests pass, `npm run typecheck` passes, `npm run lint` passes with zero warnings

**Given** Apple Contacts plugin is enabled on macOS
**When** I test the full sync flow
**Then** import from Mac Contacts → change detection → conflict resolution → write-back to Mac Contacts → auto-sync scheduling — all work

**Given** Apple Contacts plugin is disabled
**When** the app boots
**Then** Apple Contacts UI shows a disabled state
**And** no auto-sync scheduler runs
**And** the rest of the app is fully functional

**Given** all three connector plugins are loaded (Gmail + LinkedIn + Apple Contacts)
**When** the app boots
**Then** all three plugins coexist without conflicts
**And** each has its own namespaced settings
**And** disabling one doesn't affect the others

**Given** Apple Contacts plugin's `onLoad()` is artificially made to throw
**When** the app boots
**Then** the error is logged
**And** Apple Contacts is marked as `status: 'error'` in PluginRegistry
**And** all other services and plugins load normally

**Given** the app runs on a non-macOS platform
**When** the app boots
**Then** the Apple Contacts plugin is not loaded
**And** no macOS-specific code is executed
**And** no errors appear in logs

**Tasks:**

- [ ] 2.1: Run full test suite — verify zero regressions
- [ ] 2.2: Manual test on macOS: full import → change detection → write-back cycle
- [ ] 2.3: Manual test: auto-sync triggers correctly on schedule
- [ ] 2.4: Manual test: conflict resolution dialog works for bidirectional conflicts
- [ ] 2.5: Manual test: disable Apple Contacts plugin, verify app boots without it
- [ ] 2.6: Test coexistence: Gmail + LinkedIn + Apple Contacts all enabled simultaneously
- [ ] 2.7: Test error isolation: mock `onLoad()` to throw, verify app survives
- [ ] 2.8: Verify ESLint boundary: no direct core imports in plugin files
- [ ] 2.9: Verify license headers on all moved files

---

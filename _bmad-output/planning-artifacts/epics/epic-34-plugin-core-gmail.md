---
epicNumber: 34
title: 'Plugin Core Infrastructure & Gmail Plugin Extraction'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 34: Plugin Core Infrastructure & Gmail Plugin Extraction

Users see no functional change, but Gmail integration now runs through a plugin system — enabling independent licensing (EUPL core / commercial plugins), enable/disable toggle, and foundation for future agentic workflows (IWorkflowPlugin deferred). This is the architectural foundation for the EUPL open-source release.

**FRs covered:** FR-P1 (IPlugin interface), FR-P2 (PluginRegistry), FR-P3 (IPluginContext), FR-P4 (dynamic IPC registration), FR-P5 (Gmail extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint pass), NFR-P3 (no direct core imports), NFR-P5 (EUPL-defensible boundary)

### Architecture Decisions (from elicitation sessions)

| Decision                | Resolution                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin types            | `IConnectorPlugin` (data in/out) now; `IWorkflowPlugin` (agentic orchestration) deferred — only `getConnector(name)` on IPluginContext |
| Plugin boundary         | Interface-only dependency + ESLint rule (`src/plugins/**` cannot import `src/services/**`) + CI enforcement                            |
| No PluginAPI wrapper    | IPluginContext injects service interfaces directly — no second API to maintain                                                         |
| `getConnector()` return | `ConnectorResult` with typed availability reasons (`not_installed`, `disabled`, `not_ready`, `error`)                                  |
| Error isolation         | Try/catch in PluginRegistry lifecycle — plugins can't crash app                                                                        |
| Plugin settings         | Namespaced via auto-prefixed keys in existing SettingsService (`plugin.{name}.{key}`)                                                  |
| Enable/disable          | Settings flag checked at boot; hot-toggle deferred to Phase 2                                                                          |
| Core exclusions         | NetworkStatusService, OfflineQueueService, PostHogService stay in core — not plugins                                                   |
| MCP Server              | Already a plugin system — used as reference pattern, not in scope                                                                      |
| `types.ts` purity       | Must export interfaces only, zero implementation imports — CI check enforced                                                           |

### FR Coverage Map (Epic 34)

```
FR-P1: Epic 34 (Story 34.1) — IConnectorPlugin interface with lifecycle hooks
FR-P2: Epic 34 (Story 34.1) — PluginRegistry with discovery, error isolation, enable/disable
FR-P3: Epic 34 (Story 34.1) — IPluginContext with service injection, getConnector(), namespaced settings
FR-P4: Epic 34 (Story 34.2) — Gmail registers IPC handlers through plugin, not hardcoded imports
FR-P5: Epic 34 (Story 34.2) — Gmail services, handlers, scan adapters moved to src/plugins/gmail/
FR-P9: Epic 34 (Story 34.2, 34.3) — EUPL headers on core, commercial headers on plugin files
```

---

### Story 34.1: Plugin Core Infrastructure

As a developer,
I want a plugin system with typed interfaces, a registry, and ESLint enforcement,
So that integrations can be architecturally isolated with defensible licensing boundaries.

**Acceptance Criteria:**

**Given** the plugin core is implemented
**When** I inspect `src/plugins/core/types.ts`
**Then** it exports `IConnectorPlugin` interface with `onLoad(context)`, `onUnload()`, `healthCheck()` lifecycle hooks
**And** it exports `IPluginContext` with typed service interfaces (EntityService, RelationshipService, SearchService, SettingsService, TransactionManager)
**And** `IPluginContext` includes `getConnector(name): ConnectorResult` for future cross-plugin access
**And** `IPluginContext` includes `settings.get(key)` / `settings.set(key, value)` with auto-prefixed namespacing
**And** `ConnectorResult` is typed: `{ available: true, connector } | { available: false, reason: 'not_installed' | 'disabled' | 'not_ready' | 'error' }`
**And** `types.ts` exports ONLY interfaces — zero implementation imports (verified by CI check)

**Given** the PluginRegistry is implemented
**When** the app starts
**Then** it reads `settings.plugins.{name}.enabled` for each registered plugin
**And** it calls `onLoad(context)` only for enabled plugins
**And** if a plugin's `onLoad()` throws, the error is caught, logged, the plugin is marked `status: 'error'`, and other plugins continue loading
**And** disabled plugins are skipped entirely (no `onLoad()` call)

**Given** the ESLint rule is implemented
**When** any file in `src/plugins/**` (except `src/plugins/core/**`) imports from `src/services/**` or `src/repositories/**`
**Then** ESLint reports an error
**And** the `eslint-disable` comment for this specific rule is also flagged as an error
**And** CI fails on violation

**Given** the initialization is refactored
**When** `integration-services.ts` loads
**Then** NetworkStatusService, OfflineQueueService, and PostHogService are constructed directly (not via PluginRegistry — they are core services)
**And** Gmail, LinkedIn, Apple Contacts are loaded via PluginRegistry (when their epics are complete)

**Tasks:**

- [ ] 1.1: Create `src/plugins/core/types.ts` — `IConnectorPlugin`, `IPluginContext`, `ConnectorResult`, `PluginStatus` interfaces
- [ ] 1.2: Create `src/plugins/core/PluginRegistry.ts` — register, unregister, lifecycle management with try/catch isolation, enable/disable via settings
- [ ] 1.3: Add ESLint rule: `no-restricted-imports` for `src/plugins/**` → `src/services/**` and `src/repositories/**`
- [ ] 1.4: Add ESLint rule: forbid `eslint-disable` on the plugin boundary rule
- [ ] 1.5: Refactor `src/electron/initialization/integration-services.ts` — separate core services from plugin-loaded services
- [ ] 1.6: Add CI check: `src/plugins/core/types.ts` has zero implementation imports
- [ ] 1.7: Write unit tests for PluginRegistry (load, unload, error isolation, disabled plugin skip, getConnector)
- [ ] 1.8: Write unit tests for IPluginContext namespaced settings
- [ ] 1.9: Verify `npm run typecheck`, `npm run lint` pass

---

### Story 34.2: Gmail Plugin Extraction

As a developer,
I want Gmail integration code moved to `src/plugins/gmail/` and loaded via PluginRegistry,
So that Gmail is the first proven connector plugin with a commercial license boundary.

**Acceptance Criteria:**

**Given** Gmail extraction is complete
**When** I inspect `src/plugins/gmail/`
**Then** it contains: `index.ts` (implements `IConnectorPlugin`), services (`GmailService.ts`, `GmailScanService.ts`, `GmailContactExtractor.ts`, `GmailScanHelpers.ts`, `GmailScanSkipCache.ts`, `emailParser.ts`, `gmailApiClient.ts`), scanning adapters (`GmailScanAdapter.ts`), and handlers (`gmailHandlers.ts`, `gmailDataHandlers.ts`, `gmailScanSuggestions.ts`)
**And** all files have commercial license headers (not EUPL)

**Given** Gmail plugin is loaded
**When** the app starts with `settings.plugins.gmail.enabled = true`
**Then** PluginRegistry calls Gmail's `onLoad(context)`
**And** Gmail registers its IPC handlers (`kg:gmail:*`) via `factory.register()`
**And** Gmail OAuth flow works end-to-end (connect, scan, disconnect)

**Given** Gmail plugin is disabled
**When** the app starts with `settings.plugins.gmail.enabled = false`
**Then** no Gmail IPC handlers are registered
**And** the renderer receives an error if it tries to call `kg:gmail:*` channels
**And** the rest of the app functions normally

**Given** Gmail plugin files exist
**When** ESLint runs
**Then** zero violations — no direct imports from `src/services/**` or `src/repositories/**`
**And** all dependencies come through `IPluginContext`

**Given** Gmail extraction is complete
**When** `npm test` runs
**Then** all 13,400+ existing tests pass (zero regression)
**And** Gmail-specific tests pass from their new location

**Tasks:**

- [ ] 2.1: Create `src/plugins/gmail/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes GmailService + GmailScanService, registers IPC handlers
- [ ] 2.2: Move `src/services/kg/integrations/Gmail*.ts` (8 files) → `src/plugins/gmail/services/`
- [ ] 2.3: Move `src/services/kg/integrations/emailParser.ts` → `src/plugins/gmail/services/`
- [ ] 2.4: Move `src/services/kg/integrations/gmailApiClient.ts` → `src/plugins/gmail/services/`
- [ ] 2.5: Move `src/services/kg/integrations/scanning/adapters/GmailScanAdapter.ts` → `src/plugins/gmail/scanning/`
- [ ] 2.6: Move `src/electron/handlers/migrated/gmailHandlers.ts`, `gmailDataHandlers.ts`, `gmailScanSuggestions.ts` → `src/plugins/gmail/handlers/`
- [ ] 2.7: Update all internal imports within moved files to use relative paths
- [ ] 2.8: Replace direct service imports with IPluginContext interface references
- [ ] 2.9: Update `integration-services.ts` to load Gmail via PluginRegistry
- [ ] 2.10: Update license headers — EUPL on core, commercial on plugin files
- [ ] 2.11: Update test imports to reference new file locations
- [ ] 2.12: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 34.3: End-to-End Validation

As a developer,
I want comprehensive validation that the plugin system and Gmail extraction work correctly,
So that I have confidence before extracting more integrations.

**Acceptance Criteria:**

**Given** the plugin system is implemented and Gmail is extracted
**When** validation runs
**Then** all 13,400+ tests pass
**And** `npm run typecheck` passes with zero errors
**And** `npm run lint` passes with zero warnings
**And** the app boots successfully and all integration pages load

**Given** Gmail plugin is enabled
**When** I test the full OAuth flow
**Then** Connect Gmail → OAuth consent → token stored → scan emails → discover contacts → review suggestions → disconnect — all work

**Given** Gmail plugin is disabled in settings
**When** the app boots
**Then** Gmail-related UI shows a disabled state
**And** no Gmail IPC handlers respond
**And** the rest of the app is fully functional

**Given** Gmail plugin's `onLoad()` is artificially made to throw
**When** the app boots
**Then** the error is logged
**And** Gmail is marked as `status: 'error'` in PluginRegistry
**And** all other services and plugins load normally
**And** the app is fully functional minus Gmail

**Given** the ESLint boundary is tested
**When** I inspect all files in `src/plugins/gmail/`
**Then** zero imports from `src/services/**` or `src/repositories/**`
**And** `src/plugins/core/types.ts` has zero implementation imports

**Tasks:**

- [ ] 3.1: Run full test suite — verify zero regressions
- [ ] 3.2: Manual test: Gmail OAuth connect/scan/disconnect flow
- [ ] 3.3: Manual test: disable Gmail plugin in settings, verify app boots without Gmail
- [ ] 3.4: Test error isolation: mock Gmail onLoad to throw, verify app survives
- [ ] 3.5: Verify ESLint boundary: no direct core imports in plugin files
- [ ] 3.6: Verify license headers on all moved files

---

### Story 34.4: IPluginContext Validation Against LinkedIn Requirements

As a developer,
I want to validate that IPluginContext supports LinkedIn's needs before starting Epic 35,
So that LinkedIn extraction doesn't require API redesign.

**Acceptance Criteria:**

**Given** IPluginContext is implemented and Gmail is extracted
**When** I analyze LinkedIn integration code
**Then** I produce a gap analysis documenting:

- Can LinkedIn's HTTP server (`linkedinApiServer.ts`) be started from `onLoad()`?
- Does IPluginContext expose enough for LinkedIn's OAuth flow (keychain, OAuthRedirectHandler)?
- Can LinkedIn register HTTP routes in addition to IPC handlers?
- Any new IPluginContext methods needed?

**Given** gaps are identified
**When** the analysis is complete
**Then** a brief ADR is written to `docs/architecture-decisions/` documenting required IPluginContext changes for LinkedIn
**And** the ADR is approved before Epic 35 begins

**Tasks:**

- [ ] 4.1: Read LinkedIn integration code: `LinkedInService.ts`, `LinkedInApiHelpers.ts`, `linkedinApiServer.ts`, `linkedinApiHandlers.ts`, `linkedinHandlers.ts`
- [ ] 4.2: Map each dependency against IPluginContext capabilities
- [ ] 4.3: Document gaps and propose IPluginContext extensions if needed
- [ ] 4.4: Write ADR to `docs/architecture-decisions/plugin-api-linkedin-gaps.md`

---

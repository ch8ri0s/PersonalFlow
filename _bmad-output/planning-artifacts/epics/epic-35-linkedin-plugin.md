---
epicNumber: 35
title: 'LinkedIn Plugin Extraction'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 35: LinkedIn Plugin Extraction

LinkedIn integration (OAuth, local HTTP server for Chrome extension, enrichment handlers) runs as a connector plugin with clear commercial boundary. Chrome extension files stay in `extensions/linkedin/` — they're already a separate Chrome Web Store artifact. Only Electron-side code moves.

**FRs covered:** FR-P1 (IPlugin interface), FR-P4 (dynamic IPC + HTTP registration), FR-P6 (LinkedIn extraction), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (zero test regression), NFR-P2 (typecheck + lint pass), NFR-P3 (no direct core imports), NFR-P5 (EUPL-defensible boundary)

**Dependency:** Epic 34 (Plugin Core Infrastructure + IPluginContext validated against LinkedIn in Story 34.4)

---

### Story 35.1: LinkedIn Plugin Extraction

As a developer,
I want LinkedIn Electron-side integration code moved to `src/plugins/linkedin/` and loaded via PluginRegistry,
So that LinkedIn is the second proven connector plugin with commercial licensing.

**Acceptance Criteria:**

**Given** LinkedIn extraction is complete
**When** I inspect `src/plugins/linkedin/`
**Then** it contains: `index.ts` (implements `IConnectorPlugin`), services (`LinkedInService.ts`, `LinkedInApiHelpers.ts`), server (`linkedinApiServer.ts`, `linkedinApiHandlers.ts`), and handlers (`linkedinHandlers.ts`)
**And** all files have commercial license headers
**And** `extensions/linkedin/` is NOT moved — it stays as-is

**Given** LinkedIn plugin is loaded
**When** the app starts with `settings.plugins.linkedin.enabled = true`
**Then** PluginRegistry calls LinkedIn's `onLoad(context)`
**And** LinkedIn registers its IPC handlers (`kg:linkedin:*`)
**And** LinkedIn starts its local HTTP server for Chrome extension communication
**And** LinkedIn OAuth flow works end-to-end

**Given** LinkedIn plugin is disabled
**When** the app starts
**Then** no LinkedIn IPC handlers are registered
**And** no HTTP server is started
**And** Chrome extension health checks fail gracefully (connection refused)

**Given** LinkedIn plugin files exist
**When** ESLint runs
**Then** zero violations — all dependencies come through IPluginContext (plus any extensions identified in Story 34.4)

**Tasks:**

- [ ] 1.1: Create `src/plugins/linkedin/index.ts` — implements `IConnectorPlugin`, `onLoad()` initializes LinkedInService + starts HTTP server, registers IPC handlers
- [ ] 1.2: Move `src/services/kg/integrations/LinkedInService.ts` → `src/plugins/linkedin/services/`
- [ ] 1.3: Move `src/services/kg/integrations/LinkedInApiHelpers.ts` → `src/plugins/linkedin/services/`
- [ ] 1.4: Move `src/electron/linkedinApiServer.ts` → `src/plugins/linkedin/server/`
- [ ] 1.5: Move `src/electron/linkedinApiHandlers.ts` → `src/plugins/linkedin/server/`
- [ ] 1.6: Move `src/electron/handlers/migrated/linkedinHandlers.ts` → `src/plugins/linkedin/handlers/`
- [ ] 1.7: Apply IPluginContext extensions from Story 34.4 ADR if needed
- [ ] 1.8: Update all internal imports, replace direct service imports with IPluginContext
- [ ] 1.9: Update `integration-services.ts` to load LinkedIn via PluginRegistry
- [ ] 1.10: Update license headers
- [ ] 1.11: Update test imports to reference new file locations
- [ ] 1.12: Verify `npm run typecheck`, `npm run lint`, `npm test` all pass

---

### Story 35.2: LinkedIn Plugin End-to-End Validation

As a developer,
I want comprehensive validation that LinkedIn plugin extraction works correctly,
So that I have confidence the plugin pattern scales beyond Gmail.

**Acceptance Criteria:**

**Given** LinkedIn plugin is extracted
**When** validation runs
**Then** all tests pass, typecheck passes, lint passes

**Given** LinkedIn plugin is enabled
**When** I test the full flow
**Then** OAuth connect → Chrome extension communication via HTTP → contact enrichment → disconnect — all work

**Given** LinkedIn plugin is disabled
**When** the app boots
**Then** LinkedIn UI shows disabled state, HTTP server is not started, Chrome extension health check returns connection refused

**Given** both Gmail and LinkedIn plugins are loaded
**When** the app boots
**Then** both plugins coexist without conflicts
**And** each has its own namespaced settings
**And** disabling one doesn't affect the other

**Tasks:**

- [ ] 2.1: Run full test suite — verify zero regressions
- [ ] 2.2: Manual test: LinkedIn OAuth + enrichment flow
- [ ] 2.3: Manual test: Chrome extension communicates with HTTP server
- [ ] 2.4: Manual test: disable LinkedIn, verify app boots without it
- [ ] 2.5: Test coexistence: both Gmail and LinkedIn plugins enabled simultaneously
- [ ] 2.6: Verify ESLint boundary and license headers

---

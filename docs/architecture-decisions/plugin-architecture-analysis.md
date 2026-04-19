# Plugin Architecture Analysis for PersonalFLOW

> **Date**: 2026-03-26
> **Status**: Analysis Complete — Approach B selected
> **Decision**: Internal plugin boundaries now (v0.4.0), full extraction later (v0.5.0+)
> **Driver**: EUPL open-source core + commercial plugin licensing model

## Context

PersonalFLOW is moving toward **EUPL-licensed open-source core** with **commercial plugins** for integrations (Apple Contacts, Gmail, LinkedIn Chrome Extension, MCP Server, Network/Convex). This analysis evaluates what it would take to extract all integrations into a plugin structure, with pros/cons and a recommended approach.

## Current State Assessment

### What Already Exists (Good News)

**1. Connector Abstraction (`src/services/kg/integrations/connectors/`)**
- `IDataConnector` interface with auth, sync, health check, rate limiting
- `BaseDataConnector` abstract class with shared validation/logging
- `ConnectorRegistry` with register/unregister/discovery
- Existing implementations: `GmailConnector`, `LinkedInConnector`, `AppleContactsConnector`
- **Verdict**: ~60% of the data layer plugin interface already exists

**2. MCP Server Plugin System (`src/mcp/`)**
- `MCPPlugin` interface with lifecycle: `initialize()`, `register()`, `healthCheck()`, `shutdown()`
- `BasePlugin` abstract class
- `ServiceContainer` with typed dependency declaration via `requiredServices`
- 3 plugins already: Contacts, Relationships, Maintenance
- **Verdict**: This is already a functioning plugin architecture for MCP

### What's Tightly Coupled (The Challenge)

**3. Integration Services — Deep Core Dependencies**

| Integration | Files | Core Service Dependencies |
|---|---|---|
| **Apple Contacts** | 12 files (SyncService, WriteBack, ChangeDetector, AutoScheduler, FormatConversion, CompanyHandler, ImportSync, ContactMethodSync, Performance, Conflict...) | EntityService, RelationshipService, SearchService, TransactionManager, SettingsService, DatabaseService, 3 repositories |
| **Gmail** | 8 files (GmailService, GmailScanService, ScanAdapter, ContactExtractor, ScanHelpers, SkipCache, emailParser, apiClient) | EntityService, SettingsService, keychain, OAuthRedirectHandler, electron.shell |
| **LinkedIn** | 4 files (LinkedInService, LinkedInApiHelpers, linkedinApiServer, linkedinApiHandlers) + Chrome extension (8 files) | EntityService, SettingsService, keychain, OAuthRedirectHandler, HTTP server |
| **MCP Server** | 12 files (server, types, base.plugin, 3 plugins x tools/prompts) | Standalone process; needs EntityService, RelationshipService, SearchService, SettingsService, NoteFileService, DuplicateDetection, Merge, ContactWorkflow, TransactionManager, DB, RepositoryManager |
| **Network/Convex** | Not implemented yet — only NetworkStatusService + OfflineQueueService exist | Minimal coupling currently |

**4. IPC Handlers — Hardwired Registration**
- `gmailHandlers.ts`, `gmailDataHandlers.ts`, `gmailScanSuggestions.ts` — registered via `registerGmailHandlers(factory, services)`
- `linkedinHandlers.ts` — same pattern
- All handlers import from `IPCHandlerFactory` and receive `Services` object
- Handler channels are hardcoded: `kg:gmail:*`, `kg:linkedin:*`

**5. Initialization — Monolithic Bootstrap**
- `integration-services.ts` directly imports and constructs all integration services
- Returns a flat object with all service instances
- No dynamic discovery or conditional loading

---

## Three Approaches Evaluated

### Approach A: Full Plugin Extraction (Maximum Separation)

Every integration becomes a separate npm package/directory with its own manifest, loaded dynamically at runtime.

**Structure:**
```
plugins/
  apple-contacts/
    manifest.json          # name, version, requiredServices, channels
    src/
      plugin.ts            # implements PersonalFlowPlugin
      services/            # AppleContactsSyncService etc.
      handlers/            # IPC handler registrations
      repositories/        # AppleSyncStateRepository etc.
  gmail/
    manifest.json
    src/...
  linkedin/
    manifest.json
    src/...
    extension/             # Chrome extension files
  mcp-server/
    manifest.json
    src/...
```

**Core provides:**
- `PluginRegistry` — discovery, loading, lifecycle
- `PluginAPI` — sandboxed access to EntityService, RelationshipService, etc.
- `IPluginHandler` — register IPC channels dynamically
- Plugin manifest schema (Zod-validated)
- Event bus for inter-plugin communication

**Effort**: 4-6 weeks. Requires refactoring initialization, handler registration, building plugin loader, extracting 36+ files per integration, migration testing.

### Approach B: Internal Plugin Boundaries (Interface Separation) — SELECTED

Keep all code in the monorepo but enforce plugin contracts through interfaces and a registry. Plugins are directories, not packages.

**Structure:**
```
src/plugins/
  core/
    PluginRegistry.ts
    PluginAPI.ts           # subset of Services exposed to plugins
    types.ts               # IPlugin interface
  apple-contacts/
    index.ts               # implements IPlugin
    ...existing files moved here
  gmail/
    index.ts
    ...
  linkedin/
    index.ts
    ...
```

**Core provides:**
- Same interfaces as Approach A, but plugins are imported at build time
- `PluginAPI` wraps core services with a stable, versioned interface
- Licensing boundary is the `src/plugins/` directory

**Effort**: 2-3 weeks. Move files, create plugin interfaces, refactor initialization to use registry.

### Approach C: Licensing Boundary Only (Minimal Refactor)

Don't change the architecture — just move integration code to a separate directory/package with a different license header, and create a thin interface contract.

**Effort**: 1 week. Mostly file moves and license headers.

---

## Pros and Cons

### Approach A: Full Plugin Extraction

| Pros | Cons |
|---|---|
| **Clean EUPL/commercial boundary** — plugins are separate packages with own license | **Massive refactor** — 36+ Apple Contacts files alone need extraction |
| **Third-party extensibility** — community can build plugins | **Runtime complexity** — dynamic loading, version compat, error isolation |
| **Independent versioning** — plugins can release independently | **Performance overhead** — plugin API boundary adds indirection |
| **Selective installation** — users only install what they need | **Testing complexity** — need plugin test harness, integration tests across boundary |
| **App store model** — sell plugins individually | **TypeScript boundary** — can't share types directly, need published contracts |
| **Hot reload potential** — enable/disable without restart | **Apple Contacts has 12+ files** with deep DB/repo coupling — hardest extraction |

### Approach B: Internal Plugin Boundaries (Selected)

| Pros | Cons |
|---|---|
| **Clear interface contracts** without runtime overhead | **Not truly separate** — still same build, same bundle |
| **Moderate effort** — 2-3 weeks vs 4-6 | **No third-party plugins** without additional work |
| **Licensing boundary** via directory convention + headers | **Licensing is convention** not enforcement — EUPL is copyleft-ish, need legal review |
| **Existing MCP pattern** to follow (BasePlugin already works) | **Can't sell independently** — whole app is one binary |
| **Gradual migration** — move one integration at a time | **No hot reload** — still compiled together |
| **TypeScript happy** — shared types, refactoring works | |

### Approach C: Licensing Boundary Only

| Pros | Cons |
|---|---|
| **Minimal effort** — 1 week | **No architectural benefit** — same coupling |
| **No risk of breakage** | **No third-party plugins** |
| **Ship sooner** | **EUPL copyleft concern** — code compiled together may trigger copyleft |
| | **Technical debt remains** — coupling unchanged |

---

## EUPL-Specific Licensing Considerations

The EUPL is a **weak copyleft** license (similar to LGPL). Key points:

1. **EUPL v1.2 Section 5**: Derivative works must be under EUPL or a compatible license. But the definition of "derivative" matters.
2. **Plugin boundary defense**: If plugins communicate through a well-defined API (like IPC or a plugin interface), they are likely **not derivative works** — they're separate works that interoperate.
3. **Same binary risk**: If commercial plugins are compiled into the same Electron binary without a clear API boundary, they could be considered derivative works under EUPL.
4. **Strongest defense**: Approach A (separate packages, loaded at runtime) gives the clearest legal boundary. Approach B is defensible if the plugin API is a genuine abstraction layer (not just a file move).

---

## Decision: Approach B Now, Approach A Later

### Phase 1 (v0.4.0): Internal Plugin Boundaries

- Create `IPlugin` interface inspired by existing `MCPPlugin`
- Create `PluginAPI` as a stable, versioned wrapper around core services
- Move integration code into `src/plugins/{name}/` directories
- Register plugins via `PluginRegistry` in initialization
- Add license headers (EUPL for core, proprietary for plugins)
- **Ship the open-source core with plugin boundaries in place**

### Phase 2 (v0.5.0+): External Plugin Packages

- Extract plugins into separate npm workspaces or packages
- Build plugin loader for dynamic discovery
- Publish plugin API as `@personalflow/plugin-sdk`
- Enable third-party plugin development
- App store / marketplace for commercial plugins

### Why This Approach

1. **EUPL release soon** with defensible licensing boundaries
2. **Low risk** — no dynamic loading complexity yet
3. **Foundation** for full plugin extraction when the business model demands it
4. **MCP server already follows this pattern** — extend it to all integrations

### Critical Files to Modify (Phase 1)

| File | Change |
|---|---|
| `src/electron/initialization/integration-services.ts` | Use PluginRegistry instead of direct construction |
| `src/electron/handlers/migrated/gmail*.ts` | Move to `src/plugins/gmail/handlers/` |
| `src/electron/handlers/migrated/linkedinHandlers.ts` | Move to `src/plugins/linkedin/handlers/` |
| `src/services/kg/integrations/Gmail*.ts` (8 files) | Move to `src/plugins/gmail/services/` |
| `src/services/kg/integrations/AppleContacts*.ts` (12 files) | Move to `src/plugins/apple-contacts/services/` |
| `src/services/kg/integrations/LinkedIn*.ts` (2 files) | Move to `src/plugins/linkedin/services/` |
| `src/mcp/` (entire directory) | Move to `src/plugins/mcp-server/` |
| `extensions/linkedin/` | Move to `src/plugins/linkedin/extension/` |
| New: `src/plugins/core/` | PluginRegistry, PluginAPI, IPlugin types |

### Verification Criteria

1. All 13,400+ existing tests still pass after file moves
2. `npm run typecheck` and `npm run lint` pass
3. Each plugin can be constructed with only `PluginAPI` (no direct core imports)
4. App boots and each integration works end-to-end
5. License headers are correct on all files

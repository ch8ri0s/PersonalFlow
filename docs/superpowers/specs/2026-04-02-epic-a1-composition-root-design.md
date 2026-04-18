# Epic A1: Composition Root and Connector Runtime Convergence — Design Spec

**Date**: 2026-04-02
**Epic**: Architecture Epic A1
**Approach**: Bottom-up extraction (Approach A)
**Status**: Draft

## Problem Statement

PersonalFLOW has 4 separate service assembly paths that drift independently:

1. **`src/electron/serviceManager.ts`** — Electron orchestrator, calls phase-init modules
2. **`src/electron/serviceInitialization.ts`** — 8-phase init (DB, core KG, intelligence, workflows, CSV, user, integrations, bag construction)
3. **`src/mcp/headlessInit.ts`** — MCP standalone, manually duplicates ~60% of Electron init
4. **`src/main/initialization/InitializationManager.ts`** — Phased lifecycle (CRITICAL, INTEGRATION, OPTIONAL)

The `Services` interface in `src/types/serviceManager.ts` has ~40 properties, almost all typed as `any | null`. The `createServicesObject` function casts everything into this bag. Meanwhile, the MCP server already has a clean typed `ServiceContainer` (11 properties, no `any`) in `src/mcp/types.ts`.

**Consequence**: Adding a service requires changes in 2–3 files. Type safety is aspirational. The MCP container and Electron bag define overlapping but divergent contracts.

## Design

### Architecture Overview

```
src/core/composition/
  ├── CoreServiceRegistry.ts       # Shared bootstrap: DB → repos → core KG → workflows → settings
  ├── types.ts                     # Typed domain containers (interfaces)
  ├── index.ts                     # Public API
  └── adapters/
      ├── ElectronAdapter.ts       # Electron-specific: AI, integrations, CSV, hardware
      └── McpAdapter.ts            # MCP-specific: headless config, concurrency pragmas
```

### Typed Domain Containers

Replace the monolithic `Services` bag with focused, typed interfaces grouped by domain. Each container represents a cohesive set of services that are initialized together and consumed together.

```typescript
// src/core/composition/types.ts

/** Phase 1: Database and infrastructure — required by everything */
export interface InfrastructureServices {
  db: MainDatabaseService;
  transactionManager: TransactionManager;
  validationService: ValidationService;
  repositoryManager: RepositoryManager;
}

/** Phase 2: Core KG services — the shared foundation */
export interface KGCoreServices {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
}

/** Phase 3: Shared workflow services — NO AI dependencies, available in all runtimes */
export interface WorkflowServices {
  entityMergeService: EntityMergeService;
  contactWorkflowService: ContactWorkflowService;
  contactRelationService: ContactRelationService;
  duplicateReviewService: DuplicateReviewService;
  contactHydrationService: ContactHydrationService;
  deduplicationService: DeduplicationService;
}

/**
 * Extended workflow services — Electron-only, adds WorkflowService which
 * requires IntelligenceService (AI) and OpikService (observability).
 * NOTE: The existing initializeWorkflowServices() in workflow-services.ts
 * creates both shared and Electron-only workflows. The shared registry
 * constructs the common subset; ElectronAdapter creates WorkflowService
 * and merges it in.
 */
export interface ElectronWorkflowServices extends WorkflowServices {
  workflowService: WorkflowService;
}

/** Phase 4: User and settings — depends on KG core */
export interface UserSettingsServices {
  settingsService: SettingsService;
  userService: UserService;
}

/** Phase 5: Intelligence — Electron-only, depends on KG core */
export interface IntelligenceServices {
  intelligenceService: IntelligenceServiceFacade;
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  aiProcessManager: AIProcessManager;
  entityEmbeddingService: EntityEmbeddingService;
}

/** Phase 6: Integration — Electron-only, depends on KG core + settings */
export interface IntegrationServices {
  gmailService: GmailService;
  gmailScanService: GmailScanService;
  linkedinService: LinkedInService;
  opikService: OpikService;
  postHogService: PostHogService;
  appleSyncService: AppleContactsSyncService;
  macContactsChangeService: MacContactsChangeService;
  writeBackQueueService: WriteBackQueueService;
  conflictDetectionService: ConflictDetectionService;
  navigationTrackingService: NavigationTrackingService;
  networkStatusService: NetworkStatusService;
  offlineQueueService: OfflineQueueService;
  autoSyncScheduler: AppleContactsAutoSyncScheduler;
}

/** Phase 7: CSV import — Electron-only, depends on KG core */
export interface CSVImportServices {
  csvParserService: CSVParserService;
  columnMappingService: ColumnMappingService;
  duplicateDetectionService: DuplicateDetectionService;
  bulkImportService: BulkImportService;
}

/** Shared services available in all runtimes (Electron + MCP) */
export interface SharedServices {
  infrastructure: InfrastructureServices;
  kgCore: KGCoreServices;
  workflows: WorkflowServices;
  userSettings: UserSettingsServices;
}

/** Full Electron service set — overrides workflows with extended version */
export interface ElectronServices extends Omit<SharedServices, 'workflows'> {
  workflows: ElectronWorkflowServices;
  intelligence: IntelligenceServices;
  integrations: IntegrationServices;
  csvImport: CSVImportServices;
  noteFileService: NoteFileService;
  activityRegistryService: ActivityRegistryService;
  connectorAnalytics: ConnectorAnalyticsService;
}

/** MCP service set — subset of shared + MCP-specific */
export interface McpServices extends SharedServices {
  noteFileService: NoteFileService;
}
```

### CoreServiceRegistry

The shared bootstrap that both runtimes call. It encapsulates the initialization order and dependency wiring for the common service subset.

```typescript
// src/core/composition/CoreServiceRegistry.ts

export interface CoreBootstrapOptions {
  dbPath: string;
  /** MCP needs busy_timeout for concurrent access with Electron */
  busyTimeout?: number;
}

export class CoreServiceRegistry {
  private _infrastructure: InfrastructureServices | null = null;
  private _kgCore: KGCoreServices | null = null;
  private _workflows: WorkflowServices | null = null;
  private _userSettings: UserSettingsServices | null = null;

  /**
   * Bootstrap shared services in dependency order.
   * Reuses existing phase-init modules — no rewrite of service construction.
   *
   * NOTE: The existing `initializeWorkflowServices` in workflow-services.ts
   * requires IntelligenceService and OpikService, which are Electron-only.
   * MCP currently constructs workflow services manually without them.
   *
   * The shared registry creates the COMMON workflow subset (merge, contact,
   * duplicate detection, hydration) without AI dependencies. Electron's adapter
   * then creates the full WorkflowService (which wraps IntelligenceService)
   * and adds it to the container.
   */
  async bootstrap(options: CoreBootstrapOptions): Promise<SharedServices> {
    // Phase 1: DB + infrastructure
    this._infrastructure = await this.initInfrastructure(options);

    // Phase 2: Core KG (reuses initializeCoreKgServices)
    this._kgCore = await this.initKGCore(this._infrastructure);

    // Phase 3: Settings first (workflows may depend on settings)
    this._userSettings = await this.initUserSettings(
      this._infrastructure,
      this._kgCore
    );

    // Phase 4: Shared workflow subset (no AI deps — merge, contacts, dedup)
    this._workflows = await this.initSharedWorkflows(
      this._infrastructure,
      this._kgCore
    );

    return this.getSharedServices();
  }

  getSharedServices(): SharedServices {
    // Assert all phases completed
    return {
      infrastructure: this._infrastructure!,
      kgCore: this._kgCore!,
      workflows: this._workflows!,
      userSettings: this._userSettings!,
    };
  }

  async shutdown(): Promise<void> {
    // Reverse-order teardown
  }
}
```

### Runtime Adapters

Each runtime extends the shared bootstrap with runtime-specific services.

**ElectronAdapter** — adds intelligence, integrations, CSV import, hardware profiling:
```typescript
// src/core/composition/adapters/ElectronAdapter.ts

export class ElectronAdapter {
  constructor(private registry: CoreServiceRegistry) {}

  /**
   * Bootstrap Electron-specific services on top of the shared core.
   * Reuses existing initializeIntelligenceServices, etc.
   */
  async bootstrap(shared: SharedServices): Promise<ElectronServices> {
    const intelligence = await initializeIntelligenceServices(
      shared.infrastructure.db,
      { /* dependencies from shared */ }
    );

    const integrations = await initializeIntegrationServices(
      shared.infrastructure.db,
      { /* dependencies from shared */ }
    );

    const csvImport = await initializeCSVImportServices(
      shared.infrastructure.db,
      { /* dependencies from shared */ }
    );

    // ... activity registry, note file, connector analytics

    return { ...shared, intelligence, integrations, csvImport, /* ... */ };
  }
}
```

**McpAdapter** — adds MCP-specific pragmas, notes dir, concurrency config:
```typescript
// src/core/composition/adapters/McpAdapter.ts

export class McpAdapter {
  constructor(private registry: CoreServiceRegistry) {}

  async bootstrap(shared: SharedServices, notesDir: string): Promise<McpServices> {
    // MCP-specific: busy_timeout pragma already handled via CoreBootstrapOptions
    const noteFileService = new NoteFileService(notesDir);
    return { ...shared, noteFileService };
  }
}
```

### Migration Strategy

The migration is incremental. Each step is independently shippable and testable.

**Step 1: Create `src/core/composition/types.ts`**
Define the typed domain container interfaces. No runtime changes.

**Step 2: Create `CoreServiceRegistry`**
Implement the shared bootstrap by delegating to existing phase-init modules (`initializeCoreKgServices`, `initializeWorkflowServices`, etc.). The registry is a thin orchestrator, not a rewrite.

**Step 3: Migrate `headlessInit.ts` to use `CoreServiceRegistry` + `McpAdapter`**
Replace the manual service assembly in MCP with calls to the registry. The return type becomes `McpServices` (which is a superset of the existing `ServiceContainer`). Update `src/mcp/types.ts` to re-export from the shared types.

**Step 4: Migrate `serviceManager.ts` to use `CoreServiceRegistry` + `ElectronAdapter`**
Replace the monolithic `initializeServices()` function. The `createServicesObject` function is replaced by the adapter's return value.

**Step 5: Introduce a legacy bridge**
A thin compatibility layer that maps `ElectronServices` → old `Services` bag for handler consumption during the transition. Handlers continue to receive the flat bag while they're incrementally migrated to accept typed containers.

**Step 6: Deprecate `Services` interface**
Once all handlers accept typed containers, remove `src/types/serviceManager.ts` and the legacy bridge.

### Legacy Bridge (Transition)

During migration, handlers still expect the flat `Services` bag. A bridge function maps from the new typed containers to the old shape:

```typescript
// src/core/composition/legacyBridge.ts

export function toLegacyServices(electron: ElectronServices): Services {
  return {
    db: electron.infrastructure.db,
    kgEntityService: electron.kgCore.entityService,
    kgRelationshipService: electron.kgCore.relationshipService,
    // ... map all fields
    // Legacy aliases
    contactService: null,
    settingsService: electron.userSettings.settingsService,
    userService: electron.userSettings.userService,
  };
}
```

This bridge has an explicit owner (this epic) and exit condition (all handlers migrated to typed containers in Epic A3+).

### What We Reuse (Not Rewrite)

| Existing module | Role after migration |
|---|---|
| `src/electron/initialization/core-services.ts` | Called by `CoreServiceRegistry.initKGCore()` |
| `src/electron/initialization/workflow-services.ts` | Called by `CoreServiceRegistry.initWorkflows()` |
| `src/electron/initialization/intelligence-services.ts` | Called by `ElectronAdapter.bootstrap()` |
| `src/electron/initialization/integration-services.ts` | Called by `ElectronAdapter.bootstrap()` |
| `src/electron/serviceInitialization.ts` | `initializeDatabaseAndSupport`, `initializeCSVImportServices`, `initializeUserServices` called by registry/adapter. `createServicesObject` replaced by legacy bridge. |
| `src/main/initialization/InitializationManager.ts` | Remains as Electron lifecycle orchestrator — calls `CoreServiceRegistry` + `ElectronAdapter` instead of `serviceManager` directly |

### Error Handling

- `CoreServiceRegistry.bootstrap()` propagates errors from phase-init modules unchanged
- Each phase is individually `try/catch`'d with structured logging (same as today)
- If a non-critical phase fails (e.g., integrations), the registry still returns shared services — the adapter decides what's recoverable
- `InitializationManager`'s CRITICAL/INTEGRATION/OPTIONAL phase model remains, wrapping the adapter

### Testing Strategy

| Test type | What it covers |
|---|---|
| **Unit: CoreServiceRegistry** | Bootstrap with mock DB, verify phase order, verify returned container types |
| **Unit: ElectronAdapter** | Given shared services, verify Electron-specific services are wired |
| **Unit: McpAdapter** | Given shared services, verify MCP-specific config applied |
| **Unit: legacyBridge** | Given ElectronServices, verify all Services bag fields populated correctly |
| **Integration: headlessInit** | Real DB, full MCP bootstrap through registry + adapter |
| **Integration: serviceManager** | Real DB, full Electron bootstrap through registry + adapter |
| **Snapshot: Services shape** | Assert that `toLegacyServices()` output matches existing `Services` interface — prevents regression |

### Files Created

| File | Purpose |
|---|---|
| `src/core/composition/types.ts` | Typed domain container interfaces |
| `src/core/composition/CoreServiceRegistry.ts` | Shared bootstrap orchestrator |
| `src/core/composition/adapters/ElectronAdapter.ts` | Electron-specific service layer |
| `src/core/composition/adapters/McpAdapter.ts` | MCP-specific service layer |
| `src/core/composition/legacyBridge.ts` | Transition compatibility mapping |
| `src/core/composition/index.ts` | Public API barrel |

### Files Modified

| File | Change |
|---|---|
| `src/mcp/headlessInit.ts` | Replace manual assembly with `CoreServiceRegistry` + `McpAdapter` |
| `src/mcp/types.ts` | Re-export `McpServices` from shared types (keep `ServiceContainer` as alias) |
| `src/electron/serviceManager.ts` | Replace `initializeServices()` with `CoreServiceRegistry` + `ElectronAdapter` + `toLegacyServices()` |
| `src/electron/serviceInitialization.ts` | Remove `createServicesObject` (replaced by legacy bridge). Keep phase-init re-exports. |
| `src/types/serviceManager.ts` | Add deprecation comment, keep interface alive until handlers migrate |

### Files NOT Modified

- `src/electron/initialization/*.ts` — reused as-is
- `src/electron/handlers/` — continue receiving `Services` bag via legacy bridge
- `src/main/index.ts` — still calls `serviceManager.initializeServices()`
- `src/main/initialization/InitializationManager.ts` — still wraps service init with lifecycle phases

### Success Criteria

1. Both Electron and MCP boot through `CoreServiceRegistry` for shared services
2. No `any` types in new container interfaces
3. All 13,400+ existing tests pass unchanged
4. `headlessInit.ts` no longer manually constructs services that `CoreServiceRegistry` provides
5. Adding a new core KG service requires updating one place (the registry), not two
6. Legacy bridge has an explicit exit condition documented in code

### Risk Mitigation

| Risk | Mitigation |
|---|---|
| Phase-init modules have Electron imports (e.g., `app` from electron) | `intelligence-services.ts` imports `app` for model path — stays in ElectronAdapter, not shared registry |
| Circular dependency between registry and adapters | Registry returns plain data containers, adapters extend them — no circular refs |
| Legacy bridge becomes permanent | Bridge function has `@deprecated` JSDoc + exit condition comment + tracked in A5 governance |
| Handler migration scope creep | A1 explicitly does NOT migrate handlers — that's A3's job |

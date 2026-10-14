# Story 34.1: Plugin Core Infrastructure

Status: review

## Story

As a developer,
I want a plugin system with typed interfaces, a registry, and ESLint enforcement,
So that integrations can be architecturally isolated with defensible licensing boundaries.

## Acceptance Criteria

1. **Given** the plugin core is implemented **When** I inspect `src/plugins/core/types.ts` **Then** it exports `IConnectorPlugin` interface with `onLoad(context)`, `onUnload()`, `healthCheck()` lifecycle hooks **And** it exports `IPluginContext` with typed service interfaces (EntityService, RelationshipService, SearchService, SettingsService, TransactionManager) **And** `IPluginContext` includes `getConnector(name): ConnectorResult` for future cross-plugin access **And** `IPluginContext` includes `settings.get(key)` / `settings.set(key, value)` with auto-prefixed namespacing **And** `ConnectorResult` is typed: `{ available: true, connector } | { available: false, reason: 'not_installed' | 'disabled' | 'not_ready' | 'error' }` **And** `types.ts` exports ONLY interfaces — zero implementation imports (verified by CI check)

2. **Given** the PluginRegistry is implemented **When** the app starts **Then** it reads `settings.plugins.{name}.enabled` for each registered plugin **And** it calls `onLoad(context)` only for enabled plugins **And** if a plugin's `onLoad()` throws, the error is caught, logged, the plugin is marked `status: 'error'`, and other plugins continue loading **And** disabled plugins are skipped entirely (no `onLoad()` call)

3. **Given** the ESLint rule is implemented **When** any file in `src/plugins/**` (except `src/plugins/core/**`) imports from `src/services/**` or `src/repositories/**` **Then** ESLint reports an error **And** the `eslint-disable` comment for this specific rule is also flagged as an error **And** CI fails on violation

4. **Given** the initialization is refactored **When** `integration-services.ts` loads **Then** NetworkStatusService, OfflineQueueService, and PostHogService are constructed directly (not via PluginRegistry — they are core services) **And** Gmail, LinkedIn, Apple Contacts are loaded via PluginRegistry (when their epics are complete)

## Tasks / Subtasks

- [x] Task 1: Create `src/plugins/core/types.ts` (AC: #1)
  - [x] 1.1: Define `IConnectorPlugin` with `onLoad(context: IPluginContext): Promise<void>`, `onUnload(): Promise<void>`, `healthCheck(): Promise<{ ok: boolean; message?: string }>`, and `readonly name: string`
  - [x] 1.2: Define `IPluginContext` with typed service accessors: `entityService: EntityService`, `relationshipService: RelationshipService`, `searchService: SearchService`, `settingsService: PluginSettingsAccessor`, `transactionManager: TransactionManager`
  - [x] 1.3: Define `PluginSettingsAccessor` with `get(key: string): Promise<unknown>`, `set(key: string, value: string): Promise<void>` — auto-prefixes keys with `plugin.{pluginName}.`
  - [x] 1.4: Define `getConnector(name: string): ConnectorResult` on `IPluginContext`
  - [x] 1.5: Define `ConnectorResult` discriminated union: `{ available: true; connector: IConnectorPlugin } | { available: false; reason: 'not_installed' | 'disabled' | 'not_ready' | 'error' }`
  - [x] 1.6: Define `PluginStatus` type: `'registered' | 'loaded' | 'error' | 'disabled' | 'unloaded'`
  - [x] 1.7: Verify file has ZERO implementation imports — only `import type` allowed

- [x] Task 2: Create `src/plugins/core/PluginRegistry.ts` (AC: #2)
  - [x] 2.1: Implement `register(plugin: IConnectorPlugin): void` — stores plugin definition
  - [x] 2.2: Implement `async loadAll(contextFactory): Promise<void>` — iterates registered plugins, checks `settings.get('enabled')`, calls `onLoad(context)` for enabled ones
  - [x] 2.3: Implement try/catch isolation in `loadAll()` — if `onLoad()` throws, catch error, log with `logger.error()`, set plugin `status: 'error'`, continue with next plugin
  - [x] 2.4: Implement `async unloadAll(): Promise<void>` — calls `onUnload()` for all loaded plugins in reverse order
  - [x] 2.5: Implement `getPlugin(name: string): { plugin: IConnectorPlugin; status: PluginStatus } | undefined`
  - [x] 2.6: Implement `listPlugins(): Array<{ name: string; status: PluginStatus }>`
  - [x] 2.7: Implement `getConnector(name: string): ConnectorResult` — used by IPluginContext to allow cross-plugin access

- [x] Task 3: Create `src/plugins/core/PluginContextFactory.ts` (AC: #1, #2)
  - [x] 3.1: Implement factory that builds `IPluginContext` from `PluginContextDependencies` and a plugin name
  - [x] 3.2: `PluginSettingsAccessor` wraps `SettingsService` with auto-prefixing: key `"foo"` → `"plugin.{pluginName}.foo"`
  - [x] 3.3: `getConnector()` delegates to `PluginRegistry.getConnector()`

- [x] Task 4: Add ESLint plugin boundary rules (AC: #3)
  - [x] 4.1: In `eslint.config.js`, add override for `src/plugins/**` (excluding `src/plugins/core/**`): `no-restricted-imports` blocking patterns `src/services/**` and `src/repositories/**`
  - [x] 4.2: Verified boundary rule blocks direct imports and reports correct error message
  - [x] 4.3: Verify `npm run lint` passes with new rules (no existing violations since `src/plugins/` doesn't exist yet)

- [x] Task 5: Add CI check for `types.ts` purity (AC: #1)
  - [x] 5.1: Added `types-purity.test.ts` that verifies zero non-type imports, no class/function/const declarations, no eslint-disable
  - [x] 5.2: Integrated into `npm test` via vitest node project

- [x] Task 6: Prepare `integration-services.ts` for plugin migration (AC: #4)
  - [x] 6.1: Add comments marking which services are core (NetworkStatusService, OfflineQueueService) vs future-plugin candidates (Gmail, LinkedIn, Apple Contacts)
  - [x] 6.2: Did NOT move Gmail/LinkedIn/Apple — that's Stories 34.2 and 35.1
  - [x] 6.3: Wire PluginRegistry into the Electron boot sequence (after core services, before handler registration)

- [x] Task 7: Write unit tests (AC: #1, #2)
  - [x] 7.1: Test PluginRegistry `register()` / `getPlugin()` / `listPlugins()`
  - [x] 7.2: Test `loadAll()` — enabled plugin gets `onLoad()` called
  - [x] 7.3: Test `loadAll()` — disabled plugin is skipped entirely (null, false, "false")
  - [x] 7.4: Test `loadAll()` — plugin that throws is caught, marked `error`, others still load
  - [x] 7.5: Test `unloadAll()` — calls `onUnload()` in reverse order
  - [x] 7.6: Test `getConnector()` — returns `{ available: true }` for loaded plugin, `{ available: false, reason: 'not_installed' }` for unknown, `{ available: false, reason: 'disabled' }` for disabled, `{ available: false, reason: 'error' }` for errored
  - [x] 7.7: Test `PluginContextFactory` — settings auto-prefix `plugin.{name}.{key}`
  - [x] 7.8: Test `types.ts` purity — verify zero implementation imports

- [x] Task 8: Verify all checks pass (AC: #1, #2, #3, #4)
  - [x] 8.1: `npm run typecheck` passes
  - [x] 8.2: `npm run lint` passes with zero warnings
  - [x] 8.3: `npm test` passes — 13,829 pass, 2 pre-existing failures (unrelated `useCompaniesLogic.test.ts`)

## Dev Notes

### CRITICAL: Existing Connector Architecture — DO NOT Reinvent

The codebase already has a `ConnectorRegistry` + `IDataConnector` + `BaseDataConnector` system at `src/services/kg/integrations/connectors/`. This is the **data connector** layer (Gmail, LinkedIn, Apple Contacts data abstraction). The new `PluginRegistry` + `IConnectorPlugin` is a **higher-level architectural plugin system** for isolation and licensing. Key differences:

| Aspect     | Existing `ConnectorRegistry`                                | New `PluginRegistry`                                            |
| ---------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| Location   | `src/services/kg/integrations/connectors/`                  | `src/plugins/core/`                                             |
| Purpose    | Data abstraction (fetch, auth, sync)                        | Architectural isolation (lifecycle, licensing, ESLint boundary) |
| Interface  | `IDataConnector` (authenticate, fetchData, extractContacts) | `IConnectorPlugin` (onLoad, onUnload, healthCheck)              |
| Dependency | Direct service imports                                      | Only through `IPluginContext`                                   |
| Boot       | `connectorInit.ts` registers at startup                     | `PluginRegistry.loadAll()` with enable/disable                  |

**Relationship**: In Story 34.2, `GmailConnector` (existing) will be instantiated INSIDE the Gmail plugin's `onLoad()`, using services from `IPluginContext`. The existing `IDataConnector` interface remains — it's the data layer; `IConnectorPlugin` is the isolation layer.

### Composition Root Architecture

The app uses a typed composition root in `src/core/composition/`:

- `types.ts` — defines `SharedServices`, `ElectronServices`, `McpServices` with phased service groups (Infrastructure → KG Core → Workflows → UserSettings → Intelligence → Integrations → CSV Import)
- `CoreServiceRegistry.ts` — bootstraps shared services
- `adapters/ElectronAdapter.ts` — adds Electron-specific services
- `legacyBridge.ts` — bridges to old Services bag

PluginRegistry should be instantiated by `ElectronAdapter` (Electron-only, since plugins manage IPC handlers and UI integrations). It should receive services from the composed `ElectronServices` container.

### MCP Plugin Pattern (Reference)

The MCP server at `src/mcp/` uses a similar but distinct plugin pattern:

- `src/mcp/plugins/base.plugin.ts` — `BasePlugin` abstract class with `initialize(services)`, `register(server)`, `healthCheck()`, `shutdown()`
- `src/mcp/types.ts` — `MCPPlugin` interface with `ServiceContainer`, `ServiceKey`
- Plugins: `contacts/`, `relationships/`, `maintenance/`

The new `IConnectorPlugin` is similar in spirit but for Electron integration isolation, not MCP tool registration. Do NOT extend the MCP plugin system — create a parallel system for connector plugins.

### ESLint Configuration

The project uses `eslint.config.mjs` (flat config format). Add the `no-restricted-imports` rule as an override scoped to `src/plugins/**` files (excluding `src/plugins/core/**`). The rule should block:

- `**/src/services/**`
- `**/src/repositories/**`

### Settings Key Convention

Settings are stored in SQLite via `SettingsService`. Keys are dot-notated strings (e.g., `plugins.gmail.enabled`). The `PluginSettingsAccessor` auto-prefixes with `plugin.{name}.` so plugins use simple keys like `enabled`, `lastSyncDate`.

### Connector Init Flow

Current boot sequence in `src/electron/connectorInit.ts`:

1. Creates `GmailConnector`, `LinkedInConnector`, `AppleContactsConnector` with direct service injection
2. Registers them on the singleton `connectorRegistry`
3. Loads external connectors from `~/Library/Application Support/personalflow/connectors/`

This file will eventually delegate to PluginRegistry, but in Story 34.1 we only **prepare** — actual Gmail migration happens in Story 34.2.

### File Structure

```
src/plugins/
  core/
    types.ts                    # IConnectorPlugin, IPluginContext, ConnectorResult, PluginStatus
    PluginRegistry.ts           # Register, lifecycle, error isolation, enable/disable
    PluginContextFactory.ts     # Builds IPluginContext from ElectronServices
    index.ts                    # Re-exports
```

### Testing Approach

- Unit tests go in `tests/unit/plugins/core/` (matching `src/plugins/core/` structure)
- Mock `SettingsService` for settings prefix tests
- Mock plugins (simple objects implementing `IConnectorPlugin`) for registry tests
- No real database needed — all tests are pure unit tests
- Use `vi.fn()` for lifecycle method mocks

### Project Structure Notes

- New `src/plugins/` directory is a first-class source root alongside `src/services/`, `src/electron/`, `src/mcp/`
- `src/plugins/core/` is the shared plugin infrastructure — it CAN import from `src/services/` (only via `import type`)
- `src/plugins/gmail/` (Story 34.2) and `src/plugins/linkedin/` (Epic 35) are the actual plugins — they CANNOT import from `src/services/`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-34-plugin-core-gmail.md#Epic 34] — Epic overview, architecture decisions, FR coverage map
- [Source: src/services/kg/integrations/connectors/types.ts] — Existing IDataConnector interface
- [Source: src/services/kg/integrations/connectors/ConnectorRegistry.ts] — Existing connector registry
- [Source: src/electron/connectorInit.ts] — Current connector bootstrap
- [Source: src/core/composition/types.ts] — Typed service containers (SharedServices, ElectronServices)
- [Source: src/mcp/plugins/base.plugin.ts] — MCP plugin pattern (reference only)
- [Source: eslint.config.mjs] — ESLint flat config for adding boundary rules

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

None — no debugging issues encountered.

### Completion Notes List

- Created plugin core infrastructure with typed interfaces, registry, context factory, and ESLint boundary enforcement
- `loadAll()` uses a `contextFactory` function (not a single context) so each plugin gets its own `PluginSettingsAccessor` with a unique key prefix
- `PluginSettingsAccessor.get()` returns `Promise<unknown>` (not `Promise<string | null>`) because `SettingsService.getSetting()` returns `ServiceResult<unknown>`
- ESLint boundary rule added to `eslint.config.js` (the active config — not `.mjs`)
- PluginRegistry wired into `integration-services.ts` after core services, before handler registration
- Added `pluginRegistry` to `IntegrationServices` type in `composition/types.ts`
- 32 tests across 3 test files, all passing
- TDD approach: tests written first for each component

### File List

**New files:**

- `src/plugins/core/types.ts`
- `src/plugins/core/PluginRegistry.ts`
- `src/plugins/core/PluginContextFactory.ts`
- `src/plugins/core/index.ts`
- `tests/unit/plugins/core/types-purity.test.ts`
- `tests/unit/plugins/core/PluginRegistry.test.ts`
- `tests/unit/plugins/core/PluginContextFactory.test.ts`

**Modified files:**

- `eslint.config.js` — plugin boundary rules + security override
- `vitest.config.ts` — added `tests/unit/plugins/**` to node project includes
- `src/electron/initialization/integration-services.ts` — PluginRegistry wiring + core/plugin comments
- `src/core/composition/types.ts` — added `pluginRegistry` to `IntegrationServices`

### Change Log

- 2026-04-11: Story 34-1 implemented — plugin core infrastructure with typed interfaces, registry, context factory, ESLint boundary enforcement, and integration wiring. 32 tests added.

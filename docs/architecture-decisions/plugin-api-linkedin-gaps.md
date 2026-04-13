# ADR: IPluginContext Extensions for LinkedIn Plugin Extraction

> **Date**: 2026-04-14
> **Status**: Proposed
> **Story**: 34.4 — IPluginContext Validation Against LinkedIn Requirements
> **Driver**: Epic 35 (LinkedIn Plugin Extraction) depends on IPluginContext supporting all LinkedIn capabilities

## Context

Story 34.1 defined `IPluginContext` with core KG services (EntityService, RelationshipService, SearchService, TransactionManager, PluginSettingsAccessor). Story 34.2 extracted Gmail as the first plugin, revealing that Electron connector plugins need additional dependencies — resulting in `ElectronConnectorContext` (Story 34.3) which adds: `ipcFactory`, raw `settingsService`, `suggestionRepository`, `auditLogService`, `activityRegistryService`, `db`, and `connectorRegistry`.

This ADR analyzes whether `ElectronConnectorContext` is sufficient for LinkedIn, or if further extensions are needed.

## LinkedIn vs Gmail — Complexity Comparison

| Aspect | Gmail | LinkedIn |
|---|---|---|
| Transport | IPC only (14 channels) | IPC (13 channels) **+ HTTP (7 routes)** |
| HTTP Server | None | `oauthCallbackServer.ts` serves Chrome extension API |
| OAuth | OAuthRedirectHandler + loopback callback | OAuthRedirectHandler + loopback + deep link handler |
| Clients | Electron app only | Electron app **+ Chrome extension** |
| Auth Token | Session-based | Per-session `X-PF-Token` for extension |
| Deep Links | None | `com.personalflow.app://linkedin/import?data=...` |
| Electron APIs | None directly | `shell.openExternal`, `shell.openPath`, `app.getAppPath`, `dialog.showMessageBox` |
| Keychain | None (tokens in KG) | `keychain.setPassword/getPassword` for OAuth tokens |
| Secure Config | None | `SecureConfigService` for OAuth client_id |

LinkedIn is significantly more complex than Gmail due to its dual-transport architecture (IPC + HTTP), Chrome extension client, keychain-based token storage, and deep link support.

## Gap Analysis

### Already Provided by ElectronConnectorContext

These LinkedIn dependencies are satisfied by the current context:

| Capability | LinkedIn Usage | Context Field |
|---|---|---|
| Entity CRUD | Create/query Integration, Consent, Setting entities | `entityService` |
| Search | `findByProperty('Contact', 'linkedin_url', ...)`, `searchByExactName()` | `searchService` |
| Settings (prefixed) | Plugin enable/disable | `settings` (via IPluginContext) |
| Settings (raw) | OAuth state storage (`oauth_state_*` keys) | `settingsService` |
| IPC registration | 13 LinkedIn IPC channels via factory pattern | `ipcFactory` |
| Connector registry | Register `LinkedInConnector` as `IDataConnector` | `connectorRegistry` |
| DB access | (LinkedIn doesn't use directly, but available) | `db` |

### Gap 1: HTTP Route Registration

**Problem**: LinkedIn serves 7 HTTP routes (`/api/linkedin/*`) via `oauthCallbackServer.ts` for the Chrome extension. The current plugin system only supports IPC handler registration.

**Current wiring**: `main/index.ts` calls `setLinkedinServices()` which injects 4 service callbacks (`createContact`, `searchByLinkedinUrl`, `searchByName`, `updateContact`) into the shared OAuth callback server. The server then delegates to `routeLinkedinApi()` from `linkedinApiServer.ts`.

**Proposed solution**: Add `registerHttpRoutes` to `ElectronConnectorContext`.

```typescript
/** Register HTTP routes on the shared OAuth callback server. */
readonly httpServer: {
  registerRoutes(
    pathPrefix: string,
    router: (req: IncomingMessage, res: ServerResponse, url: URL) => boolean
  ): void;
  unregisterRoutes(pathPrefix: string): void;
  getPort(): number;
};
```

The LinkedIn plugin's `onLoad()` would call `ctx.httpServer.registerRoutes('/api/linkedin/', routeLinkedinApi)`, passing its own handler function. The `oauthCallbackServer` dispatches to registered route handlers by prefix. On `onUnload()`, the plugin calls `unregisterRoutes()`.

**Effort**: Medium — requires refactoring `oauthCallbackServer.ts` to support dynamic route registration instead of hard-coded `routeLinkedinApi` import. The `setLinkedinServices()` pattern is replaced by the plugin wiring its own callbacks.

### Gap 2: ContactWorkflowService Access

**Problem**: The HTTP API handlers need `createContact()`, `updateContact()`, `searchByLinkedinUrl()`, and `searchByName()` — currently wired via `setLinkedinServices()` in `main/index.ts`. These are provided by `kgContactWorkflowService` and `kgSearchService`.

**Current IPluginContext**: Exposes `searchService` (covers `findByProperty`, `searchByExactName`). Does NOT expose `ContactWorkflowService`.

**Proposed solution**: Add `contactWorkflowService` to `ElectronConnectorContext`.

```typescript
/** Contact workflow service — create, update, merge contacts with full dedup. */
readonly contactWorkflowService: ContactWorkflowService;
```

**Why not use EntityService directly?** `ContactWorkflowService.createContact()` orchestrates entity creation + relation creation + dedup checking + merge — the HTTP API expects this full workflow, not raw entity creation.

**Effort**: Low — `ContactWorkflowService` is already constructed in `initializeIntegrationServices`. Just pass it into the context factory.

### Gap 3: Keychain / Secure Storage Access

**Problem**: `LinkedInApiHelpers.ts` uses `keychain.setPassword()` / `keychain.getPassword()` to store OAuth tokens in the OS keychain (`personalflow-linkedin-oauth` service). `LinkedInService.ts` also uses `keychain.deletePassword()` on disconnect.

**Proposed solution**: Add a `secureStorage` accessor to `ElectronConnectorContext`.

```typescript
/** OS keychain access for secure token storage. */
readonly secureStorage: {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
};
```

This wraps the existing `keychain` utility. Plugins use namespaced service names (e.g., `personalflow-linkedin-oauth`) to avoid collisions.

**Note**: Gmail already has this same gap — `GmailService.ts` directly imports `keychain` from `src/utils/keychain.js`, bypassing the plugin context. This works today because the ESLint boundary rule only blocks `src/services/**` and `src/repositories/**`, not `src/utils/**`. Adding `secureStorage` to `ElectronConnectorContext` would also benefit Gmail as a cleanup (migrate from direct import to context-provided access).

**Alternative considered**: Store tokens in KG Setting entities instead of keychain. Rejected — keychain provides OS-level encryption (macOS Keychain, Windows Credential Manager), which is superior to SQLite storage for OAuth secrets.

**Effort**: Low — thin wrapper around existing `keychain` module.

### Gap 4: OAuth Redirect Handler

**Problem**: `LinkedInService.ts` uses `OAuthRedirectHandler.getInstance()` to:
1. Start a loopback HTTP server for OAuth redirect (`startLoopbackServer()`)
2. Register OAuth callback handlers (`registerCallback()`)
3. Register deep link import handler (`registerLinkedinImportHandler()`)

**Proposed solution**: Add OAuth capabilities to `ElectronConnectorContext`.

```typescript
/** OAuth redirect handler for RFC 8252 flows. */
readonly oauth: {
  startLoopbackServer(config?: RedirectServerConfig): Promise<string>;
  stopLoopbackServer(): void;
  registerCallback(state: string, handler: OAuthCallbackHandler): void;
  unregisterCallback(state: string): void;
  getCustomSchemeRedirectUri(): string;
  registerDeepLinkHandler(
    scheme: string,
    handler: (data: Record<string, any>) => Promise<void>
  ): void;
};
```

The `OAuthRedirectHandler` singleton remains in `src/electron/oauth/` (core infrastructure), but plugins access it through this typed interface rather than importing the singleton directly.

**Effort**: Low — facade over existing `OAuthRedirectHandler` methods.

### Gap 5: Electron Shell and App APIs

**Problem**: LinkedIn handlers use several Electron APIs:
- `shell.openExternal(url)` — open OAuth URL in system browser (LinkedInService.ts:119)
- `shell.openPath(path)` — open extension folder in file manager (linkedinHandlers.ts:454)
- `app.getAppPath()` / `process.resourcesPath` — resolve bundled extension path (linkedinHandlers.ts:428-430)

**Proposed solution**: Add an `electron` utilities accessor to `ElectronConnectorContext`.

```typescript
/** Safe subset of Electron APIs for plugins. */
readonly electron: {
  /** Open URL in system default browser (shell.openExternal). */
  openExternalUrl(url: string): Promise<void>;
  /** Open path in system file manager (shell.openPath). */
  openPath(path: string): Promise<string>;
  /** Resolve path relative to app resources. */
  getResourcePath(...segments: string[]): string;
  /** Send event to renderer window (webContents.send). */
  sendToRenderer(channel: string, ...args: any[]): void;
};
```

`getResourcePath` encapsulates the `app.isPackaged ? process.resourcesPath : app.getAppPath()` logic. `sendToRenderer` replaces the direct `mainWindow.webContents.send('linkedin:contact-imported', data)` call.

**Effort**: Low — thin wrappers around existing Electron APIs, injected by the host.

### Gap 6: SecureConfigService

**Problem**: `LinkedInService.ts` constructs `new SecureConfigService((entityService as any).db)` to retrieve `linkedin.client_id` from encrypted config.

**Proposed solution**: Restructure LinkedIn code rather than exposing SecureConfigService.

The LinkedIn plugin should receive OAuth credentials through `settingsService` or `secureStorage` rather than constructing its own `SecureConfigService`. During plugin extraction:
- Store `linkedin.client_id` via the existing settings mechanism
- Or add a `getSecureConfig(provider, key)` method to `ElectronConnectorContext`

```typescript
/** Retrieve secure OAuth credentials. */
readonly secureConfig: {
  getOAuthCredential(provider: string, key: string): Promise<string | null>;
};
```

**Effort**: Low — `SecureConfigService` already has this method; just expose it via context.

## Decision

**Extend `ElectronConnectorContext`** with 6 new capability groups. This keeps the base `IPluginContext` cross-platform and minimal, while `ElectronConnectorContext` provides the full set of Electron-specific capabilities connector plugins need.

### Summary of Proposed Extensions

| # | Capability | Context Field | Effort |
|---|---|---|---|
| 1 | HTTP route registration | `httpServer` | Medium |
| 2 | ContactWorkflowService | `contactWorkflowService` | Low |
| 3 | Keychain / secure storage | `secureStorage` | Low |
| 4 | OAuth redirect handler | `oauth` | Low |
| 5 | Electron shell/app APIs | `electron` | Low |
| 6 | Secure OAuth config | `secureConfig` | Low |

### Proposed ElectronConnectorContext (Complete)

```typescript
export interface ElectronConnectorContext extends IPluginContext {
  // --- Existing (from Story 34.2/34.3) ---
  readonly ipcFactory: IPCHandlerFactory;
  readonly settingsService: SettingsService;
  readonly suggestionRepository: AISuggestionRepository;
  readonly auditLogService: AuditLogService | null;
  readonly activityRegistryService: ActivityRegistryService | null;
  readonly db: IDatabaseAccess | null;
  readonly connectorRegistry: ConnectorRegistry;

  // --- New for LinkedIn (Story 35.1) ---
  readonly contactWorkflowService: ContactWorkflowService;
  readonly secureStorage: {
    getPassword(service: string, account: string): Promise<string | null>;
    setPassword(service: string, account: string, password: string): Promise<void>;
    deletePassword(service: string, account: string): Promise<boolean>;
  };
  readonly oauth: {
    startLoopbackServer(config?: RedirectServerConfig): Promise<string>;
    stopLoopbackServer(): void;
    registerCallback(state: string, handler: OAuthCallbackHandler): void;
    unregisterCallback(state: string): void;
    getCustomSchemeRedirectUri(): string;
    registerDeepLinkHandler(
      scheme: string,
      handler: (data: Record<string, any>) => Promise<void>
    ): void;
  };
  readonly httpServer: {
    registerRoutes(
      pathPrefix: string,
      router: (req: IncomingMessage, res: ServerResponse, url: URL) => boolean
    ): void;
    unregisterRoutes(pathPrefix: string): void;
    getPort(): number;
  };
  readonly electron: {
    openExternalUrl(url: string): Promise<void>;
    openPath(path: string): Promise<string>;
    getResourcePath(...segments: string[]): string;
    sendToRenderer(channel: string, ...args: any[]): void;
  };
  readonly secureConfig: {
    getOAuthCredential(provider: string, key: string): Promise<string | null>;
  };
}
```

### Changes Needed in OAuth Callback Server

The `oauthCallbackServer.ts` must be refactored to support dynamic route registration:

1. Replace `setLinkedinServices()` + hard-coded `routeLinkedinApi` import with a route registry
2. Add `registerRouteHandler(prefix, handler)` / `unregisterRouteHandler(prefix)` functions
3. The request handler iterates registered prefixes and delegates to the matching handler
4. LinkedIn plugin registers its routes in `onLoad()` and unregisters in `onUnload()`

This also cleans up the circular dependency where `oauthCallbackServer.ts` imports from `linkedinApiServer.ts`.

## Consequences

### Positive

- **No IPluginContext changes** — base plugin contract remains cross-platform and stable
- **ElectronConnectorContext grows incrementally** — each new plugin may add fields, but existing plugins are unaffected
- **Gmail pattern proven** — LinkedIn follows the same cast-to-ElectronConnectorContext pattern
- **Decouples OAuth server from LinkedIn** — dynamic route registration makes the server plugin-agnostic
- **Future-proof** — Apple Contacts (Epic 36) and Outlook (Epic 37) can reuse `oauth`, `secureStorage`, `electron` capabilities

### Negative

- **ElectronConnectorContext is growing** — 13 fields after LinkedIn additions (7 existing + 6 new). May want to group into sub-objects if it grows further with Epic 36
- **HTTP route registration adds complexity** — the OAuth callback server becomes a mini router framework

### Risks

- **OAuth callback server refactoring** is the only medium-effort item and the critical path for Story 35.1. If it proves tricky, the HTTP routes could temporarily stay hard-coded (with a TODO to refactor in Epic 36)
- **Deep link handler** is currently on the `OAuthRedirectHandler` singleton which is constructed very early (before `app.ready` for protocol registration). The plugin `onLoad()` runs later, so deep links arriving before plugin load need the existing pending-import queue

## Files Affected by Story 35.1

Based on this analysis, Story 35.1 will need to modify:

| File | Change |
|---|---|
| `src/plugins/core/ElectronConnectorContext.ts` | Add 6 new capability fields |
| `src/electron/oauthCallbackServer.ts` | Refactor to dynamic route registration |
| `src/main/index.ts` | Remove `setLinkedinServices()` wiring (moves to plugin) |
| `src/electron/initialization/integration-services.ts` | Remove `LinkedInService` construction, register `LinkedInPlugin` |
| `src/plugins/linkedin/` (new) | LinkedIn plugin package (mirrors `src/plugins/gmail/` structure) |
| `src/electron/linkedinApiServer.ts` | Move to `src/plugins/linkedin/` |
| `src/electron/linkedinApiHandlers.ts` | Move to `src/plugins/linkedin/` |
| `src/electron/linkedinDeepLinkHandler.ts` | Move to `src/plugins/linkedin/` |
| `src/services/kg/integrations/LinkedInService.ts` | Move to `src/plugins/linkedin/services/` |
| `src/services/kg/integrations/LinkedInApiHelpers.ts` | Move to `src/plugins/linkedin/services/` |
| `src/services/kg/integrations/connectors/LinkedInConnector.ts` | Move to `src/plugins/linkedin/` |
| `src/electron/handlers/migrated/linkedinHandlers.ts` | Move to `src/plugins/linkedin/handlers/` |
| `src/electron/validation/schemas.ts` | Extract LinkedIn schemas to `src/plugins/linkedin/validation/` |
| `src/renderer/src/services/LinkedInEnhancementService.ts` | No change (renderer-only, talks via IPC) |
| `src/renderer/src/components/ContactEnhancement/hooks/useLinkedInEventListeners.ts` | No change (renderer-only) |
| `src/services/kg/parsers/LinkedInParser.ts` | Move to `src/plugins/linkedin/` |

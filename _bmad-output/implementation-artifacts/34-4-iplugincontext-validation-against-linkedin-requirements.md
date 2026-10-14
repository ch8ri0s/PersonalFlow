# Story 34.4: IPluginContext Validation Against LinkedIn Requirements

Status: review

## Story

As a developer,
I want to validate that IPluginContext supports LinkedIn's needs before starting Epic 35,
So that LinkedIn extraction doesn't require API redesign.

## Acceptance Criteria

1. **Given** IPluginContext is implemented and Gmail is extracted **When** I analyze LinkedIn integration code **Then** I produce a gap analysis documenting:
   - Can LinkedIn's HTTP server (`linkedinApiServer.ts`) be started from `onLoad()`?
   - Does IPluginContext expose enough for LinkedIn's OAuth flow (keychain, OAuthRedirectHandler)?
   - Can LinkedIn register HTTP routes in addition to IPC handlers?
   - Any new IPluginContext methods needed?

2. **Given** gaps are identified **When** the analysis is complete **Then** a brief ADR is written to `docs/architecture-decisions/` documenting required IPluginContext changes for LinkedIn **And** the ADR is approved before Epic 35 begins

## Tasks / Subtasks

- [x] Task 1: Inventory LinkedIn's service dependencies (AC: #1)
  - [x] 1.1: Read `LinkedInService.ts` — document all imports from `src/services/**`, `src/electron/**`, `src/repositories/**`
  - [x] 1.2: Read `LinkedInApiHelpers.ts` — document keychain usage, token management
  - [x] 1.3: Read `linkedinHandlers.ts` — document IPC channel registrations and service dependencies
  - [x] 1.4: Read `linkedinApiServer.ts` — document HTTP route registrations and authentication
  - [x] 1.5: Read `linkedinApiHandlers.ts` — document handler logic and service callbacks
  - [x] 1.6: Read `oauthCallbackServer.ts` — document how LinkedIn routes are integrated into the shared OAuth server
  - [x] 1.7: Read `linkedinDeepLinkHandler.ts` — document deep link URL parsing
  - [x] 1.8: Read `OAuthRedirectHandler.ts` — document LinkedIn-specific registration
  - [x] 1.9: Read `LinkedInConnector.ts` — document IDataConnector wrapping

- [x] Task 2: Map each dependency against IPluginContext capabilities (AC: #1)
  - [x] 2.1: For each service import, check if IPluginContext (from Story 34.1) already provides it
  - [x] 2.2: For Electron-specific dependencies, determine if they can be exposed through context or need a different mechanism
  - [x] 2.3: For HTTP server/routes, determine if IPluginContext needs a route registration API
  - [x] 2.4: For OAuth/keychain, determine if these are core capabilities or plugin-injectable

- [x] Task 3: Produce gap analysis document (AC: #1)
  - [x] 3.1: List all capabilities LinkedIn needs that IPluginContext DOES provide
  - [x] 3.2: List all capabilities LinkedIn needs that IPluginContext DOES NOT provide
  - [x] 3.3: For each gap, propose a solution (extend IPluginContext, provide via adapter, or restructure LinkedIn code)
  - [x] 3.4: Estimate effort for each gap resolution

- [x] Task 4: Write ADR (AC: #2)
  - [x] 4.1: Create `docs/architecture-decisions/plugin-api-linkedin-gaps.md`
  - [x] 4.2: Document context, decision, consequences
  - [x] 4.3: List proposed IPluginContext extensions with interface signatures
  - [x] 4.4: Document any changes needed to the shared OAuth server architecture

## Dev Notes

### This is a Research/Analysis Story — Not a Code Story

This story produces ONE artifact: an ADR at `docs/architecture-decisions/plugin-api-linkedin-gaps.md`. No production code changes. The ADR must be reviewed and approved before Epic 35 begins.

### Prerequisites

All three previous stories must be complete:

- **Story 34.1**: Plugin Core Infrastructure (IPluginContext defined)
- **Story 34.2**: Gmail Plugin Extraction (first plugin proven)
- **Story 34.3**: End-to-End Validation (Gmail plugin verified working)

### LinkedIn Integration Architecture — Key Differences from Gmail

LinkedIn is significantly more complex than Gmail for plugin extraction:

| Aspect      | Gmail                           | LinkedIn                                                   |
| ----------- | ------------------------------- | ---------------------------------------------------------- |
| Transport   | IPC only                        | IPC (13 channels) + HTTP (7 routes)                        |
| HTTP Server | None                            | `linkedinApiServer.ts` serves Chrome extension API         |
| OAuth       | OAuthRedirectHandler + callback | OAuthRedirectHandler + deep link handler + callback server |
| Clients     | Electron app only               | Electron app + Chrome extension                            |
| Auth token  | Session-based                   | Per-session `X-PF-Token` for extension                     |
| Deep links  | None                            | `com.personalflow.app://linkedin/import?data=...`          |

### LinkedIn File Inventory (16 files across 5 layers)

**Service layer** (3 files):

- `src/services/kg/integrations/LinkedInService.ts` — OAuth2 flow, token management, profile enrichment
- `src/services/kg/integrations/LinkedInApiHelpers.ts` — API calls, keychain storage, token refresh
- `src/services/kg/integrations/connectors/LinkedInConnector.ts` — IDataConnector wrapper

**Electron/IPC layer** (5 files):

- `src/electron/handlers/migrated/linkedinHandlers.ts` — 13 IPC channels via factory pattern
- `src/electron/linkedinApiServer.ts` — HTTP routes for Chrome extension (7 endpoints)
- `src/electron/linkedinApiHandlers.ts` — Handler logic with Zod validation
- `src/electron/linkedinDeepLinkHandler.ts` — Deep link URL parsing
- `src/electron/oauthCallbackServer.ts` — Shared OAuth + LinkedIn HTTP server (routes `/api/linkedin/*`)

**OAuth layer** (1 file, shared):

- `src/electron/oauth/OAuthRedirectHandler.ts` — Singleton, registers LinkedIn import handler

**Initialization** (2 files):

- `src/electron/initialization/integration-services.ts` — Constructs `new LinkedInService(entityService, settingsService)`
- `src/main/index.ts` — Wires LinkedIn service callbacks into `oauthCallbackServer` via `setLinkedinServices()`

**Validation** (1 file, shared):

- `src/electron/validation/schemas.ts` — 12 LinkedIn Zod schemas under `schemas.linkedIn`

**Renderer** (2 files):

- `src/renderer/src/services/LinkedInEnhancementService.ts` — Frontend IPC calls
- `src/renderer/src/components/ContactEnhancement/hooks/useLinkedInEventListeners.ts`

**Parser** (1 file):

- `src/services/kg/parsers/LinkedInParser.ts`

### Known IPluginContext Gaps to Investigate

Based on the dependency analysis, these are the likely gaps:

#### Gap 1: HTTP Route Registration

**Problem**: LinkedIn's `linkedinApiServer.ts` serves HTTP routes via `oauthCallbackServer.ts`. IPluginContext (Story 34.1) only supports IPC handler registration.
**Question**: Should IPluginContext provide `registerHttpRoutes()` or should the shared server delegate routes to plugins?

#### Gap 2: OAuthRedirectHandler Access

**Problem**: `LinkedInService.ts` imports `OAuthRedirectHandler` singleton directly (line 17). This is an Electron-specific dependency that won't work through the type-only plugin boundary.
**Question**: Should IPluginContext expose OAuth capabilities (`startOAuthFlow()`, `registerDeepLinkHandler()`)? Or should OAuthRedirectHandler be available as a host capability?

#### Gap 3: Keychain Access

**Problem**: `LinkedInApiHelpers.ts` imports `keychain` utility for token storage. This is a system-level capability.
**Question**: Should IPluginContext expose `secureStorage.get()` / `secureStorage.set()`?

#### Gap 4: Service Callback Wiring

**Problem**: `main/index.ts` wires LinkedIn service callbacks (createContact, searchByLinkedinUrl, searchByName, updateContact) into `oauthCallbackServer.ts` via `setLinkedinServices()`. This happens at app startup, outside any service layer.
**Question**: Can this wiring move into the plugin's `onLoad()`? Does IPluginContext need `contactWorkflowService` and `searchService`?

#### Gap 5: Deep Link Handler Registration

**Problem**: `OAuthRedirectHandler.registerLinkedinImportHandler()` registers a handler for `com.personalflow.app://linkedin/import` deep links. This is wired in `main/index.ts`.
**Question**: Should IPluginContext expose `registerDeepLinkScheme(scheme, handler)`?

#### Gap 6: Browser Shell Access

**Problem**: `LinkedInService.ts` uses `electron.shell.openExternal()` to open OAuth URLs in the default browser.
**Question**: Should IPluginContext expose `openExternalUrl(url)` or is this already available?

#### Gap 7: Additional Service Dependencies

**Problem**: LinkedIn handlers use `services.kgContactWorkflowService` and `services.kgSearchService` — not in Story 34.1's IPluginContext.
**Question**: Gmail already surfaced that IPluginContext needs `AISuggestionRepository`, `AuditLogService`, `ActivityRegistryService`. LinkedIn adds `ContactWorkflowService` and `SearchService`. Should IPluginContext grow or should there be an `ElectronPluginContext` extension?

### ADR Template

```markdown
# ADR: IPluginContext Extensions for LinkedIn Plugin Extraction

## Status

Proposed

## Context

Story 34.4 gap analysis found N capabilities that IPluginContext (defined in Story 34.1)
does not provide but LinkedIn requires...

## Decision

[Extend IPluginContext / Create ElectronPluginContext / Restructure LinkedIn code]

## Consequences

- Positive: [...]
- Negative: [...]
- Risks: [...]

## Interface Changes

[TypeScript interface definitions for proposed changes]
```

### Test Files (7 files)

- `tests/unit/handlers/linkedinHandlers.test.ts`
- `tests/unit/handlers/linkedinApiHandlers.test.ts`
- `tests/unit/handlers/linkedinApiServer.test.ts`
- `tests/unit/electron/linkedinDeepLink.test.ts`
- `tests/unit/electron/linkedinApiServer.test.ts`
- `tests/integration/linkedinApi.integration.test.ts`
- `tests/integration/handlers/linkedin-handlers-integration.test.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-34-plugin-core-gmail.md#Story 34.4] — Story requirements
- [Source: _bmad-output/implementation-artifacts/34-1-plugin-core-infrastructure.md] — IPluginContext definition
- [Source: _bmad-output/implementation-artifacts/34-2-gmail-plugin-extraction.md] — Gmail extraction (IPluginContext gaps identified)
- [Source: src/services/kg/integrations/LinkedInService.ts] — LinkedIn OAuth service
- [Source: src/services/kg/integrations/LinkedInApiHelpers.ts] — API helpers with keychain
- [Source: src/electron/linkedinApiServer.ts] — HTTP routes for Chrome extension
- [Source: src/electron/oauthCallbackServer.ts] — Shared OAuth + LinkedIn HTTP server
- [Source: src/electron/oauth/OAuthRedirectHandler.ts] — OAuth redirect handler (singleton)
- [Source: src/electron/linkedinDeepLinkHandler.ts] — Deep link parsing
- [Source: src/main/index.ts] — LinkedIn service callback wiring (lines 257-291)
- [Source: docs/architecture-decisions/plugin-architecture-analysis.md] — Prior ADR on plugin approach

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

None — research/analysis story, no code changes or test failures.

### Completion Notes List

- Read all 9 LinkedIn source files (3 service layer, 5 electron/IPC layer, 1 connector)
- Read all 4 plugin infrastructure files (types.ts, ElectronConnectorContext.ts, PluginContextFactory.ts, PluginRegistry.ts)
- Read Gmail plugin (index.ts) as reference for proven extraction pattern
- Read main/index.ts wiring (setLinkedinServices, startOAuthCallbackServer)
- Read integration-services.ts initialization flow
- Mapped all LinkedIn dependencies against IPluginContext (7 satisfied) and ElectronConnectorContext (7 satisfied)
- Identified 6 gaps requiring new ElectronConnectorContext fields: httpServer, contactWorkflowService, secureStorage, oauth, electron, secureConfig
- Produced ADR with full interface signatures for all proposed extensions
- Documented OAuth callback server refactoring requirement (medium effort, critical path)
- Documented 16 files affected by Story 35.1 extraction

### Implementation Plan

N/A — research/analysis story. No production code changes.

### File List

- `docs/architecture-decisions/plugin-api-linkedin-gaps.md` (NEW) — ADR documenting IPluginContext gaps and proposed extensions

### Change Log

- 2026-04-14: Completed gap analysis and ADR for LinkedIn plugin extraction (Story 34.4)

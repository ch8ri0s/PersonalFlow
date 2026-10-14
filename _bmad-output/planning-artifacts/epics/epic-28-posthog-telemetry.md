---
epicNumber: 28
title: 'PostHog Telemetry Integration'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 28: PostHog Telemetry Integration

Users who opt in to anonymous usage analytics via the Privacy Settings toggle get their consent honored end-to-end — PostHog initializes when enabled, shuts down when disabled, and the frontend can instrument feature usage through a working analytics pipeline. No data leaves the device unless the user has explicitly opted in. Telemetry is OFF by default.

**Architecture:** TelemetryService (consent authority) → PostHogService (dumb pipe provider). Single consent source via Setting entity. PostHog SDK lazy-loaded only on opt-in. Frontend never touches PostHog directly — events flow through IPC `analytics:*` channels.

**FRs covered:** FR67 (end-to-end implementation), NFR-S4, NFR-S10
**Depends on:** Epic 6 (Stories 6.10, 6.11 — telemetry toggle UI and no-third-party guarantees already implemented)

### Story 28.1: Strip PostHogService to Dumb Pipe

As a developer,
I want PostHogService to be a minimal analytics provider with no consent logic,
So that consent responsibility is cleanly separated from the analytics transport.

**Acceptance Criteria:**

**Given** the PostHogService class exists
**When** it is refactored
**Then** it exposes exactly 4 public methods: `start(apiKey, host)`, `stop()`, `capture(event, properties)`, `identify(userId, properties)`
**And** the constructor performs zero network activity and does not import `posthog-node`
**And** `start()` lazy-loads `posthog-node`, creates the client, and returns a `ServiceResult<boolean>` indicating success/failure
**And** `stop()` destroys the client without flushing the event queue (no data sent after stop)
**And** `capture()` and `identify()` are no-ops when the client is not started
**And** all `Consent` entity logic (`checkOrCreateConsent`, `hasConsent`, `revokeConsent`) is deleted
**And** auto-granted consent creation is removed entirely
**And** existing unit tests are updated to match the new 4-method API

---

### Story 28.2: Wire TelemetryService as Consent Authority over PostHogService

As a user,
I want the telemetry toggle in Privacy Settings to actually control whether PostHog runs,
So that my consent decision is honored end-to-end.

**Acceptance Criteria:**

**Given** TelemetryService exists and manages the `telemetry_enabled` Setting entity
**When** `setTelemetryEnabled(true)` is called
**Then** TelemetryService retrieves the PostHog API key from SecureConfigService
**And** if an API key exists, it calls `PostHogService.start(apiKey, host)`
**And** if no API key exists, the Setting is still saved but TelemetryService returns a status indicating `providerConfigured: false`
**And** the audit log records the consent change

**Given** `setTelemetryEnabled(false)` is called
**When** PostHogService is currently running
**Then** TelemetryService calls `PostHogService.stop()` (which discards the queue, sends zero additional events)
**And** the Setting entity is updated to `telemetry_enabled = false`
**And** the audit log records the revocation

**Given** the application starts
**When** both TelemetryService and PostHogService are initialized
**Then** a boot-time reconciliation checks: if `telemetry_enabled = true` AND API key exists, call `PostHogService.start()`
**And** if `telemetry_enabled = false` or no Setting exists, PostHogService remains stopped
**And** the app starts normally without network access — PostHog is not loaded if consent is off

**Given** TelemetryService is constructed
**When** it receives its dependencies
**Then** it accepts a PostHogService reference via constructor injection
**And** service initialization passes PostHogService to TelemetryService

---

### Story 28.3: Fix Analytics IPC Bridge and Preload

As a user,
I want frontend analytics events to reach PostHog when I've opted in,
So that my usage data is actually collected as promised.

**Acceptance Criteria:**

**Given** the preload script exposes IPC channels
**When** the analytics channels are defined
**Then** `analytics:getStatus`, `analytics:track`, `analytics:page`, and `analytics:flush` are exposed via `window.kg.invoke()`
**And** no PostHog-specific channels exist (delete any `posthogGetStatus`, `posthogTrackEvent` etc.)

**Given** `analyticsHandlers.ts` checks consent before tracking
**When** it verifies consent status
**Then** it calls `TelemetryService.isTelemetryEnabled()` (reads the Setting entity)
**And** it does NOT check `Consent` entities directly (single source of truth)

**Given** `analytics:getStatus` is called
**When** the handler returns the status
**Then** the response contains `{ enabled: boolean, providerConfigured: boolean }` only
**And** the API key is never included in the IPC response (never crosses the process boundary)

**Given** the `usePostHogAnalytics` hook exists
**When** the codebase is cleaned up
**Then** the hook is deleted (both `src/renderer/src/hooks/usePostHogAnalytics.ts` and `src/renderer/src/hooks/app/usePostHogAnalytics.ts`)
**And** all files importing `usePostHogAnalytics` are identified and updated (verified by grep showing zero remaining imports)
**And** all imports are replaced with direct `window.kg.invoke('analytics:track', ...)` calls or a simplified `useAnalytics` hook that uses the `analytics:*` IPC channels

---

### Story 28.4: Privacy Settings Provider Status Indicator

As a user,
I want to see whether the analytics provider is properly configured when I enable telemetry,
So that I know if my opt-in is actually working.

**Acceptance Criteria:**

**Given** I am in Settings > Privacy > Telemetry
**When** I toggle telemetry ON and the PostHog API key is configured
**Then** the status badge shows "Enabled" (existing behavior)
**And** a subtle indicator confirms the analytics provider is active

**Given** I toggle telemetry ON but no PostHog API key is configured
**When** the toggle saves successfully
**Then** I see a warning: "Telemetry enabled but analytics provider not configured"
**And** the Setting is saved as `telemetry_enabled = true` (user intent is preserved)

**Given** I toggle telemetry OFF
**When** the change is saved
**Then** the status badge shows "Disabled"
**And** no warning is shown regardless of API key status

**Given** the analytics status is fetched via IPC
**When** the response is rendered
**Then** no API key, host URL, or provider credentials are displayed in the UI

---

### Story 28.5: Verification — Zero Network Calls When Telemetry Disabled

As a user,
I want proof that no analytics data leaves my device when telemetry is off,
So that I can trust the privacy guarantee.

**Acceptance Criteria:**

**Given** telemetry is disabled (default state)
**When** the app runs and I use features (navigate, create contacts, search)
**Then** zero HTTP requests are made to PostHog endpoints (or any analytics endpoint)
**And** this is verified by an integration test that monitors outbound network calls

**Given** telemetry is enabled and I use features
**When** I then disable telemetry
**Then** `PostHogService.stop()` is called, which destroys the client without flushing
**And** zero additional events are sent after the toggle is turned off
**And** this is verified by a test confirming no flush on revocation

**Given** the app starts without network connectivity
**When** telemetry is disabled
**Then** the app starts normally with zero errors related to PostHog or analytics
**And** no PostHog SDK is loaded into memory

**Given** a test environment with a real PostHogService instance
**When** an integration test enables telemetry and captures events
**Then** the test uses HTTP-level interception (e.g., `nock`) to verify `posthog-node` SDK sends correct `capture()` calls with expected payload structure — the SDK itself is NOT mocked
**And** when telemetry is disabled, the SDK client is destroyed and subsequent captures are no-ops

**Tasks:**

- [ ] 4.1: Add `centerEntityId` and `depth` params to `kg:graph:visualize` handler
- [ ] 4.2: Implement entity-centered mode in `GraphVisualizationService`
- [ ] 4.3: Update `KnowledgeGraphView` entity-centered mode to use backend endpoint
- [ ] 4.4: Verify center node marking and sizing behavior preserved
- [ ] 4.5: Write integration test confirming <100ms for depth-2
- [ ] 4.6: Compare frontend perf measurements with Story 27.1 baseline

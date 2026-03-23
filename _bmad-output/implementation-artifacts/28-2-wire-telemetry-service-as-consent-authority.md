# Story 28.2: Wire TelemetryService as Consent Authority over PostHogService

Status: done

## Story

As a user,
I want the telemetry toggle in Privacy Settings to actually control whether PostHog runs,
so that my consent decision is honored end-to-end.

## Acceptance Criteria

1. When `setTelemetryEnabled(true)` is called, TelemetryService retrieves PostHog API key from SecureConfigService via `getOAuthCredential('posthog', 'api_key')`. If key exists, calls `PostHogService.start(apiKey, host)`. If no key, saves Setting entity but returns `provider_configured: false`. Audit log records change.
2. When `setTelemetryEnabled(false)` is called and PostHog is running, TelemetryService calls `PostHogService.stop()` (discards queue, zero additional events). Setting entity updated. Audit log records revocation.
3. Boot-time reconciliation: on app start, if `telemetry_enabled = true` AND API key exists, call `PostHogService.start()`. If false or no Setting entity exists, PostHog remains stopped. App starts normally without network when consent is off.
4. TelemetryService accepts PostHogService reference via constructor injection. Service initialization in `integration-services.ts` passes PostHogService to TelemetryService.

## Tasks / Subtasks

### Task 1: Extend TelemetryService constructor to accept PostHogService and SecureConfigService (AC-4)

**File**: `src/services/kg/privacy/TelemetryService.ts`

- Add two new optional constructor parameters after `auditLogService`:
  - `private postHogService?: PostHogService` (import type from `../integrations/PostHogService`)
  - `private secureConfigService?: SecureConfigService` (import type from `../SecureConfigService`)
- Both are optional to preserve backward compatibility with existing tests and the lazy-creation pattern in `privacyHandlers.ts`.
- Add a `private provider_running: boolean = false` field to track whether PostHog has been started by this service.

### Task 2: Add private helper to retrieve PostHog credentials (AC-1, AC-3)

**File**: `src/services/kg/privacy/TelemetryService.ts`

- Add method `private async getPostHogCredentials(): Promise<{ api_key: string; host: string } | null>`.
- Calls `this.secureConfigService.getOAuthCredential('posthog', 'api_key')` — returns `string | null` (synchronous under the hood for posthog provider, see `SecureConfigService.getServiceProviderCredential` line 220).
- Calls `this.secureConfigService.getOAuthCredential('posthog', 'host')` — defaults to `'https://app.posthog.com'` if null.
- Returns `null` if `secureConfigService` is not injected or `api_key` is null.

### Task 3: Modify `setTelemetryEnabled()` to start/stop PostHogService (AC-1, AC-2)

**File**: `src/services/kg/privacy/TelemetryService.ts`

- After the existing Setting entity create/update logic (line 134) and before `logConsentChange` (line 136):
  - If `enabled === true` and `this.postHogService` exists:
    - Call `getPostHogCredentials()`.
    - If credentials exist, call `this.postHogService.start(api_key, host)`. Set `this.provider_running = true`.
    - If no credentials, set `provider_running = false`.
  - If `enabled === false` and `this.postHogService` exists and `this.provider_running`:
    - Call `this.postHogService.stop()`. Set `this.provider_running = false`.
- Extend the returned `TelemetryStatus` interface to include `provider_configured?: boolean`.
- Return `provider_configured: false` when enabling but no API key is found.
- Wrap PostHog start/stop calls in try/catch — log errors but do not fail the main operation (same pattern as `logConsentChange`).

### Task 4: Add boot-time reconciliation in `initializeService()` (AC-3)

**File**: `src/services/kg/privacy/TelemetryService.ts`

- Replace the empty `initializeService()` (line 94-96) with reconciliation logic:
  1. Call `this.isTelemetryEnabled()`.
  2. If `success && data === true`:
     - Call `getPostHogCredentials()`.
     - If credentials exist, call `this.postHogService.start(api_key, host)`. Set `provider_running = true`.
     - If no credentials, log info: "Telemetry enabled but PostHog API key not configured".
  3. If false or no setting, do nothing (PostHog stays stopped).
- Guard all of this behind `if (this.postHogService && this.secureConfigService)` — if not injected, skip reconciliation silently.
- Wrap in try/catch — boot must not fail due to telemetry issues.

### Task 5: Wire PostHogService and SecureConfigService into TelemetryService at initialization (AC-4)

**File**: `src/electron/handlers/migrated/privacyHandlers.ts`

- In the `getTelemetryService()` lazy factory (lines 85-99):
  - Create a `SecureConfigService` instance: `new SecureConfigService(services.db)`.
  - Pass `services.postHogAnalyticsService` (the PostHogService on the Services interface) and the `SecureConfigService` to the TelemetryService constructor.
  - Updated call: `new TelemetryService(services.db, services.kgEntityService, getAuditLogService(), services.postHogAnalyticsService, secureConfigService)`.
- After constructing TelemetryService, call `telemetryService.initialize()` to trigger boot-time reconciliation. This is `await`-ed inside the async handler, which is fine since `getTelemetryService()` is called lazily on first IPC request.

**Important**: The `getTelemetryService()` function is synchronous today. It must become async (returning `Promise<TelemetryService>`) or use an initialization flag pattern. The cleanest approach is to call `initialize()` once and cache the promise, since all handler callbacks are already async.

### Task 6: Update the `setTelemetryEnabled` IPC handler response (AC-1)

**File**: `src/electron/handlers/migrated/privacyHandlers.ts`

- The handler at line 273-286 already returns the `ServiceResult<TelemetryStatus>` from `setTelemetryEnabled()`.
- No handler changes needed if TelemetryStatus interface gains `provider_configured` — it flows through automatically.

### Task 7: Ensure shutdown sequence stops PostHog via TelemetryService (AC-2)

**File**: `src/electron/serviceManager.ts`

- In `shutdownIntegrationServices()` (lines 333-346), the existing `postHogAnalyticsService.flush()` call remains correct — Story 28.1 will replace `flush()` with `stop()` on PostHogService.
- No changes needed here for 28.2 specifically, but verify that `PostHogService.stop()` (from 28.1) is idempotent — calling `stop()` when already stopped must be a no-op.

### Task 8: Unit tests for TelemetryService consent authority (AC-1, AC-2, AC-3, AC-4)

**File**: `tests/unit/services/privacy/TelemetryService.test.ts` (new file)

Write unit tests covering:

1. **Constructor injection**: TelemetryService accepts PostHogService and SecureConfigService as optional params.
2. **setTelemetryEnabled(true) with API key**: Verifies `PostHogService.start(apiKey, host)` is called.
3. **setTelemetryEnabled(true) without API key**: Verifies `PostHogService.start()` is NOT called, response includes `provider_configured: false`.
4. **setTelemetryEnabled(false) when running**: Verifies `PostHogService.stop()` is called.
5. **setTelemetryEnabled(false) when already stopped**: Verifies `PostHogService.stop()` is NOT called (no double-stop).
6. **Boot reconciliation — enabled + key exists**: `initializeService()` calls `PostHogService.start()`.
7. **Boot reconciliation — enabled + no key**: `initializeService()` does NOT call `PostHogService.start()`, logs warning.
8. **Boot reconciliation — disabled**: `initializeService()` does NOT call `PostHogService.start()`.
9. **Boot reconciliation — no PostHogService injected**: `initializeService()` completes without error (backward compat).
10. **PostHogService.start() failure**: Error is caught and logged, setting is still saved, operation succeeds.

Mock setup:

- Mock `PostHogService` with `start: vi.fn()`, `stop: vi.fn()` (the 28.1 dumb-pipe interface).
- Mock `SecureConfigService` with `getOAuthCredential: vi.fn()`.
- Mock `EntityServiceFacade` with `queryEntities`, `createEntity`, `updateEntity`.
- Mock `AuditLogService` with `logEvent: vi.fn()`.

### Task 9: Update existing handler tests (AC-1, AC-4)

**File**: `tests/unit/handlers/privacyHandlers.telemetry.test.ts`

- Add `postHogAnalyticsService` to `mockServices` with `start: vi.fn()`, `stop: vi.fn()`.
- Add test: "setTelemetryEnabled(true) triggers PostHogService.start via TelemetryService".
- Add test: "setTelemetryEnabled(false) triggers PostHogService.stop via TelemetryService".

## Dev Notes

### Architecture

TelemetryService is the SOLE consent authority. PostHogService (after Story 28.1 refactoring) is a dumb pipe with exactly 4 methods: `start(apiKey, host)`, `stop()`, `capture(event, properties)`, `identify(distinctId, properties)`. TelemetryService controls PostHogService's lifecycle — no other code path may call `start()` or `stop()` on PostHogService.

### Current PostHogService state (pre-28.1)

The current `PostHogService` (399 lines) is a monolith that manages its own consent via Consent entities, checks consent on every track call, and self-initializes with SecureConfigService. Story 28.1 will strip it to the 4-method dumb pipe. Story 28.2 assumes 28.1 is complete.

### SecureConfigService credential access

`SecureConfigService.getOAuthCredential('posthog', 'api_key')` calls `getPostHogCredential()` (line 251) which reads from `process.env.POSTHOG_API_KEY`. This is synchronous but the method signature is `async` for consistency with OAuth providers. The host defaults to `process.env.POSTHOG_HOST` or null.

### Boot reconciliation timing

The `initializeService()` method runs when `TelemetryService.initialize()` is called. Currently, TelemetryService is lazily created in `privacyHandlers.ts` `getTelemetryService()` on first IPC call — NOT at app boot. For boot-time reconciliation to work, the service must be eagerly initialized. Two options:

- **Option A (recommended)**: Call `getTelemetryService()` once during `registerPrivacyHandlers()` to trigger initialization. This is simple but makes handler registration async.
- **Option B**: Move TelemetryService construction into `initializeIntegrationServices()` in `integration-services.ts` alongside PostHogService, and pass it through the Services object. This is cleaner architecturally but requires adding `telemetryService` to the `Services` interface.

Recommendation: Option B — add TelemetryService to the Services interface in `src/types/serviceManager.ts` as `telemetryService: any | null`, construct it in `integration-services.ts` after PostHogService, and reference it in `privacyHandlers.ts` via `services.telemetryService`.

### Lazy factory conversion

If staying with Option A, `getTelemetryService()` in `privacyHandlers.ts` must handle async initialization. Pattern:

```typescript
let telemetryInitPromise: Promise<TelemetryService> | null = null;

async function getTelemetryService(): Promise<TelemetryService> {
  if (telemetryService) return telemetryService;
  if (telemetryInitPromise) return telemetryInitPromise;
  telemetryInitPromise = (async () => {
    const svc = new TelemetryService(/* ... */);
    await svc.initialize();
    telemetryService = svc;
    return svc;
  })();
  return telemetryInitPromise;
}
```

All handler callbacks already use `await`, so replacing `getTelemetryService()` with `await getTelemetryService()` is safe.

### Idempotency requirements

- `PostHogService.start()` when already started: must be a no-op (28.1 responsibility).
- `PostHogService.stop()` when already stopped: must be a no-op (28.1 responsibility).
- `TelemetryService.setTelemetryEnabled(true)` when already enabled: updates timestamp, calls `start()` (which is a no-op if running).

### No changes to preload/security.ts

All IPC channels used are existing `kg:privacy:*` channels already in the allowlist. No new channels are introduced.

### Project Structure Notes

```
src/services/kg/privacy/TelemetryService.ts     # Primary edit — constructor, setTelemetryEnabled, initializeService
src/services/kg/integrations/PostHogService.ts   # Read-only (28.1 refactors this)
src/services/kg/SecureConfigService.ts           # Read-only (credential retrieval)
src/electron/handlers/migrated/privacyHandlers.ts # Wire PostHogService + SecureConfigService into TelemetryService
src/electron/serviceManager.ts                   # Verify shutdown sequence (likely no changes)
src/electron/initialization/integration-services.ts # Optionally move TelemetryService here (Option B)
src/types/serviceManager.ts                      # Optionally add telemetryService field (Option B)
tests/unit/services/privacy/TelemetryService.test.ts # New test file
tests/unit/handlers/privacyHandlers.telemetry.test.ts # Update existing tests
```

### References

- Story 28.1: Refactor PostHogService to 4-Method Dumb Pipe (prerequisite)
- Story 6-10: No Telemetry by Default (original telemetry story)
- `SecureConfigService.getOAuthCredential()` — lines 180-199
- `PostHogService.initialize()` — lines 38-70 (current; will be replaced by `start()` in 28.1)
- `TelemetryService.setTelemetryEnabled()` — lines 122-151
- `privacyHandlers.ts` `getTelemetryService()` — lines 85-99
- `integration-services.ts` PostHogService construction — line 78

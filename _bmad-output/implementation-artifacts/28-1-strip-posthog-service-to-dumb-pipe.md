# Story 28.1: Strip PostHogService to Dumb Pipe

Status: done

## Story

As a developer,
I want PostHogService to be a minimal analytics provider with no consent logic,
so that consent responsibility is cleanly separated from the analytics transport.

## Acceptance Criteria

1. **AC-1: Exactly 4 public methods**
   - Given PostHogService exists,
   - When a developer inspects the class,
   - Then it exposes exactly: `start(api_key, host)`, `stop()`, `capture(event, properties)`, `identify(user_id, properties)`.

2. **AC-2: Constructor performs zero network activity**
   - Given PostHogService is instantiated,
   - When the constructor runs,
   - Then no `posthog-node` import occurs at the top level and no HTTP requests are made.

3. **AC-3: `start()` lazy-loads posthog-node**
   - Given PostHogService has been constructed but not started,
   - When `start(api_key, host)` is called,
   - Then `posthog-node` is dynamically imported, the client is created, and a `ServiceResult<boolean>` is returned indicating success/failure.

4. **AC-4: `stop()` destroys client without flushing**
   - Given PostHogService has a running client,
   - When `stop()` is called,
   - Then the client reference is nulled without calling `client.shutdown()` (no data sent after stop).

5. **AC-5: `capture()` and `identify()` are no-ops when not started**
   - Given PostHogService has not been started (or has been stopped),
   - When `capture()` or `identify()` is called,
   - Then the call returns immediately without error.

6. **AC-6: All Consent entity logic deleted**
   - Given the refactored PostHogService,
   - When reviewing the code,
   - Then `checkOrCreateConsent`, `hasConsent`, `revokeConsent` methods and all Consent entity queries are absent.

7. **AC-7: Auto-granted consent creation removed**
   - Given PostHogService is started,
   - When the client initializes successfully,
   - Then no Consent entity is created in the Knowledge Graph.

8. **AC-8: Unit tests match new 4-method API**
   - Given the existing test file for PostHogService,
   - When all tests pass,
   - Then tests validate `start`, `stop`, `capture`, `identify` — and no consent-related tests remain in PostHogService tests.

## Tasks / Subtasks

### Task 1: Rewrite PostHogService to dumb pipe (AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7)

**File**: `src/services/kg/integrations/PostHogService.ts`

**Current state** (399 lines): The class has 14 fields, a constructor that takes `EntityService` + `SettingsService`, and 11 methods including `initialize()`, `checkOrCreateConsent()`, `revokeConsent()`, `hasConsent()`, `trackEntityEvent()`, `trackRelationshipEvent()`, `trackSearchEvent()`, `trackPageView()`, `trackEvent()`, `setUser()`, `flush()`, `isEnabled()`.

**Target state** (~60 lines): The class has 1 field (`client: PostHog | null`), a zero-arg constructor, and exactly 4 methods.

#### Subtask 1.1: Delete all imports except logger

- Remove: `import { PostHog } from 'posthog-node'` (top-level import — AC-2)
- Remove: `import type { EntityType, EntityService } from '../EntityService.types'`
- Remove: `import type { SettingsService } from '../SettingsService'`
- Remove: `import { SecureConfigService } from '../SecureConfigService'`
- Keep: `import { logger } from '../../../utils/logger'`
- Add: `import type { ServiceResult } from '../../../utils/ServiceResultBuilder'`

#### Subtask 1.2: Rewrite the class body

Replace the entire class with:

```typescript
export class PostHogService {
  private client: any | null = null;

  /**
   * Lazy-load posthog-node and create the client.
   * Returns ServiceResult<boolean> indicating success/failure.
   */
  async start(api_key: string, host: string): Promise<ServiceResult<boolean>> {
    try {
      const { PostHog } = await import('posthog-node');
      this.client = new PostHog(api_key, { host });
      logger.info('PostHogService started');
      return { success: true, data: true };
    } catch (error) {
      logger.error('PostHogService failed to start', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to start PostHog',
      };
    }
  }

  /**
   * Destroy the client without flushing the event queue.
   * No data is sent after stop.
   */
  stop(): void {
    this.client = null;
    logger.info('PostHogService stopped');
  }

  /**
   * Capture an analytics event. No-op when client is not started.
   */
  capture(event: string, properties?: Record<string, any>): void {
    if (!this.client) return;
    try {
      this.client.capture({
        distinctId: 'app',
        event,
        properties,
      });
    } catch (error) {
      logger.error('PostHogService capture error', error as Error);
    }
  }

  /**
   * Identify a user. No-op when client is not started.
   */
  identify(user_id: string, properties?: Record<string, any>): void {
    if (!this.client) return;
    try {
      this.client.identify({
        distinctId: user_id,
        properties,
      });
    } catch (error) {
      logger.error('PostHogService identify error', error as Error);
    }
  }
}
```

**Key design decisions**:

- `capture()` uses a hard-coded `distinctId: 'app'` as a default. The calling TelemetryService (Story 28.2) will set the real distinct ID via properties or call `identify()` first. Alternatively, `capture` could accept `distinct_id` as a parameter — consult with architect.
- `stop()` does NOT call `client.shutdown()` because that flushes the queue (AC-4). It simply drops the reference.
- `client` is typed `any` to avoid importing `PostHog` type at the top level. The dynamic import handles typing at runtime.

#### Subtask 1.3: Verify no Consent logic remains (AC-6, AC-7)

After rewrite, confirm the file does NOT contain:

- `checkOrCreateConsent`
- `hasConsent`
- `revokeConsent`
- `EntityService`
- `SettingsService`
- `SecureConfigService`
- `consentChecked`
- `Consent` (as entity type)
- `auto_granted`

### Task 2: Update constructor call site (AC-2)

**File**: `src/electron/initialization/integration-services.ts` (line 78)

**Current**: `const postHogService = new PostHogService(kgEntityService, kgSettingsService);`

**Change to**: `const postHogService = new PostHogService();`

The zero-arg constructor no longer needs `EntityService` or `SettingsService`.

**Note**: The service is assigned to `postHogAnalyticsService` in `serviceInitialization.ts` (line 301): `postHogAnalyticsService: postHogService as any`. This mapping stays — it is just a field name in the Services object.

### Task 3: Update serviceInitialization.ts parameter type (AC-2)

**File**: `src/electron/serviceInitialization.ts` (line 222)

In the `createServicesObject` function parameter type, `postHogService: PostHogService` stays but the import of `PostHogService` is already present (line 47). No change needed to the import. However, verify the function still passes PostHogService through correctly after removing its constructor args from integration-services.ts.

### Task 4: Update the PostHogAnalyticsService interface (AC-1)

**File**: `src/types/services.ts` (lines 900-935)

**Current**: The `PostHogAnalyticsService` interface has `trackEvent`, `trackPageView`, `trackBatch`, `identifyUser`, `setOrganizationContext`, `isFeatureEnabled`, `flush`, `reloadSettings`, `disableAnalytics`, `track` methods.

**Change**: Replace with an interface matching the new 4-method API:

```typescript
export interface PostHogAnalyticsService {
  start(api_key: string, host: string): Promise<ServiceResult<boolean>>;
  stop(): void;
  capture(event: string, properties?: Record<string, any>): void;
  identify(user_id: string, properties?: Record<string, any>): void;
}
```

Remove `extends BaseService` since this is no longer a lifecycle-managed service (no `initialize`/`shutdown`).

### Task 5: Update analyticsHandlers.ts to use new API (AC-1)

**File**: `src/electron/handlers/migrated/analyticsHandlers.ts`

The analytics handlers currently call `postHogAnalyticsService.trackPageView()`, `postHogAnalyticsService.trackEvent()`, and `postHogAnalyticsService.flush()`. These methods no longer exist.

**Changes**:

- **`analytics:page` handler** (line 82): Replace `postHogService.trackPageView(userId, params.page, params.properties)` with `postHogService.capture('$pageview', { $current_url: params.page, ...params.properties })`.

- **`analytics:track` handler** (line 129): Replace `postHogService.trackEvent(userId, params.event, params.properties)` with `postHogService.capture(params.event, params.properties)`.

- **`analytics:flush` handler** (lines 247-250): The `flush()` method no longer exists. Either:
  - (a) Return `{ flushed: false, reason: 'Flush not supported in dumb pipe mode' }`, or
  - (b) Remove the flush handler entirely (may break frontend — prefer option a for now).

- **`analytics:setConsent` handler** (line 220-221): The `postHogAnalyticsService.flush()` call on consent revocation must be removed or guarded. Since PostHogService no longer has `flush()`, remove the call. The TelemetryService (Story 28.2) will handle stop-on-revoke.

**Important**: The consent logic in analyticsHandlers.ts (`checkConsentStatus`, `updateConsentEntity`) is NOT part of PostHogService and should remain. That logic belongs to the handler layer (or will move to TelemetryService in Story 28.2). Do NOT delete it here.

### Task 6: Update serviceManager.ts Services interface (AC-1)

**File**: `src/types/serviceManager.ts` (line 52)

The field `postHogAnalyticsService: any | null` remains. No change needed — the `any` type already accommodates the new API. However, when the `services.ts` interface is updated (Task 4), this file should import the correct type. Currently it uses `any`, so no breaking change.

### Task 7: Write unit tests for new API (AC-8)

**File**: `tests/unit/services/integrations/PostHogService.test.ts` (NEW FILE)

There are no existing PostHogService-specific unit tests (only handler tests in `analyticsHandlers.test.ts`).

Create tests covering:

1. **Constructor**: Class instantiates with no arguments, `client` is null.
2. **`start()` success**: Mock dynamic `import('posthog-node')` to return a mock PostHog class. Verify `ServiceResult<boolean>` with `success: true`.
3. **`start()` failure**: Mock dynamic import to throw. Verify `ServiceResult<boolean>` with `success: false` and error message.
4. **`stop()`**: After start, call stop. Verify client is null.
5. **`stop()` does not flush**: After start, call stop. Verify that `client.shutdown()` was NOT called.
6. **`capture()` when started**: Verify `client.capture()` is called with correct args.
7. **`capture()` when not started**: Verify no error thrown, no-op.
8. **`capture()` after stop**: Verify no-op.
9. **`identify()` when started**: Verify `client.identify()` is called with correct args.
10. **`identify()` when not started**: Verify no error thrown, no-op.
11. **No consent logic**: Verify class has no `checkOrCreateConsent`, `hasConsent`, `revokeConsent` methods.

**Mock strategy**: Use `vi.mock()` with a factory to mock `posthog-node` dynamic import. Since `start()` uses `await import('posthog-node')`, mock it with `vi.fn()` returning `{ PostHog: MockPostHogClass }`.

### Task 8: Update analyticsHandlers tests (AC-8)

**File**: `tests/unit/handlers/analyticsHandlers.test.ts`

The mock for `postHogAnalyticsService` in `beforeEach` (lines 42-48) uses `trackEvent`, `trackPageView`, `flush`. Update to match the new API:

```typescript
postHogAnalyticsService: {
  start: vi.fn().mockResolvedValue({ success: true, data: true }),
  stop: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
},
```

Update test assertions:

- Tests checking `trackPageView` calls should check `capture` calls with `$pageview` event instead.
- Tests checking `trackEvent` calls should check `capture` calls instead.
- Tests checking `flush` calls need updating based on Task 5 decision (flush no-op or removed).
- The `analytics:setConsent` flush-on-revoke test (line 637-651) needs to remove PostHog flush expectation.

### Task 9: Verify typecheck and lint pass

Run:

```bash
npm run typecheck
npm run lint
npm test -- --run tests/unit/services/integrations/PostHogService.test.ts tests/unit/handlers/analyticsHandlers.test.ts
```

Ensure zero errors.

## Dev Notes

### Architecture Context

PostHogService is currently a "fat" service that handles both transport (sending events to PostHog) AND consent management (querying/creating Consent entities in the KG). This story strips it to transport-only. Consent management stays in `analyticsHandlers.ts` for now and will move to TelemetryService in Story 28.2.

### The `capture()` distinctId question

The current service tracks `distinctId` via `setUser()` / `this.userId`. The dumb pipe version uses `'app'` as a default distinctId in `capture()`. This is intentional: the TelemetryService (Story 28.2) will call `identify()` to set the user, and PostHog links subsequent `capture()` calls to the identified user automatically. Alternatively, `capture()` could accept `distinct_id` as the first parameter — decide during implementation.

### posthog-node shutdown vs null

`PostHog.shutdown()` flushes pending events and closes the connection. Per AC-4, `stop()` must NOT call `shutdown()` because no data should be sent after stop. Simply nulling the client reference achieves this — the garbage collector will clean up the abandoned HTTP connections.

### ServiceResult pattern

`start()` returns `ServiceResult<boolean>` per project convention. `stop()`, `capture()`, and `identify()` return `void` because they are fire-and-forget operations that should never block callers.

### snake_case

Backend parameters use `snake_case`: `api_key`, `user_id`. This aligns with the project naming convention.

### Project Structure Notes

- PostHogService lives in `src/services/kg/integrations/` alongside other integration services
- It is registered in the Services object as `postHogAnalyticsService` (not `postHogService`)
- The mapping happens in `src/electron/serviceInitialization.ts` line 301: `postHogAnalyticsService: postHogService as any`
- Handler tests are in `tests/unit/handlers/analyticsHandlers.test.ts`
- No existing PostHogService unit test file exists

### References

- `src/services/kg/integrations/PostHogService.ts` — service to rewrite (399 lines -> ~60 lines)
- `src/electron/initialization/integration-services.ts` (line 78) — constructor call site
- `src/electron/serviceInitialization.ts` (line 222, 301) — service wiring
- `src/types/services.ts` (lines 900-935) — `PostHogAnalyticsService` interface
- `src/types/serviceManager.ts` (line 52) — Services interface field
- `src/electron/handlers/migrated/analyticsHandlers.ts` — handler layer (uses PostHogService methods)
- `tests/unit/handlers/analyticsHandlers.test.ts` — existing handler tests (1048 lines)
- `src/utils/ServiceResultBuilder.ts` — ServiceResult type definition

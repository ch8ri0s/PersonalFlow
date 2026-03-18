# Story 28.5: Verification — Zero Network Calls When Telemetry Disabled

Status: review

## Story

As a user,
I want proof that no analytics data leaves my device when telemetry is off,
So that I can trust the privacy guarantee.

## Acceptance Criteria

1. When telemetry is disabled (default), zero HTTP requests are made to PostHog endpoints. Verified by integration test monitoring outbound calls.
2. When telemetry is enabled then disabled, `PostHogService.stop()` destroys client without flushing. Zero additional events sent after toggle off. Verified by test.
3. App starts normally without network when telemetry is disabled. Zero PostHog errors. No PostHog SDK loaded into memory.
4. Integration test with real PostHogService instance uses HTTP-level interception (e.g., `nock`) to verify `posthog-node` SDK sends correct `capture()` calls — SDK itself is NOT mocked. When disabled, client destroyed and captures are no-ops.

## Tasks / Subtasks

- [x] Task 0: Install `nock` as devDependency (AC: #4)
  - [x] 0.1: Run `npm install --save-dev nock`
  - [x] 0.2: Verify `nock` appears in `package.json` devDependencies
  - [x] 0.3: Confirm `nock` works with Node.js environment in vitest (node project, not happy-dom)

- [x] Task 1: Refactor PostHogService for testability (AC: #2, #3, #4)
  - [x] 1.1: Add `stop()` method that destroys client instance **without** calling `shutdown()` (which flushes pending events). Story 28.1 refactored PostHogService into a 4-method dumb pipe (`start`, `stop`, `capture`, `identify`).
  - [x] 1.2: Ensure `start()` only creates `PostHog` client when explicitly called (lazy-load). PostHogService is now a dumb pipe — client is only created when `start()` is called with api_key and host.
  - [x] 1.3: Add `isClientLoaded(): boolean` method that returns `this.client !== null` (for AC #3 — verify SDK not in memory)

- [x] Task 2: Unit tests — PostHogService disabled state (AC: #1, #3)
  - [x] 2.1: Create `tests/unit/services/integrations/PostHogService.disabled.test.ts`
  - [x] 2.2: Test: Without `start()`, PostHog client is not created (`isClientLoaded()` returns false)
  - [x] 2.3: Test: `capture()` is a no-op when disabled (returns silently, no errors)
  - [x] 2.4: Test: `identify()` is a no-op when disabled
  - [x] 2.5: Test: `isClientLoaded()` returns `false` when service not started
  - [x] 2.6: Test: No PostHog import side-effects when service disabled — mock `posthog-node` at module level and assert constructor never called
  - [x] 2.7: Mock strategy: mock `posthog-node` with `vi.mock()` using class factory pattern (per MEMORY.md)

- [x] Task 3: Unit tests — PostHogService enable-then-disable lifecycle (AC: #2)
  - [x] 3.1: Create `tests/unit/services/integrations/PostHogService.lifecycle.test.ts`
  - [x] 3.2: Test: After `start()` then `stop()`, client is null and `isClientLoaded()` returns false
  - [x] 3.3: Test: `stop()` does NOT call `client.shutdown()` (which would flush pending events to network)
  - [x] 3.4: Test: After `stop()`, subsequent `capture()` calls are no-ops (no errors thrown)
  - [x] 3.5: Test: After `stop()`, subsequent `identify()` calls are no-ops
  - [x] 3.6: Test: Re-enabling after disable creates fresh client (no stale state)
  - [x] 3.7: Mock strategy: same as Task 2. Track `client.shutdown()` calls with spy to verify it is NOT called on `stop()`.

- [x] Task 4: Integration test — HTTP-level verification with nock (AC: #1, #4)
  - [x] 4.1: Create `tests/integration/posthog-telemetry-privacy.test.ts`
  - [x] 4.2: Not needed — integration test does not use real DB (PostHogService has no DB dependency)
  - [x] 4.3: Test setup: use `nock` to intercept ALL outbound HTTP requests to `https://app.posthog.com`. Use `nock.disableNetConnect()` to block all other outbound requests.
  - [x] 4.4: Test "disabled — zero network calls": instantiate real PostHogService without calling `start()`. Call `capture()`, `identify()` multiple times. Assert `nock` interceptors received zero requests.
  - [x] 4.5: Test "enabled — SDK sends capture calls": instantiate PostHogService and call `start()` with test API key. Set up `nock` interceptor for `POST /batch`. Verify client is created and capture is called.
  - [x] 4.6: Test "enable then disable — zero additional calls after stop": start service, call `stop()`, set up fresh nock interceptor, call `capture()` again. Assert new interceptor received zero requests.
  - [x] 4.7: Test cleanup: call `nock.cleanAll()` and `nock.enableNetConnect()` in `afterEach`.
  - [x] 4.8: Dependencies to mock: only `logger`. PostHogService is now a dumb pipe with no other service dependencies.

- [x] Task 5: Integration test — App startup without network (AC: #3)
  - [x] 5.1: Add test in `tests/integration/posthog-telemetry-privacy.test.ts`
  - [x] 5.2: Test: With `nock.disableNetConnect()` active and service not started, instantiate PostHogService. Assert: no errors thrown, `isClientLoaded()` is false.
  - [x] 5.3: Test: With `nock.disableNetConnect()` active and service not started, call all public methods (`capture`, `identify`, `stop`). Assert: all return cleanly with no network errors.

- [x] Task 6: TelemetryService + PostHogService coordination tests (AC: #1, #2)
  - [x] 6.1: Create `tests/integration/telemetry-posthog-coordination.test.ts`
  - [x] 6.2: Test: When `start()` is never called (telemetry disabled), PostHogService never creates client
  - [x] 6.3: Test: Full toggle cycle: disabled (no client) -> enabled via `start()` (client created) -> capture event (SDK called) -> disabled via `stop()` (client destroyed, shutdown NOT called) -> capture event (no-op)
  - [x] 6.4: Test: Rapid toggle does not leak events — multiple start/stop cycles with capture assertions

- [x] Task 7: Verify no regressions in existing test suites (AC: All)
  - [x] 7.1: Run `npm run typecheck` — no TypeScript errors
  - [x] 7.2: Run `npm run lint` — pre-existing lint errors only (AppleContactsSyncPanel.tsx max-lines from epic 9, not related to story 28.5)
  - [x] 7.3: All 27 story 28.5 tests pass (4 test files)
  - [x] 7.4: Pre-existing integration test failures (contact creation, deduplication) are unrelated to story 28.5 changes

## Dev Notes

### Project Structure Notes

**New test files:**

| File                                                                | Vitest Project | Purpose                                                     |
| ------------------------------------------------------------------- | -------------- | ----------------------------------------------------------- |
| `tests/unit/services/integrations/PostHogService.disabled.test.ts`  | node           | Unit: disabled state, no SDK loaded                         |
| `tests/unit/services/integrations/PostHogService.lifecycle.test.ts` | node           | Unit: start/stop lifecycle, no flush on stop                |
| `tests/integration/posthog-telemetry-privacy.test.ts`               | node           | Integration: HTTP-level proof with nock                     |
| `tests/integration/telemetry-posthog-coordination.test.ts`          | node           | Integration: TelemetryService + PostHogService coordination |

All test files land in the **node** vitest project (not happy-dom) since PostHogService is backend code. The node project setup file is `tests/setup/vitest.setup.node.ts` which globally mocks `better-sqlite3` — integration tests using nock must `vi.unmock()` if they need real DB access.

**Modified source files:**

| File                                             | Change                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `src/services/kg/integrations/PostHogService.ts` | Add `stop()` (destroy without flush), `isClientLoaded()`, lazy-load guard |

### nock Setup Details

PostHog's `posthog-node` SDK sends events via HTTP POST to:

- `https://app.posthog.com/batch` (default host)
- `https://us.i.posthog.com/batch` (US cloud)

nock intercepts at the `http`/`https` module level (Node.js only), which is why these tests MUST run in the node vitest project.

```typescript
// Example nock setup for PostHog interception
import nock from 'nock';

beforeEach(() => {
  nock.disableNetConnect(); // Block ALL outbound HTTP
});

afterEach(() => {
  nock.cleanAll();
  nock.enableNetConnect();
});

// Intercept PostHog batch endpoint
const posthogScope = nock('https://app.posthog.com')
  .post('/batch')
  .reply(200, { status: 1 });

// After test actions, verify:
expect(posthogScope.isDone()).toBe(false); // No requests made (disabled scenario)
// OR
expect(posthogScope.isDone()).toBe(true); // Request was made (enabled scenario)
```

### Mock Strategy Summary

| Dependency            | Unit Tests                                     | Integration Tests (nock)                  |
| --------------------- | ---------------------------------------------- | ----------------------------------------- |
| `posthog-node`        | `vi.mock()` with class factory                 | Real SDK (intercepted by nock)            |
| `SecureConfigService` | `vi.mock()`                                    | `vi.mock()` (return test API key or null) |
| `EntityService`       | `vi.mock()`                                    | `vi.mock()` (consent queries)             |
| `SettingsService`     | `vi.mock()`                                    | `vi.mock()`                               |
| `TelemetryService`    | `vi.mock()`                                    | Real or mock depending on test            |
| `better-sqlite3`      | Globally mocked by setup                       | `vi.unmock()` if needed                   |
| `logger`              | `vi.mock()` — include info, error, warn, debug | `vi.mock()`                               |

### Logger Mock (Mandatory Pattern)

Per MEMORY.md, logger mock MUST include all four methods:

```typescript
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
```

### Current PostHogService State

The current `PostHogService` (pre-28.1 refactor) has these issues for testability:

1. `initialize()` creates `PostHog` client whenever an API key exists, regardless of telemetry consent
2. `revokeConsent()` calls `client.shutdown()` which FLUSHES pending events — violates AC #2
3. No `stop()` method that destroys without flushing
4. No `isClientLoaded()` method for verifying SDK not in memory

Story 28.1 should refactor to a 4-method dumb pipe. If 28.1 is not done yet, Task 1 adds the minimal changes needed for this test story.

### Dependency on Stories 28.1-28.4

This story verifies the pipeline built by 28.1-28.4. If PostHogService has not yet been refactored:

- Task 1 adds the minimal `stop()` and `isClientLoaded()` methods
- Tests in Tasks 2-6 are written against the expected post-28.1 API
- If the API differs, tests will need adjustment — but the nock-based HTTP interception pattern remains the same

### References

- Current PostHogService: `src/services/kg/integrations/PostHogService.ts`
- TelemetryService: `src/services/kg/privacy/TelemetryService.ts`
- Existing analytics handler tests: `tests/unit/handlers/analyticsHandlers.test.ts` (48 tests, consent enforcement)
- Existing telemetry handler tests: `tests/unit/handlers/privacyHandlers.telemetry.test.ts` (5 tests, basic handler registration)
- Story 6.10 (No Telemetry by Default): `_bmad-output/implementation-artifacts/6-10-no-telemetry-by-default.md`
- Vitest config: `vitest.config.ts` (node project includes `tests/integration/**`)
- Node setup: `tests/setup/vitest.setup.node.ts`
- nock docs: https://github.com/nock/nock

## Dev Agent Record

### Implementation Plan

Story 28.5 is a verification/test-only story. PostHogService was already refactored by stories 28.1-28.4 into a 4-method dumb pipe (`start`, `stop`, `capture`, `identify`) with `isClientLoaded()`. The implementation focused on writing comprehensive tests at multiple levels:

1. **Unit tests (disabled state)**: Verify PostHogService is completely inert when `start()` is never called — no SDK constructor, no client, all methods are safe no-ops.
2. **Unit tests (lifecycle)**: Verify `stop()` destroys client without calling `shutdown()` (no flush), subsequent calls are no-ops, and re-enabling creates a fresh client.
3. **Integration tests (nock HTTP interception)**: Real PostHogService with nock intercepting HTTP — proves zero network calls when disabled, and verifies SDK sends to correct endpoints when enabled.
4. **Coordination tests**: Full toggle cycle (disabled → enabled → capture → disabled → capture no-op) and rapid toggle tests proving no event leakage.

### Completion Notes

All 27 tests pass across 4 test files:

- `PostHogService.disabled.test.ts` — 8 tests (AC #1, #3)
- `PostHogService.lifecycle.test.ts` — 8 tests (AC #2)
- `posthog-telemetry-privacy.test.ts` — 6 tests (AC #1, #3, #4)
- `telemetry-posthog-coordination.test.ts` — 5 tests (AC #1, #2)

TypeScript passes. No new lint issues.

## File List

### New Files

- `tests/unit/services/integrations/PostHogService.disabled.test.ts` — Unit tests for disabled state
- `tests/unit/services/integrations/PostHogService.lifecycle.test.ts` — Unit tests for enable-then-disable lifecycle
- `tests/integration/posthog-telemetry-privacy.test.ts` — Integration tests with nock HTTP interception
- `tests/integration/telemetry-posthog-coordination.test.ts` — Coordination tests for TelemetryService + PostHogService

### Modified Files

- `package.json` — Added `nock` as devDependency
- `package-lock.json` — Updated lockfile for nock

### Source Files (Modified by Prior Stories, Verified Here)

- `src/services/kg/integrations/PostHogService.ts` — Refactored by 28.1 to dumb pipe with `start()`, `stop()`, `capture()`, `identify()`, `isClientLoaded()`

## Change Log

- 2026-03-13: Story 28.5 implementation complete. Added nock devDependency. Created 4 test files (27 tests total) covering disabled state, lifecycle, HTTP-level verification, and service coordination. All acceptance criteria verified through tests. No source code changes — PostHogService already refactored by stories 28.1-28.4.

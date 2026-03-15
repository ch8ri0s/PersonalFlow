# Story 28.3: Fix Analytics IPC Bridge and Preload

Status: ready-for-dev

## Story

As a user,
I want frontend analytics events to reach PostHog when I've opted in,
So that my usage data is actually collected as promised.

## Acceptance Criteria

1. Preload exposes `analytics:getStatus`, `analytics:track`, `analytics:page`, `analytics:flush` via `window.kg.invoke()`. No PostHog-specific channels exist.
2. `analyticsHandlers.ts` checks consent via `TelemetryService.isTelemetryEnabled()` (reads Setting entity). Does NOT check Consent entities directly.
3. `analytics:getStatus` returns `{ enabled: boolean, providerConfigured: boolean }` only. API key never crosses IPC boundary.
4. `usePostHogAnalytics` hook deleted (both copies). All files importing it updated (verified by grep showing zero remaining imports). Replaced with `window.kg.invoke('analytics:track', ...)` or simplified `useAnalytics` hook.

## Tasks / Subtasks

### Task 1: Rewrite `analyticsHandlers.ts` to Use TelemetryService

**File:** `src/electron/handlers/migrated/analyticsHandlers.ts`

1.1. Remove the `checkConsentStatus()` helper that queries Consent entities directly (lines 266-292). Remove the `updateConsentEntity()` helper (lines 298-364). Remove the `getUserId()` helper (lines 369-377).

1.2. Add lazy TelemetryService instantiation following the pattern in `privacyHandlers.ts` (lines 85-99):

```typescript
let telemetryService: TelemetryService | null = null;
function getTelemetryService(): TelemetryService {
  if (!telemetryService && services.db && services.kgEntityService) {
    telemetryService = new TelemetryService(
      services.db,
      services.kgEntityService,
      getAuditLogService()
    );
  }
  // ...
}
```

Import `TelemetryService` from `../../../services/kg/privacy/TelemetryService`. Import `getSharedAuditLogService` from `./privacyHandlers` to get the shared AuditLogService getter.

1.3. Rewrite `analytics:getStatus` handler:

- Call `getTelemetryService().isTelemetryEnabled()` for the `enabled` field
- Return `{ enabled: boolean, providerConfigured: boolean }` where `providerConfigured` is `!!services.postHogAnalyticsService`
- NEVER return API key, userId, or hasConsent

  1.4. Rewrite `analytics:track` handler:

- Check `getTelemetryService().isTelemetryEnabled()` -- if not enabled, return `{ tracked: false, reason: 'telemetry_disabled' }`
- Get userId from `services.kgUserService?.getCurrent()`
- Call `services.postHogAnalyticsService.trackEvent(userId, params.event, params.properties)`

  1.5. Rewrite `analytics:page` handler:

- Same TelemetryService consent check pattern as track
- Call `services.postHogAnalyticsService.trackPageView(userId, params.page, params.properties)`

  1.6. Keep `analytics:flush` handler as-is (it already just calls `postHogService.flush()`)

  1.7. Remove `analytics:requestConsent` and `analytics:setConsent` handlers. Consent is managed via privacy handlers (`kg:privacy:setTelemetryEnabled`). Remove their schema references.

  1.8. Update `src/electron/validation/schemas.ts`:

- Remove `analyticsIdentifySchema`, `analyticsRequestConsentSchema`, `analyticsSetConsentSchema`
- Remove corresponding entries from the `schemas.analytics` object (keep only `getStatus`, `page`, `track`, `flush`)

### Task 2: Clean Up Preload Channel Allowlist

**File:** `src/main/preload.ts`

2.1. Remove `'posthog:'` from `ALLOWED_CHANNEL_PREFIXES` (line 34). The `analytics:` prefix (line 32) already covers all analytics channels.

2.2. Remove `'opik:'` from `ALLOWED_CHANNEL_PREFIXES` (line 33) -- Opik observability is backend-only, no renderer IPC needed.

### Task 3: Clean Up `window.d.ts` Legacy Analytics Types

**File:** `src/renderer/src/types/window.d.ts`

3.1. Remove all legacy PostHog-specific method types from the `KGApi` interface (lines 882-894):

- `analyticsTrack?`, `analyticsPage?`, `analyticsIdentify?`, `analyticsFlush?`, `analyticsGetStatus?`
- `posthogTrackEvent?`, `posthogTrackPageView?`, `posthogTrackBatch?`, `posthogFlush?`
- `posthogIdentifyUser?`, `posthogSetOrganizationContext?`, `posthogIsFeatureEnabled?`, `posthogGetStatus?`

  3.2. Remove the `analytics?` nested object type (lines 867-871) since analytics is now accessed via `window.kg.invoke('analytics:track', ...)`.

### Task 4: Delete `usePostHogAnalytics` Hook (Both Copies)

4.1. **Delete** `src/renderer/src/hooks/usePostHogAnalytics.ts` (217 lines, identical copy)
4.2. **Delete** `src/renderer/src/hooks/app/usePostHogAnalytics.ts` (217 lines, canonical copy)

4.3. Remove export from `src/renderer/src/hooks/app/index.ts` line 24:

```
export { usePostHogAnalytics } from './usePostHogAnalytics';
```

4.4. Remove re-export from `src/renderer/src/hooks/index.ts` line 28:

```
usePostHogAnalytics,
```

### Task 5: Update All Consumer Files

Every file below imports `usePostHogAnalytics` and must be migrated to use `window.kg.invoke()` calls directly or a simplified `useAnalytics` hook.

**Source files (6 files):**

| #   | File                                                                                          | Current Usage                                                   | Migration                                                                              |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | `src/renderer/src/pages/Companies.tsx` (line 6, 15)                                           | `trackPageView`                                                 | Replace with `window.kg.invoke('analytics:page', { page: '/companies' })` in useEffect |
| 2   | `src/renderer/src/pages/companies/useCompaniesLogic.ts` (line 11, 48)                         | `trackEvent`                                                    | Replace with `window.kg.invoke('analytics:track', { event, properties })`              |
| 3   | `src/renderer/src/pages/settings/useSettingsLogic.ts` (line 13, 341)                          | `trackEvent` (6 call sites: lines 360, 394, 406, 414, 435, 457) | Replace with `window.kg.invoke('analytics:track', { event, properties })`              |
| 4   | `src/renderer/src/components/ContactTable.analytics.tsx` (line 4, 27)                         | `trackEvent`, `trackPageView`                                   | Replace with `window.kg.invoke()` calls                                                |
| 5   | `src/renderer/src/components/CompaniesTable/hooks/useCompaniesTableAnalytics.ts` (line 4, 26) | `trackEvent`, `trackPageView`                                   | Replace with `window.kg.invoke()` calls                                                |

**Test files (5 files):**

| #   | File                                                                                                     | Change                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | `src/renderer/src/pages/__tests__/Companies.test.tsx` (lines 38, 660)                                    | Remove `usePostHogAnalytics` mock, mock `window.kg.invoke` for `analytics:page` instead |
| 2   | `src/renderer/src/pages/companies/__tests__/useCompaniesLogic.test.ts` (lines 40, 48)                    | Remove `usePostHogAnalytics` mock, mock `window.kg.invoke` for `analytics:track`        |
| 3   | `src/renderer/src/components/CompaniesTable/__tests__/useCompaniesTableAnalytics.test.ts` (lines 15, 25) | Remove `usePostHogAnalytics` mock, mock `window.kg.invoke`                              |
| 4   | `tests/unit/hooks/domain/useCompaniesLogic.test.tsx` (lines 30-31)                                       | Remove `vi.mock` for usePostHogAnalytics, add `window.kg.invoke` mock                   |
| 5   | `tests/unit/hooks/useSettingsLogic.test.ts` (lines 14-15, 36, 74)                                        | Remove `vi.mock` for usePostHogAnalytics, add `window.kg.invoke` mock                   |

### Task 6: Verification

6.1. Run `grep -r usePostHogAnalytics src/` -- must return zero results
6.2. Run `grep -r posthogTrackEvent src/renderer/` -- must return zero results (no more direct PostHog window access)
6.3. Run `grep -r posthogGetStatus src/renderer/` -- must return zero results
6.4. Run `npm run typecheck` -- must pass
6.5. Run `npm run lint` -- must pass
6.6. Run affected tests:

- `npm test -- src/renderer/src/pages/__tests__/Companies.test.tsx`
- `npm test -- src/renderer/src/pages/companies/__tests__/useCompaniesLogic.test.ts`
- `npm test -- src/renderer/src/components/CompaniesTable/__tests__/useCompaniesTableAnalytics.test.ts`
- `npm test -- tests/unit/hooks/domain/useCompaniesLogic.test.tsx`
- `npm test -- tests/unit/hooks/useSettingsLogic.test.ts`

## Dev Notes

### Why Delete usePostHogAnalytics Instead of Refactoring

The hook directly accesses `window.kg.posthogTrackEvent`, `window.kg.posthogGetStatus`, etc. -- none of these methods exist on the preload bridge. They are phantom types in `window.d.ts` that were never wired up. The hook is a dead-end pipe that silently drops every event. Rather than refactoring it to call `window.kg.invoke('analytics:track', ...)`, the simpler path is to delete it and have consumers call `window.kg.invoke()` directly. This avoids an unnecessary abstraction layer (a hook wrapping a single IPC call) and matches how other IPC calls are made throughout the codebase.

### Why TelemetryService Instead of Consent Entities

The current `analyticsHandlers.ts` queries Consent entities with `type: 'Consent', properties: { consent_type: 'posthog_analytics', granted: true }`. This is wrong for two reasons:

1. Story 28.1-28.2 established that PostHogService is a dumb pipe controlled by TelemetryService, which reads a Setting entity (not Consent entities)
2. The privacy handlers already manage telemetry via `kg:privacy:setTelemetryEnabled` -> `TelemetryService.setTelemetryEnabled()` -> Setting entity. Querying Consent entities creates a parallel consent path that can diverge.

`TelemetryService.isTelemetryEnabled()` reads the Setting entity with `key = 'telemetry_enabled'` and returns false by default (off by default, Story 6-10).

### Handler Registration Order

`analyticsHandlers.ts` imports `getSharedAuditLogService` from `privacyHandlers.ts`, so privacy handlers MUST be registered before analytics handlers in `registerHandlers.ts`. Verify the current registration order preserves this (privacy is registered at line ~170, analytics at line ~175 -- should be fine).

### Existing useAnalytics Hook

There are two copies of `useAnalytics` as well (`src/renderer/src/hooks/useAnalytics.ts` and `src/renderer/src/hooks/app/useAnalytics.ts`). These import from `../../utils/analytics` and call `trackEvent`/`trackPage` from a different analytics utility. They are NOT affected by this story. They remain as-is.

### Project Structure Notes

```
MODIFIED (backend):
  src/electron/handlers/migrated/analyticsHandlers.ts   -- rewrite consent check
  src/electron/validation/schemas.ts                     -- remove unused schemas

MODIFIED (preload):
  src/main/preload.ts                                    -- remove posthog: prefix

MODIFIED (types):
  src/renderer/src/types/window.d.ts                     -- remove legacy PostHog types

DELETED:
  src/renderer/src/hooks/usePostHogAnalytics.ts          -- dead hook (copy 1)
  src/renderer/src/hooks/app/usePostHogAnalytics.ts      -- dead hook (copy 2)

MODIFIED (barrel exports):
  src/renderer/src/hooks/index.ts                        -- remove usePostHogAnalytics export
  src/renderer/src/hooks/app/index.ts                    -- remove usePostHogAnalytics export

MODIFIED (consumers - source):
  src/renderer/src/pages/Companies.tsx
  src/renderer/src/pages/companies/useCompaniesLogic.ts
  src/renderer/src/pages/settings/useSettingsLogic.ts
  src/renderer/src/components/ContactTable.analytics.tsx
  src/renderer/src/components/CompaniesTable/hooks/useCompaniesTableAnalytics.ts

MODIFIED (consumers - tests):
  src/renderer/src/pages/__tests__/Companies.test.tsx
  src/renderer/src/pages/companies/__tests__/useCompaniesLogic.test.ts
  src/renderer/src/components/CompaniesTable/__tests__/useCompaniesTableAnalytics.test.ts
  tests/unit/hooks/domain/useCompaniesLogic.test.tsx
  tests/unit/hooks/useSettingsLogic.test.ts
```

### References

- `src/electron/handlers/migrated/privacyHandlers.ts` -- TelemetryService lazy instantiation pattern (lines 85-99)
- `src/services/kg/privacy/TelemetryService.ts` -- `isTelemetryEnabled()` at line 102
- `src/electron/handlers/migrated/analyticsHandlers.ts` -- current broken implementation
- `src/renderer/src/hooks/app/usePostHogAnalytics.ts` -- calls phantom `window.kg.posthogGetStatus` etc.
- `src/renderer/src/types/window.d.ts` lines 882-894 -- phantom posthog method types

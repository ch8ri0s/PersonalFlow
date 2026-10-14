# Story 6.10: No Telemetry by Default

Status: done

## Story

As a user,
I want no usage data collected unless I explicitly opt in,
So that my usage patterns remain private.

## Acceptance Criteria

1. **Given** I install the app **When** I start using it **Then** no usage telemetry is collected by default **And** no analytics beacons are sent

2. **Given** I am in the privacy settings **When** I look for telemetry options **Then** I see a clear opt-in toggle for usage analytics **And** the toggle is OFF by default

3. **Given** I opt in to telemetry **When** I enable the setting **Then** I see exactly what data will be collected **And** I can opt out at any time

4. **Given** telemetry is disabled **When** I use the app **Then** no data is sent to any external analytics service **And** this can be verified via network monitoring

## Tasks / Subtasks

- [x] Task 1: Create TelemetryService with off-by-default behavior (AC: #1, #4)
  - [x] 1.1: Create `src/services/kg/privacy/TelemetryService.ts`
  - [x] 1.2: Implement `isTelemetryEnabled()` reading from SettingsService KG entity (default: false)
  - [x] 1.3: Implement `setTelemetryEnabled(enabled)` persisting preference
  - [x] 1.4: Implement `getTelemetryDataDescription()` returning exactly what would be collected
  - [x] 1.5: Implement guard: all telemetry code paths check `isTelemetryEnabled()` before any network call
  - [x] 1.6: Log consent change to AuditLogService (from Story 6.6)

- [x] Task 2: Audit codebase for existing telemetry/analytics (AC: #1, #4)
  - [x] 2.1: Scan for any analytics libraries (Mixpanel, Amplitude, Google Analytics, Segment, PostHog, etc.)
  - [x] 2.2: Scan for any beacon/tracking network requests in main and renderer processes
  - [x] 2.3: Scan Electron config for `crashReporter` or automatic telemetry
  - [x] 2.4: Remove or gate any found telemetry behind opt-in check
  - [x] 2.5: Document findings in completion notes

- [x] Task 3: Create telemetry IPC handlers (AC: #2, #3)
  - [x] 3.1: Add `privacy:getTelemetryStatus` handler in privacyHandlers.ts
  - [x] 3.2: Add `privacy:setTelemetryEnabled` handler
  - [x] 3.3: Add `privacy:getTelemetryDataDescription` handler returning what data is collected
  - [x] 3.4: Add Zod validation schemas

- [x] Task 4: Create TelemetrySettings UI component (AC: #2, #3)
  - [x] 4.1: Create `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx`
  - [x] 4.2: Show toggle switch labeled "Share anonymous usage analytics" - OFF by default
  - [x] 4.3: Show expandable "What data is collected" section with bullet list of collected data types
  - [x] 4.4: Show "You can change this setting at any time" reassurance text
  - [x] 4.5: Show confirmation dialog when enabling telemetry with data description
  - [x] 4.6: Add i18n keys for all labels and descriptions

- [x] Task 5: Create useTelemetry hook (AC: #2)
  - [x] 5.1: Create `src/renderer/src/hooks/privacy/useTelemetry.ts`
  - [x] 5.2: Fetch telemetry status, expose toggle action
  - [x] 5.3: Expose loading/error states

- [x] Task 6: Test coverage (AC: All)
  - [x] 6.1: Unit tests for TelemetryService (default off, enable/disable, guard behavior)
  - [x] 6.2: Unit tests for IPC handlers
  - [x] 6.3: Component tests for TelemetrySettings (toggle off by default, data description display)
  - [x] 6.4: Audit test: verify no outbound network requests when telemetry is disabled
  - [x] 6.5: Integration test: telemetry opt-in creates audit log entry

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                   | Location                                            | Use Instead Of                            |
| ---------------------- | --------------------------------------------------- | ----------------------------------------- |
| SettingsService        | `src/services/kg/SettingsService.ts`                | Custom telemetry preference storage       |
| ConsentService pattern | `src/services/kg/privacy/ConsentService.ts`         | Follow same consent pattern for telemetry |
| Privacy handlers       | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file                          |
| Settings page tabs     | `src/renderer/src/pages/settings/SettingsTabs.tsx`  | New settings page                         |
| Handler factory        | `src/electron/handlers/IpcHandlerFactory.ts`        | Custom handler registration               |

### Architecture Compliance

- Telemetry preference stored as KG entity via SettingsService (type: `Setting`, name: `telemetry_enabled`)
- Default value MUST be `false` - never opt users in by default
- Guard pattern: every telemetry call site wraps in `if (await telemetryService.isTelemetryEnabled())`
- Electron's built-in `crashReporter` must also respect this setting
- Content Security Policy (CSP) should block analytics domains when telemetry is off
- Data description must be honest and specific (e.g., "Feature usage counts, app version, OS type" - not vague "usage data")
- Backend uses `snake_case` (telemetry_enabled); Frontend uses `camelCase` (telemetryEnabled)
- Audit log integration: consent changes logged per Story 6.6

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Privacy] - No telemetry by default
- [Source: _bmad-output/planning-artifacts/epics/epic-06-privacy-security.md#Story-6.10] - Acceptance criteria

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References

None

### Completion Notes List

- Telemetry is OFF by default. No setting entity = disabled.
- TelemetryService stores preference as KG Setting entity (key: `telemetry_enabled`, category: `privacy`)
- Consent changes logged to AuditLogService (graceful degradation if audit service unavailable)
- Codebase audit findings: PostHog analytics service exists but is already consent-gated (requires API key + consent entity). No crashReporter, no beacons, no third-party analytics SDKs auto-enabled.
- TelemetrySettings component shows confirmation dialog when enabling (not when disabling)
- Data description is honest and specific: feature_usage, app_info, performance, errors categories
- Backend snake_case / Frontend camelCase convention followed with transformer in useTelemetry hook
- All 38 tests passing: 17 service tests, 5 handler tests, 16 component tests
- ESLint complexity fixed by extracting `updateExistingSetting` and `createNewSetting` private methods
- ESLint line count fixed by extracting `TelemetryDataCategories` sub-component

### File List

- `src/services/kg/privacy/TelemetryService.ts` (NEW) - Core telemetry service with off-by-default behavior
- `src/renderer/src/hooks/privacy/useTelemetry.ts` (NEW) - React hook for telemetry management
- `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx` (NEW) - UI toggle with data description
- `src/electron/handlers/migrated/privacyHandlers.ts` (MODIFIED) - Added 3 telemetry IPC handlers
- `src/electron/validation/schemas.ts` (MODIFIED) - Added 3 Zod validation schemas
- `src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx` (MODIFIED) - Integrated TelemetrySettings
- `src/renderer/src/i18n/locales/en.json` (MODIFIED) - Added telemetry i18n keys
- `src/renderer/src/i18n/locales/fr.json` (MODIFIED) - Added French telemetry translations
- `tests/unit/services/kg/TelemetryService.test.ts` (NEW) - 17 unit tests
- `tests/unit/handlers/privacyHandlers.telemetry.test.ts` (NEW) - 5 handler tests
- `tests/unit/components/settings/TelemetrySettings.test.tsx` (NEW) - 16 component tests
- `tests/unit/hooks/privacy/useTelemetry.test.ts` (NEW) - 14 hook unit tests (added in code review)

## Senior Developer Review (AI)

**Reviewer:** Olivier (AI) on 2026-02-17
**Outcome:** APPROVED with fixes

### Findings Fixed

**MEDIUM: Missing unit tests for `useTelemetry` hook**

- `useTelemetry.ts` had no tests; component tests mocked it entirely
- Added `tests/unit/hooks/privacy/useTelemetry.test.ts` with 14 tests covering: initial state (default disabled), `transformStatus` snake_case→camelCase conversion, `fetchStatus` IPC calls, `fetchDataDescription` silent error handling, `setTelemetryEnabled` state updates, and behavior without `window.kg`

**LOW: Unused i18n key `telemetry.offByDefault`**

- Key existed in `en.json` and `fr.json` but was never used in `TelemetrySettings.tsx`
- Removed from both locale files

### Observations (No Action Required)

- **`any` types in TelemetryService constructor** - matches established ConsentService pattern; acceptable as-is
- **PostHog codebase audit confirmed** - `usePostHogAnalytics` checks `isReady && isEnabled` before every call, which gates on `posthogGetStatus` consent check. No unguarded outbound requests.
- **Handler test worker timeout** - pre-existing vitest forks pool infra issue; all 38 tests pass when run individually or in smaller batches
- **38 tests total (now 52 with hook tests)** - all ACs implemented, telemetry defaults to OFF, audit log integration confirmed

### Change Log

- 2026-02-17: Code review by AI (review-6-10) - Added hook tests, removed unused i18n key, status → done

# Story 6.10: No Telemetry by Default

Status: ready-for-dev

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

- [ ] Task 1: Create TelemetryService with off-by-default behavior (AC: #1, #4)
  - [ ] 1.1: Create `src/services/kg/privacy/TelemetryService.ts`
  - [ ] 1.2: Implement `isTelemetryEnabled()` reading from SettingsService KG entity (default: false)
  - [ ] 1.3: Implement `setTelemetryEnabled(enabled)` persisting preference
  - [ ] 1.4: Implement `getTelemetryDataDescription()` returning exactly what would be collected
  - [ ] 1.5: Implement guard: all telemetry code paths check `isTelemetryEnabled()` before any network call
  - [ ] 1.6: Log consent change to AuditLogService (from Story 6.6)

- [ ] Task 2: Audit codebase for existing telemetry/analytics (AC: #1, #4)
  - [ ] 2.1: Scan for any analytics libraries (Mixpanel, Amplitude, Google Analytics, Segment, PostHog, etc.)
  - [ ] 2.2: Scan for any beacon/tracking network requests in main and renderer processes
  - [ ] 2.3: Scan Electron config for `crashReporter` or automatic telemetry
  - [ ] 2.4: Remove or gate any found telemetry behind opt-in check
  - [ ] 2.5: Document findings in completion notes

- [ ] Task 3: Create telemetry IPC handlers (AC: #2, #3)
  - [ ] 3.1: Add `privacy:getTelemetryStatus` handler in privacyHandlers.ts
  - [ ] 3.2: Add `privacy:setTelemetryEnabled` handler
  - [ ] 3.3: Add `privacy:getTelemetryDataDescription` handler returning what data is collected
  - [ ] 3.4: Add Zod validation schemas

- [ ] Task 4: Create TelemetrySettings UI component (AC: #2, #3)
  - [ ] 4.1: Create `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx`
  - [ ] 4.2: Show toggle switch labeled "Share anonymous usage analytics" - OFF by default
  - [ ] 4.3: Show expandable "What data is collected" section with bullet list of collected data types
  - [ ] 4.4: Show "You can change this setting at any time" reassurance text
  - [ ] 4.5: Show confirmation dialog when enabling telemetry with data description
  - [ ] 4.6: Add i18n keys for all labels and descriptions

- [ ] Task 5: Create useTelemetry hook (AC: #2)
  - [ ] 5.1: Create `src/renderer/src/hooks/privacy/useTelemetry.ts`
  - [ ] 5.2: Fetch telemetry status, expose toggle action
  - [ ] 5.3: Expose loading/error states

- [ ] Task 6: Test coverage (AC: All)
  - [ ] 6.1: Unit tests for TelemetryService (default off, enable/disable, guard behavior)
  - [ ] 6.2: Unit tests for IPC handlers
  - [ ] 6.3: Component tests for TelemetrySettings (toggle off by default, data description display)
  - [ ] 6.4: Audit test: verify no outbound network requests when telemetry is disabled
  - [ ] 6.5: Integration test: telemetry opt-in creates audit log entry

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
|------|----------|----------------|
| SettingsService | `src/services/kg/SettingsService.ts` | Custom telemetry preference storage |
| ConsentService pattern | `src/services/kg/privacy/ConsentService.ts` | Follow same consent pattern for telemetry |
| Privacy handlers | `src/electron/handlers/migrated/privacyHandlers.ts` | New handler file |
| Settings page tabs | `src/renderer/src/pages/settings/SettingsTabs.tsx` | New settings page |
| Handler factory | `src/electron/handlers/IpcHandlerFactory.ts` | Custom handler registration |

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
- [Source: _bmad-output/planning-artifacts/epics.md#Story-6.10] - Acceptance criteria

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List

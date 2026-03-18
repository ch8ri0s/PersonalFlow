# Story 28.4: Privacy Settings Provider Status Indicator

Status: review

## Story

As a user,
I want to see whether the analytics provider is properly configured when I enable telemetry,
So that I know if my opt-in is actually working.

## Acceptance Criteria

1. **Given** telemetry is toggled ON and PostHog API key is configured **When** I view Settings > Privacy > Telemetry **Then** the status badge shows "Enabled" **And** a subtle indicator confirms the provider is active.

2. **Given** telemetry is toggled ON but no PostHog API key is configured **When** I view Settings > Privacy > Telemetry **Then** I see a warning "Telemetry enabled but analytics provider not configured" **And** the setting is saved as `telemetry_enabled = true` (user intent preserved).

3. **Given** telemetry is toggled OFF **When** I view Settings > Privacy > Telemetry **Then** the status badge shows "Disabled" **And** no warning is shown regardless of API key status.

4. **Given** the analytics status is fetched via IPC **Then** the response never includes the API key, host URL, or any credentials in the UI.

## Tasks / Subtasks

- [x] Task 1: Extend TelemetryService to expose provider configuration status (AC: #1, #2, #4)
  - [x] 1.1: Add `provider_configured: boolean` field to `TelemetryStatus` interface in `src/services/kg/privacy/TelemetryService.ts`
  - [x] 1.2: Implement `isProviderConfigured()` private method that checks if `POSTHOG_API_KEY` env var (or config) is set and non-empty — returns only a boolean, never the key value
  - [x] 1.3: Update `getTelemetryStatus()` to include `provider_configured` in the returned status object
  - [x] 1.4: Update `setTelemetryEnabled()` return value to include `provider_configured`
  - [x] 1.5: Unit tests for `isProviderConfigured()` — true when key exists, false when missing/empty

- [x] Task 2: Update useTelemetry hook for provider status (AC: #1, #2, #4)
  - [x] 2.1: Add `providerConfigured: boolean` to frontend `TelemetryStatus` interface in `src/renderer/src/hooks/privacy/useTelemetry.ts`
  - [x] 2.2: Update `transformStatus()` to map `provider_configured` (snake_case) to `providerConfigured` (camelCase)
  - [x] 2.3: Update default state to include `providerConfigured: false`

- [x] Task 3: Update TelemetrySettings component to show provider status (AC: #1, #2, #3)
  - [x] 3.1: In `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx`, update the Badge to show a green dot indicator when `status.enabled && status.providerConfigured` (provider active). Use a small `<span>` with `bg-green-500 rounded-full` inside the badge area, or append "Active" variant styling
  - [x] 3.2: When `status.enabled && !status.providerConfigured`, render an `<Alert>` below the toggle row with variant styling (amber/warning) showing the "not configured" warning message via i18n key `telemetry.providerNotConfigured`
  - [x] 3.3: When `!status.enabled`, show only the "Disabled" badge — no warning regardless of provider status
  - [x] 3.4: Add `data-testid="telemetry-provider-warning"` to the warning Alert
  - [x] 3.5: Add `data-testid="telemetry-provider-active"` to the active indicator

- [x] Task 4: Add i18n translation keys (AC: #1, #2)
  - [x] 4.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `settings`:
    - `telemetry.providerActive` — `"Analytics provider active"`
    - `telemetry.providerNotConfigured` — `"Telemetry enabled but analytics provider not configured. Your preference is saved and will take effect once the provider is set up."`
  - [x] 4.2: Add keys to `src/renderer/src/i18n/locales/fr.json` under `settings`:
    - `telemetry.providerActive` — `"Fournisseur d'analytiques actif"`
    - `telemetry.providerNotConfigured` — `"La télémétrie est activée mais le fournisseur d'analytiques n'est pas configuré. Votre préférence est enregistrée et prendra effet une fois le fournisseur configuré."`

- [x] Task 5: Test coverage (AC: All)
  - [x] 5.1: Unit tests for TelemetryService — `getTelemetryStatus()` returns `provider_configured` correctly
  - [x] 5.2: Unit tests for useTelemetry hook — `providerConfigured` is mapped from backend response
  - [x] 5.3: Component tests for TelemetrySettings:
    - Enabled + provider configured: badge shows "Enabled", active indicator visible, no warning
    - Enabled + provider NOT configured: badge shows "Enabled", warning Alert visible
    - Disabled + provider configured: badge shows "Disabled", no warning, no active indicator
    - Disabled + provider NOT configured: badge shows "Disabled", no warning
  - [x] 5.4: Verify IPC response never contains API key or host URL (assert `provider_configured` is boolean only)

## Dev Notes

### Current State

The telemetry UI (`TelemetrySettings.tsx`, ~215 lines) already has a toggle, badge ("Enabled"/"Disabled"), opt-in confirmation dialog, and expandable data description. The `useTelemetry` hook fetches status via `kg:privacy:getTelemetryStatus` IPC channel.

The `TelemetryService` backend (`src/services/kg/privacy/TelemetryService.ts`) returns `TelemetryStatus { enabled, opted_in_at, opted_out_at }`. The IPC handler is registered in `src/electron/handlers/migrated/privacyHandlers.ts`.

### Key Design Decisions

1. **Boolean-only provider status**: The backend must only return `provider_configured: true/false`. Never expose the API key, host URL, or any credential to the renderer process. This satisfies AC #4 and follows security best practices for Electron apps.

2. **User intent preserved**: When provider is not configured, the toggle still saves `telemetry_enabled = true`. The warning is purely informational. No blocking behavior.

3. **Warning styling**: Use the existing `<Alert>` component with amber/warning colors (Tailwind `text-amber-600 bg-amber-50 border-amber-200`, dark mode `dark:text-amber-400 dark:bg-amber-950 dark:border-amber-800`). The Badge component has `default`, `secondary`, `destructive`, and `outline` variants — no dedicated warning variant, so the warning goes below the toggle as an Alert, not as a badge change.

4. **Active indicator**: A small green dot (`w-2 h-2 bg-green-500 rounded-full`) next to the "Enabled" badge provides a subtle "provider is live" signal without changing the badge itself.

### Project Structure Notes

Files to modify:

- `src/services/kg/privacy/TelemetryService.ts` — add `provider_configured` to status
- `src/renderer/src/hooks/privacy/useTelemetry.ts` — add `providerConfigured` to frontend interface + transformer
- `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx` — add warning Alert + active indicator
- `src/renderer/src/i18n/locales/en.json` — 2 new keys under `settings.telemetry.*`
- `src/renderer/src/i18n/locales/fr.json` — 2 new keys under `settings.telemetry.*`

Existing test files to extend:

- `tests/unit/services/privacy/TelemetryService.test.ts`
- `tests/unit/components/settings/privacy/TelemetrySettings.test.tsx` (or create if not present)

### References

- Story 6.10 implementation: `_bmad-output/implementation-artifacts/6-10-no-telemetry-by-default.md`
- Privacy handlers: `src/electron/handlers/migrated/privacyHandlers.ts` (channels: `kg:privacy:getTelemetryStatus`, `kg:privacy:setTelemetryEnabled`)
- Badge component: `src/renderer/src/ui/shadcn/badge.tsx` (variants: default, secondary, destructive, outline)
- Alert component: `src/renderer/src/ui/Alert.tsx`
- Naming convention: backend `snake_case` (`provider_configured`), frontend `camelCase` (`providerConfigured`)

## Dev Agent Record

### Implementation Plan

- Task 1: Added `isProviderConfigured()` private method to TelemetryService that checks SecureConfigService for PostHog API key, returns boolean only. Made `provider_configured` non-optional in `TelemetryStatus` interface. Updated both `getTelemetryStatus()` and `setTelemetryEnabled()` to always include `provider_configured` via `isProviderConfigured()`.
- Task 2: Added `providerConfigured: boolean` to frontend `TelemetryStatus` interface, updated `transformStatus()` with `provider_configured ?? false` fallback, updated default state.
- Task 3: Added green dot indicator (`data-testid="telemetry-provider-active"`) next to "Enabled" badge when provider configured. Added warning Alert (`data-testid="telemetry-provider-warning"`) with `AlertTriangle` icon when enabled but not configured. Extracted `TelemetryConfirmDialog` to keep main component under 150-line lint limit.
- Task 4: Added `telemetry.providerActive` and `telemetry.providerNotConfigured` keys to both en.json and fr.json.
- Task 5: Extended TelemetryService tests with 5 new tests (provider_configured true/false/no-service, never exposes API key, boolean-only). Extended useTelemetry tests with 2 new tests (providerConfigured mapping, default false). Created TelemetrySettings component tests (12 tests) covering all 4 state combinations.

### Completion Notes

All 5 tasks completed. 57 tests pass across 3 test files (29 service + 16 hook + 12 component). TypeScript typecheck passes. No new lint errors. All 4 acceptance criteria verified by tests.

## File List

### Modified

- `src/services/kg/privacy/TelemetryService.ts` — made `provider_configured` required in interface, added `isProviderConfigured()` method, updated `getTelemetryStatus()` and `setTelemetryEnabled()`
- `src/renderer/src/hooks/privacy/useTelemetry.ts` — added `providerConfigured` to interface, transformer, and default state
- `src/renderer/src/components/settings/privacy/TelemetrySettings.tsx` — added green dot indicator, warning Alert, extracted `TelemetryConfirmDialog` component
- `src/renderer/src/i18n/locales/en.json` — added 2 telemetry provider keys
- `src/renderer/src/i18n/locales/fr.json` — added 2 telemetry provider keys
- `tests/unit/services/privacy/TelemetryService.test.ts` — added 5 tests for provider_configured
- `tests/unit/hooks/privacy/useTelemetry.test.ts` — added 2 tests for providerConfigured mapping

### Created

- `tests/unit/components/settings/privacy/TelemetrySettings.test.tsx` — 12 component tests for all provider status combinations

## Change Log

- 2026-03-13: Implemented Story 28.4 — Privacy Settings Provider Status Indicator. Added `provider_configured` boolean to TelemetryService status, mapped to frontend `providerConfigured`, added green dot active indicator and warning Alert to TelemetrySettings UI, with full i18n support (en/fr) and 57 passing tests.

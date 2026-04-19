# Auto-Update E2E Test — Design Spec

**Date:** 2026-04-17  
**Branch:** `feature/auto-update-e2e`  
**Scope:** Version N−1 detection + download trigger, against real GitHub release feed

---

## Goal

Battle-test the auto-update pipeline end-to-end: launch the app reporting version `0.5.2`
(one behind the live `0.5.3` release), confirm it detects the remote update automatically,
shows the update notification banner, and successfully initiates the download (progress bar
becomes visible). No mocks — real `electron-updater`, real `https://www.personalflow.ai/update`
feed, real `ch8ri0s/personalflow-releases` GitHub repo.

---

## Production Update Flow (as-built)

```
main/index.ts (startup)
  └─ performSilentUpdateCheck()          ← 5s delay after window ready
       └─ autoUpdater.checkForUpdates()  ← hits personalflow.ai/update feed
            └─ 'update-available' event
                 └─ configureAutoUpdater() → sendToAllWindows('update-available', ...)
                      └─ renderer: useUpdateNotification hook
                           └─ UpdateNotification banner appears in UI
                                └─ user clicks "Download Now"
                                     └─ versionDirectClient.download() IPC
                                          └─ autoUpdater.downloadUpdate()
                                               └─ 'download-progress' events
                                                    └─ progress bar visible
```

The `AboutModal` has a separate manual-check flow that calls `window.open()` for download
— it does NOT use the electron-updater download-with-progress path. This spec targets
the banner flow only.

---

## Changes

### 1. `src/main/index.ts` — Version override hook

Add at the top of the file, before any service initialisation:

```ts
// Test hook: allow E2E tests to simulate an older version
if (process.env.FORCE_APP_VERSION) {
  app.getVersion = () => process.env.FORCE_APP_VERSION!;
}
```

This makes every call to `app.getVersion()` return the override value for the duration
of the process. Covered calls: `SimpleVersionCheckService.checkForUpdates()`,
`version:getInfo` handler, `AboutModal` version display.

The `if` guard means zero impact in normal runs. No feature flag, no new abstraction.

### 2. `tests/e2e/updates/auto-update.spec.ts` — New spec file

Area: `updates`. Tags: `@regression @update @slow`.

The `@slow` tag excludes it from `test:e2e:regression` (`--grep-invert @slow`) and
`test:e2e:fast`. It runs via:

```bash
npx playwright test --grep @update
# or
npx playwright test tests/e2e/updates/auto-update.spec.ts
```

**Test: "detects remote update and shows notification banner"**

1. Launch Electron via `electronFixture.launch({ env: { FORCE_APP_VERSION: '0.5.2' } })`
2. Bypass onboarding (already handled by fixture)
3. Wait up to 45s for `[data-testid="update-notification"]` to appear
   — the silent check fires 5s after window ready; network round-trip adds a few seconds
4. Assert `[data-testid="update-notification-version-text"]` contains a version > `0.5.2`
5. Assert `[data-testid="update-notification-download-button"]` is visible

**Test: "triggers download and shows progress bar"**

Continues from test 1 state (or re-launches — see isolation note below):

6. Click `[data-testid="update-notification-download-button"]`
7. Wait up to 30s for `[data-testid="update-notification-progress-section"]` to be visible
8. Assert `[data-testid="update-notification-progress-bar"]` has `role="progressbar"`

**Isolation:** Each test launches a fresh Electron instance via `electronFixture.launch()`.
No shared state. Tests are sequential within the file (Playwright default for single-worker
slow tests).

**Timeout:** File-level `test.setTimeout(120_000)` (2 min). Per-test waits are scoped
with explicit `{ timeout: Ns }` on each `waitFor` call.

**Cleanup:** `fixture.cleanup()` in `afterEach` — closes Electron, removes temp userData dir.

### 3. No changes to `SettingsPage.ts`

The update notification banner is global (rendered at app root level, not inside Settings),
so no page-object changes are needed.

---

## What This Does NOT Test

- Full download completion (slow, tests electron-updater internals, not our code)
- Install + restart (`quitAndInstall`) — destructive, not E2E-testable
- About modal manual check flow — separate UI path, lower priority
- Windows platform — macOS only for this spec; CI is macOS

---

## Pre-existing Test Failures (baseline)

8 tests in `tests/unit/handlers/updateHandlers.test.ts` fail on the base branch
(`feature/29-3-natural-language-kg-query`) before any changes. These are pre-existing
and unrelated to this work — they involve `vi.resetModules()` + mock constructor
interaction in the wireAutoUpdateSetting tests. Not fixed in this spec.

---

## Runbook

```bash
# Build first (E2E needs dist-electron)
npm run build:electron

# Run just the update E2E
npx playwright test tests/e2e/updates/auto-update.spec.ts --headed

# Run with debug
npx playwright test tests/e2e/updates/auto-update.spec.ts --debug
```

> Requires network access to `https://www.personalflow.ai/update` and
> `https://api.github.com/repos/ch8ri0s/personalflow-releases/releases`.
> Will fail in air-gapped CI environments — use `--grep-invert @slow` in those.

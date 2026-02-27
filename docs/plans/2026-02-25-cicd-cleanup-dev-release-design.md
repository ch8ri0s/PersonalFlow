# CI/CD Cleanup + Dev Release Channel Design

**Date:** 2026-02-25
**Status:** Approved
**Scope:** Nuclear cleanup of GitHub Actions workflows + dev release channel with auto-update

## Decisions

- **Approach:** Nuclear — delete all existing workflows, build 4 clean files from scratch
- **Target platform:** macOS arm64 only (dev + production)
- **Dev release trigger:** Manual (workflow_dispatch)
- **Dev release signing:** Signed, not notarized
- **Production release signing:** Signed + notarized
- **Dev version scheme:** `X.Y.Z-dev.N` (auto-incremented)
- **Auto-update:** electron-updater with `allowPrerelease = true` for dev builds

## Final File Inventory

| File | Purpose |
|------|---------|
| `.github/workflows/ci.yml` | CI on push/PR to dev+main |
| `.github/workflows/dev-release.yml` | Manual dev channel release (macOS arm64) |
| `.github/workflows/release.yml` | Tag-triggered production release (macOS arm64) |
| `.github/workflows/claude-code-review.yml` | AI code review on PRs |

All other workflow files and `.github/workflow-config.yml` are deleted.

## Workflow 1: ci.yml

**Triggers:** Push to dev/main, PRs targeting dev/main

**Jobs:**

1. **preflight** (ubuntu, ~1min) — Smart change detection. Outputs: should_test, should_build, should_lint. Skips unnecessary work for docs-only changes.

2. **quality** (ubuntu, ~3min, skipped if docs-only) — `npm ci --ignore-scripts` (no native modules needed). TypeScript typecheck (main + renderer). ESLint `--max-warnings=0`. `npm audit --audit-level=critical`.

3. **test** (macos-latest arm64, ~8min, skipped if docs-only) — `npm ci` + native module rebuild for Node. `vitest run` unit tests (exclude perf benchmarks). Coverage upload to Codecov on main/dev push.

4. **build** (macos-latest arm64, ~5min, skipped if no src/config changes) — `npm ci` + native module rebuild for Electron. `electron-vite build`. Validate build artifacts (main.js, preload, renderer).

Concurrency group cancels in-progress runs on same branch.

## Workflow 2: dev-release.yml

**Trigger:** workflow_dispatch with inputs: `version_bump` (patch/minor/major), `skip_tests` (boolean).

**Version scheme:** `0.2.1-dev.1` → `0.2.1-dev.2` etc. Auto-incremented from existing GitHub releases. Base version bump resets the dev number.

**Jobs:**

1. **prepare** (ubuntu, ~1min) — Compute next dev version from existing releases.

2. **test** (macos-latest, ~8min, skippable) — Unit tests.

3. **build-release** (macos-latest arm64, ~10min) — Set dev version in package.json. `electron-vite build` + `electron-builder --mac --arm64 --publish=never`. Signed (CSC_LINK), NOT notarized. Outputs: DMG, ZIP, latest-mac.yml.

4. **publish** (ubuntu, ~2min) — Create GitHub pre-release tagged `vX.Y.Z-dev.N`. Upload artifacts. Auto-generated release notes.

## Workflow 3: release.yml

**Triggers:** Tag push `v[0-9]+.[0-9]+.[0-9]+`, `v*-beta.*`, `v*-alpha.*`. Also workflow_dispatch with `tag` input.

**Jobs:**

1. **validate** (ubuntu, ~3min) — Version extraction, channel detection (stable/beta/alpha). package.json version match. Typecheck + lint + unit tests.

2. **build** (macos-latest arm64, ~12min) — Apple certificate import. `electron-vite build` + `electron-builder --mac --arm64 --publish=never`. Signed + notarized. SHA256 checksums.

3. **release** (ubuntu, ~2min) — Download artifacts. Generate release notes. Create GitHub Release with DMG, ZIP, checksums, latest-mac.yml.

## Workflow 4: claude-code-review.yml

Kept as-is. PRs targeting dev/main. Uses `anthropics/claude-code-action@beta` with PersonalFLOW-specific review prompt.

## Code Changes

### SimpleVersionCheckService.ts

Add `allowPrerelease = true` when running a dev build:

```typescript
const currentVersion = app.getVersion();
if (currentVersion.includes('-dev.')) {
  autoUpdater.allowPrerelease = true;
}
```

### electron-builder.config.js

Add `DEV_RELEASE` env var check for CI dev builds. Dev release uses dev icon, dev appId (`com.personalflow.crm.dev`), dev product name (`PersonalFLOW (Dev)`), signed but NOT notarized. Keeps `hardenedRuntime: true` and signing identity active (unlike local dev which disables signing entirely).

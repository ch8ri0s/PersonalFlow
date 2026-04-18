---
title: 'PersonalFLOW Closed Alpha Release Readiness'
slug: 'closed-alpha-release-readiness'
created: '2026-03-22'
status: 'ready-for-dev'
stepsCompleted: [1, 2, 3, 4]
tech_stack:
  [
    'Electron 40',
    'electron-builder',
    'electron-updater',
    'better-sqlite3-multiple-ciphers',
    'React 19',
    'TypeScript 5.9',
    'GitHub Actions',
    'Tailwind 4',
    'i18next',
  ]
files_to_modify:
  - 'src/main/db/MainDatabaseService.ts'
  - 'src/renderer/src/components/FeedbackWidget.tsx'
  - '.github/workflows/release.yml'
files_to_create:
  - 'docs/alpha/welcome.md'
  - 'docs/alpha/chrome-extension-install.md'
  - 'docs/alpha/rollout-plan.md'
code_patterns:
  - 'IPC factory pattern for handlers'
  - 'EUPL-1.2 license header on all source files'
  - 'snake_case backend / camelCase frontend'
  - 'lazy-loaded components via Suspense in AppLayout'
  - 'i18next for all user-facing strings'
test_patterns:
  - 'Vitest with happy-dom for renderer'
  - 'data-testid attributes on all interactive elements'
---

# Tech-Spec: PersonalFLOW Closed Alpha Release Readiness

**Created:** 2026-03-22

## Overview

### Problem Statement

PersonalFLOW is feature-complete for a closed alpha but has never been installed outside the dev environment. Key gaps: (1) no pre-migration SQLite backup before running schema migrations — a failed migration leaves user data unrecoverable; (2) Windows code signing cert not configured in CI; (3) GitHub Releases will become publicly accessible when the repo goes open source, breaking closed alpha access control; (4) the in-app feedback widget points to a Google Form instead of a dedicated alpha feedback channel; (5) no alpha trust documentation (ToS, privacy explainer, EUPL explainer, cohort guide).

### Solution

Complete a minimal set of targeted changes across 3 code files and 3 documentation files before the first alpha user is invited. The update notification and changelog display are already fully implemented — scope is smaller than initially assumed.

### Scope

**In Scope:**

- Pre-migration SQLite file backup in `MainDatabaseService.runMigrations()`
- Windows code signing env vars wired into `release.yml` CI workflow
- FeedbackWidget URL updated to dedicated alpha feedback channel
- Alpha welcome document (ToS, privacy, EUPL, NDA-lite, cohort segmentation, expectations)
- Chrome extension Developer Mode install guide
- Staged rollout plan document (Wave 1/2/3 + hard 6-week end date)

**Out of Scope:**

- Building new product features for alpha
- Gmail/LinkedIn integration bug fixes (assumed working; testing only)
- EUPL legal review for commercial model (external counsel)
- Purchasing Windows OV/EV signing certificate (process, not code)
- Linux distribution
- Activation metrics telemetry (manual tracking process, not code)
- OAuth pre-consent trust screen (separate story)
- Changelog on relaunch (already implemented in `UpdateNotification.tsx` ✅)
- Update announcement process (process-only, no code change needed)

## Context for Development

### Codebase Patterns

- Backend uses `snake_case`, frontend uses `camelCase`
- All source files have `// SPDX-License-Identifier: EUPL-1.2` header
- `AppLayout.tsx` lazy-loads all overlay components via `Suspense`
- `FeedbackWidget.tsx` — floating FAB bottom-right, opens external URL via `window.kg.invoke('system:openExternal', { url })`. Only the `feedbackUrl` const needs changing.
- `UpdateNotification.tsx` — fully implemented, shows `releaseNotes` from GitHub Release body in the update banner. No changes needed.
- `MainDatabaseService.runMigrations()` at line 229 — calls `migrator.pending()` then `migrator.up()` with no backup before execution.
- CI `release.yml` builds macOS + Windows in parallel matrix. macOS signing uses `APPLE_CERTIFICATE_P12`/`APPLE_CERTIFICATE_PASSWORD` secrets already wired. Windows build step missing `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD`.
- `build:draft` npm script already exists — `electron-builder --publish=draft`. Alpha builds MUST use this, not `build:publish`.
- `verifyUpdateCodeSignature: true` in Windows build config — unsigned Windows builds will fail auto-update signature verification.
- Node `fs` module is available in main process without additional imports in `MainDatabaseService.ts` (check existing imports — add `import fs from 'fs'` if not present).

### Files to Reference

| File                                                 | Purpose                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| `src/main/db/MainDatabaseService.ts:229`             | `runMigrations()` — pre-backup insertion point before `migrator.up()` |
| `src/renderer/src/components/FeedbackWidget.tsx:18`  | `feedbackUrl` const — change this URL                                 |
| `.github/workflows/release.yml:136`                  | Windows build step — add signing env vars here                        |
| `src/electron/handlers/migrated/updateHandlers.ts`   | Reference for `update-available` event shape ✅                       |
| `src/renderer/src/components/UpdateNotification.tsx` | Already complete — no changes needed ✅                               |
| `package.json` (build.win)                           | `verifyUpdateCodeSignature: true` constraint                          |
| `scripts/setup-codesigning.sh`                       | macOS signing reference pattern                                       |

### Technical Decisions

- **Pre-migration backup**: `fs.copyFileSync(this.dbPath, \`${this.dbPath}.backup-${Date.now()}\`)`before`migrator.up()`. On successful migration, delete backups where `Date.now() - timestamp > 30 _ 24 _ 60 _ 60 _ 1000`. Parse timestamp from filename suffix. Skip cleanup if no backups exist.
- **Windows signing CI**: Add `WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}` and `WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}` to the `env:` block of the `🔨 Build PersonalFlow draft release` step, scoped only to the Windows matrix job using `if: matrix.os == 'windows-latest'` or conditionally in env.
- **FeedbackWidget URL**: Replace Google Form URL with a GitHub Issue form URL or `mailto:` link to a dedicated alpha support address. The component structure stays identical.
- **Draft releases**: All alpha builds via `npm run build:draft`. Never use `build:publish` until stable release. GitHub draft releases are not visible to the public even when repo is public.
- **Git secret scan**: Run `npx gitleaks detect --source . --no-git` locally before flipping repo public. Document as a checklist item in `rollout-plan.md`.
- **Alpha docs location**: `docs/alpha/` directory — not committed to public docs, can be gitignored or kept internal. Use plain Markdown.

---

## Implementation Plan

### Tasks

**Workstream 1: Data Safety**

- [ ] Task 1: Add pre-migration SQLite backup to `MainDatabaseService`
  - File: `src/main/db/MainDatabaseService.ts`
  - Action: In `runMigrations()`, after the `pending.length === 0` early return, add:
    1. Import `fs` from `'node:fs'` at top of file if not already imported
    2. Before `migrator.up()` call, copy DB: `fs.copyFileSync(this.dbPath, \`${this.dbPath}.backup-${Date.now()}\`)`
    3. Log the backup: `logger.info('Created pre-migration backup', { path: backupPath })`
    4. After successful `migrator.up()`, clean up backups older than 30 days: list files in `path.dirname(this.dbPath)` matching `*.backup-*`, parse timestamp suffix, delete files where timestamp < now - 30 days
    5. Wrap cleanup in try/catch — log warning on failure, never throw (cleanup is non-critical)
  - Notes: `this.dbPath` is the SQLite file path already available on the class. Use `path.dirname` + `path.basename` for sibling file creation.

**Workstream 2: Windows Distribution**

- [ ] Task 2: Wire Windows code signing into CI release workflow
  - File: `.github/workflows/release.yml`
  - Action: In the `🔨 Build PersonalFlow draft release` step, the `env:` block currently has `GH_TOKEN`, `APPLE_ID`, `APPLE_APP_PASSWORD`, `APPLE_TEAM_ID`, `CSC_LINK`, `CSC_KEY_PASSWORD`. Add:
    ```yaml
    WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}
    WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}
    ```
  - Notes: electron-builder automatically reads `WIN_CSC_LINK` (base64-encoded .p12) and `WIN_CSC_KEY_PASSWORD`. The secrets themselves (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`) must be added to the GitHub repo's Actions secrets by Olivier once the Windows OV/EV cert is purchased. The workflow change can be committed now — it will gracefully produce unsigned builds until the secrets are set.

**Workstream 3: Feedback Channel**

- [ ] Task 3: Update FeedbackWidget to use alpha feedback channel
  - File: `src/renderer/src/components/FeedbackWidget.tsx`
  - Action: Replace the `feedbackUrl` const value (line 18) from the Google Form URL to the dedicated alpha feedback destination. Options:
    - GitHub Issue form: `https://github.com/ch8ri0s/PersonalFlow/issues/new?template=alpha-feedback.md`
    - Or a `mailto:` link: `mailto:olivier@[domain]?subject=PersonalFLOW%20Alpha%20Feedback`
  - Decision needed: Which feedback destination? (GitHub Issue form requires creating `alpha-feedback.md` issue template; mailto is simpler but goes to email)
  - Notes: No structural changes. The expand/collapse behavior, FAB button, and `window.kg.invoke('system:openExternal')` call all stay identical.

- [ ] Task 3b (if GitHub Issue form chosen): Create alpha feedback issue template
  - File: `.github/ISSUE_TEMPLATE/alpha-feedback.md`
  - Action: Create issue template with fields: What happened, Steps to reproduce, Platform (Mac/Windows), App version, Expected behavior

**Workstream 4: Alpha Documentation**

- [ ] Task 4: Create alpha welcome document
  - File: `docs/alpha/welcome.md`
  - Action: Write document covering:
    1. **What PersonalFLOW is** — privacy-first desktop CRM, local data, no cloud
    2. **What alpha means** — rough edges expected, data may be wiped before beta
    3. **Where your data lives** — SQLite on your machine at `~/Library/Application Support/PersonalFLOW/` (Mac) or `%APPDATA%\PersonalFLOW\` (Windows)
    4. **License** — EUPL-1.2 in plain English: open source, copyleft, what it means for you as a user (nothing, you're just using it)
    5. **Please don't share publicly** — NDA-lite ask, one paragraph
    6. **How to give feedback** — link to feedback channel (from Task 3)
    7. **How to get support** — async channel link, response within 24hrs
    8. **Cohort guide** — table: Technical users (self-serve: check logs, try restart, then report) vs. Non-technical users (report immediately, Olivier will investigate)
    9. **Known limitations** — list any known alpha gaps

- [ ] Task 5: Create Chrome extension install guide
  - File: `docs/alpha/chrome-extension-install.md`
  - Action: Write step-by-step guide:
    1. Open Chrome → `chrome://extensions`
    2. Enable "Developer mode" toggle (top right)
    3. Click "Load unpacked"
    4. Navigate to PersonalFLOW app → `resources/extensions/linkedin` (or wherever the extension is unpacked)
    5. Verify extension appears in toolbar
    6. Corporate Chrome note: if Developer Mode is greyed out, IT policy blocks it — contact your IT admin or use personal Chrome profile
    7. Troubleshooting: extension not appearing, LinkedIn capture not triggering, local server connection errors
  - Notes: Include actual extension path once confirmed. Add screenshots placeholder text.

- [ ] Task 6: Create staged rollout plan document
  - File: `docs/alpha/rollout-plan.md`
  - Action: Write document covering:
    1. **Alpha end date**: 6 weeks from Wave 1 start (fill in date when Wave 1 launches)
    2. **Wave 1** (Week 1-2): 3 most technical users — goal: validate install + update pipeline; fix blockers before broader rollout
    3. **Wave 2** (Week 3-4): 5 additional users (mix of tech/non-tech) — goal: validate onboarding + feature completeness
    4. **Wave 3** (Week 5-6): Remaining cohort — goal: collect product signal for beta roadmap
    5. **Graduation criteria**: What does "alpha done" look like? (e.g., update pipeline verified, no P0 bugs, 3+ weeks of active usage signal)
    6. **Update process**: Announce in alpha channel 24hrs before pushing any build; include changelog in GitHub Release draft body
    7. **Pre-open-source checklist**: Run `npx gitleaks detect --source .` before flipping repo public; switch GitHub Releases from draft to published only for stable releases
    8. **Cohort list**: Table with name, wave, platform, tech level, contact

### Acceptance Criteria

**AC1 — Pre-migration backup created:**

- Given the app launches with pending DB migrations, when `runMigrations()` runs, then a `.backup-{timestamp}` file is created in the same directory as the SQLite database before any migration executes.

**AC2 — Backup survives migration failure:**

- Given a migration fails (throws), when the error propagates, then the `.backup-{timestamp}` file still exists and is a valid copy of the pre-migration database state.

**AC3 — Old backups cleaned up:**

- Given migrations run successfully and backup files older than 30 days exist, when cleanup runs, then files older than 30 days are deleted and files newer than 30 days are retained.

**AC4 — Cleanup failure is non-fatal:**

- Given backup cleanup throws an error, when the error is caught, then a warning is logged and `runMigrations()` does not throw (app continues normally).

**AC5 — Windows CI signing env vars present:**

- Given `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets are set in GitHub Actions, when `release.yml` runs the Windows build step, then electron-builder picks up the signing cert and produces a signed `.exe`.

**AC6 — Windows CI graceful without secrets:**

- Given `WIN_CSC_LINK` secret is NOT set, when `release.yml` runs the Windows build step, then the build produces an unsigned `.exe` without failing the workflow.

**AC7 — Feedback widget opens alpha channel:**

- Given a user clicks the feedback FAB, when the panel opens and they click "Send Feedback", then the system opens the alpha feedback URL (GitHub Issue form or mailto) via `system:openExternal`.

**AC8 — Alpha welcome doc covers all trust topics:**

- Given a new alpha user reads `docs/alpha/welcome.md`, then the document answers: where is my data, what does EUPL mean for me, what can I share publicly, how do I give feedback, how do I get support.

**AC9 — Chrome extension guide works for non-technical users:**

- Given a non-technical user follows `docs/alpha/chrome-extension-install.md`, when they complete the steps on a standard Chrome install, then the LinkedIn extension is loaded and functional.

**AC10 — Rollout plan specifies hard end date and wave sizes:**

- Given `docs/alpha/rollout-plan.md` is read, then it specifies Wave 1 = 3 users, Wave 2 = 5 users, Wave 3 = remainder, and a hard alpha end date 6 weeks from Wave 1 start.

---

## Additional Context

### Dependencies

- **Windows OV/EV certificate**: Must be purchased externally before Windows signing works. The CI wiring (Task 2) can be merged now; it gracefully produces unsigned builds until secrets are set.
- **Alpha feedback channel decision**: Task 3 requires deciding between GitHub Issue form and mailto. If GitHub Issue form: create `.github/ISSUE_TEMPLATE/alpha-feedback.md` (Task 3b).
- **Node `fs` import**: Verify `MainDatabaseService.ts` imports `fs` — add `import fs from 'node:fs'` and `import path from 'node:path'` if missing.

### Testing Strategy

**Task 1 (pre-migration backup) — unit test:**

- Test file: `tests/unit/main/MainDatabaseService.backup.test.ts` (new)
- Mock `fs.copyFileSync` and `fs.readdirSync`/`fs.unlinkSync`
- Test: backup file created when pending migrations exist
- Test: backup NOT created when no pending migrations
- Test: cleanup deletes files older than 30 days, keeps newer files
- Test: cleanup failure (mock throws) → warning logged, no throw

**Task 2 (CI signing) — manual verification:**

- Trigger `release.yml` workflow manually after adding env vars
- Verify Windows artifact is signed: `signtool verify /pa PersonalFLOW-Setup.exe`

**Task 3 (FeedbackWidget URL) — manual + existing tests:**

- Existing `FeedbackWidget` tests should still pass (no structural changes)
- Manual: click FAB → verify correct URL opens in system browser

**Task 4-6 (docs) — manual review:**

- Read-through by Olivier before sending to alpha cohort
- Ask one technical and one non-technical friend to follow Chrome extension guide cold

### Manual Pre-Alpha Checklist (Run Before Wave 1)

```
[ ] Task 1-3 merged and passing CI
[ ] npm run build:draft triggered via release.yml workflow_dispatch
[ ] Install resulting DMG on a non-dev Mac — full install + first launch
[ ] Install resulting EXE on Windows VM — verify SmartScreen behavior
[ ] Test Gmail OAuth with a real non-dev Google account
[ ] Test LinkedIn extension install following docs/alpha/chrome-extension-install.md
[ ] Test update pipeline: install v0.2.0, push v0.2.1 draft, verify update notification appears
[ ] Verify FeedbackWidget opens correct alpha feedback URL
[ ] Run: npx gitleaks detect --source . (before going open source)
[ ] Invite Wave 1 (3 users) with link to docs/alpha/welcome.md
```

### Notes

- **Changelog already works**: `UpdateNotification.tsx` already displays `releaseNotes` from GitHub Release body. Just write good release notes in the GitHub draft.
- **Draft releases survive open source**: GitHub draft releases are not publicly listed even in public repos. Use `npm run build:draft` for all alpha builds.
- **`verifyUpdateCodeSignature: true`**: Once Windows signing is active, auto-updates will verify the signature. This is correct behavior — don't disable it.
- **Backup file naming**: Use `Date.now()` (Unix ms timestamp) as suffix. Cleanup parses it back with `parseInt(filename.split('.backup-')[1])`. Simple and reliable.
- **Future**: OAuth pre-consent trust screen (showing what Gmail scopes actually access) is a high-value trust feature — recommended for Wave 2 or beta, not blocking alpha.

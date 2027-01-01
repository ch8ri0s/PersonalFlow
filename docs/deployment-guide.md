# PersonalFLOW -- Deployment Guide

This document covers the complete build, packaging, release, and deployment process for PersonalFLOW, a privacy-focused desktop application built with Electron, React, and SQLite.

---

## Table of Contents

1. [Build System Overview](#1-build-system-overview)
2. [Build Targets](#2-build-targets)
3. [Packaging Configuration](#3-packaging-configuration)
4. [Platform-Specific Builds](#4-platform-specific-builds)
5. [CI/CD Pipelines](#5-cicd-pipelines)
6. [Release Process](#6-release-process)
7. [Auto-Update Mechanism](#7-auto-update-mechanism)
8. [Database Deployment](#8-database-deployment)
9. [Security Configuration (Production)](#9-security-configuration-production)
10. [Environment Variables](#10-environment-variables)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Build System Overview

PersonalFLOW uses **electron-vite** (built on Vite 7) as its build tool and **electron-builder** as its packaging and distribution tool. The application compiles into three distinct build targets that correspond to the Electron process model.

### Architecture

```
Source Code (TypeScript + React)
        |
   electron-vite
   /     |      \
  v      v       v
Main   Preload  Renderer
(ESM)  (CJS)    (SPA)
        |
  electron-builder
   /     |      \
  v      v       v
macOS  Windows  Linux
(DMG)  (NSIS)   (AppImage/deb/rpm)
```

### Build Tool Chain

| Layer        | Tool             | Purpose                                      |
|--------------|------------------|----------------------------------------------|
| Compilation  | electron-vite 5  | Multi-target TypeScript/React compilation     |
| Bundling     | Rollup (via Vite) | Module bundling with tree-shaking            |
| Transpiling  | esbuild          | Fast TypeScript/JSX transformation            |
| Packaging    | electron-builder | Platform-specific installers and distribution |
| Native Deps  | Node-API prebuilds | SQLite + ONNX binaries load under Node and Electron; nothing is recompiled |

### Build Commands

```bash
# Full production build (icon generation + compile + package)
npm run build

# Build Electron app only (no packaging step)
npm run build:electron

# Individual target builds
npm run build:renderer         # Renderer process only (SPA)

# Platform-specific packaging
npm run build:mac              # macOS DMG + ZIP
npm run build:win              # Windows NSIS installer
npm run build:signed           # Signed macOS build (no publish)
npm run build:publish          # Build and publish to GitHub Releases
npm run build:draft            # Build and publish as draft release
```

### Prerequisites

- **Node.js**: >= 22.0.0 (enforced via `engines` field in `package.json`)
- **npm**: Matching version shipped with Node.js 22
- **Python 3**: Required for native module compilation (node-gyp)
- **Platform build tools**: Xcode Command Line Tools (macOS), Visual Studio Build Tools (Windows)

---

## 2. Build Targets

PersonalFLOW compiles into three separate bundles, each with distinct requirements.

### 2.1 Main Process

The main process runs in Node.js within Electron and handles database operations, IPC, native module integration, and system-level functionality.

| Property          | Value                                                                 |
|-------------------|-----------------------------------------------------------------------|
| **Output**        | `dist-electron/main/`                                                 |
| **Format**        | ES Modules (`format: 'es'`)                                          |
| **Entry**         | `src/main/index.ts`                                                   |
| **Code splitting**| Disabled (`inlineDynamicImports: true`)                               |
| **Minification**  | Disabled (`minify: false`)                                            |
| **Alias**         | `@` maps to `src/`                                                    |

**External dependencies** (not bundled, loaded from `node_modules` at runtime):

- `better-sqlite3` -- SQLite database driver (native)
- `better-sqlite3-multiple-ciphers` -- Encrypted SQLite variant (native)
- `onnxruntime-node` -- ONNX Runtime for AI inference (native)
- `@xenova/transformers` -- Transformers.js for local AI
- `googleapis`, `google-auth-library`, `gcp-metadata` -- Google API clients
- `keytar` -- OS keychain access (native)
- `dompurify`, `bcrypt`, `ollama` -- Various utilities

**CJS Shim Plugin**: A custom Rollup plugin (`fixCjsShimPlugin`) injects CommonJS compatibility shims (`__filename`, `__dirname`, `require`) into the ES module output. This resolves an electron-vite bug where the built-in shim plugin incorrectly identifies property names containing "import" as import statements.

### 2.2 Preload Script

The preload script bridges the main and renderer processes. It runs in a restricted context with access to Node.js APIs but exposes only whitelisted functionality to the renderer via `contextBridge`.

| Property          | Value                                                  |
|-------------------|--------------------------------------------------------|
| **Output**        | `dist-electron/preload/preload.cjs`                    |
| **Format**        | CommonJS (`format: 'cjs'`)                             |
| **Entry**         | `src/main/preload.ts`                                  |
| **Sourcemaps**    | Development only                                       |
| **Minification**  | Production only                                        |
| **esbuild target**| `node22`                                               |

The preload script enforces a strict **channel whitelist** for IPC communication. Only channels matching approved prefixes (e.g., `entity:`, `relation:`, `search:`, `workflow:`, `settings:`) or exact channel names are forwarded between processes.

### 2.3 Renderer Process

The renderer process is a standard React single-page application served in Electron's Chromium-based window.

| Property            | Value                                                |
|---------------------|------------------------------------------------------|
| **Output**          | `dist/`                                              |
| **Format**          | SPA (`appType: 'spa'`)                               |
| **Root**            | `src/renderer/`                                      |
| **SSR**             | Explicitly disabled                                  |
| **Sourcemaps**      | Enabled                                              |
| **React**           | Automatic JSX runtime with Fast Refresh              |
| **Dev server port** | 3003                                                 |
| **Alias**           | `@renderer` maps to `src/renderer/src/`              |

**Dependency optimization strategy**:

- **Pre-bundled** (loaded at startup): `react`, `react-dom`, `react-router-dom`, `zustand`, `@xyflow/react`, `i18next`, `react-hot-toast`, `clsx`, `class-variance-authority`, `tailwind-merge`
- **Lazy-loaded** (loaded on demand): `framer-motion`, `@tanstack/react-table`, `@tanstack/react-virtual`, `lucide-react`
- **Excluded** (never pre-bundled): Native modules, test dependencies, Electron-specific modules

---

## 3. Packaging Configuration

Packaging is handled by electron-builder with configuration split between `electron-builder.config.js` (primary, used at build time) and the `build` key in `package.json` (fallback/override).

### General Settings

| Setting           | Value                                               |
|-------------------|-----------------------------------------------------|
| **App ID**        | `com.personalflow.crm`                              |
| **Product name**  | PersonalFLOW                                        |
| **Publish target**| GitHub Releases (`ch8ri0s/PersonalFlow`)            |
| **Compression**   | Maximum                                             |
| **Artifact naming**| `${productName}-${version}-${os}-${arch}.${ext}`   |
| **Output dir**    | `release/${version}`                                |

### Files Included in the App Bundle

```
dist-electron/main/**/*          # Main process bundle
dist-electron/preload/**/*       # Preload script
dist/index.html                  # Renderer entry point
dist/theme-init.js               # Theme initialization script
dist/assets/**/*                 # Renderer static assets
node_modules/**/*                # Runtime dependencies
src/database/migrations/**/*     # Database migrations
package.json                     # Package metadata
```

### ASAR Configuration

Native modules and certain large dependencies are unpacked from the ASAR archive because they need filesystem access at runtime:

```
**/*.node                                   # All native addon binaries
**/node_modules/@xenova/transformers/**/*    # Transformers.js assets
**/node_modules/onnxruntime-node/**/*        # ONNX Runtime binaries
**/database/migrations/**/*                  # SQLite migration files
```

### Native Module Handling

Nothing is rebuilt after `npm install` or before a build. `better-sqlite3-multiple-ciphers` ships one prebuilt Node-API binary per platform (`prebuilds/<platform>-<arch>.node`), which loads under both Node.js and Electron. `electron-builder.config.cjs` keeps only the target platform's binary in each package, and `scripts/verify-packaged-win-app.cjs` checks it is present in the Windows build.

---

## 4. Platform-Specific Builds

### 4.1 macOS

**Target formats**: DMG installer + ZIP archive (for auto-updates)

**Architecture**: Per-architecture builds (`arm64` for Apple Silicon, `x64` for Intel)

**Build command**:
```bash
npm run build:mac
```

#### Code Signing

| Setting              | Value                                                     |
|----------------------|-----------------------------------------------------------|
| **Identity**         | Apple Developer ID certificate (SHA1 fingerprint in config)|
| **Hardened runtime** | Enabled (required for notarization)                       |
| **Entitlements**     | `assets/entitlements.plist` (app), `assets/entitlements.helper.plist` (helper apps) |
| **Signature type**   | `distribution`                                            |
| **Hash algorithm**   | SHA-256                                                   |
| **Timestamp server** | `http://timestamp.apple.com/ts01` (with fallbacks)        |

#### Notarization

Notarization is enabled for production builds and disabled for development builds. The notarization process submits the signed app to Apple for verification, which is required for apps distributed outside the Mac App Store on macOS 10.15+.

Required environment variables for CI:
```bash
APPLE_ID=<your-apple-id>
APPLE_APP_PASSWORD=<app-specific-password>
APPLE_TEAM_ID=<team-id>
CSC_LINK=<base64-encoded-certificate>
CSC_KEY_PASSWORD=<certificate-password>
```

#### Entitlements

Entitlements apply per executable, so the helper apps (window, GPU, utility processes) have their own file, `assets/entitlements.helper.plist`, with only the three `com.apple.security.cs.*` entries below. Without `allow-jit` there, the app opens on a white window. Signing starts each helper once and fails the build if one crashes.

The app's entitlements file (`assets/entitlements.plist`) grants the following capabilities:

| Entitlement                                            | Purpose                                    |
|--------------------------------------------------------|--------------------------------------------|
| `com.apple.security.cs.allow-jit`                      | JIT compilation for native modules         |
| `com.apple.security.cs.allow-unsigned-executable-memory`| Required by Electron with native modules  |
| `com.apple.security.cs.disable-library-validation`     | Load native addon binaries                 |
| `com.apple.security.network.client`                    | Outbound network (sync, API, updates)      |
| `com.apple.security.network.server`                    | Local MCP server                           |
| `com.apple.security.files.user-selected.read-write`    | File import/export                         |
| `com.apple.security.files.downloads.read-write`        | Download directory access                  |
| `com.apple.security.print`                             | Print support                              |

The app is **not sandboxed** (`app-sandbox: false`) because it requires direct filesystem access for the SQLite database and native module loading.

#### ContactsHelper Binary

A native Swift binary (`ContactsHelper`) for Apple Contacts integration is bundled as an extra resource at `Contents/Resources/ContactsHelper`. Builds are included for three architectures:

- `arm64-apple-macosx` (Apple Silicon)
- `x86_64-apple-macosx` (Intel)
- Universal `release` build

#### DMG Configuration

| Setting       | Value                           |
|---------------|---------------------------------|
| **Title**     | `PersonalFLOW ${version}`       |
| **Background**| `assets/dmg-background.png`     |
| **Window size**| 540 x 380                      |
| **Layout**    | App icon left, Applications link right |

### 4.2 Windows

**Target format**: NSIS installer

**Architecture**: x64 only

**Build command**:
```bash
npm run build:win
```

#### NSIS Installer Settings

| Setting                         | Value                  |
|---------------------------------|------------------------|
| **One-click install**           | Disabled               |
| **Elevation allowed**           | Yes                    |
| **Custom install directory**    | Yes                    |
| **Desktop shortcut**            | Yes                    |
| **Start menu shortcut**         | Yes                    |
| **Shortcut name**               | PersonalFLOW           |
| **Delete app data on uninstall**| No (preserves user data)|
| **Per-machine install**         | No (per-user)          |

#### Code Signing

Windows code signing uses Authenticode with a PFX certificate. In CI, the release job passes the base64-encoded PFX secret `WINDOWS_CERTIFICATE_P12` and its password `WINDOWS_CERTIFICATE_PASSWORD` to electron-builder as `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD`, on the Windows matrix leg only. Without the secret, `WIN_CSC_LINK` is set to an empty string and the Windows build is unsigned (it must not fall back to `CSC_LINK`, which carries the Apple certificate). When the secret is present, `scripts/verify-packaged-win-app.cjs --require-signature` asserts a `Valid` Authenticode signature on `PersonalFLOW.exe` and the installer.

> **Auto-update:** `verifyUpdateCodeSignature` is on, so an installed Windows app only accepts updates signed by the publisher recorded in its own `app-update.yml`. Changing the signing identity — including v2.0.4's Apple-certificate signature to unsigned or to a Windows certificate — means existing Windows installs must reinstall once manually.

### 4.3 Linux

**Target formats**: AppImage, deb, rpm

**Category**: Office

**Build command**:
```bash
# No dedicated npm script -- use electron-builder directly:
npx electron-builder --linux
```

Linux builds follow the same ASAR unpacking rules as other platforms.

### Development Builds

When `NODE_ENV=development`, the following overrides apply:

- Code signing is disabled (`identity: null`)
- Notarization is disabled
- Hardened runtime is disabled
- Gatekeeper assessment is disabled
- Product name becomes `PersonalFLOW (Dev)`
- App ID becomes `com.personalflow.crm.dev`
- Development-specific icons are used (`icon-dev.*`)

---

## 5. CI/CD Pipelines

PersonalFLOW uses GitHub Actions with multiple workflow files for different purposes.

### 5.1 Quality Gate (`quality-gate.yml`)

> **Note:** there is no `quality-gate.yml` any more. These checks now run as the `Quality` job of `optimized-unified-ci-cd.yml` (section 5.2). The stage list below is the historical shape of the gate, not a file to look for.

**Triggers**: Push to `main`, `dev`, `GPT5`; pull requests to `main`, `dev`

**Runner**: `ubuntu-latest` with Node.js 22.x

**Pipeline stages**:

1. **TypeScript compilation check** (`npm run typecheck`)
2. **ESLint analysis** (`npm run lint`)
3. **Component size check** (`npm run check:components`) -- enforces 500-line limit
4. **Circular dependency check** (`npm run check:circular`)
5. **Dependency analysis** (`node scripts/dependency-cleanup.cjs`)
6. **Security audit** (`npm audit --audit-level critical`)
7. **Test execution** (`npm test`)
8. **Coverage report** (`npm run test:coverage`) -- uploaded to Codecov
9. **Build verification** (`npm run build:electron`)

**PR-specific jobs** (run only on pull requests):
- **Component analysis**: Checks line counts of changed files against limits
- **Performance analysis**: Bundle size analysis and dependency tree report
- **Security scan**: Detailed vulnerability and license compliance audit

### 5.2 Optimized Unified CI/CD (`optimized-unified-ci-cd.yml`)

**Triggers**: Push to `main`/`dev`, pull requests, release events, manual dispatch

**Key features**:
- **Smart change detection**: A `preflight` job analyzes which files changed and decides which downstream jobs to run
- **Conditional execution**: Tests, builds, and security scans only run when relevant files changed
- **Concurrency control**: `cancel-in-progress` prevents duplicate runs for the same branch
- **Memory optimization**: `NODE_OPTIONS: --max-old-space-size=4096`

**Pipeline stages**:

```
preflight (Smart Change Detection)
    |
    +--> security-quality (TypeScript, ESLint, privacy patterns, npm audit)
    |
    +--> test-suite (macOS + Windows matrix, strategy-based execution)
    |
    +--> build-validation (macOS + Windows matrix, artifact verification)
    |
    +--> release-build (on release events only, code-signed platform builds)
    |
    +--> summary (comprehensive pipeline report)
```

**Test strategies** (determined by preflight analysis):
- `full`: Source and test files changed -- run complete suite
- `affected`: Only source files changed -- run affected tests
- `tests-only`: Only test files changed -- run modified tests
- `integration`: Config files changed -- run integration tests
- `skip`: No relevant changes

### 5.3 Packaging dry run (`optimized-unified-ci-cd.yml`, manual dispatch)

There is no separate `release.yml`. A dry run is a `workflow_dispatch` of `optimized-unified-ci-cd.yml`.

**Inputs**:
- `platform_build`: set to `true` to run the platform packaging jobs
- `platform`: `Windows`, `macOS` or `both`
- `skip_tests`, `force_build`: optional

```bash
gh workflow run optimized-unified-ci-cd.yml --ref main \
  -f platform_build=true -f platform=both
```

**What it does**: runs Preflight, Quality, Tests, Build and E2E, then packages and signs the chosen platforms. Installers are uploaded as run artifacts (`installers-macOS`, `installers-Windows`). **Nothing is published**: the release, notes and promote jobs only run on a published release (section 5.4). Use it before a release to prove both platforms build, without minting a version.

### 5.4 Production release (`optimized-unified-ci-cd.yml`, `release: published`)

**Trigger**: a GitHub release **published** in `ch8ri0s/PersonalFlow`. **Pushing a tag does not start anything.** The tag is only the ref the release points at.

**Pipeline** (all in `optimized-unified-ci-cd.yml`):
1. **Hold release** marks the release as a prerelease, so it is not `latest` while it has no installers. **Gates**: Preflight, Tests, Build, E2E must pass (Tests may be skipped when no source changed).
2. **Release macOS / Release Windows** (matrix): builds, signs, notarizes (macOS) and uploads. Both platforms upload to **the release that triggered the run**, with the workflow's own `GITHUB_TOKEN`.
3. **Release Notes** and **Release Extension ZIP**: notes and the browser-extension package.
4. **Promote release**: checks that the release holds `latest-mac.yml`, `latest.yml`, a `.dmg` and a `.exe`, then lifts the prerelease mark and makes it `latest`. If anything is missing it refuses, and the release stays a prerelease.

The update feed serves whatever release is `latest`. A prerelease never is, so a failed release leaves existing installs untouched. If a job fails, fix the cause and run `gh run rerun <run-id> --failed` on the release run. You do not need to recreate the release.

---

## 6. Release Process

### Version Management

The application version is managed in `package.json` and must match the Git tag. Three places carry it, and they must agree:

- `package.json` (`version`)
- `package-lock.json` (line 3 and the `packages[""]` entry only; any other `"version"` belongs to a dependency)
- `extensions/linkedin/manifest.json`

The MCP skill files embed the version too. After a bump run `npm run mcp:skill:gen` and commit `src/mcp/skill/SKILL.md` and `skillContent.ts`, or the `skillSync` test fails.

The version line never goes back below 2.x: `electron-updater` compares semver, so a lower number is never offered as an update.

### Release Channels

Only the **stable** channel is in use: every published release is a normal release and becomes the feed's `latest`. Tags such as `v1.0.0-beta.N` are accepted by the version format, but **no beta or alpha feed is wired up**: nothing in the pipeline or the app selects a channel. GitHub does not count a pre-release as `latest`, so marking a release as pre-release keeps it out of the feed. That is how v2.0.2 was pulled from the macOS feed after it landed incomplete. It is a way to withdraw a release, not a tested beta channel.

To test before shipping, use the packaging dry run (section 5.3).

### Step-by-Step Release Workflow

Git Flow applies: `release/<version>` is cut from `dev`, `hotfix/<name>` from `main`. Both are merged into `main` by a person, then back-merged into `dev`.

1. **Bump the version** in the three places above, update `CHANGELOG.md`, and regenerate the MCP skill (`npm run mcp:skill:gen`).

2. **Run the quality gate locally**:
   ```bash
   npm run typecheck && npm run lint
   npm test
   npm run build:electron
   ```

3. **Open the PR into `main`** and get CI green. The required checks are Preflight, Quality, Tests, New-code coverage gate, Mutation gate, Integration (related), Build, E2E, E2E Extension and Sprint-status consistency. Merge with a **merge commit**, not squash.

4. **Tag the merge commit on `main`** and push the tag:
   ```bash
   git tag -a v1.0.6 <merge-commit-sha> -m "Release 1.0.6"
   git push origin v1.0.6
   ```

5. **Optional: packaging dry run** (section 5.3) on `main`, to confirm both platforms build before anything is published.

6. **Publish the release** (this is what starts the build and the publication):
   ```bash
   gh release create v1.0.6 --verify-tag --prerelease --title "PersonalFLOW 1.0.6" --notes-file notes.md
   ```
   Keep `--prerelease`: the pipeline removes it once the installers are uploaded. Without it, the release is `latest` with no installers until the pipeline's first job marks it, and update checks fail in between.

   Section 5.4 describes what runs. Check that `v1.0.6` ends up marked `Latest` and holding `latest-mac.yml`, `latest.yml`, the `.dmg`, `.zip` and `.exe`.

7. **Back-merge `main` into `dev`** through a PR, again with a merge commit.

### Release smoke test: assistants (manual, macOS)

Run this once per release on the packaged macOS build, after installing it from the DMG. It repeats the ChatGPT desktop part of the PRD Q3 check (B1–B4, first run 2026-12-07) against the real app instead of the Q3 test server. It does not decide whether the release ships: a failure changes the release notes and the picker (see the fallbacks below). Record the result in the release notes. CI cannot run it.

1. Install the packaged app and seed one contact you can recognise (for example "Ada Lovelace").
2. In PersonalFLOW, open Settings → Integrations → AI Agent Access, pick **ChatGPT desktop** and confirm. Check the result rows: "Connected" and "Skills added". If PersonalFLOW later asks "Approve ChatGPT desktop?" (first connection, Story 92.7), approve it.
3. Fully quit the ChatGPT desktop app (⌘Q), then reopen it.
4. In a new ChatGPT chat, ask: *"Use PersonalFLOW to find Ada Lovelace."*
   - [ ] **B1.** ChatGPT uses the PersonalFLOW skill copied to `~/.agents/skills/`.
   - [ ] **B2.** ChatGPT calls `find-contacts` and answers with the seeded contact.
5. Change any ChatGPT setting, quit and reopen ChatGPT, then relaunch PersonalFLOW.
   - [ ] **B3.** The `personalflow` entry in `~/.codex/config.toml` and the copied skills are still present, and Settings still shows ChatGPT desktop as Connected.
   - [ ] **B4.** Write down the ChatGPT plan you tested with (ChatGPT Settings → Account). The Free plan worked on 2026-12-07. If a plan or region now gates local tools, update the picker's "what it needs" line.
6. Quit PersonalFLOW and ask again.
   - [ ] **B5 (FR-L30).** ChatGPT relays that PersonalFLOW is not running and says how to open it, with no contact data. Ask it to open PersonalFLOW: `start-personalflow` starts the app in the background, and the same question then answers with the seeded contact.

**Fallbacks (FR-L25):**

- **Tool calls fail (B2 fails):** ChatGPT desktop is **listed as not supported** in that release's release notes. Taking it out of the picker (unsupported assistants are not listed there, only named in the line under the list) needs its own code change. Claude Desktop and "Other assistant" are unaffected.
- **Only self-registration fails:** the entry or skills are not written or not picked up (step 2 or B3 fails), but a hand-added entry from "Other assistant" makes B2 pass. ChatGPT desktop then starts as **Manual setup** and opens the copyable setup. It is not listed as unsupported.

Windows stays unverified until the same checklist runs there (NFR-CF11).

### Build Artifacts

Names follow `${productName}-${version}-${os}-${arch}.${ext}` (`electron-builder.config.cjs`). They are attached to the [GitHub releases of this repository](https://github.com/ch8ri0s/PersonalFlow/releases). Releases before 2.1.1 keep their installers in the former artifacts repo, `ch8ri0s/personalflow-releases`.

| Platform | Artifact                                  | Purpose          |
|----------|-------------------------------------------|------------------|
| macOS    | `PersonalFLOW-{version}-mac-arm64.dmg`    | Manual install   |
| macOS    | `PersonalFLOW-{version}-mac-arm64.zip`    | Auto-update      |
| macOS    | `latest-mac.yml`                          | Update metadata  |
| Windows  | `PersonalFLOW-{version}-win-x64.exe`      | NSIS installer   |
| Windows  | `latest.yml`                              | Update metadata  |
| All      | `*.blockmap`                              | Delta updates    |

---

## 7. Auto-Update Mechanism

PersonalFLOW implements a **privacy-first auto-update** system using `electron-updater` with the `SimpleVersionCheckService`.

### Design Principles

- **No automatic downloads**: `autoDownload` is set to `false`. The user must explicitly initiate downloads.
- **No automatic installs**: `autoInstallOnAppQuit` is set to `false`. The user controls when updates are applied.
- **SHA-512 verification**: Downloaded files are verified against checksums from the release metadata.
- **Generic feed**: the app reads `https://www.personalflow.ai/update`, which serves the `latest*.yml` files and artifacts of the latest release of `ch8ri0s/PersonalFlow` (redirects in `vercel.json` of the website repo). An incomplete `latest` release would therefore break update checks for every install, which is why a release stays a prerelease until it is complete.

### Update Flow

```
1. App checks for updates via SimpleVersionCheckService
       |
2. electron-updater reads `latest*.yml` from the update feed
       |
3. Version comparison (semantic versioning)
       |
4. If newer version found:
   - Display update notification to user
   - Show release notes and download URL
       |
5. User chooses to download (manual action)
       |
6. SHA-512 hash verification of downloaded file
       |
7. User chooses to install (manual action)
```

### IPC Channels

| Channel              | Direction       | Purpose                              |
|----------------------|-----------------|--------------------------------------|
| `version:check`      | Renderer -> Main | Check for available updates          |
| `version:getInfo`    | Renderer -> Main | Get current app version and info     |
| `version:download`   | Renderer -> Main | Reserved (not yet implemented)       |
| `version:install`    | Renderer -> Main | Reserved (not yet implemented)       |
| `version:openReleases` | Renderer -> Main | Open GitHub Releases in browser   |
| `system:getAppInfo`  | Renderer -> Main | Get platform, arch, dev mode status  |
| `check-for-updates`  | Renderer -> Main | Legacy compatibility handler         |

### Feed Configuration

```typescript
autoUpdater.setFeedURL({
  provider: 'generic',
  url: 'https://www.personalflow.ai/update',
});
```

---

## 8. Database Deployment

### Storage Location

The SQLite database is stored in the Electron `userData` directory, which varies by platform:

| Platform | Path                                                              |
|----------|-------------------------------------------------------------------|
| macOS    | `~/Library/Application Support/personalflow/`                     |
| Windows  | `%APPDATA%/personalflow/`                                         |
| Linux    | `~/.config/personalflow/`                                         |

### Schema

PersonalFLOW uses a Knowledge Graph architecture with three core tables:

- `entities` -- All data objects (contacts, companies, emails, phones, meetings, settings)
- `relations` -- Typed relationships between entities
- `observations` -- Attribute/value pairs for entities

### Migration System

Migrations are stored in `src/database/migrations/` and run automatically on application startup using the Umzug migration framework.

```bash
# Create a new migration
npm run migration:create <name>

# Run pending migrations
npm run migration:up

# Revert last migration
npm run migration:down

# Check migration status
npm run migration:pending
npm run migration:executed
```

Migrations are bundled inside the ASAR archive (unpacked) at `src/database/migrations/**/*` and are available at runtime.

### Database Backup

```bash
npm run db:backup            # Backup both production and development databases
npm run db:backup:prod       # Backup production database only
npm run db:backup:dev        # Backup development database only
```

### Encryption

Optional database encryption is available via `better-sqlite3-multiple-ciphers`. This provides at-rest encryption for the SQLite database using industry-standard ciphers.

```bash
npm run enable-encryption    # Enable encryption on existing database
npm run encryption:status    # Check current encryption status
```

---

## 9. Security Configuration (Production)

### Electron Security Settings

PersonalFLOW follows Electron security best practices for production builds:

| Setting              | Value    | Purpose                                          |
|----------------------|----------|--------------------------------------------------|
| `nodeIntegration`    | `false`  | Prevent renderer from accessing Node.js APIs     |
| `contextIsolation`   | `true`   | Isolate preload script context from renderer     |
| `sandbox`            | `true`   | Enable Chromium sandbox for renderer process     |
| `webSecurity`        | `true`   | Enforce same-origin policy (disabled in dev only)|

### Content Security Policy

**Production CSP** (applied via HTTP response headers):

```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self' data:;
connect-src 'self';
worker-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self'
```

Key restrictions in production:
- No `unsafe-inline` or `unsafe-eval` for scripts
- No external font or stylesheet sources
- No external connection sources
- `object-src 'none'` prevents plugin-based attacks

### IPC Channel Whitelist

The preload script enforces a strict whitelist of allowed IPC channels. Only channels matching approved prefixes or exact names are forwarded between the renderer and main processes. This prevents the renderer from invoking arbitrary IPC handlers.

**Allowed channel prefixes**:
```
kg:, entity:, relation:, search:, contact:, contactsNative:,
company:, organization:, workflow:, contact-workflow:, merge-workflow:,
import-workflow:, bulk-import:, duplicate:, merge:, gmail:, linkedin:,
public-linkedin:, mac-contacts:, macContacts:, analytics:, opik:, posthog:,
settings:, user:, intelligence:, ai:, update:, version:, system:, app:,
sync:, migration:, tag:, relationship:, data:, database:, connector:,
note:, reminder:, enrichment:, keychain:
```

### macOS Hardened Runtime

Production macOS builds use hardened runtime with code signing and notarization. This prevents loading of unauthorized dynamic libraries, modifying executable memory, and other potential attack vectors.

### Dependency Security

The CI pipeline includes:
- `npm audit` at the `critical` level (blocks on critical vulnerabilities)
- Automated checks for hardcoded credentials in source code
- SQL injection pattern scanning
- License compliance reporting

---

## 10. Environment Variables

### Production Runtime

| Variable                | Value        | Purpose                                    |
|-------------------------|--------------|--------------------------------------------|
| `NODE_ENV`              | `production` | Enable production optimizations            |
| `ENABLE_EMBEDDINGS`     | `true`       | Enable AI embedding generation             |
| `ORT_LOGGING_LEVEL`     | `3`          | ONNX Runtime log level (warning)           |
| `OAUTH_CALLBACK_PORT`   | `8080`       | OAuth callback server port                 |

### Development Runtime

| Variable                              | Value         | Purpose                               |
|---------------------------------------|---------------|---------------------------------------|
| `NODE_ENV`                            | `development` | Enable development features           |
| `ELECTRON_PRELOAD_TS`                 | `1`           | Enable TypeScript preload support     |
| `VITE_DEV_SERVER_PORT`                | `3003`        | Vite dev server port                  |

### CI/CD Environment

| Variable                  | Purpose                                      |
|---------------------------|----------------------------------------------|
| `CI`                      | Indicates CI environment                     |
| `NODE_OPTIONS`            | `--max-old-space-size=4096` (6144 for releases)|
| `GH_TOKEN`                | GitHub token for publishing releases         |
| `APPLE_ID`                | Apple ID for notarization                    |
| `APPLE_APP_PASSWORD`      | App-specific password for notarization       |
| `APPLE_TEAM_ID`           | Apple Developer Team ID                      |
| `APPLE_CERTIFICATE_P12`   | Base64-encoded signing certificate           |
| `APPLE_CERTIFICATE_PASSWORD` | Certificate password                      |
| `WINDOWS_CERTIFICATE_P12` | Base64-encoded Windows PFX (→ `WIN_CSC_LINK`) |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows PFX password (→ `WIN_CSC_KEY_PASSWORD`) |
| `CODECOV_TOKEN`           | Token for coverage upload                    |
| `TIMESTAMP_SERVER`        | Override timestamp server URL                |

---

## 11. Troubleshooting

### Build Issues

#### Native module fails to load

**Symptom**: `npm start` / `npm run dev` stops at `[verify-native]`, or the build or app reports it cannot load `better-sqlite3-multiple-ciphers`.

**Solution**: there is no per-ABI rebuild. Check `node --version` (the prebuilds need Node.js >= 22.14), reinstall with `npm ci`, then run `node scripts/verify-native-modules.cjs` to see which binary loaded or why it failed.

#### CJS shim injection errors

**Symptom**: Runtime errors about `__filename`, `__dirname`, or `require` being undefined in the main process bundle.

**Cause**: The built-in electron-vite CJS shim plugin may incorrectly inject shims mid-code when property names contain the word "import".

**Solution**: The custom `fixCjsShimPlugin` in `electron.vite.config.js` handles this automatically. If issues persist, check that `inlineDynamicImports: true` is set in the main process Rollup config.

#### Out of memory during build

**Symptom**: Build process crashes with `JavaScript heap out of memory`.

**Solution**:
```bash
export NODE_OPTIONS="--max-old-space-size=8192"
npm run build
```

### Packaging Issues

#### macOS code signing failures

**Symptom**: `codesign` or notarization errors during `npm run build:mac`.

**Solution**:
1. Verify your Apple Developer certificate is installed in the Keychain:
   ```bash
   security find-identity -v -p codesigning
   ```
2. Check the certificate identity matches the value in `electron-builder.config.js`
3. Ensure the entitlements file exists at `assets/entitlements.plist`
4. If timestamp server is down, try an alternative:
   ```bash
   npm run build:signed:retry     # Uses timestamp.digicert.com
   npm run build:signed:sectigo   # Uses timestamp.sectigo.com
   ```

#### Development build without signing

To build a macOS app without code signing for local testing:
```bash
cross-env NODE_ENV=development npm run build:electron
```

#### ASAR-related errors at runtime

**Symptom**: Native modules fail to load in the packaged app with `ENOENT` or `MODULE_NOT_FOUND` errors.

**Solution**: Verify that the failing module is listed in the `asarUnpack` configuration in `electron-builder.config.js`. All `.node` files and the `@xenova/transformers` package must be unpacked.

### CI/CD Issues

#### Tests pass locally but fail in CI

**Common causes**:
1. **Memory limits**: CI runners have limited memory. Set `NODE_OPTIONS='--max-old-space-size=8192'` for test execution
2. **Platform differences**: Some tests may behave differently on Linux (CI) vs macOS (local). Check the test matrix in the workflow file

#### Workflow not running for a push

**Cause**: The optimized CI/CD pipeline uses concurrency groups with `cancel-in-progress: true`. A new push cancels the previous run for the same branch.

**Solution**: This is intentional. Wait for the latest push to complete.

### Database Issues

#### Migrations fail on startup

**Symptom**: Application fails to start with migration errors.

**Solution**:
```bash
# Check pending migrations
npm run migration:pending

# Run migrations manually
npm run migration:up

# If a migration is corrupt, revert and retry
npm run migration:down
npm run migration:up
```

#### Database corruption

**Solution**:
```bash
# Create a backup first
npm run db:backup

# Check and fix database integrity
npm run db:check
npm run db:fix
```

### Update Issues

#### Auto-update check fails

**Symptom**: "Failed to check for updates" error in the About modal.

**Common causes**:
1. The app is not packaged (`app.isPackaged` returns `false` in development)
2. Network connectivity issues to `api.github.com`
3. The GitHub repository is private but the feed is configured as `private: false`

**Solution**: Updates are only functional in packaged (production) builds. In development, the check is intentionally skipped.

#### Downloaded update fails verification

**Symptom**: SHA-512 hash mismatch after download.

**Solution**: Re-download the update from the GitHub Releases page. If the issue persists, the release artifact may have been corrupted during upload. Check the `checksums-*.txt` file published with the release.

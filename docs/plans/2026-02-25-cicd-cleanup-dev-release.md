# CI/CD Cleanup + Dev Release Channel Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace all existing GitHub Actions workflows with 4 clean files and enable a dev release channel with auto-update.

**Architecture:** Nuclear cleanup of `.github/workflows/` (17 files + config deleted). 4 new workflows: CI (push/PR), dev-release (manual, macOS arm64, signed not notarized), release (tag-triggered, macOS arm64, signed + notarized), claude-code-review (PRs). Minor code changes to `SimpleVersionCheckService.ts` and `electron-builder.config.js` for dev channel support.

**Tech Stack:** GitHub Actions, electron-builder, electron-updater, Node 22, Vitest, electron-vite

---

### Task 1: Delete all existing workflow files

**Files:**
- Delete: `.github/workflows/DISABLED-ci-cd.yml.disabled`
- Delete: `.github/workflows/DISABLED-ci.yml.disabled`
- Delete: `.github/workflows/DISABLED-claude.yml.bak`
- Delete: `.github/workflows/DISABLED-coverage-report.yml.bak`
- Delete: `.github/workflows/DISABLED-enhanced-ci.yml.disabled`
- Delete: `.github/workflows/DISABLED-pr-checks.yml.bak`
- Delete: `.github/workflows/DISABLED-streamlined-ci-cd.yml.bak`
- Delete: `.github/workflows/DISABLED-unified-ci-cd.yml.disabled`
- Delete: `.github/workflows/IMPLEMENTATION-GUIDE.md`
- Delete: `.github/workflows/MIGRATION-PLAN.md`
- Delete: `.github/workflows/optimized-unified-ci-cd.yml`
- Delete: `.github/workflows/quality-gate.yml`
- Delete: `.github/workflows/release-production.yml`
- Delete: `.github/workflows/release.yml`
- Delete: `.github/workflows/native-modules-check.yml`
- Delete: `.github/workflows/legacy-check.yml`
- Delete: `.github/workflows/claude-code-review.yml`
- Delete: `.github/workflow-config.yml`

**Step 1: Delete all files**

```bash
rm -f .github/workflows/DISABLED-ci-cd.yml.disabled \
      .github/workflows/DISABLED-ci.yml.disabled \
      .github/workflows/DISABLED-claude.yml.bak \
      .github/workflows/DISABLED-coverage-report.yml.bak \
      .github/workflows/DISABLED-enhanced-ci.yml.disabled \
      .github/workflows/DISABLED-pr-checks.yml.bak \
      .github/workflows/DISABLED-streamlined-ci-cd.yml.bak \
      .github/workflows/DISABLED-unified-ci-cd.yml.disabled \
      .github/workflows/IMPLEMENTATION-GUIDE.md \
      .github/workflows/MIGRATION-PLAN.md \
      .github/workflows/optimized-unified-ci-cd.yml \
      .github/workflows/quality-gate.yml \
      .github/workflows/release-production.yml \
      .github/workflows/release.yml \
      .github/workflows/native-modules-check.yml \
      .github/workflows/legacy-check.yml \
      .github/workflows/claude-code-review.yml \
      .github/workflow-config.yml
```

**Step 2: Verify directory is empty**

```bash
ls .github/workflows/
```

Expected: empty directory (or directory not found)

**Step 3: Commit**

```bash
git add -A .github/
git commit -m "chore: delete all legacy GitHub Actions workflows

Nuclear cleanup — all 17 workflow files and workflow-config.yml removed.
Will be replaced with 4 clean workflow files."
```

---

### Task 2: Create ci.yml

**Files:**
- Create: `.github/workflows/ci.yml`

**Step 1: Create the CI workflow**

```yaml
name: CI

on:
  push:
    branches: [dev, main]
  pull_request:
    branches: [dev, main]

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

env:
  NODE_VERSION: '22'
  NODE_OPTIONS: '--max-old-space-size=4096'

jobs:
  preflight:
    name: Change Detection
    runs-on: ubuntu-latest
    timeout-minutes: 3
    outputs:
      should_lint: ${{ steps.detect.outputs.should_lint }}
      should_test: ${{ steps.detect.outputs.should_test }}
      should_build: ${{ steps.detect.outputs.should_build }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Detect changes
        id: detect
        run: |
          if [ "${{ github.event_name }}" = "pull_request" ]; then
            BASE="${{ github.event.pull_request.base.sha }}"
          else
            BASE="HEAD~1"
          fi

          CHANGED=$(git diff --name-only "$BASE" HEAD 2>/dev/null || echo "")

          SRC=$(echo "$CHANGED" | grep -cE '^src/.*\.(ts|tsx|js|jsx)$' || true)
          TESTS=$(echo "$CHANGED" | grep -cE '\.(test|spec)\.(ts|tsx)$' || true)
          CONFIG=$(echo "$CHANGED" | grep -cE '(package\.json|tsconfig|vite\.config|electron\.vite|eslint)' || true)
          DOCS=$(echo "$CHANGED" | grep -cE '\.(md|txt)$|^docs/' || true)

          TOTAL=$(echo "$CHANGED" | grep -c '.' || true)
          CODE=$((SRC + TESTS + CONFIG))

          if [ "$CODE" -gt 0 ] || [ "$TOTAL" -eq 0 ]; then
            echo "should_lint=true" >> $GITHUB_OUTPUT
            echo "should_test=true" >> $GITHUB_OUTPUT
          else
            echo "should_lint=false" >> $GITHUB_OUTPUT
            echo "should_test=false" >> $GITHUB_OUTPUT
          fi

          if [ "$SRC" -gt 0 ] || [ "$CONFIG" -gt 0 ] || [ "$TOTAL" -eq 0 ]; then
            echo "should_build=true" >> $GITHUB_OUTPUT
          else
            echo "should_build=false" >> $GITHUB_OUTPUT
          fi

          echo "Changes: src=$SRC tests=$TESTS config=$CONFIG docs=$DOCS"

  quality:
    name: Quality
    runs-on: ubuntu-latest
    needs: preflight
    if: needs.preflight.outputs.should_lint == 'true'
    timeout-minutes: 8
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - run: npm ci --ignore-scripts
      - run: npm run typecheck
      - run: npm run lint
      - run: npm audit --audit-level=critical

  test:
    name: Test
    runs-on: macos-latest
    needs: preflight
    if: needs.preflight.outputs.should_test == 'true'
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - run: npm ci
      - run: npm run rebuild:node

      - name: Run unit tests
        run: npm run test:ci:unit
        env:
          CI: true
          NODE_ENV: test

      - name: Upload coverage
        if: github.event_name == 'push'
        uses: codecov/codecov-action@v4
        with:
          file: ./coverage/lcov.info
          flags: unit-tests
          token: ${{ secrets.CODECOV_TOKEN }}
          fail_ci_if_error: false
        continue-on-error: true

  build:
    name: Build
    runs-on: macos-latest
    needs: preflight
    if: needs.preflight.outputs.should_build == 'true'
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - run: npm ci
      - run: npm run rebuild:electron
      - run: npm run copy-native-deps
      - run: npm run build:electron
        env:
          CI: true

      - name: Validate artifacts
        run: |
          test -f dist-electron/main/main.js || { echo "Missing main.js"; exit 1; }
          find dist-electron -name "preload*" -type f | grep -q . || { echo "Missing preload"; exit 1; }
          test -d dist || { echo "Missing renderer dist"; exit 1; }
          echo "Build artifacts valid"
```

**Step 2: Validate YAML syntax**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"
```

Expected: no error

**Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add CI workflow with smart change detection

Quality (ubuntu): typecheck + lint + security audit
Test (macOS arm64): unit tests + coverage
Build (macOS arm64): electron-vite build + artifact validation
Smart preflight skips unnecessary jobs for docs-only changes."
```

---

### Task 3: Create dev-release.yml

**Files:**
- Create: `.github/workflows/dev-release.yml`

**Step 1: Create the dev release workflow**

```yaml
name: Dev Release

on:
  workflow_dispatch:
    inputs:
      version_bump:
        description: 'Version bump type'
        required: true
        type: choice
        options:
          - patch
          - minor
          - major
      skip_tests:
        description: 'Skip tests'
        required: false
        type: boolean
        default: false

concurrency:
  group: dev-release
  cancel-in-progress: false

env:
  NODE_VERSION: '22'
  NODE_OPTIONS: '--max-old-space-size=6144'

jobs:
  prepare:
    name: Prepare Version
    runs-on: ubuntu-latest
    timeout-minutes: 3
    outputs:
      version: ${{ steps.version.outputs.version }}
      tag: ${{ steps.version.outputs.tag }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}

      - name: Compute dev version
        id: version
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          CURRENT=$(node -p "require('./package.json').version")
          IFS='.' read -r MAJOR MINOR PATCH <<< "$CURRENT"

          case "${{ inputs.version_bump }}" in
            major) MAJOR=$((MAJOR + 1)); MINOR=0; PATCH=0 ;;
            minor) MINOR=$((MINOR + 1)); PATCH=0 ;;
            patch) PATCH=$((PATCH + 1)) ;;
          esac

          BASE="${MAJOR}.${MINOR}.${PATCH}"

          # Find highest existing dev number for this base version
          LATEST_DEV=$(gh release list --limit 100 --json tagName -q \
            "[.[] | select(.tagName | startswith(\"v${BASE}-dev.\")) | .tagName | ltrimstr(\"v${BASE}-dev.\") | tonumber] | max // 0")

          DEV_NUM=$((LATEST_DEV + 1))
          VERSION="${BASE}-dev.${DEV_NUM}"

          echo "version=${VERSION}" >> $GITHUB_OUTPUT
          echo "tag=v${VERSION}" >> $GITHUB_OUTPUT
          echo "Dev release version: ${VERSION} (tag: v${VERSION})"

  test:
    name: Test
    runs-on: macos-latest
    needs: prepare
    if: inputs.skip_tests != true
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - run: npm ci
      - run: npm run rebuild:node

      - name: Run unit tests
        run: npm run test:ci:unit
        env:
          CI: true
          NODE_ENV: test

  build:
    name: Build macOS arm64
    runs-on: macos-latest
    needs: [prepare, test]
    if: always() && needs.prepare.result == 'success' && (needs.test.result == 'success' || needs.test.result == 'skipped')
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - name: Set dev version
        run: npm version "${{ needs.prepare.outputs.version }}" --no-git-tag-version

      - run: npm ci
      - run: npm run rebuild:electron
      - run: npm run copy-native-deps
      - run: npm run prepare-icon:dev

      - name: Build Electron app
        run: electron-vite build
        env:
          CI: true

      - name: Package with electron-builder
        run: |
          npx electron-builder --mac dmg zip \
            --arm64 \
            --publish never \
            --config electron-builder.config.js
        env:
          CI: true
          DEV_RELEASE: 'true'
          CSC_LINK: ${{ secrets.APPLE_CERTIFICATE_P12 }}
          CSC_KEY_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}

      - name: List artifacts
        run: |
          echo "Build output:"
          find release/ -type f \( -name "*.dmg" -o -name "*.zip" -o -name "*.yml" -o -name "*.yaml" \) | head -20
          ls -lh release/${{ needs.prepare.outputs.version }}/ 2>/dev/null || ls -lh release/ 2>/dev/null || true

      - uses: actions/upload-artifact@v4
        with:
          name: dev-release-macos
          path: |
            release/**/*.dmg
            release/**/*.zip
            release/**/latest-mac.yml
          if-no-files-found: error
          retention-days: 30

  publish:
    name: Publish
    runs-on: ubuntu-latest
    needs: [prepare, build]
    permissions:
      contents: write
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/download-artifact@v4
        with:
          name: dev-release-macos
          path: artifacts

      - name: Generate release notes
        id: notes
        run: |
          PREV_TAG=$(gh release list --limit 1 --json tagName -q '.[0].tagName' 2>/dev/null || echo "")
          if [ -n "$PREV_TAG" ]; then
            NOTES=$(git log --pretty=format:"- %s (%h)" "${PREV_TAG}..HEAD" 2>/dev/null | head -30)
          else
            NOTES=$(git log --pretty=format:"- %s (%h)" -20)
          fi

          cat > release-notes.md <<EOF
          ## PersonalFLOW ${{ needs.prepare.outputs.version }} (Dev)

          Development build for testing. Install side-by-side with production.

          ### Changes since last release
          ${NOTES}

          ### Install
          Download the DMG, open it, drag PersonalFLOW (Dev) to Applications.
          You may need to right-click > Open on first launch (signed but not notarized).
          EOF
        env:
          GH_TOKEN: ${{ github.token }}

      - name: Create GitHub pre-release
        run: |
          gh release create "${{ needs.prepare.outputs.tag }}" \
            --title "PersonalFLOW ${{ needs.prepare.outputs.version }} (Dev)" \
            --notes-file release-notes.md \
            --prerelease \
            artifacts/**/*
        env:
          GH_TOKEN: ${{ github.token }}
```

**Step 2: Validate YAML syntax**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/dev-release.yml'))"
```

Expected: no error

**Step 3: Commit**

```bash
git add .github/workflows/dev-release.yml
git commit -m "ci: add dev release workflow with auto-versioning

Manual trigger (workflow_dispatch) for macOS arm64 dev builds.
Auto-increments vX.Y.Z-dev.N versions from existing releases.
Signed but not notarized. Published as GitHub pre-release.
Supports skip_tests option for faster iteration."
```

---

### Task 4: Create release.yml

**Files:**
- Create: `.github/workflows/release.yml`

**Step 1: Create the production release workflow**

```yaml
name: Release

on:
  push:
    tags:
      - 'v[0-9]+.[0-9]+.[0-9]+'
      - 'v[0-9]+.[0-9]+.[0-9]+-beta.[0-9]+'
      - 'v[0-9]+.[0-9]+.[0-9]+-alpha.[0-9]+'
  workflow_dispatch:
    inputs:
      tag:
        description: 'Tag to release (e.g., v0.3.0)'
        required: true
        type: string

concurrency:
  group: release
  cancel-in-progress: false

env:
  NODE_VERSION: '22'
  NODE_OPTIONS: '--max-old-space-size=6144'

jobs:
  validate:
    name: Validate
    runs-on: ubuntu-latest
    timeout-minutes: 10
    outputs:
      version: ${{ steps.extract.outputs.version }}
      is_prerelease: ${{ steps.extract.outputs.is_prerelease }}
      channel: ${{ steps.extract.outputs.channel }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - name: Extract version
        id: extract
        run: |
          if [ "${{ github.event_name }}" = "workflow_dispatch" ]; then
            TAG="${{ inputs.tag }}"
          else
            TAG="${GITHUB_REF#refs/tags/}"
          fi

          VERSION="${TAG#v}"
          echo "version=${VERSION}" >> $GITHUB_OUTPUT

          if [[ "$TAG" == *"-alpha."* ]]; then
            echo "is_prerelease=true" >> $GITHUB_OUTPUT
            echo "channel=alpha" >> $GITHUB_OUTPUT
          elif [[ "$TAG" == *"-beta."* ]]; then
            echo "is_prerelease=true" >> $GITHUB_OUTPUT
            echo "channel=beta" >> $GITHUB_OUTPUT
          else
            echo "is_prerelease=false" >> $GITHUB_OUTPUT
            echo "channel=stable" >> $GITHUB_OUTPUT
          fi

          echo "Release: ${VERSION} (channel: $(grep channel <<< "$(cat $GITHUB_OUTPUT)" | tail -1 | cut -d= -f2))"

      - name: Validate version match
        run: |
          PACKAGE_VERSION=$(node -p "require('./package.json').version")
          TAG_VERSION="${{ steps.extract.outputs.version }}"
          if [ "$PACKAGE_VERSION" != "$TAG_VERSION" ]; then
            echo "Version mismatch: package.json=$PACKAGE_VERSION tag=$TAG_VERSION"
            exit 1
          fi

      - run: npm ci --ignore-scripts
      - run: npm run typecheck
      - run: npm run lint

  build:
    name: Build macOS arm64
    runs-on: macos-latest
    needs: validate
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: npm

      - run: npm ci
      - run: npm run rebuild:electron
      - run: npm run copy-native-deps
      - run: npm run prepare-icon:prod

      - name: Build Electron app
        run: electron-vite build
        env:
          CI: true

      - name: Setup code signing
        env:
          APPLE_CERTIFICATE_P12: ${{ secrets.APPLE_CERTIFICATE_P12 }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
        run: |
          if [ -z "$APPLE_CERTIFICATE_P12" ]; then
            echo "No certificate — build will be unsigned"
            exit 0
          fi
          echo "$APPLE_CERTIFICATE_P12" | base64 --decode > certificate.p12
          security create-keychain -p actions build.keychain
          security default-keychain -s build.keychain
          security unlock-keychain -p actions build.keychain
          security import certificate.p12 -k build.keychain -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
          security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k actions build.keychain
          rm certificate.p12

      - name: Package with electron-builder
        run: |
          npx electron-builder --mac dmg zip \
            --arm64 \
            --publish never \
            --config electron-builder.config.js
        env:
          CI: true
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_APP_PASSWORD: ${{ secrets.APPLE_APP_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
          CSC_LINK: ${{ secrets.APPLE_CERTIFICATE_P12 }}
          CSC_KEY_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}

      - name: Generate checksums
        run: |
          cd release/${{ needs.validate.outputs.version }} 2>/dev/null || cd release
          shasum -a 256 *.dmg *.zip > checksums.txt 2>/dev/null || true
          cat checksums.txt

      - name: Cleanup keychain
        if: always()
        run: security delete-keychain build.keychain 2>/dev/null || true

      - uses: actions/upload-artifact@v4
        with:
          name: release-macos
          path: |
            release/**/*.dmg
            release/**/*.zip
            release/**/*.yml
            release/**/checksums.txt
          if-no-files-found: error
          retention-days: 30

  publish:
    name: Publish
    runs-on: ubuntu-latest
    needs: [validate, build]
    permissions:
      contents: write
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/download-artifact@v4
        with:
          name: release-macos
          path: artifacts

      - name: Generate release notes
        run: |
          TAG="v${{ needs.validate.outputs.version }}"
          PREV_TAG=$(git describe --tags --abbrev=0 "${TAG}^" 2>/dev/null || echo "")

          if [ -n "$PREV_TAG" ]; then
            COMMITS=$(git log --pretty=format:"- %s (%h)" "${PREV_TAG}..${TAG}" | head -50)
          else
            COMMITS=$(git log --pretty=format:"- %s (%h)" -30)
          fi

          cat > release-notes.md <<EOF
          ## PersonalFLOW ${{ needs.validate.outputs.version }}

          **Channel:** ${{ needs.validate.outputs.channel }}

          ### Changes
          ${COMMITS}

          ### Install
          **macOS:** Download the DMG, open it, drag PersonalFLOW to Applications.

          ### Auto-Updates
          This release supports automatic updates through the in-app updater.

          ### Checksums
          See \`checksums.txt\` for SHA256 verification.
          EOF

      - name: Create GitHub Release
        run: |
          PRERELEASE_FLAG=""
          if [ "${{ needs.validate.outputs.is_prerelease }}" = "true" ]; then
            PRERELEASE_FLAG="--prerelease"
          fi

          gh release create "v${{ needs.validate.outputs.version }}" \
            --title "PersonalFLOW ${{ needs.validate.outputs.version }}" \
            --notes-file release-notes.md \
            $PRERELEASE_FLAG \
            artifacts/**/*
        env:
          GH_TOKEN: ${{ github.token }}
```

**Step 2: Validate YAML syntax**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/release.yml'))"
```

Expected: no error

**Step 3: Commit**

```bash
git add .github/workflows/release.yml
git commit -m "ci: add production release workflow

Tag-triggered (v*) or manual dispatch. macOS arm64 only.
Signed + notarized. Validates version match with package.json.
Typecheck + lint before build. Auto-generates release notes.
Supports stable, beta, and alpha channels."
```

---

### Task 5: Create claude-code-review.yml

**Files:**
- Create: `.github/workflows/claude-code-review.yml`

**Step 1: Create the code review workflow**

Use the exact content from the original file — it was already well-configured. Only change: ensure trigger branches match `[dev, main]`.

```yaml
name: Claude Code Review

on:
  pull_request:
    types: [opened, synchronize]

jobs:
  claude-review:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: read
      issues: read
      id-token: write

    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 1

      - name: Run Claude Code Review
        uses: anthropics/claude-code-action@beta
        with:
          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          direct_prompt: |
            You are reviewing code for PersonalFLOW, a privacy-focused desktop CRM with local-first architecture. Review systematically:

            ## PRIVACY & SECURITY (Highest Priority)
            - Data Sovereignty: Verify no unauthorized cloud API calls, all sensitive data stays local
            - Encryption Compliance: Check AES-256 implementation, keytar credential storage, secure SQLite patterns
            - IPC Security: Validate channel whitelisting in preload scripts, input sanitization, process isolation
            - SQL Injection: Review query parameterization, prepared statements, input validation
            - Logging Safety: Ensure no PII/sensitive data in logs, proper error message sanitization

            ## PERSONALFLOW ARCHITECTURE PATTERNS
            - ServiceResult Pattern: Check error handling with ServiceResultBuilder.success/error conventions
            - Backend snake_case, Frontend camelCase — verify naming convention compliance
            - Database Migrations: Ensure backward compatibility, proper up/down functions
            - React keys: Must use stable IDs, never array indices
            - Accessibility: DialogDescription required in all modals

            ## ELECTRON SECURITY & PERFORMANCE
            - Process Separation: Verify proper main/renderer isolation, secure context bridges
            - Native Modules: Check better-sqlite3, ONNX runtime integration
            - Memory Management: Review service cleanup, background processing throttling

            ## TESTING & QUALITY
            - Services >= 80% coverage, Components >= 60%, Integration >= 70%
            - Vitest patterns: proper vi.mock(), async handling
            - i18n: All user-facing strings use translation keys

            ## RED FLAGS
            - Hardcoded credentials or API keys
            - Direct cloud calls without user consent
            - SQL string concatenation
            - Missing input validation on IPC channels
            - Unencrypted sensitive data storage

            Be constructive, specific, and security-focused. Provide code examples for fixes.

          use_sticky_comment: true
          allowed_tools: |
            Bash(npm run typecheck),
            Bash(npm run typecheck:main),
            Bash(npm run typecheck:renderer),
            Bash(npm run lint),
            Bash(npm run test:fast),
            Bash(npm run test:unit),
            Bash(npm run quality:check),
            Bash(npm run check:components),
            Bash(npm run check:circular),
            Bash(npm run format:check),
            Read,
            Grep,
            Glob
```

**Step 2: Validate YAML syntax**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/claude-code-review.yml'))"
```

Expected: no error

**Step 3: Commit**

```bash
git add .github/workflows/claude-code-review.yml
git commit -m "ci: add Claude code review workflow for PRs"
```

---

### Task 6: Update electron-builder.config.js for dev releases

**Files:**
- Modify: `electron-builder.config.js:8-9` and `electron-builder.config.js:209-224`

**Step 1: Add DEV_RELEASE env var detection**

At line 9, after the `isCI` declaration, add:

```javascript
const isDevRelease = process.env.DEV_RELEASE === 'true';
```

**Step 2: Replace the development-specific overrides block**

Replace the block at lines 209-224 with:

```javascript
// Dev release builds (CI): signed but not notarized, dev identity
if (isDevRelease) {
  console.log('📦 Building dev release - signed, not notarized');
  config.mac.notarize = false;
  config.productName = 'PersonalFLOW (Dev)';
  config.appId = 'com.personalflow.crm.dev';
}

// Local development builds: no signing at all
if (isDevelopment && !isDevRelease) {
  console.log('🔧 Building in development mode - code signing disabled');
  config.mac.identity = null;
  config.mac.entitlements = undefined;
  config.mac.entitlementsInherit = undefined;
  config.mac.notarize = false;
  config.mac.hardenedRuntime = false;
  config.mac.gatekeeperAssess = false;
  config.productName = 'PersonalFLOW (Dev)';
  config.appId = 'com.personalflow.crm.dev';
}
```

**Step 3: Commit**

```bash
git add electron-builder.config.js
git commit -m "feat: support DEV_RELEASE builds in electron-builder config

Dev release: signed but not notarized, dev appId and product name.
Local dev: unsigned, same dev identity.
Production: unchanged (signed + notarized)."
```

---

### Task 7: Update SimpleVersionCheckService.ts for dev channel auto-update

**Files:**
- Modify: `src/services/update/SimpleVersionCheckService.ts:50-63`

**Step 1: Add allowPrerelease for dev builds**

After line 61 (`autoUpdater.autoInstallOnAppQuit = false;`), add:

```typescript
    // Enable dev channel: dev builds receive pre-release updates
    const currentVersion = app.getVersion();
    if (currentVersion.includes('-dev.')) {
      autoUpdater.allowPrerelease = true;
      logger.info('Dev build detected — pre-release updates enabled');
    }
```

**Step 2: Run typecheck to verify**

```bash
npm run typecheck:main
```

Expected: no errors

**Step 3: Commit**

```bash
git add src/services/update/SimpleVersionCheckService.ts
git commit -m "feat: enable auto-update for dev channel builds

Dev builds (version contains '-dev.') opt into pre-release updates
via electron-updater allowPrerelease flag."
```

---

### Task 8: Verify everything works end-to-end

**Step 1: Verify all 4 workflow files exist**

```bash
ls -la .github/workflows/
```

Expected: exactly 4 files — `ci.yml`, `claude-code-review.yml`, `dev-release.yml`, `release.yml`

**Step 2: Validate all YAML files**

```bash
for f in .github/workflows/*.yml; do
  echo "Validating $f..."
  python3 -c "import yaml; yaml.safe_load(open('$f'))" && echo "  OK" || echo "  FAIL"
done
```

Expected: all OK

**Step 3: Run typecheck**

```bash
npm run typecheck
```

Expected: no errors

**Step 4: Run lint**

```bash
npm run lint
```

Expected: no errors (or only pre-existing warnings)

**Step 5: Run tests**

```bash
npm run test:fast
```

Expected: all tests pass

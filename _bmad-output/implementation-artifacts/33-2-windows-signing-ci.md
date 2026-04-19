# Story 33.2: Windows Code Signing CI Configuration

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-2
**Story Key:** 33-2-windows-signing-ci
**Status:** review

---

## User Story

**As a** Windows alpha user,
**I want** the PersonalFLOW installer to be code-signed,
**so that** Windows SmartScreen does not block installation with a scary warning that causes me to abandon setup.

---

## Business Context

The `release.yml` CI workflow already builds Windows (NSIS x64) in a matrix alongside macOS. macOS signing uses `APPLE_CERTIFICATE_P12`/`APPLE_CERTIFICATE_PASSWORD` secrets already wired. The Windows build step has no `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD` env vars. `verifyUpdateCodeSignature: true` is set in `package.json` build.win config — meaning unsigned Windows builds will also fail auto-update signature verification. The workflow change can be merged immediately; it gracefully produces unsigned builds until the Windows cert secrets are added to GitHub Actions.

---

## Acceptance Criteria

### AC1: Windows signing env vars present in workflow

- **Given** the `release.yml` workflow file
- **When** the `🔨 Build PersonalFlow draft release` step runs for the Windows matrix job
- **Then** the `env:` block contains `WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}` and `WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}`

### AC2: Signed build when secrets are set

- **Given** `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` GitHub Actions secrets are populated with a valid Windows OV/EV cert
- **When** `release.yml` runs the Windows build step
- **Then** electron-builder picks up the cert and the resulting `.exe` is code-signed

### AC3: Unsigned build when secrets are absent

- **Given** `WIN_CSC_LINK` secret is NOT set in GitHub Actions
- **When** `release.yml` runs the Windows build step
- **Then** the build produces an unsigned `.exe` without failing the workflow
- **And** macOS build is unaffected

---

## Implementation Notes

**File:** `.github/workflows/release.yml`

**Change:** Add Windows signing env vars to the `🔨 Build PersonalFlow draft release` step.

Current `env:` block in that step:

```yaml
env:
  GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  APPLE_ID: ${{ secrets.APPLE_ID }}
  APPLE_APP_PASSWORD: ${{ secrets.APPLE_APP_PASSWORD }}
  APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
  CSC_LINK: ${{ secrets.APPLE_CERTIFICATE_P12 }}
  CSC_KEY_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
```

Updated `env:` block:

```yaml
env:
  GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  APPLE_ID: ${{ secrets.APPLE_ID }}
  APPLE_APP_PASSWORD: ${{ secrets.APPLE_APP_PASSWORD }}
  APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
  CSC_LINK: ${{ secrets.APPLE_CERTIFICATE_P12 }}
  CSC_KEY_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
  WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}
  WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}
```

**Notes:**

- `electron-builder` reads `WIN_CSC_LINK` (base64-encoded `.p12` cert) and `WIN_CSC_KEY_PASSWORD` automatically — no `package.json` changes needed
- GitHub Actions silently passes empty string for unset secrets — electron-builder treats empty `WIN_CSC_LINK` as no cert and skips signing without error
- The Windows cert itself (OV or EV) must be purchased separately and added as GitHub secrets `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` before signing takes effect
- EV cert preferred: provides instant SmartScreen reputation. OV cert works but may show SmartScreen warning until reputation builds
- This change is safe to merge before the cert is purchased

---

## Completion Notes

**Implemented:** 2026-03-22

**Change made:** Added `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` env vars to the `🔨 Build PersonalFlow draft release` step in `.github/workflows/release.yml` (after line 143, appended to the existing `env:` block).

**AC1:** Done — both vars are now present in the workflow env block.
**AC2:** Will be satisfied once GitHub Actions secrets `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` are populated with a valid Windows cert.
**AC3:** Satisfied by design — GitHub Actions passes empty string for unset secrets; electron-builder skips signing gracefully.

**No other files modified.** `package.json` and macOS signing steps are untouched.

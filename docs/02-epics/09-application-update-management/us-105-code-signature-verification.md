# US-105: Code Signature Verification

## User Story
**As a** security-conscious PersonalFLOW user
**I want** downloaded updates to be verified against OS-level code signatures
**So that** I can be certain the update was published by the PersonalFLOW team and has not been tampered with after signing

## Acceptance Criteria
- [ ] macOS: verify code signature using `codesign --verify --deep --strict`
- [ ] macOS: confirm signature belongs to PersonalFLOW Developer ID Application certificate
- [ ] Windows: verify Authenticode signature using PowerShell `Get-AuthenticodeSignature`
- [ ] Windows: confirm signature subject matches PersonalFLOW publisher identity
- [ ] Linux: gracefully skip code signature verification with informational log (GPG future consideration)
- [ ] Failed signature verification blocks update installation
- [ ] Clear, user-facing error message displayed on verification failure
- [ ] Verification result (valid/invalid/unsigned/skipped) surfaced in update UI
- [ ] All verification attempts and results are audit-logged
- [ ] Verification runs automatically after SHA512 check passes (Layer 3 in verification chain)

## Technical Implementation

### Verification Chain Position

Code signature verification is **Layer 3** in the update security chain, executed after Layer 2 (SHA512) passes:

```
Layer 1: HTTPS Transport (always)
Layer 2: SHA512 Hash Verification (US-104)
Layer 3: Code Signature Verification (this story) ← runs only if Layer 2 passes
Layer 4: Checksum Files (manual/advanced users)
```

### CodeSignatureVerificationService

```typescript
// src/services/update/CodeSignatureVerificationService.ts
import { execFile } from 'child_process';
import { promisify } from 'util';
import { logger } from '../../utils/logger';

const execFileAsync = promisify(execFile);

export interface SignatureVerificationResult {
  valid: boolean;
  platform: 'darwin' | 'win32' | 'linux';
  status: 'valid' | 'invalid' | 'unsigned' | 'skipped' | 'error';
  publisher?: string;
  error?: string;
  timestamp: string;
}

// Expected identity fragments — must match the signing certificate used in
// electron-builder.config.js (identity: '3B958405A5FE7DFA1286D0ACC1C2F3F6E0AE98B5')
const EXPECTED_MAC_TEAM_ID = 'Developer ID Application';
const EXPECTED_WIN_SUBJECT_FRAGMENT = 'PersonalFlow';

export class CodeSignatureVerificationService {
  /**
   * Verify the code signature of a downloaded update artifact.
   * Delegates to the platform-specific implementation.
   */
  async verify(filePath: string): Promise<SignatureVerificationResult> {
    const platform = process.platform as 'darwin' | 'win32' | 'linux';
    const base: Omit<SignatureVerificationResult, 'valid' | 'status'> = {
      platform,
      timestamp: new Date().toISOString(),
    };

    try {
      switch (platform) {
        case 'darwin':
          return { ...base, ...(await this.verifyMacOS(filePath)) };
        case 'win32':
          return { ...base, ...(await this.verifyWindows(filePath)) };
        case 'linux':
        default:
          logger.info('Code signature verification skipped on Linux');
          return { ...base, valid: true, status: 'skipped' };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('Code signature verification error', { filePath, error: message });
      return { ...base, valid: false, status: 'error', error: message };
    }
  }

  // ── macOS ────────────────────────────────────────────────────────────

  private async verifyMacOS(
    appPath: string
  ): Promise<Pick<SignatureVerificationResult, 'valid' | 'status' | 'publisher' | 'error'>> {
    // Step 1: Structural + integrity check
    try {
      await execFileAsync('codesign', [
        '--verify',
        '--deep',
        '--strict',
        appPath,
      ], { timeout: 10_000 });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('macOS codesign --verify failed', { appPath, error: message });
      return {
        valid: false,
        status: message.includes('not signed') ? 'unsigned' : 'invalid',
        error: `Signature integrity check failed: ${message}`,
      };
    }

    // Step 2: Confirm the signing identity belongs to PersonalFLOW team
    try {
      const { stderr } = await execFileAsync('codesign', [
        '-dvvv',
        appPath,
      ], { timeout: 10_000 });
      // codesign -d writes to stderr
      const info = stderr;

      if (!info.includes(EXPECTED_MAC_TEAM_ID)) {
        return {
          valid: false,
          status: 'invalid',
          error: 'Signature does not belong to a recognised Developer ID Application certificate',
        };
      }

      // Extract the Authority line for display
      const authorityMatch = info.match(/Authority=(.+)/);
      const publisher = authorityMatch?.[1]?.trim() ?? 'Unknown';

      logger.info('macOS code signature verified', { publisher });
      return { valid: true, status: 'valid', publisher };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { valid: false, status: 'error', error: message };
    }
  }

  // ── Windows ──────────────────────────────────────────────────────────

  private async verifyWindows(
    exePath: string
  ): Promise<Pick<SignatureVerificationResult, 'valid' | 'status' | 'publisher' | 'error'>> {
    // Use PowerShell to retrieve Authenticode signature details.
    // The command outputs a JSON object with Status and Subject fields.
    const psScript = `
      $sig = Get-AuthenticodeSignature -FilePath '${exePath.replace(/'/g, "''")}'
      @{
        Status  = $sig.Status.ToString()
        Subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
      } | ConvertTo-Json -Compress
    `;

    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        psScript,
      ], { timeout: 10_000 });

      const result = JSON.parse(stdout.trim()) as {
        Status: string;
        Subject: string;
      };

      if (result.Status !== 'Valid') {
        return {
          valid: false,
          status: result.Status === 'NotSigned' ? 'unsigned' : 'invalid',
          error: `Authenticode status: ${result.Status}`,
        };
      }

      // Verify the subject matches PersonalFLOW publisher identity
      if (
        !result.Subject ||
        !result.Subject.includes(EXPECTED_WIN_SUBJECT_FRAGMENT)
      ) {
        return {
          valid: false,
          status: 'invalid',
          error: `Authenticode subject does not match expected publisher. Got: ${result.Subject}`,
        };
      }

      logger.info('Windows Authenticode signature verified', {
        subject: result.Subject,
      });
      return { valid: true, status: 'valid', publisher: result.Subject };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { valid: false, status: 'error', error: message };
    }
  }
}
```

### Integration with Update Handler

The verification plugs into the existing `autoUpdater.on('update-downloaded')` handler in `src/electron/handlers/migrated/updateHandlers.ts`, immediately **after** the SHA512 check already present there:

```typescript
// In updateHandlers.ts — after existing SHA512 verification block

import { CodeSignatureVerificationService } from '../../../services/update/CodeSignatureVerificationService';

const signatureVerifier = new CodeSignatureVerificationService();

// Inside autoUpdater.on('update-downloaded', async (info) => { ... })
// After SHA512 passes:

const sigResult = await signatureVerifier.verify(updateFile);
logger.info('Code signature verification result', sigResult);

if (!sigResult.valid && sigResult.status !== 'skipped') {
  logger.error('Code signature verification failed', sigResult);
  sendToAllWindows('update-status', {
    status: 'signature-verification-failed',
    signatureResult: sigResult,
  });
  return; // Block installation
}

// Both SHA512 and code signature passed — allow install
sendToAllWindows('update-status', {
  status: 'ready-to-install',
  signatureResult: sigResult,
});
```

### UI Verification Display

Extend the existing update status display with code signature information:

```typescript
// Addition to UpdateVerificationStatus or AboutModal component

{sigResult.status === 'valid' && (
  <div className="flex items-center gap-2 text-green-600">
    <CheckCircle className="h-4 w-4" />
    <span>Code signature verified: {sigResult.publisher}</span>
  </div>
)}

{sigResult.status === 'skipped' && (
  <div className="flex items-center gap-2 text-gray-500">
    <Info className="h-4 w-4" />
    <span>Code signature check not available on this platform</span>
  </div>
)}

{(sigResult.status === 'invalid' || sigResult.status === 'unsigned') && (
  <div className="space-y-2">
    <div className="flex items-center gap-2 text-red-600">
      <XCircle className="h-4 w-4" />
      <span>Code signature verification failed — do not install</span>
    </div>
    <details className="text-xs">
      <summary className="cursor-pointer">Technical Details</summary>
      <div className="mt-2 p-2 bg-gray-50 rounded font-mono">
        <div>Platform: {sigResult.platform}</div>
        <div>Status: {sigResult.status}</div>
        {sigResult.error && <div className="break-all">Error: {sigResult.error}</div>}
      </div>
    </details>
  </div>
)}
```

### Platform-Specific Notes

#### macOS
- The existing `electron-builder.config.js` already signs with identity `3B958405A5FE7DFA1286D0ACC1C2F3F6E0AE98B5` (Developer ID Application)
- The existing `scripts/sign-mac.js` already has `verifySignature()` using `codesign --verify --deep --strict`
- The existing `scripts/afterSign.js` signs native binaries inside the app bundle
- This story adds **runtime verification of downloaded updates**, not build-time signing
- Uses `execFile` (not `execSync`) to avoid blocking the main process

#### Windows
- `electron-builder.config.js` references `WINDOWS_CERTIFICATE_PASSWORD` env var for signing
- EV Code Signing Certificate with Authenticode is the expected certificate type
- PowerShell `Get-AuthenticodeSignature` returns `Valid`, `NotSigned`, `HashMismatch`, `NotTrusted`, or `UnknownError`
- The `-NoProfile -NonInteractive` flags prevent PowerShell from loading user profiles or prompting

#### Linux
- No OS-level code signing standard exists; GPG signatures are a future consideration
- Verification returns `status: 'skipped'` with `valid: true` so the update flow is not blocked
- When GPG support is added, a new verification path will be introduced here

## Security Requirements
- Use `execFile` (not `exec` or `execSync`) to prevent shell injection via crafted file paths
- Sanitize file paths before passing to OS commands (reject paths containing shell metacharacters)
- Never skip code signature verification in production builds
- Log all verification attempts, results, and errors to audit trail
- Block installation immediately on signature failure — do not offer override
- On macOS, verify the full certificate chain, not just that a signature exists
- On Windows, validate both the Authenticode status AND the certificate subject
- Certificate identity constants must be maintainable (single source of truth)

## Testing Requirements
1. **Unit Tests** (`tests/unit/services/CodeSignatureVerificationService.test.ts`):
   - Mock `execFile` to simulate valid macOS signature
   - Mock `execFile` to simulate invalid/unsigned macOS signature
   - Mock `execFile` to simulate valid Windows Authenticode signature
   - Mock `execFile` to simulate `NotSigned` and `HashMismatch` Windows statuses
   - Mock `execFile` to simulate wrong publisher identity on both platforms
   - Verify Linux returns `{ valid: true, status: 'skipped' }`
   - Verify error handling when `execFile` throws (command not found, timeout)
   - Verify file path sanitization rejects dangerous inputs

2. **Integration Tests**:
   - Full verification flow with SHA512 pass followed by signature check
   - Verification failure blocks `version:install` handler
   - `update-status` IPC event includes `signatureResult` payload
   - Renderer receives correct status for each verification outcome

3. **Security Tests**:
   - Path injection attempt via crafted filenames
   - Signature from a different (non-PersonalFLOW) certificate is rejected
   - Expired certificate is rejected
   - Self-signed binary is rejected

## Definition of Done
- [ ] `CodeSignatureVerificationService` implemented with macOS and Windows paths
- [ ] Service integrated into `updateHandlers.ts` verification chain
- [ ] UI displays code signature verification status
- [ ] Failed verification blocks installation
- [ ] Linux graceful skip implemented
- [ ] All unit tests passing
- [ ] Integration tests passing
- [ ] Security tests passing
- [ ] Audit logging for all verification events
- [ ] Documentation updated

## Priority
**P0** - Critical security feature (part of multi-layer update verification)

## Estimated Effort
**5 Story Points**

## Dependencies
- US-104: SHA512 verification (must pass before code signature check runs)
- electron-builder code signing configuration (already in place for macOS)
- Apple Developer ID Application certificate (already configured: `3B958405A5FE7DFA1286D0ACC1C2F3F6E0AE98B5`)
- Windows EV Code Signing Certificate (configured via `WINDOWS_CERTIFICATE_PASSWORD` env)
- Existing `scripts/sign-mac.js` and `scripts/afterSign.js` for build-time signing reference

## Related User Stories
- US-101: Manual version check (displays verification status in About dialog)
- US-104: SHA512 verification (Layer 2 — must pass before this story's Layer 3 runs)
- US-110: Secure download process (handles download; this story verifies after download)

## Dev Notes

### Existing Infrastructure to Reuse
- `scripts/sign-mac.js` already exports `verifySignature()` — the runtime service mirrors this logic but uses async `execFile` instead of `execSync`
- `electron-builder.config.js` already has the signing identity, timestamp servers, and notarization config
- `updateHandlers.ts` already has the SHA512 verification block in `update-downloaded` — extend, do not replace
- `SimpleVersionCheckService` already has `VersionInfo.verified` field — extend the type to include signature status

### Architecture Compliance
- Backend service uses `snake_case` internally; IPC payloads use `camelCase` for renderer consumption
- Service follows standalone class pattern (consistent with existing update services)
- File location: `src/services/update/CodeSignatureVerificationService.ts`
- Test location: `tests/unit/services/CodeSignatureVerificationService.test.ts`
- Use `logger` from `../../utils/logger` for all logging (never `console.log`)

### Key Risks
- `codesign` and `powershell.exe` availability: both are guaranteed on their respective platforms; handle `ENOENT` gracefully regardless
- Timeout: set a 10-second timeout on `execFile` calls to prevent hangs
- Windows: PowerShell execution policy may block scripts; using `-Command` with inline script avoids this

### Project Structure Notes
- Aligns with existing `src/services/update/` directory where `SimpleVersionCheckService.ts` lives
- No new IPC channels needed — piggybacks on existing `update-status` events with extended payload
- No new dependencies — uses Node.js built-in `child_process` and `util`

### References
- [Source: electron-builder.config.js] — signing identity, notarization, platform configs
- [Source: scripts/sign-mac.js] — build-time signing with retry logic and `verifySignature()`
- [Source: scripts/afterSign.js] — native binary signing in app bundle
- [Source: src/electron/handlers/migrated/updateHandlers.ts] — existing SHA512 verification in update-downloaded handler
- [Source: src/services/update/SimpleVersionCheckService.ts] — existing version check and hash verification service
- [Source: docs/02-epics/09-application-update-management/security-verification.md] — Layer 3 specification
- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md] — verification flow architecture

---

**Status**: Not Started
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26

# US-110: Secure Download with Integrity Checks

Status: ready-for-dev

## Story

**As a** security-conscious PersonalFLOW user,
**I want** updates to be downloaded securely with automatic integrity verification,
**So that** I can trust that the update file is authentic, complete, and untampered before installation.

## Acceptance Criteria

- [ ] All update downloads use HTTPS exclusively; HTTP URLs are rejected with an error
- [ ] Download progress is reported to the renderer in real time (percentage, bytes transferred, transfer speed)
- [ ] Interrupted downloads can be resumed from the last received byte using HTTP Range requests
- [ ] After download completes, SHA512 hash is calculated and compared against the value in `latest.yml`
- [ ] Downloaded file size is validated against the expected size declared in `latest.yml`
- [ ] On verification failure (hash mismatch or size mismatch), the downloaded file is deleted and a clear error is shown to the user
- [ ] Temporary/partial download files are cleaned up on failure, cancellation, or application quit
- [ ] electron-updater `autoUpdater.downloadUpdate()` is used as the primary download mechanism
- [ ] Download can be cancelled by the user at any time, with proper cleanup of partial files
- [ ] All download and verification events are logged for audit purposes (no PII)
- [ ] Network errors during download surface a user-friendly message with a retry option

## Tasks / Subtasks

- [ ] **Task 1: Extend SimpleVersionCheckService with download capability** (AC: 1, 8)
  - [ ] 1.1 Add `downloadUpdate()` method wrapping `autoUpdater.downloadUpdate()`
  - [ ] 1.2 Enforce HTTPS-only by validating feed URL protocol before download
  - [ ] 1.3 Configure `autoUpdater.autoDownload = false` (already done) to maintain user-initiated downloads
  - [ ] 1.4 Add `cancelDownload()` method calling `autoUpdater.cancelUpdate()` if available

- [ ] **Task 2: Implement download progress forwarding** (AC: 2)
  - [ ] 2.1 Register `autoUpdater.on('download-progress', ...)` handler in service
  - [ ] 2.2 Emit progress events containing `{ percent, bytesPerSecond, transferred, total }`
  - [ ] 2.3 Forward progress events to renderer via IPC `update:download-progress` channel
  - [ ] 2.4 Throttle progress events to max 4/second to avoid IPC flooding

- [ ] **Task 3: Implement download resume capability** (AC: 3)
  - [ ] 3.1 Verify electron-updater resume support (built-in via `HttpExecutor` with Range headers)
  - [ ] 3.2 Add retry logic with exponential backoff (3 retries, 1s/2s/4s delays)
  - [ ] 3.3 Track download state (`idle`, `downloading`, `paused`, `verifying`, `complete`, `failed`)

- [ ] **Task 4: Post-download SHA512 verification** (AC: 4)
  - [ ] 4.1 Extract expected SHA512 from `autoUpdater` `update-downloaded` event `info.sha512`
  - [ ] 4.2 Use existing `verifyFileHash()` method from `SimpleVersionCheckService` with streaming hash (not full buffer read for large files)
  - [ ] 4.3 Replace buffer-based hash in `verifyFileHash` with `createReadStream` + `crypto.createHash('sha512')` pipeline for memory efficiency
  - [ ] 4.4 Use `crypto.timingSafeEqual()` for hash comparison to prevent timing attacks

- [ ] **Task 5: File size validation** (AC: 5)
  - [ ] 5.1 After download, compare `fs.stat(downloadedFile).size` against `info.files[0].size`
  - [ ] 5.2 Reject download if size mismatch exceeds 0 bytes (exact match required)

- [ ] **Task 6: Failure cleanup and temp file management** (AC: 6, 7)
  - [ ] 6.1 On hash mismatch: delete downloaded file, emit `update:verification-failed` IPC event
  - [ ] 6.2 On size mismatch: delete downloaded file, emit `update:verification-failed` IPC event
  - [ ] 6.3 Register `app.on('before-quit', ...)` handler to clean partial downloads in temp directory
  - [ ] 6.4 On user cancellation: delete partial file and reset download state

- [ ] **Task 7: IPC handler integration** (AC: 2, 9, 11)
  - [ ] 7.1 Add `update:download` IPC handler to initiate download
  - [ ] 7.2 Add `update:cancel-download` IPC handler to cancel in-progress download
  - [ ] 7.3 Add `update:download-progress` IPC push event from main to renderer
  - [ ] 7.4 Add `update:download-complete` IPC push event with verification result
  - [ ] 7.5 Add `update:download-error` IPC push event with user-friendly error message and retry flag

- [ ] **Task 8: Audit logging** (AC: 10)
  - [ ] 8.1 Log download start with version, expected size, expected SHA512 (truncated)
  - [ ] 8.2 Log download completion with actual size, duration, average speed
  - [ ] 8.3 Log verification result (pass/fail) with hash comparison details (no full hashes in logs)
  - [ ] 8.4 Log failures with error category (network, verification, cancellation)

## Technical Implementation

### Download Service Extension

```typescript
// Extend src/services/update/SimpleVersionCheckService.ts

import { createHash } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import { pipeline } from 'stream/promises';

// New download state tracking
type DownloadState = 'idle' | 'downloading' | 'paused' | 'verifying' | 'complete' | 'failed';

interface DownloadProgress {
  percent: number;
  bytesPerSecond: number;
  transferred: number;
  total: number;
}

interface DownloadResult {
  success: boolean;
  filePath?: string;
  sha512Valid?: boolean;
  sizeValid?: boolean;
  error?: string;
}
```

### Streaming SHA512 Verification (Memory-Efficient)

```typescript
/**
 * Verify SHA512 hash using streaming to handle large update files
 * without loading entire file into memory.
 */
async verifyFileHashStreaming(
  filePath: string,
  expectedHash: string
): Promise<ServiceResult<boolean>> {
  try {
    if (!expectedHash) {
      return ServiceResultBuilder.success(false);
    }

    const hash = createHash('sha512');
    const stream = createReadStream(filePath);

    await pipeline(stream, hash);

    const actualHash = hash.digest('hex');

    // Timing-safe comparison to prevent timing attacks
    const actualBuffer = Buffer.from(actualHash, 'hex');
    const expectedBuffer = Buffer.from(expectedHash.toLowerCase(), 'hex');

    if (actualBuffer.length !== expectedBuffer.length) {
      return ServiceResultBuilder.success(false);
    }

    const isValid = crypto.timingSafeEqual(actualBuffer, expectedBuffer);

    logger.info('File hash verification (streaming)', {
      isValid,
      filePath,
      algorithm: 'sha512',
    });

    return ServiceResultBuilder.success(isValid);
  } catch (error) {
    logger.error('Streaming hash verification failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return ServiceResultBuilder.error(
      error instanceof Error ? error.message : 'Hash verification failed'
    );
  }
}
```

### HTTPS Enforcement

```typescript
/**
 * Validate that download URL uses HTTPS exclusively.
 * Called before initiating any download.
 */
private enforceHttps(url: string): void {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error(
      `Insecure protocol rejected: ${parsed.protocol}. Only HTTPS is allowed for update downloads.`
    );
  }
}
```

### IPC Handler Registration

```typescript
// In update IPC handlers (register alongside existing handlers)

ipcMain.handle('update:download', async () => {
  return versionCheckService.downloadUpdate();
});

ipcMain.handle('update:cancel-download', async () => {
  return versionCheckService.cancelDownload();
});

// Push events from main process to renderer
versionCheckService.on('download-progress', (progress: DownloadProgress) => {
  BrowserWindow.getAllWindows().forEach((window) => {
    window.webContents.send('update:download-progress', progress);
  });
});

versionCheckService.on('download-complete', (result: DownloadResult) => {
  BrowserWindow.getAllWindows().forEach((window) => {
    window.webContents.send('update:download-complete', result);
  });
});
```

### Progress Throttling

```typescript
private lastProgressEmit = 0;
private readonly PROGRESS_THROTTLE_MS = 250; // Max 4 events/second

private handleDownloadProgress(progress: DownloadProgress): void {
  const now = Date.now();
  if (now - this.lastProgressEmit < this.PROGRESS_THROTTLE_MS) {
    return; // Skip this event, throttle
  }
  this.lastProgressEmit = now;
  this.emit('download-progress', progress);
}
```

## Security Requirements

- **HTTPS-only**: Reject any non-HTTPS download URL; no fallback to HTTP
- **SHA512 verification**: Mandatory post-download integrity check using `crypto.timingSafeEqual()`
- **File size validation**: Exact byte-count match against `latest.yml` declaration
- **Fail-secure**: Block installation path if any verification fails
- **No skip option**: Verification cannot be bypassed by user or configuration
- **Memory-safe hashing**: Use streaming hash calculation, not full-buffer reads, for large files
- **Audit trail**: Log all download attempts, verification results, and failures (no PII, no full hashes)
- **Temp file hygiene**: Partial and failed downloads are always cleaned up
- **No auto-download**: Downloads are user-initiated only (`autoUpdater.autoDownload = false`)

## Privacy Considerations

- No telemetry or analytics sent during download
- No user-identifiable information included in download requests
- Download logs stored locally only; never transmitted
- User-Agent header contains only app name and version (no hardware/OS fingerprinting beyond electron-updater defaults)

## Testing Requirements

### 1. Unit Tests

- **HTTPS enforcement**: Verify HTTP URLs throw; HTTPS URLs pass
- **Streaming SHA512 calculation**: Verify correct hash for known test files
- **Timing-safe comparison**: Verify matching hashes return true; mismatched return false
- **File size validation**: Verify exact size match passes; mismatch fails
- **Progress throttling**: Verify events are throttled to max 4/second
- **Download state machine**: Verify valid state transitions (`idle` -> `downloading` -> `verifying` -> `complete`)
- **Retry logic**: Verify exponential backoff timing (1s, 2s, 4s)

### 2. Integration Tests

- **Full download-verify flow**: Mock electron-updater download, verify SHA512 and size checks run
- **Failure cleanup**: Verify temp files are deleted after hash mismatch
- **Cancel flow**: Verify cancellation deletes partial files and resets state
- **IPC event forwarding**: Verify progress and completion events reach renderer
- **Resume after interruption**: Verify download resumes (mock network interruption)

### 3. Security Tests

- **Corrupted file detection**: Modify downloaded file bytes, verify hash rejection
- **Size inflation attack**: File with correct hash but wrong size is rejected
- **Timing-safe comparison**: Verify comparison time is constant regardless of input
- **HTTPS downgrade attempt**: Verify HTTP feed URL is rejected
- **Partial file injection**: Verify incomplete files fail size and hash validation

## Dev Notes

### Architecture Patterns and Constraints

- **Extend, do not replace**: `SimpleVersionCheckService` at `src/services/update/SimpleVersionCheckService.ts` already has `verifyFileHash()` and `checkForUpdates()`. Add download capability to this service rather than creating a new service.
- **BaseService pattern**: Service extends `BaseService` with `initializeService()` and `shutdown()` lifecycle.
- **ServiceResult pattern**: All public methods must return `ServiceResult<T>` using `ServiceResultBuilder.success()` / `.error()`.
- **IPC naming convention**: Use `update:` prefix for all update-related channels (consistent with existing patterns like `entity:`, `relation:`, `search:`).
- **Backend snake_case**: Database fields and backend data use `snake_case`. Frontend transforms to `camelCase`.
- **Logger usage**: Use `logger.info()` / `logger.error()` from `src/utils/logger`. Never log PII. Sanitize content.
- **electron-updater import pattern**: Use `import electronUpdater from 'electron-updater'; const { autoUpdater } = electronUpdater;` (existing pattern in codebase).

### Existing Codebase Context

- `SimpleVersionCheckService` already configures `autoUpdater` feed URL to `github:ch8ri0s/PersonalFlow` with `autoDownload = false`
- `electron-builder.config.js` already has `publish: { provider: 'github', owner: 'ch8ri0s', repo: 'PersonalFlow' }`
- electron-updater v6.6.2 is installed and configured
- `verifyFileHash()` exists but reads entire file into memory via `fs.readFile()` -- must be replaced with streaming for large update files

### Key Technical Decisions

- **Streaming hash over buffer hash**: Update files can be 80-150MB. Current `verifyFileHash()` reads the full file into a Buffer. Replace with `createReadStream` pipeline for O(1) memory usage.
- **electron-updater handles resume**: electron-updater v6.x uses `HttpExecutor` which supports HTTP Range headers for resume. No custom resume logic needed; just retry the `downloadUpdate()` call.
- **Progress throttling at 250ms**: electron-updater emits progress events very frequently. Throttle to 4/second to prevent IPC overhead.

### Project Structure Notes

- Service extension: `src/services/update/SimpleVersionCheckService.ts`
- IPC handlers: Add to existing update handler registration (follow pattern in `src/electron/handlers/migrated/`)
- No new files required for core functionality; extend existing service and handler patterns
- Tests: `tests/unit/services/SimpleVersionCheckService.test.ts` (create if not exists)

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 3]
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Step 2, Step 3]
- [Source: docs/02-epics/09-application-update-management/security-verification.md#Layer 1, Layer 2]
- [Source: docs/02-epics/09-application-update-management/us-104-sha512-verification.md]
- [Source: src/services/update/SimpleVersionCheckService.ts]
- [Source: electron-builder.config.js]

## Definition of Done

- [ ] `downloadUpdate()` method added to `SimpleVersionCheckService`
- [ ] HTTPS-only enforcement implemented and tested
- [ ] Streaming SHA512 verification replaces buffer-based approach
- [ ] File size validation implemented
- [ ] Download progress forwarded to renderer via IPC (throttled)
- [ ] Download cancellation with cleanup implemented
- [ ] Temp file cleanup on failure, cancellation, and app quit
- [ ] Retry with exponential backoff for network failures
- [ ] All IPC handlers registered and functional
- [ ] Audit logging for all download/verification events
- [ ] All unit tests passing
- [ ] All integration tests passing
- [ ] All security tests passing
- [ ] No TypeScript errors (`npm run typecheck`)
- [ ] No ESLint warnings (`npm run lint`)
- [ ] Code review completed

## Priority

**P0** - Critical security feature (update downloads without integrity checks are a security risk)

## Estimated Effort

**8 Story Points**

## Dependencies

- electron-updater v6.6.2 (installed)
- `SimpleVersionCheckService` (exists at `src/services/update/SimpleVersionCheckService.ts`)
- `electron-builder.config.js` publish configuration (exists)
- Node.js `crypto` module (built-in)
- US-104: SHA512 verification (provides hash algorithm foundation)

## Related User Stories

- **US-104**: SHA512 verification implementation (hash algorithm and verification service foundation)
- **US-109**: Verification progress indicators (UI consumption of progress events from this story)
- **US-111**: Pre-update backup prompt (runs before the install step that follows this download)
- **US-112**: Install update with rollback capability (consumes the verified download produced by this story)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List

---

**Status**: ready-for-dev
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26

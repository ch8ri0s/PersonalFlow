# US-116: Audit Logging for Updates

## User Story

**As a** privacy-conscious PersonalFLOW user
**I want** all update activities to be comprehensively logged locally on my device
**So that** I have full transparency and an auditable record of every update check, download, verification, installation, and rollback event without any data leaving my machine

## Acceptance Criteria

- [ ] All update check attempts (manual and automatic) are logged with timestamp, current version, and result
- [ ] Download events are logged: start, progress milestones, completion, and failure with error details
- [ ] Verification results are logged: SHA512 hash validity, code signing validity, and detailed failure reasons
- [ ] Installation attempts are logged with outcome (success/failure) and version transition (from -> to)
- [ ] Rollback events are logged with reason, target version, and outcome
- [ ] All logs are stored locally only -- no log data is ever transmitted over the network
- [ ] Log rotation is implemented: maximum file size of 5 MB with up to 3 rotated files retained
- [ ] Log entries older than 90 days are automatically cleaned up
- [ ] Audit log is viewable in the Settings/About section of the application UI
- [ ] Log entries use structured JSON format for machine readability and UI parsing
- [ ] Log file is append-only to prevent tampering (aligns with NFR-S9)
- [ ] Existing update handlers (`updateHandlers.ts`) emit audit log events at each lifecycle point
- [ ] UpdateAuditLogService extends BaseService and follows existing service patterns

## Technical Implementation

### UpdateAuditLogService

```typescript
// src/services/update/UpdateAuditLogService.ts
import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Structured audit log entry for update lifecycle events.
 * All fields use snake_case per backend naming convention.
 */
export interface UpdateAuditEntry {
  timestamp: string;           // ISO 8601
  app_version: string;         // Current app version at time of event
  target_version?: string;     // Version being checked/downloaded/installed
  action: 'check' | 'download_start' | 'download_complete' | 'download_fail'
        | 'verify' | 'install' | 'install_fail' | 'rollback';
  result: 'success' | 'failure' | 'in_progress';
  details: {
    trigger?: 'manual' | 'automatic';
    sha512_valid?: boolean;
    signature_valid?: boolean;
    file_size?: number;
    download_duration_ms?: number;
    error?: string;
    previous_version?: string;
    rollback_reason?: string;
  };
}

const MAX_LOG_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_ROTATED_FILES = 3;
const RETENTION_DAYS = 90;
const LOG_FILENAME = 'update-audit.log';

export class UpdateAuditLogService extends BaseService {
  private logFilePath: string;

  constructor() {
    super('UpdateAuditLogService');
    this.logFilePath = path.join(app.getPath('userData'), LOG_FILENAME);
  }

  protected async initializeService(): Promise<void> {
    // Ensure log directory exists
    const logDir = path.dirname(this.logFilePath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    await this.cleanupOldEntries();
    logger.info('UpdateAuditLogService initialized', { logPath: this.logFilePath });
  }

  /**
   * Append a structured audit entry to the log file.
   * Uses appendFileSync for crash-safe, append-only writes.
   */
  logEvent(entry: Omit<UpdateAuditEntry, 'timestamp' | 'app_version'>): void {
    const fullEntry: UpdateAuditEntry = {
      timestamp: new Date().toISOString(),
      app_version: app.getVersion(),
      ...entry,
    };

    try {
      this.rotateIfNeeded();
      const line = JSON.stringify(fullEntry) + '\n';
      fs.appendFileSync(this.logFilePath, line, { encoding: 'utf8', flag: 'a' });
    } catch (error) {
      logger.error('Failed to write audit log entry', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Read all audit log entries for UI display.
   * Returns entries in reverse chronological order.
   */
  getEntries(options?: { limit?: number; action?: string }): UpdateAuditEntry[] {
    try {
      if (!fs.existsSync(this.logFilePath)) return [];

      const content = fs.readFileSync(this.logFilePath, 'utf8');
      let entries: UpdateAuditEntry[] = content
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));

      if (options?.action) {
        entries = entries.filter((e) => e.action === options.action);
      }

      entries.reverse(); // Most recent first

      if (options?.limit) {
        entries = entries.slice(0, options.limit);
      }

      return entries;
    } catch (error) {
      logger.error('Failed to read audit log', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /**
   * Rotate log file when it exceeds MAX_LOG_SIZE.
   */
  private rotateIfNeeded(): void {
    try {
      if (!fs.existsSync(this.logFilePath)) return;

      const stats = fs.statSync(this.logFilePath);
      if (stats.size < MAX_LOG_SIZE) return;

      // Shift existing rotated files
      for (let i = MAX_ROTATED_FILES - 1; i >= 1; i--) {
        const older = `${this.logFilePath}.${i}`;
        const newer = `${this.logFilePath}.${i - 1}`;
        if (fs.existsSync(newer)) {
          fs.renameSync(newer, older);
        }
      }

      // Rotate current file
      // .0 is most recent rotated
      // On next rotation current becomes .0, .0 becomes .1, etc.
      // But simpler: rename current to .1 (first rotation slot)
      fs.renameSync(this.logFilePath, `${this.logFilePath}.1`);
    } catch (error) {
      logger.error('Log rotation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Remove entries older than RETENTION_DAYS.
   */
  private async cleanupOldEntries(): Promise<void> {
    try {
      if (!fs.existsSync(this.logFilePath)) return;

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);

      const content = fs.readFileSync(this.logFilePath, 'utf8');
      const lines = content.trim().split('\n').filter(Boolean);
      const kept = lines.filter((line) => {
        try {
          const entry: UpdateAuditEntry = JSON.parse(line);
          return new Date(entry.timestamp) >= cutoff;
        } catch {
          return false; // Drop malformed lines
        }
      });

      fs.writeFileSync(this.logFilePath, kept.join('\n') + (kept.length ? '\n' : ''), 'utf8');
    } catch (error) {
      logger.error('Audit log cleanup failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Get the log file path (for UI display of storage location).
   */
  getLogFilePath(): string {
    return this.logFilePath;
  }

  async shutdown(): Promise<void> {
    logger.info('UpdateAuditLogService shutting down');
  }
}
```

### Integration with Existing Update Handlers

The existing `updateHandlers.ts` at `src/electron/handlers/migrated/updateHandlers.ts` must be updated to emit audit log events. The service should be instantiated alongside the `SimpleVersionCheckService` and called at each lifecycle point:

```typescript
// In updateHandlers.ts — add to initializeService()
import { UpdateAuditLogService } from '../../../services/update/UpdateAuditLogService';

let auditLogService: UpdateAuditLogService | null = null;

async function initializeService(): Promise<void> {
  // ...existing versionCheckService init...
  auditLogService = new UpdateAuditLogService();
  await auditLogService.initialize();
}

// In version:check handler — after result:
auditLogService?.logEvent({
  action: 'check',
  target_version: result.data?.latest,
  result: result.success ? 'success' : 'failure',
  details: {
    trigger: 'manual',
    error: result.error || undefined,
  },
});

// In autoUpdater 'update-downloaded' — after verification:
auditLogService?.logEvent({
  action: 'verify',
  target_version: info.version,
  result: isValid ? 'success' : 'failure',
  details: {
    sha512_valid: isValid,
    signature_valid: undefined, // Set when code signing verification added
  },
});

// In version:download handler:
auditLogService?.logEvent({
  action: 'download_start',
  result: 'in_progress',
  details: { trigger: 'manual' },
});

// In version:install handler:
auditLogService?.logEvent({
  action: 'install',
  result: 'success',
  details: { previous_version: app.getVersion() },
});
```

### IPC Handler for Audit Log Retrieval

```typescript
// Add to updateHandlers.ts — new handler for UI access
factory.register({
  channel: 'version:getAuditLog',
  schema: undefined,
  rateLimit: { maxRequests: 10, windowMs: 60000 },
  handler: async (_event, options?: { limit?: number; action?: string }) => {
    if (!auditLogService) {
      return { success: false, error: 'Audit log service not available' };
    }
    return {
      success: true,
      data: {
        entries: auditLogService.getEntries(options),
        logFilePath: auditLogService.getLogFilePath(),
      },
    };
  },
});
```

### Log Entry Format

Each line in `update-audit.log` is a single JSON object:

```json
{"timestamp":"2026-02-26T14:30:00.000Z","app_version":"0.2.0","target_version":"0.3.0","action":"check","result":"success","details":{"trigger":"manual"}}
{"timestamp":"2026-02-26T14:30:05.000Z","app_version":"0.2.0","target_version":"0.3.0","action":"download_start","result":"in_progress","details":{"trigger":"manual"}}
{"timestamp":"2026-02-26T14:31:22.000Z","app_version":"0.2.0","target_version":"0.3.0","action":"download_complete","result":"success","details":{"file_size":85234567,"download_duration_ms":77000}}
{"timestamp":"2026-02-26T14:31:23.000Z","app_version":"0.2.0","target_version":"0.3.0","action":"verify","result":"success","details":{"sha512_valid":true,"signature_valid":true}}
{"timestamp":"2026-02-26T14:32:00.000Z","app_version":"0.2.0","target_version":"0.3.0","action":"install","result":"success","details":{"previous_version":"0.2.0"}}
```

### UI Component: Audit Log Viewer

```typescript
// src/renderer/src/components/settings/UpdateAuditLogViewer.tsx
// Display audit log entries in a scrollable list within Settings > About
// - Fetch entries via window.api.invoke('version:getAuditLog', { limit: 100 })
// - Show: timestamp, action badge, version, result indicator
// - Filter by action type
// - Respect camelCase in frontend (transform snake_case from backend)
```

## Privacy Requirements

- Log file stored exclusively in `app.getPath('userData')` -- never synced or uploaded
- No IP addresses, hardware identifiers, or user-identifying information stored in log entries
- No telemetry or analytics derived from audit log data
- User can view and understand all logged data via the UI
- Log file location is visible to the user in Settings (aligns with FR35)
- Compliant with NFR-S9 (append-only, tamper-resistant, user-visible)
- Compliant with NFR-S10 (privacy by design -- zero data collection by default)

## Security Requirements

- Append-only writes using `fs.appendFileSync` with `flag: 'a'`
- No external process or network access from the audit log service
- Log entries are structured JSON -- no user-supplied strings interpolated unsanitized
- Log rotation preserves integrity of rotated files (no partial writes)

## Testing Requirements

### Unit Tests

1. **Log entry creation**: Verify `logEvent()` writes correctly formatted JSON lines
2. **Entry retrieval**: Verify `getEntries()` returns parsed entries in reverse chronological order
3. **Filtering**: Verify filtering by action type and limit
4. **Log rotation**: Verify rotation triggers at MAX_LOG_SIZE and retains MAX_ROTATED_FILES
5. **Cleanup**: Verify entries older than RETENTION_DAYS are removed
6. **Error handling**: Verify service handles missing/corrupt log file gracefully
7. **Append-only**: Verify `appendFileSync` is called with `flag: 'a'`

### Integration Tests

1. **Full lifecycle logging**: Simulate check -> download -> verify -> install flow and verify all events logged
2. **Handler integration**: Verify `updateHandlers.ts` emits correct audit events at each lifecycle point
3. **IPC round-trip**: Verify `version:getAuditLog` returns expected entries from renderer
4. **Service initialization**: Verify service initializes alongside update handlers

### Edge Case Tests

1. **Concurrent writes**: Multiple rapid events do not corrupt log file
2. **Large log file**: Rotation works correctly at boundary size
3. **Malformed entries**: `getEntries()` skips malformed lines without crashing
4. **Missing log file**: `getEntries()` returns empty array, `logEvent()` creates file
5. **Disk full**: `logEvent()` handles write failure gracefully and logs to electron-log

## Tasks / Subtasks

- [ ] **Task 1**: Create `UpdateAuditLogService` (AC: #1-6, #10-13)
  - [ ] Define `UpdateAuditEntry` interface with all action types
  - [ ] Implement `logEvent()` with append-only file writes
  - [ ] Implement `getEntries()` with filtering and pagination
  - [ ] Implement log rotation logic
  - [ ] Implement retention cleanup on service initialization
  - [ ] Extend `BaseService` with proper `initializeService()` and `shutdown()`
- [ ] **Task 2**: Integrate with existing update handlers (AC: #1-5, #12)
  - [ ] Add audit log calls to `version:check` handler
  - [ ] Add audit log calls to download lifecycle (`download-progress`, `update-downloaded`)
  - [ ] Add audit log calls to verification flow (SHA512 check in `update-downloaded`)
  - [ ] Add audit log calls to `version:install` handler
  - [ ] Add audit log calls to error handler
  - [ ] Add `version:getAuditLog` IPC handler
- [ ] **Task 3**: Add to ServiceManager and cleanup lifecycle (AC: #13)
  - [ ] Register `UpdateAuditLogService` in `serviceManager.ts`
  - [ ] Call `shutdown()` in `cleanupUpdateHandlers()`
- [ ] **Task 4**: Create UI component for audit log viewing (AC: #9)
  - [ ] Create `UpdateAuditLogViewer` component
  - [ ] Add to Settings/About section
  - [ ] Apply `snake_case` -> `camelCase` transformation in renderer
  - [ ] Add i18n translation keys for action labels and column headers
- [ ] **Task 5**: Write comprehensive tests (AC: all)
  - [ ] Unit tests for `UpdateAuditLogService`
  - [ ] Integration tests for handler audit log emission
  - [ ] Edge case tests for rotation, cleanup, malformed data

## Definition of Done

- [ ] `UpdateAuditLogService` implemented extending `BaseService`
- [ ] All update lifecycle events produce audit log entries
- [ ] Log rotation and retention cleanup working
- [ ] Audit log viewable in Settings/About UI
- [ ] No log data leaves the local machine
- [ ] All unit and integration tests passing
- [ ] TypeScript compiles with no errors (`npm run typecheck`)
- [ ] ESLint passes with `--max-warnings=0` (`npm run lint`)
- [ ] Code reviewed and approved
- [ ] Documentation updated (this story file)

## Priority

**P1** - High (required for security compliance and user trust)

## Estimated Effort

**5 Story Points**

## Sprint

**Sprint 3** - Production Readiness

## Dependencies

- electron-updater v6.6.2 (already installed)
- electron-log (already installed and configured in `src/utils/electronLogger.ts`)
- Node.js `fs` module (built-in)
- `BaseService` pattern (`src/services/BaseService.ts`)
- Existing update handlers (`src/electron/handlers/migrated/updateHandlers.ts`)
- `SimpleVersionCheckService` (`src/services/update/SimpleVersionCheckService.ts`)

## Related User Stories

- **US-104**: SHA512 verification -- verification results feed into audit log `verify` action
- **US-105**: Code signature verification -- signature validation results logged
- **US-110**: Secure download process -- download start/complete/fail events logged
- **US-112**: Install update with rollback -- install and rollback events logged
- **US-114**: Privacy-preserving update checks -- audit log follows same local-only principle

## Dev Notes

### Architecture Compliance

- **Backend naming**: All `UpdateAuditEntry` fields use `snake_case` per project convention
- **Frontend naming**: UI component must transform to `camelCase` at the IPC/renderer boundary
- **Service pattern**: Extends `BaseService` (not `DatabaseService` -- this service uses filesystem, not SQLite)
- **IPC pattern**: New channel `version:getAuditLog` follows `{domain}:{action}` convention
- **Error handling**: Uses `logger.error()` from `src/utils/logger.ts` for service-level errors; audit log captures update-specific events separately

### Existing Code to Modify

| File | Change |
|------|--------|
| `src/electron/handlers/migrated/updateHandlers.ts` | Add `UpdateAuditLogService` instantiation and audit log calls at each lifecycle point |
| `src/electron/serviceManager.ts` | Register `UpdateAuditLogService` |
| `src/renderer/src/components/AboutModal.tsx` or Settings | Add audit log viewer UI |

### Existing Code to Reuse (DO NOT Reinvent)

- `BaseService` at `src/services/BaseService.ts` -- extend for service lifecycle
- `logger` at `src/utils/logger.ts` -- for service-level logging (separate from audit log)
- `ServiceResult` / `ServiceResultBuilder` patterns -- for IPC handler responses
- `IPCHandlerFactory.register()` pattern in `updateHandlers.ts` -- for new IPC handler
- `electron-log` rotation pattern in `src/utils/electronLogger.ts` -- reference for file rotation approach

### Key Technical Decisions

1. **Filesystem over SQLite**: Audit log uses flat file (`appendFileSync`) rather than SQLite to avoid coupling update audit to the KG database. This aligns with `electron-log` patterns already in use and keeps the audit trail independent of application data.
2. **JSON Lines format**: One JSON object per line enables simple append writes, easy parsing, and streaming reads for large files.
3. **Synchronous writes**: `appendFileSync` ensures entries are persisted even if the app crashes immediately after (important for install/rollback events).

### Project Structure Notes

- New file: `src/services/update/UpdateAuditLogService.ts` (alongside existing `SimpleVersionCheckService.ts`)
- New file: `src/renderer/src/components/settings/UpdateAuditLogViewer.tsx`
- New test file: `tests/unit/services/UpdateAuditLogService.test.ts`
- No new database migrations required (filesystem-based)

### References

- [Source: docs/02-epics/09-application-update-management/security-verification.md#Audit Logging] -- `UpdateAuditLog` interface and `logUpdateEvent` function
- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 4] -- US-116 in Privacy & Security Controls
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Security Considerations] -- "Audit Logging: Log all update attempts and verification results"
- [Source: src/electron/handlers/migrated/updateHandlers.ts] -- Existing handler lifecycle to instrument
- [Source: src/services/update/SimpleVersionCheckService.ts] -- Sibling service pattern
- [Source: src/utils/electronLogger.ts] -- Log rotation and file transport configuration reference
- [Source: src/services/BaseService.ts] -- Base class to extend
- [Source: CLAUDE.md#Naming Conventions] -- Backend snake_case, Frontend camelCase

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List

---

**Status**: ready-for-dev
**Assignee**: TBD
**Sprint**: Sprint 3
**Last Updated**: 2026-02-26

# US-111: Pre-Update Backup Prompt

Status: ready-for-dev

## User Story

**As a** PersonalFLOW user
**I want to** be prompted to backup my data before installing an application update
**So that** I can protect my Knowledge Graph data from potential update failures and restore it if needed

## Acceptance Criteria

- [ ] Backup prompt dialog appears after download completes, before installation begins
- [ ] Major version updates (e.g., 0.2.x to 0.3.x) show a strongly-recommended backup prompt
- [ ] Minor/patch updates (e.g., 0.2.0 to 0.2.1) show an optional backup prompt with a "Skip" option
- [ ] "Backup Now" creates an automatic SQLite database copy to `paths.backupsPath`
- [ ] "Choose Location..." allows user to select a custom backup destination via native save dialog
- [ ] Backup size estimate is displayed before user confirms (from `SettingsService.getDatabaseInfo()`)
- [ ] WAL checkpoint is performed before backup to ensure data consistency
- [ ] Backup file is verified after copy by comparing file sizes (and optionally SHA256 hash)
- [ ] Backup filename follows convention: `personalflow-pre-update-{currentVersion}-to-{targetVersion}-{YYYY-MM-DD}.db`
- [ ] Progress indicator shown during backup for large databases
- [ ] "Skip Backup" option available (with confirmation for major updates)
- [ ] Backup failure shows clear error message with option to retry or cancel update
- [ ] Successful backup shows confirmation with file path before proceeding to install
- [ ] Integrates with existing `kg:settings:export-database` IPC channel pattern
- [ ] Works correctly with encrypted databases (encryption preserved in copy)

## Technical Implementation

### Backend: PreUpdateBackupService

```typescript
// src/services/update/PreUpdateBackupService.ts
import { BaseService } from '../BaseService';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface BackupEstimate {
  file_size_bytes: number;
  file_size_display: string;
  database_path: string;
  default_backup_path: string;
}

export interface BackupResult {
  success: boolean;
  backup_path: string;
  file_size_bytes: number;
  verified: boolean;
  duration_ms: number;
}

export interface BackupOptions {
  target_path?: string;       // Custom path, or use default backupsPath
  current_version: string;
  target_version: string;
  verify_after_copy?: boolean; // Default: true
}

export class PreUpdateBackupService extends BaseService {
  constructor() {
    super('PreUpdateBackupService');
  }

  protected async initializeService(): Promise<void> {
    // Ensure backups directory exists
    if (!fs.existsSync(paths.backupsPath)) {
      fs.mkdirSync(paths.backupsPath, { recursive: true });
    }
    logger.info('PreUpdateBackupService initialized');
  }

  /**
   * Get backup size estimate and default path
   */
  async getBackupEstimate(
    current_version: string,
    target_version: string
  ): Promise<ServiceResult<BackupEstimate>> {
    try {
      const stats = fs.statSync(paths.dbPath);
      const filename = this.buildBackupFilename(current_version, target_version);

      return ServiceResultBuilder.success({
        file_size_bytes: stats.size,
        file_size_display: this.formatFileSize(stats.size),
        database_path: paths.dbPath,
        default_backup_path: path.join(paths.backupsPath, filename),
      });
    } catch (error) {
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to estimate backup size'
      );
    }
  }

  /**
   * Create pre-update backup with WAL checkpoint and verification
   */
  async createBackup(
    dbService: any,
    options: BackupOptions
  ): Promise<ServiceResult<BackupResult>> {
    const startTime = Date.now();
    const filename = this.buildBackupFilename(
      options.current_version,
      options.target_version
    );
    const backupPath = options.target_path || path.join(paths.backupsPath, filename);

    try {
      // Step 1: WAL checkpoint for consistency
      this.checkpointWAL(dbService);

      // Step 2: Copy database file (preserves encryption)
      fs.copyFileSync(paths.dbPath, backupPath);

      // Step 3: Verify backup
      const verified = options.verify_after_copy !== false
        ? this.verifyBackup(paths.dbPath, backupPath)
        : true;

      const stats = fs.statSync(backupPath);
      const duration_ms = Date.now() - startTime;

      logger.info('Pre-update backup created', {
        backup_path: backupPath,
        size: stats.size,
        verified,
        duration_ms,
      });

      return ServiceResultBuilder.success({
        success: true,
        backup_path: backupPath,
        file_size_bytes: stats.size,
        verified,
        duration_ms,
      });
    } catch (error) {
      logger.error('Pre-update backup failed', error as Error);
      // Clean up partial backup
      try { fs.unlinkSync(backupPath); } catch { /* ignore */ }
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Backup failed'
      );
    }
  }

  private checkpointWAL(dbService: any): void {
    try {
      const rawDb =
        typeof dbService?.getDb === 'function'
          ? dbService.getDb()
          : dbService?.db;
      if (rawDb) {
        rawDb.pragma('wal_checkpoint(TRUNCATE)');
      }
    } catch (walError) {
      logger.warn('WAL checkpoint failed, proceeding with backup', { walError });
    }
  }

  private verifyBackup(sourcePath: string, backupPath: string): boolean {
    const sourceStats = fs.statSync(sourcePath);
    const backupStats = fs.statSync(backupPath);
    return sourceStats.size === backupStats.size;
  }

  private buildBackupFilename(currentVersion: string, targetVersion: string): string {
    const date = new Date().toISOString().slice(0, 10);
    return `personalflow-pre-update-${currentVersion}-to-${targetVersion}-${date}.db`;
  }

  private formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async shutdown(): Promise<void> {
    logger.info('PreUpdateBackupService shutting down');
  }
}
```

### Backend: IPC Handler

```typescript
// Addition to src/electron/handlers/migrated/ (update handlers or settings handlers)
// Channels: update:backup-estimate, update:create-backup, update:backup-with-dialog

// Backup estimate — no user interaction needed
factory.register({
  channel: 'update:backup-estimate',
  schema: z.object({
    current_version: z.string(),
    target_version: z.string(),
  }),
  rateLimit: { maxRequests: 10, windowMs: 60000 },
  handler: async ({ current_version, target_version }) => {
    return preUpdateBackupService.getBackupEstimate(current_version, target_version);
  },
});

// Create backup to default location
factory.register({
  channel: 'update:create-backup',
  schema: z.object({
    current_version: z.string(),
    target_version: z.string(),
    target_path: z.string().optional(),
  }),
  rateLimit: { maxRequests: 5, windowMs: 60000 },
  handler: async (params) => {
    return preUpdateBackupService.createBackup(services.db, {
      current_version: params.current_version,
      target_version: params.target_version,
      target_path: params.target_path,
    });
  },
});

// Backup with native save dialog (custom location)
factory.register({
  channel: 'update:backup-with-dialog',
  schema: z.object({
    current_version: z.string(),
    target_version: z.string(),
  }),
  rateLimit: { maxRequests: 5, windowMs: 60000 },
  handler: async ({ current_version, target_version }) => {
    const filename = `personalflow-pre-update-${current_version}-to-${target_version}-${new Date().toISOString().slice(0, 10)}.db`;
    const dialogResult = (await (dialog.showSaveDialog as any)({
      title: 'Save Pre-Update Backup',
      defaultPath: filename,
      filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    })) as { canceled: boolean; filePath?: string };

    if (dialogResult.canceled || !dialogResult.filePath) {
      return { success: false, error: 'Backup cancelled by user' };
    }

    return preUpdateBackupService.createBackup(services.db, {
      current_version,
      target_version,
      target_path: dialogResult.filePath,
    });
  },
});
```

### Frontend: PreUpdateBackupDialog Component

```typescript
// src/renderer/src/components/update/PreUpdateBackupDialog.tsx
interface PreUpdateBackupDialogProps {
  open: boolean;
  onClose: () => void;
  onBackupComplete: () => void;
  onSkip: () => void;
  currentVersion: string;
  targetVersion: string;
  isMajorUpdate: boolean;
}
```

Key UI elements:
- Backup size estimate display (from `update:backup-estimate`)
- "Backup Now" button (saves to default `paths.backupsPath`)
- "Choose Location..." button (opens native save dialog via `update:backup-with-dialog`)
- "Skip Backup" button (with confirmation dialog for major updates)
- Progress indicator during backup operation
- Success confirmation with file path display
- Error state with retry option

### Version Comparison for Major/Minor Detection

```typescript
// Reuse SimpleVersionCheckService.isNewerVersion pattern
// Add isMajorUpdate helper:
function isMajorUpdate(currentVersion: string, targetVersion: string): boolean {
  const current = currentVersion.split('.').map(Number);
  const target = targetVersion.split('.').map(Number);
  // Major: first segment differs, or second segment differs (for 0.x releases)
  if (current[0] !== target[0]) return true;
  if (current[0] === 0 && current[1] !== target[1]) return true;
  return false;
}
```

## Security Requirements

- Backup preserves database encryption (file-level copy, no decryption)
- Backup path validated to prevent path traversal attacks
- No sensitive data (paths, filenames) logged beyond info level
- Backup files inherit OS-level file permissions
- WAL checkpoint prevents partial/inconsistent backup state

## Privacy Considerations

- Backup is entirely local; no data leaves the device
- No telemetry about backup operations sent externally
- Backup filenames do not contain user-identifying information beyond version numbers
- User controls backup location and can choose to skip

## Testing Requirements

1. **Unit Tests**:
   - `PreUpdateBackupService.getBackupEstimate()` returns correct size and path
   - `PreUpdateBackupService.createBackup()` creates verified copy
   - Backup filename generation with version strings and date
   - `isMajorUpdate()` correctly classifies version pairs
   - WAL checkpoint failure handled gracefully (backup still proceeds)
   - Backup verification detects size mismatch
   - File size formatting (B, KB, MB)
   - Partial backup cleanup on failure

2. **Integration Tests**:
   - IPC handler `update:backup-estimate` returns valid estimate
   - IPC handler `update:create-backup` creates real file copy
   - IPC handler `update:backup-with-dialog` integrates with Electron dialog
   - Backup of encrypted database preserves encryption
   - Backup to custom location via dialog flow

3. **E2E Tests**:
   - Major update shows strongly-recommended backup prompt
   - Minor update shows skippable backup prompt
   - User completes backup and proceeds to install
   - User skips backup (minor update, no confirmation)
   - User skips backup (major update, with confirmation dialog)
   - Backup failure shows error with retry option
   - "Choose Location..." opens save dialog and creates backup at selected path

## Definition of Done

- [ ] Implementation complete
- [ ] All tests passing
- [ ] Security review completed
- [ ] Accessibility compliant (DialogDescription, keyboard navigation, focus trapping)
- [ ] i18n: all user-facing strings use translation keys
- [ ] Backend uses snake_case, frontend uses camelCase
- [ ] Backup completes in < 5s for databases up to 100 MB
- [ ] Documentation updated

## Priority

**P1** - High (data safety net before updates; critical for user trust)

## Estimated Effort

**3 Story Points**

## Dependencies

- `paths.backupsPath` directory (already exists in `appSetup.ts`)
- Existing `exportEncryptedDatabase` pattern in `settingsHandlers.ts` (WAL checkpoint + `fs.copyFileSync`)
- `SettingsService.getDatabaseInfo()` for file size retrieval
- `SimpleVersionCheckService` for version info and comparison logic (US-103)
- US-110: Secure download must complete before backup prompt appears

## Related User Stories

- US-103: Version comparison logic (provides `isMajorUpdate` detection)
- US-110: Secure download with integrity checks (triggers backup prompt after download)
- US-112: Install update with rollback capability (proceeds after backup completes or is skipped)
- US-116: Audit logging for updates (backup events should be logged)

## Tasks / Subtasks

- [ ] Task 1: Create `PreUpdateBackupService` (AC: 4, 6, 7, 8, 9, 10, 15)
  - [ ] Implement `getBackupEstimate()` with file size formatting
  - [ ] Implement `createBackup()` with WAL checkpoint + copy + verify
  - [ ] Implement backup filename generation
  - [ ] Add graceful WAL checkpoint failure handling
  - [ ] Add partial backup cleanup on error
- [ ] Task 2: Register IPC handlers (AC: 4, 5, 14)
  - [ ] `update:backup-estimate` handler
  - [ ] `update:create-backup` handler
  - [ ] `update:backup-with-dialog` handler with native dialog
- [ ] Task 3: Create `PreUpdateBackupDialog` component (AC: 1, 2, 3, 10, 11, 12, 13)
  - [ ] Backup estimate display with formatted size
  - [ ] "Backup Now" and "Choose Location..." buttons
  - [ ] "Skip" option with major-update confirmation
  - [ ] Progress indicator during backup
  - [ ] Success/error states
  - [ ] DialogDescription for accessibility
  - [ ] i18n translation keys
- [ ] Task 4: Add `isMajorUpdate` version comparison helper (AC: 2, 3)
  - [ ] Handle 0.x semver convention (0.2 to 0.3 = major)
  - [ ] Unit tests for version classification
- [ ] Task 5: Wire into update flow (AC: 1)
  - [ ] Trigger backup dialog after download completes, before install
  - [ ] Pass backup completion/skip callback to install step
- [ ] Task 6: Write tests (all AC)
  - [ ] Unit tests for PreUpdateBackupService
  - [ ] Integration tests for IPC handlers
  - [ ] E2E tests for dialog flow

## Dev Notes

### Existing Patterns to Reuse

- **WAL checkpoint + `fs.copyFileSync`**: Already implemented in `settingsHandlers.ts` line 33-49 (`exportEncryptedDatabase` function). Follow the same pattern for consistency.
- **`paths.backupsPath`**: Already defined in `appSetup.ts` line 49-51, directory creation handled by `ensureDirectories()`.
- **`SettingsService.getDatabaseInfo()`**: Lines 1129-1146 in `SettingsService.ts` for file size and path validation.
- **`SimpleVersionCheckService.isNewerVersion()`**: Lines 153-175 for version comparison pattern.
- **`BaseService` pattern**: Extend `BaseService` from `src/services/BaseService.ts` for consistent lifecycle management.
- **IPC handler registration**: Use `IPCHandlerFactory.register()` with Zod schema validation, matching the pattern in `settingsHandlers.ts`.

### Architecture Compliance

- Backend service: `snake_case` for all database/service layer parameters
- Frontend component: `camelCase` for props and state
- Transformer layer not needed here (backup is backend-only operation, UI receives pre-formatted display strings)
- Dialog must include `DialogDescription` (even if `sr-only`) per accessibility checklist
- React keys: use stable IDs if rendering lists (e.g., backup history)

### Project Structure Notes

- New service: `src/services/update/PreUpdateBackupService.ts` (alongside `SimpleVersionCheckService.ts`)
- New component: `src/renderer/src/components/update/PreUpdateBackupDialog.tsx`
- IPC handlers: extend existing update handlers or create new file in `src/electron/handlers/migrated/`
- Tests: `tests/unit/services/PreUpdateBackupService.test.ts`, `tests/unit/handlers/updateBackupHandlers.test.ts`

### References

- [Source: src/electron/appSetup.ts - paths.backupsPath, paths.dbPath, ensureDirectories]
- [Source: src/electron/handlers/migrated/settingsHandlers.ts - exportEncryptedDatabase, WAL checkpoint pattern]
- [Source: src/services/kg/SettingsService.ts#getDatabaseInfo - file size and path validation]
- [Source: src/services/update/SimpleVersionCheckService.ts - version comparison, BaseService extension]
- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md - Epic 9 context]
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md - Update architecture]

---

**Status**: Ready for Development
**Assignee**: TBD
**Sprint**: Sprint 3
**Last Updated**: 2026-02-26

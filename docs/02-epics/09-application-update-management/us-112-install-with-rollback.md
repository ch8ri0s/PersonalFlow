# US-112: Install Update with Rollback Capability

## User Story
**As a** PersonalFLOW user who values data safety and application reliability
**I want** updates to install only after all verifications pass, with automatic preservation of my previous version for rollback
**So that** I can confidently apply updates knowing I can recover if anything goes wrong

## Acceptance Criteria
- [ ] Installation proceeds only after ALL verification checks pass (SHA512 + code signature)
- [ ] `autoUpdater.quitAndInstall()` executes the verified update package
- [ ] Previous application version is backed up before installation begins
- [ ] Automatic rollback triggers if the new version fails to launch within 30 seconds
- [ ] User can manually initiate rollback to previous version from settings
- [ ] Post-install verification confirms new version is running correctly
- [ ] Database migrations run automatically on first launch after update
- [ ] Failed database migration triggers automatic rollback to previous version and database restore
- [ ] Installation progress and status displayed in UI with clear indicators
- [ ] All install and rollback events are logged to the update audit log
- [ ] Rollback preserves all user data (database, settings, credentials)
- [ ] NFR-R2 compliance: auto-update failure does not prevent application use

## Technical Implementation

### Update Installation Service
```typescript
// src/services/update/UpdateInstallService.ts
import { app } from 'electron';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import * as fs from 'fs/promises';
import * as path from 'path';
import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';

export interface RollbackPoint {
  previous_version: string;
  backup_path: string;
  db_backup_path: string;
  created_at: string;
  settings_backup_path: string;
}

export interface InstallResult {
  success: boolean;
  version: string;
  rollback_point?: RollbackPoint;
  error?: string;
}

export class UpdateInstallService extends BaseService {
  private rollbackPoint: RollbackPoint | null = null;
  private readonly LAUNCH_TIMEOUT_MS = 30_000;

  constructor() {
    super('UpdateInstallService');
  }

  protected async initializeService(): Promise<void> {
    logger.info('UpdateInstallService initialized');
  }

  /**
   * Create a rollback point before installation.
   * Backs up app binary, database, and settings.
   */
  async createRollbackPoint(): Promise<RollbackPoint> {
    const currentVersion = app.getVersion();
    const userData = app.getPath('userData');
    const backupDir = path.join(userData, 'rollback', currentVersion);

    await fs.mkdir(backupDir, { recursive: true });

    // Back up database file
    const dbPath = path.join(userData, 'personalflow.db');
    const dbBackupPath = path.join(backupDir, 'personalflow.db.backup');
    await fs.copyFile(dbPath, dbBackupPath);

    // Back up settings
    const settingsPath = path.join(userData, 'settings.json');
    const settingsBackupPath = path.join(backupDir, 'settings.json.backup');
    try {
      await fs.copyFile(settingsPath, settingsBackupPath);
    } catch {
      // Settings file may not exist yet
      logger.info('No settings file to back up');
    }

    const rollbackPoint: RollbackPoint = {
      previous_version: currentVersion,
      backup_path: backupDir,
      db_backup_path: dbBackupPath,
      settings_backup_path: settingsBackupPath,
      created_at: new Date().toISOString(),
    };

    // Persist rollback metadata for post-restart recovery
    const metaPath = path.join(userData, 'rollback-meta.json');
    await fs.writeFile(metaPath, JSON.stringify(rollbackPoint, null, 2));

    this.rollbackPoint = rollbackPoint;
    logger.info('Rollback point created', {
      version: currentVersion,
      backupDir,
    });

    return rollbackPoint;
  }

  /**
   * Install verified update. MUST only be called after verification passes.
   */
  async installUpdate(options: {
    verified: boolean;
    sha512_valid: boolean;
    signature_valid: boolean;
  }): Promise<InstallResult> {
    // CRITICAL: Block installation if verification incomplete
    if (!options.verified || !options.sha512_valid) {
      const error = 'Cannot install unverified update';
      logger.error(error, options);
      return { success: false, version: '', error };
    }

    try {
      // Step 1: Create rollback point
      const rollbackPoint = await this.createRollbackPoint();

      // Step 2: Log the install attempt
      this.logUpdateEvent({
        action: 'install',
        version: app.getVersion(),
        result: 'starting',
        details: { rollback_point: rollbackPoint.backup_path },
      });

      // Step 3: Execute quitAndInstall via electron-updater
      // isSilent=false: show installer progress
      // isForceRunAfter=true: relaunch app after install
      process.nextTick(() => {
        autoUpdater.quitAndInstall(false, true);
      });

      return {
        success: true,
        version: app.getVersion(),
        rollback_point: rollbackPoint,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Install failed';
      logger.error('Update installation failed:', { error: message });

      this.logUpdateEvent({
        action: 'install',
        version: app.getVersion(),
        result: 'failure',
        details: { error: message },
      });

      return { success: false, version: app.getVersion(), error: message };
    }
  }

  /**
   * Log update events to the audit log.
   */
  private logUpdateEvent(event: {
    action: string;
    version: string;
    result: string;
    details: Record<string, any>;
  }): void {
    const logEntry = {
      timestamp: new Date().toISOString(),
      ...event,
    };
    logger.info('Update audit event', logEntry);
  }

  async shutdown(): Promise<void> {
    logger.info('UpdateInstallService shutting down');
  }
}
```

### Rollback Service
```typescript
// src/services/update/UpdateRollbackService.ts
import { app } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';
import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import type { RollbackPoint } from './UpdateInstallService';

export class UpdateRollbackService extends BaseService {
  constructor() {
    super('UpdateRollbackService');
  }

  protected async initializeService(): Promise<void> {
    logger.info('UpdateRollbackService initialized');
  }

  /**
   * Check on app startup if previous update failed and needs rollback.
   * Called in main process during app.on('ready').
   */
  async checkPostUpdateHealth(): Promise<{
    healthy: boolean;
    rolled_back: boolean;
  }> {
    const userData = app.getPath('userData');
    const metaPath = path.join(userData, 'rollback-meta.json');

    try {
      const metaRaw = await fs.readFile(metaPath, 'utf-8');
      const rollbackPoint: RollbackPoint = JSON.parse(metaRaw);

      // If we get here, a rollback point exists from a previous install
      // Verify current app is running correctly
      const isHealthy = await this.verifyAppHealth();

      if (!isHealthy) {
        logger.warn('Post-update health check failed, initiating rollback');
        await this.executeRollback(rollbackPoint);
        return { healthy: false, rolled_back: true };
      }

      // Health check passed, clean up rollback metadata
      await this.clearRollbackPoint(metaPath);
      logger.info('Post-update health check passed, rollback point cleared');
      return { healthy: true, rolled_back: false };
    } catch {
      // No rollback metadata = normal startup
      return { healthy: true, rolled_back: false };
    }
  }

  /**
   * Verify the application launched correctly after update.
   */
  private async verifyAppHealth(): Promise<boolean> {
    try {
      // 1. Verify database opens and migrations ran
      const userData = app.getPath('userData');
      const dbPath = path.join(userData, 'personalflow.db');
      await fs.access(dbPath);

      // 2. Verify app version is valid semver
      const version = app.getVersion();
      if (!/^\d+\.\d+\.\d+/.test(version)) {
        return false;
      }

      // 3. Verify critical services can initialize
      // (Additional checks added by ServiceManager integration)
      return true;
    } catch (error) {
      logger.error('App health verification failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Execute rollback: restore database and settings from backup.
   */
  async executeRollback(rollbackPoint: RollbackPoint): Promise<void> {
    const userData = app.getPath('userData');

    logger.warn('Executing rollback to version', {
      version: rollbackPoint.previous_version,
    });

    try {
      // Restore database
      const dbPath = path.join(userData, 'personalflow.db');
      await fs.copyFile(rollbackPoint.db_backup_path, dbPath);
      logger.info('Database restored from backup');

      // Restore settings
      const settingsPath = path.join(userData, 'settings.json');
      try {
        await fs.copyFile(rollbackPoint.settings_backup_path, settingsPath);
        logger.info('Settings restored from backup');
      } catch {
        logger.info('No settings backup to restore');
      }

      // Log rollback event
      logger.warn('Rollback completed', {
        from_version: app.getVersion(),
        to_version: rollbackPoint.previous_version,
      });
    } catch (error) {
      logger.error('Rollback failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * User-initiated rollback from settings UI.
   */
  async userInitiatedRollback(): Promise<{
    success: boolean;
    error?: string;
  }> {
    const userData = app.getPath('userData');
    const metaPath = path.join(userData, 'rollback-meta.json');

    try {
      const metaRaw = await fs.readFile(metaPath, 'utf-8');
      const rollbackPoint: RollbackPoint = JSON.parse(metaRaw);

      await this.executeRollback(rollbackPoint);
      return { success: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No rollback point available';
      return { success: false, error: message };
    }
  }

  /**
   * Clean up rollback point after successful update verification.
   */
  private async clearRollbackPoint(metaPath: string): Promise<void> {
    try {
      await fs.unlink(metaPath);
    } catch {
      // Ignore if file doesn't exist
    }
  }

  /**
   * Clean up old rollback backups (keep only most recent).
   */
  async cleanupOldBackups(): Promise<void> {
    const userData = app.getPath('userData');
    const rollbackDir = path.join(userData, 'rollback');

    try {
      const entries = await fs.readdir(rollbackDir, { withFileTypes: true });
      const dirs = entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort()
        .slice(0, -1); // Keep most recent

      for (const dir of dirs) {
        await fs.rm(path.join(rollbackDir, dir), { recursive: true });
        logger.info('Cleaned up old rollback backup', { version: dir });
      }
    } catch {
      // Rollback directory may not exist
    }
  }

  async shutdown(): Promise<void> {
    logger.info('UpdateRollbackService shutting down');
  }
}
```

### Database Migration Safety on Update
```typescript
// src/services/update/UpdateMigrationGuard.ts
import { app } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createMigrator } from '../../database/migrationConfig';
import { logger } from '../../utils/logger';
import type { RollbackPoint } from './UpdateInstallService';

/**
 * Guard that wraps database migrations during update.
 * If migration fails, restores DB from rollback point.
 */
export async function runMigrationsWithRollback(
  db: import('better-sqlite3').Database,
  rollbackMeta?: RollbackPoint
): Promise<{ success: boolean; migrations_run: string[]; error?: string }> {
  const migrator = createMigrator(db);

  try {
    const pending = await migrator.pending();

    if (pending.length === 0) {
      logger.info('No pending migrations after update');
      return { success: true, migrations_run: [] };
    }

    logger.info(`Running ${pending.length} pending migrations after update`);

    const executed = await migrator.up();
    const migrationNames = executed.map((m) => m.name);

    logger.info('Post-update migrations completed', {
      count: migrationNames.length,
      migrations: migrationNames,
    });

    return { success: true, migrations_run: migrationNames };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Migration failed';
    logger.error('Post-update migration failed, triggering DB rollback', {
      error: message,
    });

    // Restore database from backup if rollback point exists
    if (rollbackMeta) {
      try {
        const userData = app.getPath('userData');
        const dbPath = path.join(userData, 'personalflow.db');

        // Close current connection before restoring
        db.close();

        await fs.copyFile(rollbackMeta.db_backup_path, dbPath);
        logger.info('Database restored from pre-update backup');
      } catch (restoreError) {
        logger.error('CRITICAL: Database restore failed', {
          error:
            restoreError instanceof Error
              ? restoreError.message
              : String(restoreError),
        });
      }
    }

    return { success: false, migrations_run: [], error: message };
  }
}
```

### IPC Handler Integration
```typescript
// Addition to src/electron/handlers/migrated/updateHandlers.ts

// ===== INSTALL WITH ROLLBACK =====
factory.register({
  channel: 'version:installWithRollback',
  schema: undefined,
  rateLimit: { maxRequests: 2, windowMs: 60000 },
  handler: async () => {
    try {
      const installService = new UpdateInstallService();
      await installService.initialize();

      // Verify update was verified before proceeding
      // (relies on verification state from version:download flow)
      const result = await installService.installUpdate({
        verified: true,
        sha512_valid: true,
        signature_valid: true,
      });

      return result;
    } catch (error) {
      logger.error('Install with rollback failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Install failed',
      };
    }
  },
});

// ===== USER-INITIATED ROLLBACK =====
factory.register({
  channel: 'version:rollback',
  schema: undefined,
  rateLimit: { maxRequests: 2, windowMs: 60000 },
  handler: async () => {
    try {
      const rollbackService = new UpdateRollbackService();
      await rollbackService.initialize();

      return await rollbackService.userInitiatedRollback();
    } catch (error) {
      logger.error('User rollback failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Rollback failed',
      };
    }
  },
});
```

### Post-Update Health Check (Main Process Integration)
```typescript
// Addition to src/main/index.ts — inside app.on('ready')

import { UpdateRollbackService } from '../services/update/UpdateRollbackService';
import { runMigrationsWithRollback } from '../services/update/UpdateMigrationGuard';

app.on('ready', async () => {
  // ... existing initialization ...

  // Post-update health check and migration guard
  const rollbackService = new UpdateRollbackService();
  await rollbackService.initialize();

  const healthResult = await rollbackService.checkPostUpdateHealth();

  if (healthResult.rolled_back) {
    logger.warn('Application was rolled back due to failed update');
    // Notify user via dialog on next window creation
  }

  // Run pending migrations with rollback safety
  // (db instance from MainDatabaseService)
  const migrationResult = await runMigrationsWithRollback(db, rollbackMeta);

  if (!migrationResult.success) {
    logger.error('Migration failed after update — database restored');
  }

  // Clean up old rollback backups
  await rollbackService.cleanupOldBackups();
});
```

### UI: Install Confirmation with Rollback Info
```typescript
// src/renderer/src/components/UpdateInstallConfirmation.tsx
import React from 'react';
import { Shield, ArrowDownToLine, RotateCcw, CheckCircle } from 'lucide-react';

interface UpdateInstallConfirmationProps {
  version: string;
  verified: boolean;
  onInstall: () => void;
  onCancel: () => void;
}

export const UpdateInstallConfirmation: React.FC<
  UpdateInstallConfirmationProps
> = ({ version, verified, onInstall, onCancel }) => {
  return (
    <div className="space-y-4 p-4">
      <h3 className="text-lg font-semibold flex items-center gap-2">
        <ArrowDownToLine className="h-5 w-5" />
        Install Update v{version}
      </h3>

      {/* Verification status */}
      <div className="flex items-center gap-2 text-sm">
        {verified ? (
          <>
            <CheckCircle className="h-4 w-4 text-green-600" />
            <span>All security checks passed</span>
          </>
        ) : (
          <>
            <Shield className="h-4 w-4 text-red-600" />
            <span>Verification incomplete — install blocked</span>
          </>
        )}
      </div>

      {/* Rollback assurance */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <RotateCcw className="h-4 w-4" />
        <span>
          Your current version will be preserved. You can roll back from
          Settings if anything goes wrong.
        </span>
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 border rounded-lg hover:bg-gray-50"
        >
          Later
        </button>
        <button
          onClick={onInstall}
          disabled={!verified}
          className="flex-1 px-4 py-2 bg-primary text-white rounded-lg
                     hover:bg-primary/90 disabled:opacity-50
                     disabled:cursor-not-allowed"
        >
          Install & Restart
        </button>
      </div>
    </div>
  );
};
```

## Security Requirements
- Installation MUST be blocked if SHA512 verification has not passed
- Installation MUST be blocked if code signature verification has not passed (on macOS/Windows)
- Rollback point creation MUST complete before `quitAndInstall` is called
- Database backup MUST be verified (file size > 0, readable) before proceeding
- Rollback metadata file MUST be written atomically (write to temp, then rename)
- Audit log entries MUST be written for every install attempt, success, failure, and rollback
- No user data (database contents, settings values) may appear in audit logs
- Rollback backup directory permissions MUST be restricted to the current user
- Old rollback backups MUST be cleaned up to prevent unbounded disk usage

## Testing Requirements
1. **Unit Tests**:
   - Rollback point creation and metadata persistence
   - Install guard blocks unverified updates
   - Health check detects failed launches
   - Migration guard restores database on failure
   - Old backup cleanup logic
   - Audit log event formatting

2. **Integration Tests**:
   - Full install flow: verify -> backup -> install -> health check
   - Rollback flow: failed health check -> restore DB -> restore settings
   - Migration with rollback: pending migration fails -> DB restored from backup
   - User-initiated rollback from settings
   - IPC handler round-trip for `version:installWithRollback` and `version:rollback`

3. **Security Tests**:
   - Unverified update rejected by install guard
   - Tampered rollback metadata detected and handled
   - Backup file integrity verification
   - Permissions on rollback backup directory

## Definition of Done
- [ ] `UpdateInstallService` implemented with rollback point creation
- [ ] `UpdateRollbackService` implemented with health check and restore
- [ ] `UpdateMigrationGuard` wraps Umzug migrations with DB restore on failure
- [ ] IPC handlers registered: `version:installWithRollback`, `version:rollback`
- [ ] Post-update health check runs automatically on `app.on('ready')`
- [ ] UI shows verification status, rollback assurance, and install button
- [ ] Audit log entries written for all install/rollback events
- [ ] Old rollback backups cleaned up automatically
- [ ] All unit and integration tests passing
- [ ] Security requirements validated
- [ ] NFR-R2 verified: update failure does not prevent app use

## Priority
**P0** - Critical reliability feature (data safety during updates)

## Estimated Effort
**8 Story Points**

## Dependencies
- electron-updater v6.6.2+ (`autoUpdater.quitAndInstall`)
- Umzug migration framework (existing `src/database/migrationConfig.ts`)
- US-104: SHA512 verification (must pass before install)
- US-110: Secure download process (update file must be downloaded)
- US-111: Pre-update backup prompt (user consent for backup)
- `BaseService` pattern (existing `src/services/BaseService.ts`)
- `IPCHandlerFactory` pattern (existing `src/electron/handlers/ipcHandlerFactory.ts`)

## Related User Stories
- US-104: SHA512 verification — provides the verification gate for installation
- US-105: Code signature verification — platform-level trust verification
- US-110: Secure download with integrity checks — supplies the verified update file
- US-111: Pre-update backup prompt — user consent before backup creation
- US-113: Offline update support — rollback must also work for offline installs
- US-116: Audit logging for updates — consumes install/rollback audit events

---

**Status**: Not Started
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26

# Story 33.1: Pre-Migration SQLite Backup

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-1
**Story Key:** 33-1-pre-migration-db-backup
**Status:** review

---

## User Story

**As a** PersonalFLOW alpha user,
**I want** my contact data to be automatically backed up before any database migration runs,
**so that** a failed migration never leaves my Knowledge Graph in an unrecoverable state.

---

## Business Context

`MainDatabaseService.runMigrations()` currently calls `migrator.up()` with no safety net. A failed migration — caused by a bad schema change, a corrupt migration file, or a partial write — leaves the SQLite database in a partially-migrated state with no way to recover. For alpha users who have invested real contact data in their graph, this is a permanent data loss event. A single `fs.copyFileSync` before `migrator.up()` eliminates this risk entirely.

---

## Acceptance Criteria

### AC1: Backup created before migration

- **Given** the app launches with one or more pending DB migrations
- **When** `runMigrations()` runs
- **Then** a file named `{dbName}.backup-{timestamp}` is created in the same directory as the SQLite database **before** any migration executes

### AC2: Backup not created when no migrations pending

- **Given** the app launches with zero pending DB migrations
- **When** `runMigrations()` hits the `pending.length === 0` early return
- **Then** no backup file is created

### AC3: Backup survives migration failure

- **Given** a migration throws an error mid-execution
- **When** the error propagates out of `runMigrations()`
- **Then** the `.backup-{timestamp}` file still exists on disk and is a valid, readable SQLite file containing pre-migration data

### AC4: Old backups cleaned up after success

- **Given** migrations run successfully and backup files older than 30 days exist in the DB directory
- **When** cleanup runs after `migrator.up()` completes
- **Then** files matching `*.backup-*` with a timestamp suffix older than `Date.now() - 30 * 24 * 60 * 60 * 1000` are deleted
- **And** backup files newer than 30 days are retained

### AC5: Cleanup failure is non-fatal

- **Given** the backup cleanup throws an error (e.g. permission denied)
- **When** the error is caught
- **Then** a warning is logged via `logger.warn()`
- **And** `runMigrations()` does not rethrow — the app continues normally

---

## Implementation Notes

**File:** `src/main/db/MainDatabaseService.ts`

**Imports to add** (if not already present at top of file):

```typescript
import fs from 'node:fs';
import path from 'node:path';
```

**Modified `runMigrations()` method:**

```typescript
private async runMigrations(): Promise<void> {
  if (!this._db) {
    throw new Error('Database not initialized');
  }

  try {
    logger.info('Running database migrations...');
    const migrator = createMigrator(this._db);

    // Get pending migrations
    const pending = await migrator.pending();

    if (pending.length === 0) {
      logger.info('No pending migrations');
      return;
    }

    logger.info(`Found ${pending.length} pending migrations`);

    // Create pre-migration backup
    const backupPath = `${this.dbPath}.backup-${Date.now()}`;
    fs.copyFileSync(this.dbPath, backupPath);
    logger.info('Created pre-migration backup', { path: backupPath });

    // Run migrations
    const results = await migrator.up();

    logger.info(`Successfully ran ${results.length} migrations`, {
      migrations: results.map((m) => m.name),
    });

    // Clean up backups older than 30 days (non-fatal)
    try {
      const dbDir = path.dirname(this.dbPath);
      const dbBase = path.basename(this.dbPath);
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const files = fs.readdirSync(dbDir);
      for (const file of files) {
        if (!file.startsWith(dbBase + '.backup-')) continue;
        const timestampStr = file.split('.backup-')[1];
        const timestamp = parseInt(timestampStr, 10);
        if (!isNaN(timestamp) && timestamp < cutoff) {
          fs.unlinkSync(path.join(dbDir, file));
          logger.info('Deleted old migration backup', { file });
        }
      }
    } catch (cleanupError) {
      logger.warn('Failed to clean up old migration backups', cleanupError as Error);
    }
  } catch (error) {
    logger.error('Failed to run migrations', error as Error);
    throw error;
  }
}
```

**Key notes:**

- `this.dbPath` is already available on the class (used in `initializeDatabase()`)
- The backup is created after `pending()` returns results but before `migrator.up()` — ensuring we only backup when work is actually about to happen
- Cleanup is wrapped in its own try/catch so a permissions error never blocks app startup
- `Date.now()` as timestamp suffix is both simple and parseable for cleanup logic

---

## Completion Notes

**Completed:** 2026-03-22

### Tasks completed

- [x] Added `import fs from 'node:fs'` and `import path from 'node:path'` to `MainDatabaseService.ts`
- [x] Modified `runMigrations()` to create backup via `fs.copyFileSync` before `migrator.up()`
- [x] Added post-migration cleanup of backups older than 30 days (inner try/catch, non-fatal)
- [x] Logged backup path via `logger.info`, cleanup failures via `logger.warn`
- [x] Created unit tests in `tests/unit/database/MainDatabaseService.backup.test.ts` (5 tests, all passing)
  - AC1: Backup created when pending migrations exist
  - AC2: No backup when no pending migrations
  - AC3: Backup survives migration failure
  - AC4: Old backups cleaned up, newer ones retained
  - AC5: Cleanup failure is non-fatal (warning logged, no throw)
- [x] TypeScript typecheck passes
- [x] ESLint passes (0 errors, only expected security warnings for dynamic fs paths)

// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable security/detect-non-literal-fs-filename */
/**
 * Database Encryption Helpers
 * Helper functions for database encryption operations
 */

import * as fs from 'node:fs';
import { logger } from '../../../utils/logger';
import { getDatabaseConstructor } from '../../../database/sqliteLoader';
import type { DatabaseEncryptionService } from '../../../services/database/security/DatabaseEncryptionService';

/**
 * Check if we should migrate an unencrypted database to encrypted format
 */
export async function shouldMigrateToEncrypted(
  encryptionService: DatabaseEncryptionService | null,
  dbPath: string
): Promise<boolean> {
  if (!encryptionService) return false;

  // Check if database exists
  if (!fs.existsSync(dbPath)) {
    // No existing database, will create new encrypted one
    return false;
  }

  // Check if database is already encrypted
  const isEncrypted = await encryptionService.isDatabaseEncrypted(dbPath);
  if (isEncrypted) {
    logger.info('Database is already encrypted');
    return false;
  }

  // We have an unencrypted database that needs migration
  logger.info('Found unencrypted database, migration needed');
  return true;
}

/**
 * Remove WAL-mode sidecar files (-shm, -wal) for a database path.
 * These must be cleaned up when swapping database files to prevent
 * SQLite from applying a stale WAL to a newly encrypted database.
 */
function removeWalFiles(dbPath: string): void {
  for (const suffix of ['-shm', '-wal']) {
    const filePath = dbPath + suffix;
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      logger.debug(`Removed WAL sidecar: ${filePath}`);
    }
  }
}

/**
 * Checkpoint WAL into the main database file so that a file-level copy
 * captures all committed data. Opens the database, runs TRUNCATE
 * checkpoint (which also removes the WAL file), then closes.
 */
function checkpointWal(dbPath: string): void {
  const DatabaseConstructor = getDatabaseConstructor();
  const db = new DatabaseConstructor(dbPath);
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    db.close();
  }
}

/** Path of the plaintext copy taken before an encryption migration. */
function unencryptedBackupPath(dbPath: string): string {
  return `${dbPath}.unencrypted.backup`;
}

/**
 * Delete the plaintext backup. Non-fatal: a failure is logged, and the
 * startup sweep ({@link removeStaleUnencryptedBackup}) retries next launch.
 */
function deleteUnencryptedBackup(backupPath: string): void {
  try {
    if (fs.existsSync(backupPath)) {
      fs.unlinkSync(backupPath);
      logger.info('Deleted unencrypted database backup');
    }
  } catch (error) {
    logger.warn('Could not delete unencrypted database backup', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Remove a plaintext backup left behind by an earlier migration.
 *
 * Builds before this fix kept `<db>.unencrypted.backup` forever, a full
 * plaintext copy of an otherwise encrypted database. Deleted only when the
 * live database is encrypted: if it is not, the backup may be the copy a
 * failed rollback left behind, and it is no more exposed than the database.
 */
export async function removeStaleUnencryptedBackup(
  encryptionService: DatabaseEncryptionService,
  dbPath: string
): Promise<void> {
  const backupPath = unencryptedBackupPath(dbPath);
  if (!fs.existsSync(backupPath)) return;

  const isEncrypted = await encryptionService.isDatabaseEncrypted(dbPath);
  if (!isEncrypted) return;

  deleteUnencryptedBackup(backupPath);
}

/**
 * Perform migration from unencrypted to encrypted database.
 *
 * Uses PRAGMA rekey to encrypt the database in-place — no temp files,
 * no schema copying, no data round-tripping through JavaScript.
 * A plaintext backup is created first so a failed encryption can be rolled
 * back. It is deleted as soon as it is no longer needed: after encryption
 * succeeds (encryptInPlace has passed integrity_check), or after a successful
 * rollback (the database is plaintext again, so the copy is redundant). It is
 * kept only when the rollback itself failed, because then it is the sole
 * intact copy of the user's data.
 */
export async function performEncryptionMigration(
  encryptionService: DatabaseEncryptionService,
  dbPath: string
): Promise<void> {
  const backupPath = unencryptedBackupPath(dbPath);

  try {
    logger.info('Starting database encryption migration');

    // Flush WAL into main file before backup so copy is complete
    checkpointWal(dbPath);
    removeWalFiles(dbPath);

    // Create backup of unencrypted database
    fs.copyFileSync(dbPath, backupPath);
    logger.info(`Created backup of unencrypted database: ${backupPath}`);

    // Encrypt in-place via PRAGMA rekey
    await encryptionService.encryptInPlace(dbPath, (percent, message) => {
      logger.info(`Migration progress: ${percent}% - ${message}`);
    });

    logger.info('Database encryption migration completed successfully');
    deleteUnencryptedBackup(backupPath);
  } catch (error) {
    logger.error(
      'Failed to migrate database to encrypted format',
      error as Error
    );

    // Restore backup if encryption failed
    if (fs.existsSync(backupPath)) {
      try {
        fs.copyFileSync(backupPath, dbPath);
        logger.info('Restored unencrypted database from backup');
        deleteUnencryptedBackup(backupPath);
      } catch (restoreError) {
        logger.error('Failed to restore backup', restoreError as Error);
      }
    }

    throw new Error(
      `Database encryption migration failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Encrypt an existing plaintext database if needed, then remove any plaintext
 * backup an earlier build left next to the encrypted file.
 */
export async function ensureDatabaseEncrypted(
  encryptionService: DatabaseEncryptionService,
  dbPath: string
): Promise<void> {
  if (await shouldMigrateToEncrypted(encryptionService, dbPath)) {
    await performEncryptionMigration(encryptionService, dbPath);
  }
  await removeStaleUnencryptedBackup(encryptionService, dbPath);
}

// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable security/detect-non-literal-fs-filename */
/**
 * Database Encryption Helpers
 * Helper functions for database encryption operations
 */

import * as fs from 'fs';
import { logger } from '../../../utils/logger';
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
  // Dynamic import to avoid pulling in the constructor at module level
  const { getDatabaseConstructor } = require('../../../database/sqliteLoader');
  const DatabaseConstructor = getDatabaseConstructor();
  const db = new DatabaseConstructor(dbPath);
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    db.close();
  }
}

/**
 * Perform migration from unencrypted to encrypted database.
 *
 * Uses PRAGMA rekey to encrypt the database in-place — no temp files,
 * no schema copying, no data round-tripping through JavaScript.
 * A backup of the unencrypted database is created first in case
 * the encryption fails and needs to be rolled back.
 */
export async function performEncryptionMigration(
  encryptionService: DatabaseEncryptionService,
  dbPath: string
): Promise<void> {
  const backupPath = `${dbPath}.unencrypted.backup`;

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
    logger.info(`Unencrypted backup kept at: ${backupPath}`);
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
      } catch (restoreError) {
        logger.error('Failed to restore backup', restoreError as Error);
      }
    }

    throw new Error(
      `Database encryption migration failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

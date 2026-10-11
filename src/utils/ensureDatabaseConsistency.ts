// SPDX-License-Identifier: EUPL-1.2
/**
 * Database consistency checker and fixer
 * Ensures that database.db is used as the primary database
 * and ignores obsolete legacy database files
 */

import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from './logger';
// Feature flag no longer needed - legacy tables removed

/**
 * Check for database files and ensure consistent naming
 */
export async function ensureDatabaseConsistency(): Promise<boolean> {
  try {
    const userDataPath = app.getPath('userData');
    logger.info(`Checking database consistency in: ${userDataPath}`);

    // Primary path only
    const primaryDbPath = path.join(userDataPath, 'database.db');
    const primaryExists = fs.existsSync(primaryDbPath);

    // If primary database exists, we're good
    if (primaryExists) {
      logger.info('Found database.db, using as primary database');

      return true;
    }
    // No migration from legacy filenames; if legacy files exist, ignore them
    const legacyCandidates = [
      'personalflow.db',
      'database.sqlite',
      'personalflow.sqlite',
    ]
      .map((name) => path.join(userDataPath, name))
      .filter((p) => fs.existsSync(p));
    if (legacyCandidates.length > 0) {
      logger.warn(
        'Ignoring legacy database files. No migration will be performed.',
        {
          files: legacyCandidates,
        }
      );
    }

    // If no databases exist, that's fine - a new one will be created
    logger.info('No database files found, will create a new database.db');
    return true;
  } catch (error: any) {
    logger.error('Error ensuring database consistency:', {
      message: error.message || String(error),
    });
    return false;
  }
}

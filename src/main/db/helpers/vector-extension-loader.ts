// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite Vector Extension Loader
 * Handles loading of sqlite-vec extension for vector search
 */

import type BetterSqlite3 from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { logger } from '../../../utils/logger';

/**
 * Load sqlite-vec extension for vector search
 * Returns true if loaded successfully, false otherwise
 */
export function loadVectorExtension(db: BetterSqlite3.Database): boolean {
  try {
    // sqlite-vec has a bug: validPlatform() checks for ["macos","aarch64"]
    // but Node.js reports ["darwin","arm64"]. Skip their buggy load() method
    // and construct the path directly for reliable loading.
    const { platform: nodePlatform, arch: nodeArch } = process;
    const packageName = `sqlite-vec-${nodePlatform}-${nodeArch}`;
    const suffix =
      nodePlatform === 'win32'
        ? 'dll'
        : nodePlatform === 'darwin'
          ? 'dylib'
          : 'so';

    // Try multiple possible locations for the extension
    // Development: from project root
    const devPath = path.join(
      process.cwd(),
      'node_modules',
      packageName,
      `vec0.${suffix}`
    );
    // Production: from app resources
    const prodPath = path.join(
      process.resourcesPath || '',
      'node_modules',
      packageName,
      `vec0.${suffix}`
    );

    let extensionPath: string | null = null;
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths constructed from trusted process values
    if (fs.existsSync(devPath)) {
      extensionPath = devPath;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths constructed from trusted process values
    } else if (fs.existsSync(prodPath)) {
      extensionPath = prodPath;
    }

    const searchedPaths = [devPath, prodPath];

    if (!extensionPath) {
      logger.warn('sqlite-vec extension not found in any expected location', {
        searchedPaths,
      });
      return false;
    }

    db.loadExtension(extensionPath);
    logger.info('sqlite-vec extension loaded successfully');
    return true;
  } catch (vecError) {
    logger.warn(
      'Failed to load sqlite-vec extension, vector search will be disabled',
      {
        error: vecError instanceof Error ? vecError.message : String(vecError),
      }
    );
    return false;
  }
}

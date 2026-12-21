// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite Module Loader
 *
 * Conditionally loads the SQLite module based on the runtime environment:
 * - Tests (Node.js): better-sqlite3
 * - App (Electron, including ELECTRON_RUN_AS_NODE for MCP):
 *   better-sqlite3-multiple-ciphers
 *
 * Both ship prebuilt Node-API binaries (v13+) that load under Node and
 * Electron alike, so nothing is rebuilt per runtime.
 */

import type BetterSqlite3 from 'better-sqlite3';
import { isElectron } from '../utils/environmentDetection';

/**
 * Detect if running in test environment
 */
function isTestEnvironment(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.TESTING === 'true' ||
    process.env.VITEST === 'true' ||
    typeof (global as any).vitest !== 'undefined'
  );
}

/**
 * Get the appropriate SQLite module based on environment
 */
export function getSqliteModule(): typeof BetterSqlite3 {
  const inElectron = isElectron();
  const inTest = isTestEnvironment();

  const moduleName =
    inTest && !inElectron
      ? 'better-sqlite3'
      : 'better-sqlite3-multiple-ciphers';

  // Log the decision (only in development, not in MCP mode)
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.PERSONALFLOW_MCP !== '1'
  ) {
    // eslint-disable-next-line no-console
    console.error(`[SQLite Loader] Environment detection:`, {
      inElectron,
      inTest,
      nodeEnv: process.env.NODE_ENV,
      electronVersion: process.versions?.electron,
      nodeModuleVersion: process.versions?.modules,
      selectedModule: moduleName,
    });
  }

  try {
    return require(moduleName);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`[SQLite Loader] Failed to load ${moduleName}:`, error);

    throw new Error(
      `Failed to load ${moduleName}. Reinstall dependencies: npm ci`
    );
  }
}

/**
 * Get SQLite database constructor
 */
export function getDatabaseConstructor(): typeof BetterSqlite3 {
  return getSqliteModule();
}

/**
 * Create a new SQLite database instance
 */
export function createDatabase(
  path: string,
  options?: BetterSqlite3.Options
): BetterSqlite3.Database {
  const DatabaseConstructor = getDatabaseConstructor();
  return new DatabaseConstructor(path, options);
}

// Export type for TypeScript
export type Database = typeof BetterSqlite3;

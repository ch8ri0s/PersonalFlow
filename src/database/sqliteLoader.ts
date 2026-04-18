// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite Module Loader
 *
 * Conditionally loads the correct SQLite module based on the runtime environment:
 * - Tests (Node.js): Uses better-sqlite3 (MODULE_VERSION 127)
 * - App (Electron): Uses better-sqlite3-multiple-ciphers (MODULE_VERSION 139)
 *
 * This prevents module version mismatches between test and runtime environments.
 */

import type BetterSqlite3 from 'better-sqlite3';

/**
 * Detect if running in Electron environment
 */
function isElectron(): boolean {
  // Check for process.versions.electron
  if (
    typeof process !== 'undefined' &&
    process.versions &&
    process.versions.electron
  ) {
    return true;
  }

  // Check for window.process.type (renderer process)
  if (typeof window !== 'undefined' && (window as any).process?.type) {
    return true;
  }

  // Check for ELECTRON_RUN_AS_NODE
  if (process.env.ELECTRON_RUN_AS_NODE) {
    return true;
  }

  return false;
}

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

    const hint =
      moduleName === 'better-sqlite3'
        ? 'Run: npm run rebuild:node'
        : 'Run: npm run rebuild:electron';
    throw new Error(`Failed to load ${moduleName}. ${hint}`);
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

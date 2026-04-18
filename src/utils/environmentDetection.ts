// SPDX-License-Identifier: EUPL-1.2
/**
 * Environment Detection Utility
 *
 * Provides centralized runtime environment detection for PersonalFlow.
 * Used to determine the correct native module bindings and behavior.
 */

export interface EnvironmentInfo {
  isElectron: boolean;
  isTest: boolean;
  isProduction: boolean;
  isDevelopment: boolean;
  nodeVersion: string;
  electronVersion: string | null;
  nodeModuleVersion: string;

  platform: NodeJS.Platform;
  arch: string;
}

/**
 * Detect if running in Electron environment
 */
export function isElectron(): boolean {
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
export function isTestEnvironment(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.TESTING === 'true' ||
    process.env.VITEST === 'true' ||
    typeof (global as any).vitest !== 'undefined' ||
    typeof (global as any).__vitest_worker__ !== 'undefined'
  );
}

/**
 * Detect if running in production environment
 */
export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/**
 * Detect if running in development environment
 */
export function isDevelopment(): boolean {
  return (
    process.env.NODE_ENV === 'development' ||
    (!isProduction() && !isTestEnvironment())
  );
}

/**
 * Get Node.js version
 */
export function getNodeVersion(): string {
  return process.version;
}

/**
 * Get Electron version (if running in Electron)
 */
export function getElectronVersion(): string | null {
  if (
    typeof process !== 'undefined' &&
    process.versions &&
    process.versions.electron
  ) {
    return process.versions.electron;
  }
  return null;
}

/**
 * Get Node.js MODULE_VERSION (ABI version)
 */
export function getNodeModuleVersion(): string {
  return process.versions.modules;
}

/**
 * Get platform information
 */

export function getPlatform(): NodeJS.Platform {
  return process.platform;
}

/**
 * Get architecture information
 */
export function getArchitecture(): string {
  return process.arch;
}

/**
 * Get comprehensive environment information
 */
export function getEnvironmentInfo(): EnvironmentInfo {
  return {
    isElectron: isElectron(),
    isTest: isTestEnvironment(),
    isProduction: isProduction(),
    isDevelopment: isDevelopment(),
    nodeVersion: getNodeVersion(),
    electronVersion: getElectronVersion(),
    nodeModuleVersion: getNodeModuleVersion(),
    platform: getPlatform(),
    arch: getArchitecture(),
  };
}

/**
 * Get runtime description for logging
 */
export function getRuntimeDescription(): string {
  const info = getEnvironmentInfo();

  if (info.isElectron) {
    return `Electron ${info.electronVersion} (Node ${info.nodeVersion}, ABI ${info.nodeModuleVersion})`;
  }

  return `Node.js ${info.nodeVersion} (ABI ${info.nodeModuleVersion})`;
}

/**
 * Determine which SQLite module should be used
 */
export function getSqliteModuleName():
  | 'better-sqlite3'
  | 'better-sqlite3-multiple-ciphers' {
  const inElectron = isElectron();
  const inTest = isTestEnvironment();

  // Use plain better-sqlite3 for pure Node.js tests
  if (inTest && !inElectron) {
    return 'better-sqlite3';
  }

  // Use better-sqlite3-multiple-ciphers for Electron
  return 'better-sqlite3-multiple-ciphers';
}

/**
 * Log environment information (for debugging)
 */
export function logEnvironmentInfo(): void {
  const info = getEnvironmentInfo();
  // eslint-disable-next-line no-console
  console.error('[Environment Detection]', {
    runtime: getRuntimeDescription(),
    environment: info.isProduction
      ? 'production'
      : info.isDevelopment
        ? 'development'
        : 'test',
    platform: `${info.platform}-${info.arch}`,
    sqliteModule: getSqliteModuleName(),
  });
}

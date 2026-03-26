// SPDX-License-Identifier: EUPL-1.2
/**
 * App setup and initialization module
 * Handles directory creation, permission management, and environment setup
 */
import { app, BrowserWindow } from 'electron';
import { join, dirname } from 'path';
import { homedir } from 'os';
import fs from 'fs';
import { logger } from '../utils/logger';

// Define paths type
interface ApplicationPaths {
  userDataPath: string;
  dbPath: string;
  encryptionKeyPath: string;
  modelsCachePath: string;
  exportsPath: string;
  backupsPath: string;
  logsPath: string;
  notesPath: string;
}

/**
 * Paths configuration for the application
 * Note: userDataPath is initialized lazily to avoid calling app.getPath before app is ready
 */
export const paths: ApplicationPaths = {
  get userDataPath() {
    // Allow E2E tests to override userData path
    if (process.env.ELECTRON_USER_DATA) {
      return process.env.ELECTRON_USER_DATA;
    }
    // Headless mode (MCP server, tests) — app is not available
    try {
      return app.getPath('userData');
    } catch {
      return join(homedir(), '.personalflow', 'data');
    }
  },
  get dbPath() {
    // Use separate database for development vs production
    const isDev = process.env.NODE_ENV === 'development';
    const dbName = isDev ? 'database-dev.db' : 'database.db';
    return join(this.userDataPath, dbName);
  },
  get encryptionKeyPath() {
    return join(this.userDataPath, 'encryption.key');
  },
  get modelsCachePath() {
    return join(this.userDataPath, 'models');
  },
  get exportsPath() {
    return join(this.userDataPath, 'exports');
  },
  get backupsPath() {
    return join(this.userDataPath, 'backups');
  },
  get logsPath() {
    return join(this.userDataPath, 'logs');
  },
  get notesPath() {
    return join(this.userDataPath, 'notes');
  },
};

/**
 * Setup development environment if needed
 */
export async function setupDevelopmentEnvironment(): Promise<void> {
  const isDev =
    process.env.NODE_ENV !== 'production' ||
    process.env.ELECTRON_DEV === 'true';
  if (!isDev) return;

  logger.info('Setting up development environment...');
  try {
    // Temporarily disable electron-reload to fix infinite initialization loop
    // TODO: Fix electron-reload configuration to prevent multiple restarts
    logger.info('electron-reload disabled to prevent initialization loops');

    // Use dynamic import for electron-reload
    // const electronReload = await import('electron-reload');
    // // Use the current directory for CommonJS compatibility
    // const __dirname = process.cwd();

    // electronReload.default(__dirname, {
    //   electron: path.join(__dirname, 'node_modules', '.bin', 'electron'),
    //   hardResetMethod: 'exit',
    //   forceHardReset: false
    // });
    // logger.info('Development hot reload enabled');
  } catch (err: any) {
    logger.warn('Failed to set up electron-reload:', err.message);
  }
}

/**
 * Fix file permissions for a sensitive file
 * @param filePath - Path to the file
 * @returns {boolean} True if permissions are correct or were fixed, false on failure
 */
function fixFilePermissions(filePath: string): boolean {
  try {
    // Check permissions
    fs.accessSync(filePath, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    logger.warn(
      `File ${filePath} has incorrect permissions, attempting to fix`
    );
    try {
      fs.chmodSync(filePath, 0o600); // Secure permissions - user read/write only
      logger.info(`Successfully fixed permissions for ${filePath}`);
      return true;
    } catch (chmodError: any) {
      logger.error(
        `Failed to fix permissions for ${filePath}: ${chmodError.message}`
      );
      return false;
    }
  }
}

/**
 * Ensure all required directories exist and have proper permissions
 * @returns {boolean} True if all directories are ready, false otherwise
 */
export function ensureDirectories(): boolean {
  try {
    const dirsToCheck = [
      paths.userDataPath,
      dirname(paths.dbPath),
      paths.modelsCachePath,
      paths.exportsPath,
      paths.backupsPath,
      paths.logsPath,
      paths.notesPath,
    ];

    // Create directories if they don't exist
    for (const dir of dirsToCheck) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        logger.info(`Created directory: ${dir}`);
      }
    }

    // Check sensitive file permissions
    const sensitiveFiles = [
      { path: paths.dbPath, exists: fs.existsSync(paths.dbPath) },
      {
        path: paths.encryptionKeyPath,
        exists: fs.existsSync(paths.encryptionKeyPath),
      },
    ];

    for (const file of sensitiveFiles) {
      if (file.exists && !fixFilePermissions(file.path)) {
        return false;
      }
    }

    logger.info('All directories and permissions verified successfully');
    return true;
  } catch (error: any) {
    logger.error(`Failed to ensure directories: ${error.message}`);
    return false;
  }
}

/**
 * Send a progress update to the renderer process
 * @param {string} channel - The channel to send the update on
 * @param {number} percent - The progress percentage (0-100)
 * @param {string} message - The progress message
 */
export function sendProgressUpdate(
  channel: string,
  percent: number,
  message: string
): void {
  const mainWindow = BrowserWindow.getAllWindows().find(
    (w) => !w.isDestroyed()
  );

  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send(channel, percent, message);
    logger.debug(`Progress update sent: [${channel}] ${percent}% - ${message}`);
  }
}

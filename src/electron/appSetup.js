/**
 * App setup and initialization module
 * Handles directory creation, permission management, and environment setup
 */
import { app, BrowserWindow } from 'electron';
import { join, dirname } from 'path';
import fs from 'fs';
import { logger } from '../utils/logger.js';
import { fileURLToPath } from 'url';

// Get current directory for ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Paths configuration for the application
 */
export const paths = {
  userDataPath: app.getPath('userData'),
  get dbPath() { return join(this.userDataPath, 'database.db'); },
  get encryptionKeyPath() { return join(this.userDataPath, 'encryption.key'); },
  get modelsCachePath() { return join(this.userDataPath, 'models'); },
  get exportsPath() { return join(this.userDataPath, 'exports'); },
  get backupsPath() { return join(this.userDataPath, 'backups'); },
  get logsPath() { return join(this.userDataPath, 'logs'); }
};

/**
 * Setup development environment if needed
 */
export async function setupDevelopmentEnvironment() {
  const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
  if (!isDev) return;

  logger.info('Setting up development environment...');
  try {
    const electronReload = await import('electron-reload');
    electronReload.default(__dirname, {
      electron: join(__dirname, '..', '..', 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit'
    });
    logger.info('Development hot reload enabled');
  } catch (err) {
    logger.warn('Failed to set up electron-reload:', err.message);
  }
}

/**
 * Ensure all required directories exist and have proper permissions
 * @returns {boolean} True if all directories are ready, false otherwise
 */
export function ensureDirectories() {
  try {
    const dirsToCheck = [
      paths.userDataPath,
      dirname(paths.dbPath),
      paths.modelsCachePath,
      paths.exportsPath,
      paths.backupsPath,
      paths.logsPath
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
      { path: paths.encryptionKeyPath, exists: fs.existsSync(paths.encryptionKeyPath) }
    ];

    for (const file of sensitiveFiles) {
      if (file.exists) {
        try {
          // Check permissions
          fs.accessSync(file.path, fs.constants.R_OK | fs.constants.W_OK);
        } catch (error) {
          logger.warn(`File ${file.path} has incorrect permissions, attempting to fix`);
          try {
            fs.chmodSync(file.path, 0o600); // Secure permissions - user read/write only
            logger.info(`Successfully fixed permissions for ${file.path}`);
          } catch (chmodError) {
            logger.error(`Failed to fix permissions for ${file.path}: ${chmodError.message}`);
            return false;
          }
        }
      }
    }

    logger.info('All directories and permissions verified successfully');
    return true;
  } catch (error) {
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
export function sendProgressUpdate(channel, percent, message) {
  const mainWindow = BrowserWindow.getAllWindows().find(w => !w.isDestroyed());
  
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send(channel, percent, message);
    logger.debug(`Progress update sent: [${channel}] ${percent}% - ${message}`);
  }
} 
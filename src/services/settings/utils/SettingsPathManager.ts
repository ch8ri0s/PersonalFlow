/**
 * Manages file paths for settings storage
 */
export class SettingsPathManager {
  /**
   * Get user data path (Application Support directory)
   */
  static getUserDataPath(): string {
    try {
      const electron = require('electron');
      return electron.app.getPath('userData');
    } catch {
      // Fallback for testing environment
      return SettingsPathManager.getTestFallbackPath();
    }
  }

  /**
   * Get fallback path for testing environment
   */
  private static getTestFallbackPath(): string {
    const path = require('path');
    const os = require('os');
    const appName = 'personalflow';
    
    if (process.platform === 'darwin') {
      return path.join(os.homedir(), 'Library', 'Application Support', appName);
    } else if (process.platform === 'win32') {
      return path.join(process.env.APPDATA || os.homedir(), appName);
    } else {
      return path.join(os.homedir(), '.config', appName);
    }
  }

  /**
   * Get settings file path
   */
  static getSettingsFilePath(): string {
    const path = require('path');
    return path.join(SettingsPathManager.getUserDataPath(), 'settings.json');
  }

  /**
   * Get backup settings file path
   */
  static getBackupSettingsFilePath(): string {
    const path = require('path');
    return path.join(SettingsPathManager.getUserDataPath(), 'settings.backup.json');
  }

  /**
   * Get temporary settings file path
   */
  static getTempSettingsFilePath(): string {
    const path = require('path');
    return path.join(SettingsPathManager.getUserDataPath(), 'settings.tmp.json');
  }

  /**
   * Validate that path is safe for settings storage
   */
  static validatePath(filePath: string): boolean {
    try {
      const path = require('path');
      const userDataPath = SettingsPathManager.getUserDataPath();
      const resolvedPath = path.resolve(filePath);
      const resolvedUserData = path.resolve(userDataPath);
      
      // Ensure the path is within user data directory
      return resolvedPath.startsWith(resolvedUserData);
    } catch (error) {
      return false;
    }
  }

  /**
   * Ensure directory exists for settings storage
   */
  static ensureDirectoryExists(): boolean {
    try {
      const fs = require('fs');
      const userDataPath = SettingsPathManager.getUserDataPath();
      
      if (!fs.existsSync(userDataPath)) {
        fs.mkdirSync(userDataPath, { recursive: true });
      }
      
      return true;
    } catch (error) {
      return false;
    }
  }
}
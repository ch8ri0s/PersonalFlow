import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';

export interface SettingsEntry {
  key: string;
  value: string;
  encrypted: number;
}

export interface SettingsStorageInterface {
  initialize(): Promise<boolean>;
  get(key: string): Promise<SettingsEntry | null>;
  getAll(): Promise<SettingsEntry[]>;
  set(key: string, value: string, encrypted?: boolean): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  isConnected(): boolean;
}

/**
 * Handles all database operations for settings
 * Encapsulates storage implementation details
 */
export class SettingsStorage implements SettingsStorageInterface {
  private db: DatabaseService;

  constructor(db: DatabaseService) {
    this.db = db;
  }

  async initialize(): Promise<boolean> {
    try {
      await this.ensureSettingsTable();
      await this.cleanupCorruptedSettings();
      return true;
    } catch (error) {
      logger.error('Failed to initialize settings storage', { error });
      return false;
    }
  }

  private async ensureSettingsTable(): Promise<void> {
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        encrypted INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `;

    await this.db.dbRun(createTableQuery);
    logger.debug('Settings table ensured');
  }

  private async cleanupCorruptedSettings(): Promise<void> {
    try {
      const allSettings = await this.getAll();
      const corruptedKeys = allSettings
        .map((entry) => entry.key)
        .filter((key) => ['success', 'error', 'message'].includes(key));

      for (const key of corruptedKeys) {
        await this.delete(key);
        logger.debug(`Cleaned up corrupted setting: ${key}`);
      }
    } catch (error) {
      logger.warn('Failed to cleanup corrupted settings', { error });
    }
  }

  async get(key: string): Promise<SettingsEntry | null> {
    if (!this.isConnected()) {
      throw new Error('Database not connected');
    }

    try {
      const result = await this.db.dbGet(
        'SELECT key, value, encrypted FROM settings WHERE key = ?',
        [key]
      );

      return result || null;
    } catch (error) {
      logger.error(`Failed to get setting: ${key}`, { error });
      return null;
    }
  }

  async getAll(): Promise<SettingsEntry[]> {
    if (!this.isConnected()) {
      throw new Error('Database not connected');
    }

    try {
      const results = await this.db.dbAll(
        'SELECT key, value, encrypted FROM settings ORDER BY key'
      );

      return results || [];
    } catch (error) {
      logger.error('Failed to get all settings', { error });
      return [];
    }
  }

  async set(key: string, value: string, encrypted = false): Promise<boolean> {
    if (!this.isConnected()) {
      throw new Error('Database not connected');
    }

    try {
      await this.db.dbRun(
        'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        [key, value, encrypted ? 1 : 0]
      );

      logger.debug(`Setting saved: ${key}`, { encrypted });
      return true;
    } catch (error) {
      logger.error(`Failed to set setting: ${key}`, { error });
      return false;
    }
  }

  async delete(key: string): Promise<boolean> {
    if (!this.isConnected()) {
      throw new Error('Database not connected');
    }

    try {
      await this.db.dbRun('DELETE FROM settings WHERE key = ?', [key]);
      logger.debug(`Setting deleted: ${key}`);
      return true;
    } catch (error) {
      logger.error(`Failed to delete setting: ${key}`, { error });
      return false;
    }
  }

  isConnected(): boolean {
    return this.db?.isConnected() ?? false;
  }
}

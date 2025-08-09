import { logger, logError } from '../../../utils/logger';
import { DatabaseService } from '../../../types/services';
import { SettingsData, SettingsEntry } from '../core/SettingsTypes';
import { SettingsStorage, StorageConfig, StorageEvents } from './SettingsStorageInterface';

/**
 * Database-based settings storage implementation
 */
export class DatabaseSettingsStorage implements SettingsStorage {
  private db: DatabaseService | null;
  private tableName: string;
  private initialized: boolean = false;
  private events: StorageEvents;

  constructor(db: DatabaseService | null, config?: StorageConfig) {
    this.db = db;
    this.tableName = config?.tableName || 'settings';
    this.events = config?.events || {};
  }

  async initialize(): Promise<boolean> {
    if (this.initialized) return true;

    try {
      if (!this.db || !this.db.isConnected()) {
        logger.warn('Database not connected for settings storage');
        return false;
      }

      // Create settings table if it doesn't exist
      await this.ensureSettingsTable();
      
      // Clean up any corrupted entries
      await this.cleanupCorruptedEntries();
      
      this.initialized = true;
      logger.info('Database settings storage initialized');
      return true;
    } catch (error) {
      logError('Error initializing database settings storage:', error);
      this.events.onError?.(error as Error);
      return false;
    }
  }

  private async ensureSettingsTable(): Promise<void> {
    if (!this.db || !this.db.isConnected()) {
      throw new Error('Database not available');
    }

    await this.db.dbRun(`CREATE TABLE IF NOT EXISTS ${this.tableName} (key TEXT PRIMARY KEY, value TEXT, encrypted INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
  }

  private async cleanupCorruptedEntries(): Promise<void> {
    if (!this.db || !this.db.isConnected()) return;

    try {
      // Remove entries that look like error objects
      const corruptedKeys = ['success', 'message', 'error', 'undefined', 'function'];
      
      for (const key of corruptedKeys) {
        await this.db.dbRun(`DELETE FROM ${this.tableName} WHERE key = ?`, [key]);
      }
      
      // Remove entries with excessively long keys
      await this.db.dbRun(`DELETE FROM ${this.tableName} WHERE length(key) > 100`);
      
    } catch (error) {
      logError('Error cleaning up corrupted settings:', error);
    }
  }

  async load(): Promise<SettingsData | null> {
    this.events.onBeforeLoad?.();
    
    try {
      if (!this.db || !this.db.isConnected()) {
        logger.warn('Database not available for loading settings');
        return null;
      }

      const entries = (await this.db.dbAll(
        `SELECT key, value, encrypted FROM ${this.tableName}`
      )) as SettingsEntry[];

      if (!entries || entries.length === 0) {
        logger.info('No settings found in database');
        this.events.onAfterLoad?.(null);
        return null;
      }

      const settings: Record<string, any> = {};

      for (const entry of entries) {
        try {
          let value = entry.value;
          
          // Decrypt if needed
          if (entry.encrypted && value) {
            value = await this.decryptValue(value);
          }

          // Parse JSON values
          settings[entry.key] = this.parseValue(value);
        } catch (error) {
          logError(`Error processing setting ${entry.key}:`, error);
        }
      }

      const result = settings as SettingsData;
      this.events.onAfterLoad?.(result);
      return result;
      
    } catch (error: any) {
      // Handle "no such table" error
      if (error.message?.includes('no such table')) {
        logger.warn('Settings table does not exist yet');
        await this.ensureSettingsTable();
        return null;
      }
      
      logError('Error loading settings from database:', error);
      this.events.onError?.(error);
      return null;
    }
  }

  async save(settings: SettingsData): Promise<boolean> {
    this.events.onBeforeSave?.(settings);
    
    try {
      if (!this.db || !this.db.isConnected()) {
        throw new Error('Database not available');
      }

      await this.ensureSettingsTable();

      // Save each setting
      for (const [key, value] of Object.entries(settings)) {
        if (value === undefined || value === null) continue;
        
        await this.set(key, value);
      }

      this.events.onAfterSave?.(true);
      return true;
      
    } catch (error) {
      logError('Error saving settings to database:', error);
      this.events.onError?.(error as Error);
      this.events.onAfterSave?.(false);
      return false;
    }
  }

  async get(key: string): Promise<any> {
    try {
      if (!this.db || !this.db.isConnected()) return null;

      const entry = (await this.db.dbGet(
        `SELECT * FROM ${this.tableName} WHERE key = ?`,
        [key]
      )) as SettingsEntry | undefined;

      if (!entry) return null;

      let value = entry.value;
      if (entry.encrypted && value) {
        value = await this.decryptValue(value);
      }

      return this.parseValue(value);
      
    } catch (error) {
      logError(`Error getting setting ${key}:`, error);
      return null;
    }
  }

  async set(key: string, value: any, encrypted: boolean = false): Promise<boolean> {
    try {
      if (!this.db || !this.db.isConnected()) {
        throw new Error('Database not available');
      }

      const stringValue = typeof value === 'object' 
        ? JSON.stringify(value) 
        : String(value);

      let dbValue = stringValue;
      if (encrypted) {
        dbValue = await this.encryptValue(stringValue);
      }

      await this.db.dbRun(
        `INSERT OR REPLACE INTO ${this.tableName} (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
        [key, dbValue, encrypted ? 1 : 0]
      );

      return true;
      
    } catch (error) {
      logError(`Error setting ${key}:`, error);
      return false;
    }
  }

  async delete(key: string): Promise<boolean> {
    try {
      if (!this.db || !this.db.isConnected()) return false;

      await this.db.dbRun(
        `DELETE FROM ${this.tableName} WHERE key = ?`,
        [key]
      );

      return true;
      
    } catch (error) {
      logError(`Error deleting setting ${key}:`, error);
      return false;
    }
  }

  async clear(): Promise<boolean> {
    try {
      if (!this.db || !this.db.isConnected()) return false;

      await this.db.dbRun(`DELETE FROM ${this.tableName}`);
      return true;
      
    } catch (error) {
      logError('Error clearing settings:', error);
      return false;
    }
  }

  // Internal validation helper used by tests
  private isValidSettingKey(key: string): boolean {
    if (!key || typeof key !== 'string') return false;
    const invalid = ['success', 'message', 'error', 'undefined', 'function'];
    if (invalid.includes(key)) return false;
    if (key.length > 100) return false;
    return /^[a-zA-Z0-9_:-]+$/.test(key);
  }

  isAvailable(): boolean {
    return this.db !== null && this.db.isConnected();
  }

  getType(): 'database' {
    return 'database';
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('Database settings storage shut down');
  }

  private parseValue(value: string): any {
    if (!value) return value;
    
    // Try to parse as JSON
    if (value.startsWith('{') || value.startsWith('[')) {
      try {
        return JSON.parse(value);
      } catch {
        // Not valid JSON, continue
      }
    }
    
    // Convert boolean strings
    if (value === 'true') return true;
    if (value === 'false') return false;
    
    // Convert numeric strings
    if (!isNaN(Number(value)) && value.trim() !== '') {
      return Number(value);
    }
    
    return value;
  }

  private async encryptValue(value: string): Promise<string> {
    // Check if database has encrypt method
    if (this.db && typeof (this.db as any).encrypt === 'function') {
      return (this.db as any).encrypt(value);
    }
    
    logger.warn('Encryption not available, storing value as plain text');
    return value;
  }

  private async decryptValue(value: string): Promise<string> {
    // Check if database has decrypt method
    if (this.db && typeof (this.db as any).decrypt === 'function') {
      try {
        return (this.db as any).decrypt(value);
      } catch (error) {
        logError('Decryption failed, returning raw value:', error);
        return value;
      }
    }
    
    logger.warn('Decryption not available, returning raw value');
    return value;
  }
}
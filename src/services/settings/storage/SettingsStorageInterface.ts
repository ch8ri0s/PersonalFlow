import { SettingsData, SettingsEntry, ServiceResult } from '../core/SettingsTypes';

/**
 * Abstract interface for settings storage implementations
 */
export interface SettingsStorage {
  /**
   * Initialize the storage backend
   */
  initialize(): Promise<boolean>;
  
  /**
   * Load all settings from storage
   */
  load(): Promise<SettingsData | null>;
  
  /**
   * Save all settings to storage
   */
  save(settings: SettingsData): Promise<boolean>;
  
  /**
   * Get a single setting value
   */
  get(key: string): Promise<any>;
  
  /**
   * Set a single setting value
   */
  set(key: string, value: any, encrypted?: boolean): Promise<boolean>;
  
  /**
   * Delete a setting
   */
  delete(key: string): Promise<boolean>;
  
  /**
   * Clear all settings
   */
  clear(): Promise<boolean>;
  
  /**
   * Check if storage is available
   */
  isAvailable(): boolean;
  
  /**
   * Get storage type identifier (always 'database' for this app)
   */
  getType(): 'database';
  
  /**
   * Shutdown the storage backend
   */
  shutdown(): Promise<void>;
}

/**
 * Storage events for monitoring
 */
export interface StorageEvents {
  onBeforeLoad?: () => void;
  onAfterLoad?: (settings: SettingsData | null) => void;
  onBeforeSave?: (settings: SettingsData) => void;
  onAfterSave?: (success: boolean) => void;
  onError?: (error: Error) => void;
}

/**
 * Storage configuration options
 */
export interface StorageConfig {
  tableName?: string;
  filePath?: string;
  autoSave?: boolean;
  cacheTTL?: number;
  events?: StorageEvents;
}
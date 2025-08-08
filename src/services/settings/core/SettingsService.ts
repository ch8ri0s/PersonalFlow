import { logger, logError } from '../../../utils/logger';
import { 
  SettingsService as ISettingsService,
  ServiceResult,
  DatabaseService
} from '../../../types/services';
import { 
  SettingsData, 
  ValidationResult,
  SettingKey,
  SENSITIVE_KEYS
} from './SettingsTypes';
import { getDefaultSettings } from './SettingsDefaults';
import { DatabaseSettingsStorage } from '../storage/DatabaseSettingsStorage';
import { SettingsEncryption } from '../security/SettingsEncryption';
import { SettingsValidator } from '../validation/SettingsValidator';
import { SettingsSanitizer } from '../validation/SettingsSanitizer';
import { AnalyticsSettingsManager } from '../utils/AnalyticsSettingsManager';
import { IPCDataSerializer } from '../utils/IPCDataSerializer';
import { SettingsPathManager } from '../utils/SettingsPathManager';
import { BackwardCompatibilityAdapter } from '../compatibility/BackwardCompatibilityAdapter';
import { SettingsCRUDOperations } from '../operations/SettingsCRUDOperations';
import { SettingsError, SettingsErrorCode, SettingsErrorFactory } from '../errors/SettingsErrors';
import { Result, ResultFactory } from '../utils/Result';
import { ErrorRecoveryService } from '../recovery/ErrorRecoveryService';

/**
 * Main SettingsService facade - orchestrates all settings operations
 * Settings are stored exclusively in the database (Application Support path)
 * Maintains backward compatibility with existing code
 */
export class SettingsService implements ISettingsService {
  // Public properties for backward compatibility
  public db: DatabaseService | null;
  public settings: SettingsData | null;
  public userDataPath: string;
  public initialized: boolean;
  public initializing: boolean;
  public defaultSettings: SettingsData;

  // Internal components
  private storage: DatabaseSettingsStorage;
  private encryption: SettingsEncryption;
  private validator: SettingsValidator;
  private sanitizer: SettingsSanitizer;
  private compatibilityAdapter: BackwardCompatibilityAdapter;
  private crudOperations: SettingsCRUDOperations;
  private errorRecovery: ErrorRecoveryService;

  constructor(db: DatabaseService | null) {
    if (!db) {
      throw SettingsErrorFactory.databaseNotAvailable({
        operation: 'constructor',
        metadata: { reason: 'DatabaseService is required for SettingsService' }
      });
    }

    // Initialize public properties for backward compatibility
    this.db = db;
    this.settings = null;
    this.userDataPath = SettingsPathManager.getUserDataPath();
    this.initialized = false;
    this.initializing = false;
    this.defaultSettings = getDefaultSettings();

    // Initialize internal components - database only
    this.storage = new DatabaseSettingsStorage(db);
    this.encryption = new SettingsEncryption();
    this.validator = new SettingsValidator();
    this.sanitizer = new SettingsSanitizer();
    this.compatibilityAdapter = new BackwardCompatibilityAdapter(this.storage, this.encryption);
    this.crudOperations = new SettingsCRUDOperations(this.storage, this.encryption, this.validator, this.sanitizer);
    this.errorRecovery = new ErrorRecoveryService(this.defaultSettings);

    // Set encryption functions if database supports them
    if (typeof (db as any).encrypt === 'function') {
      this.encryption.setCustomFunctions(
        (value) => (db as any).encrypt(value),
        (value) => (db as any).decrypt(value)
      );
    }
  }

  /**
   * Initialize the settings service
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;
    if (this.initializing) return false;

    this.initializing = true;

    try {
      logger.info('Initializing settings service with database storage');

      // Ensure database is connected
      if (!this.db || !this.db.isConnected()) {
        throw SettingsErrorFactory.databaseNotAvailable({
          operation: 'initialize',
          metadata: { reason: 'Database not connected during initialization' }
        });
      }

      // Initialize database storage with error recovery
      const storageResult = await this.errorRecovery.recoverFromDatabaseError(
        'storage_initialization',
        async () => {
          const initialized = await this.storage.initialize();
          if (!initialized) {
            return ResultFactory.failure(new SettingsError(
              SettingsErrorCode.DATABASE_INITIALIZATION_FAILED,
              'Failed to initialize database storage for settings',
              { operation: 'storage_initialization' }
            ));
          }
          return ResultFactory.success(initialized);
        }
      );

      if (storageResult.failure) {
        throw storageResult.error;
      }

      // Load settings from database with error recovery
      await this.loadSettings();
      
      // Create initial backup
      if (this.settings) {
        this.errorRecovery.createBackup(this.settings);
      }

      this.initialized = true;
      this.initializing = false;
      logger.info('Settings service initialized successfully with error recovery');
      return true;
      
    } catch (error) {
      const settingsError = error instanceof SettingsError ? error : new SettingsError(
        SettingsErrorCode.DATABASE_INITIALIZATION_FAILED,
        error instanceof Error ? error.message : 'Unknown initialization error',
        { operation: 'initialize' },
        { cause: error instanceof Error ? error : undefined }
      );
      
      logError('Error initializing settings service:', settingsError);
      
      // Attempt recovery using fallback settings
      const recoveryResult = this.errorRecovery.restoreFromBackup();
      if (recoveryResult.success) {
        this.settings = recoveryResult.data;
        logger.info('Successfully recovered using fallback settings');
      } else {
        this.settings = this.defaultSettings;
        logger.warn('Using default settings due to recovery failure');
      }

      this.initialized = true;
      this.initializing = false;
      
      // Return false to indicate initialization had issues but service is usable
      return false;
    }
  }

  /**
   * Load settings from database with error recovery
   */
  async loadSettings(): Promise<void> {
    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'load_settings',
      async () => {
        const settings = await this.crudOperations.loadSettings(this.defaultSettings);
        return ResultFactory.success(settings);
      }
    );

    if (recoveryResult.success) {
      this.settings = recoveryResult.data;
    } else {
      // Use fallback settings if recovery fails
      logger.warn('Failed to load settings, using fallback');
      this.settings = this.defaultSettings;
    }
  }


  /**
   * Get all settings with error recovery
   */
  async getAll(): Promise<Record<string, any>> {
    if (!this.settings) {
      await this.loadSettings();
    }

    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'get_all_settings',
      async () => {
        const cloneableSettings = IPCDataSerializer.makeCloneable({ ...this.settings! });
        return ResultFactory.success(cloneableSettings);
      }
    );

    if (recoveryResult.success) {
      return recoveryResult.data;
    }

    // Return cloneable default settings if recovery fails
    logger.warn('Failed to get all settings, returning defaults');
    return IPCDataSerializer.makeCloneable({ ...this.defaultSettings });
  }

  /**
   * Get settings - alias for getAll
   */
  async getSettings(): Promise<Record<string, any>> {
    return this.getAll();
  }

  /**
   * Get a specific setting with error recovery
   */
  async get(key: string, defaultValue: any = null): Promise<any> {
    if (!this.settings) {
      await this.loadSettings();
    }

    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'get_setting',
      async () => {
        const value = this.crudOperations.get(this.settings!, key, defaultValue);
        return ResultFactory.success(value);
      }
    );

    return recoveryResult.success ? recoveryResult.data : defaultValue;
  }

  /**
   * Set a specific setting with error recovery
   */
  async set(key: string, value: any, encrypt: boolean = false): Promise<boolean> {
    if (!this.settings) {
      this.settings = this.defaultSettings;
    }

    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'set_setting',
      async () => {
        const result = await this.crudOperations.set(this.settings!, key, value, encrypt);
        return ResultFactory.fromServiceResult(result);
      }
    );

    if (recoveryResult.success) {
      const data = recoveryResult.data as { updatedSettings: SettingsData };
      if (data.updatedSettings) {
        this.settings = data.updatedSettings;
        // Update backup
        this.errorRecovery.createBackup(this.settings);
      }
      return true;
    }

    return false;
  }

  /**
   * Save multiple settings with error recovery
   */
  async saveSettings(newSettings: Partial<SettingsData>): Promise<ServiceResult<boolean>> {
    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'save_settings',
      async () => {
        const result = await this.crudOperations.saveSettings(this.settings, newSettings, this.defaultSettings);
        return ResultFactory.fromServiceResult(result);
      }
    );

    if (recoveryResult.success) {
      const data = recoveryResult.data as { updatedSettings: SettingsData };
      this.settings = data.updatedSettings;
      
      // Update backup with new settings
      this.errorRecovery.createBackup(this.settings);
      
      return { success: true, data: true, message: 'Settings saved successfully' };
    }

    return { success: false, error: 'Failed to save settings' };
  }

  /**
   * Delete a setting with error recovery
   */
  async delete(key: string): Promise<boolean> {
    if (!this.settings) {
      await this.loadSettings();
    }

    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'delete_setting',
      async () => {
        const result = await this.crudOperations.delete(this.settings!, key);
        return ResultFactory.fromServiceResult(result);
      }
    );

    if (recoveryResult.success) {
      const data = recoveryResult.data as { updatedSettings: SettingsData };
      if (data.updatedSettings) {
        this.settings = data.updatedSettings;
        // Update backup
        this.errorRecovery.createBackup(this.settings);
      }
      return true;
    }

    return false;
  }

  /**
   * Reset settings to defaults with error recovery
   */
  async resetSettings(): Promise<ServiceResult<boolean>> {
    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'reset_settings',
      async () => {
        const result = await this.crudOperations.resetSettings(this.defaultSettings);
        return ResultFactory.fromServiceResult(result);
      }
    );

    if (recoveryResult.success) {
      const data = recoveryResult.data as { updatedSettings: SettingsData };
      if (data.updatedSettings) {
        this.settings = data.updatedSettings;
        // Update backup with reset settings
        this.errorRecovery.createBackup(this.settings);
      }
      return { success: true, data: true, message: 'Settings reset successfully' };
    }

    return { success: false, error: 'Failed to reset settings' };
  }

  /**
   * Shutdown the settings service with error recovery
   */
  async shutdown(): Promise<void> {
    try {
      // Create final backup before shutdown
      if (this.settings) {
        this.errorRecovery.createBackup(this.settings);
      }

      await this.storage.shutdown();
      this.settings = null;
      this.initialized = false;
      this.initializing = false;
      
      // Reset recovery state
      this.errorRecovery.resetRecoveryState();
      
      logger.info('SettingsService shut down successfully');
    } catch (error) {
      // Handle shutdown errors gracefully
      const recoveryResult = await this.errorRecovery.handleShutdownError(
        error instanceof Error ? error : new Error('Unknown shutdown error')
      );
      
      if (recoveryResult.failure) {
        logError('Error during SettingsService shutdown and recovery:', recoveryResult.error);
      }
    }
  }


  // ===== Backward compatibility methods =====

  // ===== Backward compatibility methods =====

  /**
   * Get default settings (backward compatibility)
   */
  public getDefaultSettings(): SettingsData {
    return this.compatibilityAdapter.getDefaultSettings();
  }

  /**
   * Check if setting should be encrypted (backward compatibility)
   */
  public shouldEncryptSetting(key: string): boolean {
    return this.compatibilityAdapter.shouldEncryptSetting(key);
  }

  /**
   * Ensure settings table exists (backward compatibility)
   */
  public async ensureSettingsTable(): Promise<boolean> {
    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'ensure_settings_table',
      async () => {
        const result = await this.compatibilityAdapter.ensureSettingsTable();
        return ResultFactory.success(result);
      }
    );

    return recoveryResult.success ? recoveryResult.data : false;
  }

  /**
   * Load settings from database (backward compatibility)
   */
  public async loadSettingsFromDb(): Promise<SettingsData | null> {
    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'load_settings_from_db',
      async () => {
        const settings = await this.compatibilityAdapter.loadSettingsFromDb();
        return ResultFactory.success(settings);
      }
    );

    return recoveryResult.success ? recoveryResult.data : null;
  }

  /**
   * Save settings to database (backward compatibility)
   */
  public async saveSettingsToDb(): Promise<boolean> {
    if (!this.settings) {
      logger.warn('No settings to save to database');
      return false;
    }

    const recoveryResult = await this.errorRecovery.recoverFromDatabaseError(
      'save_settings_to_db',
      async () => {
        const result = await this.compatibilityAdapter.saveSettingsToDb(this.settings!);
        return ResultFactory.success(result);
      }
    );

    if (recoveryResult.success) {
      // Update backup after successful save
      this.errorRecovery.createBackup(this.settings);
      return recoveryResult.data;
    }

    return false;
  }

  /**
   * Load settings from file (backward compatibility - no-op)
   */
  loadSettingsFromFile(): void {
    this.compatibilityAdapter.loadSettingsFromFile();
  }

  /**
   * Save settings to file (backward compatibility - no-op)
   */
  saveSettingsToFile(): boolean {
    return this.compatibilityAdapter.saveSettingsToFile();
  }
}

export default SettingsService;
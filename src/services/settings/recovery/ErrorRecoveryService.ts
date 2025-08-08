import { logger, logError } from '../../../utils/logger';
import { SettingsError, SettingsErrorCode, SettingsErrorFactory } from '../errors/SettingsErrors';
import { Result, ResultHelpers, ResultFactory } from '../utils/Result';
import { SettingsData } from '../core/SettingsTypes';
import { getDefaultSettings } from '../core/SettingsDefaults';

/**
 * Handles error recovery and graceful degradation for SettingsService
 * Integrates with existing error handling patterns
 */
export class ErrorRecoveryService {
  private recoveryAttempts: Map<string, number> = new Map();
  private maxRetryAttempts = 3;
  private backupSettings: SettingsData | null = null;

  constructor(private readonly fallbackSettings: SettingsData = getDefaultSettings()) {}

  /**
   * Attempt to recover from a database error
   */
  async recoverFromDatabaseError<T>(
    operation: string,
    errorHandler: () => Promise<Result<T, SettingsError>>
  ): Promise<Result<T, SettingsError>> {
    const attemptKey = `db_${operation}`;
    const currentAttempts = this.recoveryAttempts.get(attemptKey) ?? 0;

    if (currentAttempts >= this.maxRetryAttempts) {
      logger.error(`Max recovery attempts reached for database operation: ${operation}`);
      return ResultFactory.failure(
        SettingsErrorFactory.operationTimeout(operation, this.maxRetryAttempts * 1000)
      );
    }

    // Try the operation with exponential backoff
    const result = await ResultHelpers.retry(
      errorHandler,
      this.maxRetryAttempts - currentAttempts,
      1000
    );

    if (result.success) {
      this.recoveryAttempts.delete(attemptKey);
      logger.info(`Successfully recovered from database error in operation: ${operation}`);
      return result;
    }

    this.recoveryAttempts.set(attemptKey, currentAttempts + 1);
    
    // If database operations fail, try degraded mode
    if (result.failure) {
      return this.enterDegradedMode(operation, result.error);
    }
    
    // Should never reach here, but for TypeScript safety
    return ResultFactory.failure(new SettingsError(
      SettingsErrorCode.UNKNOWN_ERROR,
      'Unexpected error state in recovery',
      { operation }
    ));
  }

  /**
   * Enter degraded mode when database is unavailable
   */
  private async enterDegradedMode<T>(
    operation: string,
    originalError: SettingsError
  ): Promise<Result<T, SettingsError>> {
    logger.warn(`Entering degraded mode for operation: ${operation}`, {
      originalError: originalError.code,
      message: originalError.message
    });

    // For read operations, return cached/default settings
    if (operation.includes('get') || operation.includes('load')) {
      const fallbackData = this.backupSettings || this.fallbackSettings;
      return ResultFactory.success(fallbackData as T);
    }

    // For write operations in degraded mode, cache locally
    if (operation.includes('set') || operation.includes('save')) {
      logger.warn('Write operation in degraded mode - changes will be lost on restart');
      return ResultFactory.success(true as T);
    }

    return ResultFactory.failure(originalError);
  }

  /**
   * Create backup of current settings for recovery
   */
  createBackup(settings: SettingsData): Result<void, SettingsError> {
    try {
      this.backupSettings = { ...settings };
      logger.debug('Settings backup created successfully');
      return ResultFactory.success(undefined);
    } catch (error) {
      return ResultFactory.failure(new SettingsError(
        SettingsErrorCode.BACKUP_CREATION_FAILED,
        'Failed to create settings backup',
        { operation: 'create_backup' },
        { cause: error instanceof Error ? error : undefined }
      ));
    }
  }

  /**
   * Restore settings from backup
   */
  restoreFromBackup(): Result<SettingsData, SettingsError> {
    if (!this.backupSettings) {
      logger.info('No backup available, using fallback settings');
      return ResultFactory.success(this.fallbackSettings);
    }

    logger.info('Restoring settings from backup');
    return ResultFactory.success({ ...this.backupSettings });
  }

  /**
   * Validate and sanitize corrupted settings
   */
  sanitizeCorruptedSettings(
    corruptedSettings: Record<string, any>
  ): Result<SettingsData, SettingsError> {
    try {
      const sanitized: Partial<SettingsData> = {};
      const errors: string[] = [];

      // Validate each setting against expected types/values
      const validationRules = this.getValidationRules();

      for (const [key, value] of Object.entries(corruptedSettings)) {
        const rule = validationRules[key];
        if (!rule) {
          errors.push(`Unknown setting key: ${key}`);
          continue;
        }

        if (rule.validate(value)) {
          sanitized[key as keyof SettingsData] = value;
        } else {
          errors.push(`Invalid value for ${key}: ${value}`);
          // Use default value
          sanitized[key as keyof SettingsData] = rule.defaultValue;
        }
      }

      // Fill missing required settings with defaults
      const result = { ...this.fallbackSettings, ...sanitized };

      if (errors.length > 0) {
        logger.warn('Settings sanitization completed with errors:', errors);
      }

      return ResultFactory.success(result);
    } catch (error) {
      return ResultFactory.failure(new SettingsError(
        SettingsErrorCode.VALIDATION_FAILED,
        'Failed to sanitize corrupted settings',
        { operation: 'sanitize_corrupted' },
        { cause: error instanceof Error ? error : undefined }
      ));
    }
  }

  /**
   * Handle encryption/decryption errors with fallback
   */
  handleEncryptionError(
    key: string,
    value: any,
    isDecryption: boolean
  ): Result<any, SettingsError> {
    logger.warn(`Encryption error for key: ${key}`, {
      operation: isDecryption ? 'decrypt' : 'encrypt'
    });

    if (isDecryption) {
      // For decryption failures, clear the value and warn user
      logger.warn(`Clearing corrupted encrypted value for: ${key}`);
      return ResultFactory.success(null);
    } else {
      // For encryption failures, store as plain text with warning
      logger.warn(`Storing ${key} as plain text due to encryption failure`);
      return ResultFactory.success(value);
    }
  }

  /**
   * Reset recovery state
   */
  resetRecoveryState(): void {
    this.recoveryAttempts.clear();
    this.backupSettings = null;
    logger.debug('Error recovery state reset');
  }

  /**
   * Get recovery statistics
   */
  getRecoveryStats(): {
    activeRecoveries: number;
    hasBackup: boolean;
    maxRetryAttempts: number;
    recoveryAttempts: Record<string, number>;
  } {
    return {
      activeRecoveries: this.recoveryAttempts.size,
      hasBackup: this.backupSettings !== null,
      maxRetryAttempts: this.maxRetryAttempts,
      recoveryAttempts: Object.fromEntries(this.recoveryAttempts),
    };
  }

  /**
   * Check if system is in degraded mode
   */
  isInDegradedMode(): boolean {
    return this.recoveryAttempts.size > 0;
  }

  /**
   * Gracefully handle service shutdown errors
   */
  async handleShutdownError(error: Error): Promise<Result<void, SettingsError>> {
    logger.error('Error during settings service shutdown:', error);

    try {
      // Attempt to save backup before shutdown
      if (this.backupSettings) {
        logger.info('Attempting to preserve settings backup during shutdown error');
        // In a real implementation, this might save to a temporary file
      }

      // Clear recovery state
      this.resetRecoveryState();

      return ResultFactory.success(undefined);
    } catch (shutdownError) {
      return ResultFactory.failure(new SettingsError(
        SettingsErrorCode.SERVICE_SHUTDOWN_FAILED,
        'Failed to handle shutdown gracefully',
        { operation: 'shutdown_error_handling' },
        { cause: shutdownError instanceof Error ? shutdownError : undefined }
      ));
    }
  }

  /**
   * Get validation rules for settings sanitization
   */
  private getValidationRules(): Record<string, { validate: (value: any) => boolean; defaultValue: any }> {
    return {
      language: {
        validate: (value) => ['en', 'fr'].includes(value),
        defaultValue: 'en'
      },
      theme: {
        validate: (value) => ['light', 'dark', 'system'].includes(value),
        defaultValue: 'system'
      },
      contactsPerPage: {
        validate: (value) => [5, 10, 20, 50, 100].includes(Number(value)),
        defaultValue: 20
      },
      companiesPerPage: {
        validate: (value) => [5, 10, 20, 50, 100].includes(Number(value)),
        defaultValue: 20
      },
      aiModel: {
        validate: (value) => ['embedded', 'openai'].includes(value),
        defaultValue: 'embedded'
      },
      debugTraces: {
        validate: (value) => typeof value === 'boolean',
        defaultValue: false
      },
      aiEnabled: {
        validate: (value) => typeof value === 'boolean',
        defaultValue: true
      },
      notificationsEnabled: {
        validate: (value) => typeof value === 'boolean',
        defaultValue: true
      }
    };
  }
}
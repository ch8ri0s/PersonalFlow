/**
 * Modern error handling for Settings Service
 * Provides specific error types with contextual information
 */

export enum SettingsErrorCode {
  // Database errors
  DATABASE_NOT_AVAILABLE = 'DATABASE_NOT_AVAILABLE',
  DATABASE_CONNECTION_FAILED = 'DATABASE_CONNECTION_FAILED', 
  DATABASE_OPERATION_FAILED = 'DATABASE_OPERATION_FAILED',
  DATABASE_INITIALIZATION_FAILED = 'DATABASE_INITIALIZATION_FAILED',

  // Validation errors
  VALIDATION_FAILED = 'VALIDATION_FAILED',
  INVALID_SETTING_KEY = 'INVALID_SETTING_KEY',
  INVALID_SETTING_VALUE = 'INVALID_SETTING_VALUE',
  REQUIRED_SETTING_MISSING = 'REQUIRED_SETTING_MISSING',

  // Encryption errors
  ENCRYPTION_FAILED = 'ENCRYPTION_FAILED',
  DECRYPTION_FAILED = 'DECRYPTION_FAILED',
  ENCRYPTION_KEY_MISSING = 'ENCRYPTION_KEY_MISSING',

  // Storage errors
  STORAGE_READ_FAILED = 'STORAGE_READ_FAILED',
  STORAGE_WRITE_FAILED = 'STORAGE_WRITE_FAILED',
  STORAGE_DELETE_FAILED = 'STORAGE_DELETE_FAILED',

  // Service lifecycle errors
  SERVICE_NOT_INITIALIZED = 'SERVICE_NOT_INITIALIZED',
  SERVICE_ALREADY_INITIALIZING = 'SERVICE_ALREADY_INITIALIZING',
  SERVICE_SHUTDOWN_FAILED = 'SERVICE_SHUTDOWN_FAILED',

  // Configuration errors
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  MISSING_REQUIRED_DEPENDENCY = 'MISSING_REQUIRED_DEPENDENCY',

  // Migration errors
  MIGRATION_FAILED = 'MIGRATION_FAILED',
  BACKUP_CREATION_FAILED = 'BACKUP_CREATION_FAILED',

  // Generic errors
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
  OPERATION_TIMEOUT = 'OPERATION_TIMEOUT',
}

export interface SettingsErrorContext {
  operation?: string;
  settingKey?: string;
  settingValue?: any;
  timestamp?: Date;
  stack?: string;
  metadata?: Record<string, any>;
}

/**
 * Base settings error with enhanced context
 */
export class SettingsError extends Error {
  public readonly code: SettingsErrorCode;
  public readonly context: SettingsErrorContext;
  public readonly isRetryable: boolean;
  public readonly severity: 'low' | 'medium' | 'high' | 'critical';
  public readonly cause?: Error;

  constructor(
    code: SettingsErrorCode,
    message: string,
    context: SettingsErrorContext = {},
    options: {
      cause?: Error;
      isRetryable?: boolean;
      severity?: 'low' | 'medium' | 'high' | 'critical';
    } = {}
  ) {
    super(message);
    this.name = 'SettingsError';
    this.code = code;
    this.context = {
      ...context,
      timestamp: new Date(),
      stack: this.stack,
    };
    this.isRetryable = options.isRetryable ?? this.getDefaultRetryability(code);
    this.severity = options.severity ?? this.getDefaultSeverity(code);

    // Maintain proper prototype chain
    Object.setPrototypeOf(this, SettingsError.prototype);

    // Preserve original error if provided
    if (options.cause) {
      this.cause = options.cause;
    }
  }

  private getDefaultRetryability(code: SettingsErrorCode): boolean {
    const retryableErrors = [
      SettingsErrorCode.DATABASE_CONNECTION_FAILED,
      SettingsErrorCode.DATABASE_OPERATION_FAILED,
      SettingsErrorCode.STORAGE_READ_FAILED,
      SettingsErrorCode.STORAGE_WRITE_FAILED,
      SettingsErrorCode.OPERATION_TIMEOUT,
    ];
    return retryableErrors.includes(code);
  }

  private getDefaultSeverity(code: SettingsErrorCode): 'low' | 'medium' | 'high' | 'critical' {
    const severityMap: Record<SettingsErrorCode, 'low' | 'medium' | 'high' | 'critical'> = {
      [SettingsErrorCode.DATABASE_NOT_AVAILABLE]: 'critical',
      [SettingsErrorCode.DATABASE_CONNECTION_FAILED]: 'high',
      [SettingsErrorCode.DATABASE_OPERATION_FAILED]: 'medium',
      [SettingsErrorCode.DATABASE_INITIALIZATION_FAILED]: 'critical',
      [SettingsErrorCode.VALIDATION_FAILED]: 'medium',
      [SettingsErrorCode.INVALID_SETTING_KEY]: 'medium',
      [SettingsErrorCode.INVALID_SETTING_VALUE]: 'medium',
      [SettingsErrorCode.REQUIRED_SETTING_MISSING]: 'high',
      [SettingsErrorCode.ENCRYPTION_FAILED]: 'high',
      [SettingsErrorCode.DECRYPTION_FAILED]: 'high',
      [SettingsErrorCode.ENCRYPTION_KEY_MISSING]: 'high',
      [SettingsErrorCode.STORAGE_READ_FAILED]: 'medium',
      [SettingsErrorCode.STORAGE_WRITE_FAILED]: 'high',
      [SettingsErrorCode.STORAGE_DELETE_FAILED]: 'medium',
      [SettingsErrorCode.SERVICE_NOT_INITIALIZED]: 'high',
      [SettingsErrorCode.SERVICE_ALREADY_INITIALIZING]: 'low',
      [SettingsErrorCode.SERVICE_SHUTDOWN_FAILED]: 'medium',
      [SettingsErrorCode.INVALID_CONFIGURATION]: 'high',
      [SettingsErrorCode.MISSING_REQUIRED_DEPENDENCY]: 'critical',
      [SettingsErrorCode.MIGRATION_FAILED]: 'high',
      [SettingsErrorCode.BACKUP_CREATION_FAILED]: 'medium',
      [SettingsErrorCode.UNKNOWN_ERROR]: 'medium',
      [SettingsErrorCode.OPERATION_TIMEOUT]: 'medium',
    };
    return severityMap[code] ?? 'medium';
  }

  /**
   * Convert to a plain object for serialization
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      context: this.context,
      isRetryable: this.isRetryable,
      severity: this.severity,
      stack: this.stack,
    };
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage(): string {
    const userMessages: Record<SettingsErrorCode, string> = {
      [SettingsErrorCode.DATABASE_NOT_AVAILABLE]: 'Settings storage is not available. Please restart the application.',
      [SettingsErrorCode.DATABASE_CONNECTION_FAILED]: 'Unable to connect to settings storage. Please try again.',
      [SettingsErrorCode.DATABASE_OPERATION_FAILED]: 'Failed to save settings. Please try again.',
      [SettingsErrorCode.DATABASE_INITIALIZATION_FAILED]: 'Settings system failed to start. Please restart the application.',
      [SettingsErrorCode.VALIDATION_FAILED]: 'Invalid settings detected. Please check your configuration.',
      [SettingsErrorCode.INVALID_SETTING_KEY]: 'Invalid setting name provided.',
      [SettingsErrorCode.INVALID_SETTING_VALUE]: 'Invalid setting value provided.',
      [SettingsErrorCode.REQUIRED_SETTING_MISSING]: 'Required settings are missing.',
      [SettingsErrorCode.ENCRYPTION_FAILED]: 'Failed to secure sensitive settings.',
      [SettingsErrorCode.DECRYPTION_FAILED]: 'Failed to read secured settings.',
      [SettingsErrorCode.ENCRYPTION_KEY_MISSING]: 'Security key is missing for sensitive settings.',
      [SettingsErrorCode.STORAGE_READ_FAILED]: 'Failed to read settings.',
      [SettingsErrorCode.STORAGE_WRITE_FAILED]: 'Failed to save settings.',
      [SettingsErrorCode.STORAGE_DELETE_FAILED]: 'Failed to delete setting.',
      [SettingsErrorCode.SERVICE_NOT_INITIALIZED]: 'Settings service is not ready. Please wait and try again.',
      [SettingsErrorCode.SERVICE_ALREADY_INITIALIZING]: 'Settings service is starting up.',
      [SettingsErrorCode.SERVICE_SHUTDOWN_FAILED]: 'Failed to properly shutdown settings service.',
      [SettingsErrorCode.INVALID_CONFIGURATION]: 'Settings configuration is invalid.',
      [SettingsErrorCode.MISSING_REQUIRED_DEPENDENCY]: 'Required system component is missing.',
      [SettingsErrorCode.MIGRATION_FAILED]: 'Failed to upgrade settings format.',
      [SettingsErrorCode.BACKUP_CREATION_FAILED]: 'Failed to create settings backup.',
      [SettingsErrorCode.UNKNOWN_ERROR]: 'An unexpected error occurred.',
      [SettingsErrorCode.OPERATION_TIMEOUT]: 'Settings operation timed out. Please try again.',
    };
    
    return userMessages[this.code] ?? this.message;
  }
}

/**
 * Specific error types for better error handling
 */
export class DatabaseSettingsError extends SettingsError {
  constructor(
    code: SettingsErrorCode,
    message: string,
    context: SettingsErrorContext = {},
    options?: { cause?: Error; isRetryable?: boolean }
  ) {
    super(code, message, context, { ...options, severity: 'high' });
    this.name = 'DatabaseSettingsError';
  }
}

export class ValidationSettingsError extends SettingsError {
  constructor(
    code: SettingsErrorCode,
    message: string,
    context: SettingsErrorContext = {},
    options?: { cause?: Error }
  ) {
    super(code, message, context, { ...options, severity: 'medium', isRetryable: false });
    this.name = 'ValidationSettingsError';
  }
}

export class EncryptionSettingsError extends SettingsError {
  constructor(
    code: SettingsErrorCode,
    message: string,
    context: SettingsErrorContext = {},
    options?: { cause?: Error }
  ) {
    super(code, message, context, { ...options, severity: 'high', isRetryable: false });
    this.name = 'EncryptionSettingsError';
  }
}

/**
 * Error factory functions for common error scenarios
 */
export const SettingsErrorFactory = {
  databaseNotAvailable(context?: SettingsErrorContext): DatabaseSettingsError {
    return new DatabaseSettingsError(
      SettingsErrorCode.DATABASE_NOT_AVAILABLE,
      'Settings database is not available',
      context
    );
  },

  validationFailed(key: string, value: any, reason: string): ValidationSettingsError {
    return new ValidationSettingsError(
      SettingsErrorCode.VALIDATION_FAILED,
      `Validation failed for setting '${key}': ${reason}`,
      { settingKey: key, settingValue: value, operation: 'validation' }
    );
  },

  encryptionFailed(key: string, cause?: Error): EncryptionSettingsError {
    return new EncryptionSettingsError(
      SettingsErrorCode.ENCRYPTION_FAILED,
      `Failed to encrypt setting '${key}'`,
      { settingKey: key, operation: 'encrypt' },
      { cause }
    );
  },

  serviceNotInitialized(): SettingsError {
    return new SettingsError(
      SettingsErrorCode.SERVICE_NOT_INITIALIZED,
      'Settings service must be initialized before use',
      { operation: 'service_check' },
      { severity: 'high', isRetryable: false }
    );
  },

  operationTimeout(operation: string, timeout: number): SettingsError {
    return new SettingsError(
      SettingsErrorCode.OPERATION_TIMEOUT,
      `Operation '${operation}' timed out after ${timeout}ms`,
      { operation, metadata: { timeout } },
      { severity: 'medium', isRetryable: true }
    );
  },
};
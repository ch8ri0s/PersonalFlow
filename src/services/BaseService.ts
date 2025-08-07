import { logger } from '../utils/logger';
import { DatabaseService as DatabaseServiceType, ServiceResult } from '../types/services';
import { 
  createFailureResult, 
  createSuccessResult, 
  safeExecute,
  requireValue,
  isServiceResult
} from '../utils/modernErrorHandling';

/**
 * Abstract base class for all services
 * Provides common initialization patterns and error handling
 * Eliminates code duplication across service implementations
 */
export abstract class BaseService {
  protected initialized = false;
  protected serviceName: string;
  protected db?: DatabaseServiceType;

  constructor(serviceName: string, db?: DatabaseServiceType) {
    this.serviceName = serviceName;
    this.db = db;
  }

  /**
   * Initialize the service with common error handling and logging
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Common database initialization if database is required
      if (this.db && !this.db.isConnected()) {
        await this.db.initialize();
        
        // Verify database connection
        if (!this.db.isConnected()) {
          throw new Error('Database failed to connect after initialization');
        }

        // Test database connectivity with retries
        await this.verifyDatabaseConnection();
      }

      // Call service-specific initialization
      await this.initializeService();
      
      this.initialized = true;
      logger.info(`${this.serviceName} initialized successfully`);
    } catch (error) {
      const err = error as Error;
      this.initialized = false;
      logger.error(`Failed to initialize ${this.serviceName}:`, { 
        error: err.message,
        stack: err.stack 
      });
      throw error;
    }
  }

  /**
   * Service-specific initialization logic
   * Must be implemented by concrete service classes
   */
  protected abstract initializeService(): Promise<void>;

  /**
   * Ensure service is initialized before operations
   * Returns ServiceResult for modern error handling
   */
  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    return safeExecute(async () => {
      if (!this.initialized) {
        await this.initialize();
      }

      // Double check initialization
      const initCheck = requireValue(
        this.initialized, 
        `${this.serviceName} not properly initialized`,
        { service: this.serviceName, operation: 'ensureInitialized' }
      );
      if (isServiceResult(initCheck)) throw new Error(initCheck.error!);

      // Check database connection if required
      if (this.db && !this.db.isConnected()) {
        throw new Error(`${this.serviceName} database connection lost`);
      }
    }, {
      service: this.serviceName,
      operation: 'ensureInitialized'
    });
  }

  /**
   * Legacy version for backward compatibility - throws errors
   * @deprecated Use ensureInitialized() which returns ServiceResult
   */
  protected async ensureInitializedLegacy(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    if (!this.initialized) {
      throw new Error(`${this.serviceName} not properly initialized`);
    }

    if (this.db && !this.db.isConnected()) {
      throw new Error(`${this.serviceName} database connection lost`);
    }
  }

  /**
   * Synchronous version of ensureInitialized for cases where async is not possible
   */
  protected ensureInitializedSync(): void {
    if (!this.initialized) {
      throw new Error(`${this.serviceName} not initialized. Call initialize() first.`);
    }

    if (this.db && !this.db.isConnected()) {
      throw new Error(`${this.serviceName} database not connected`);
    }
  }

  /**
   * Verify database connection with retry logic
   */
  private async verifyDatabaseConnection(): Promise<void> {
    if (!this.db) return;

    let retries = 3;
    while (retries > 0) {
      try {
        await this.db.dbGet('SELECT 1');
        return;
      } catch (error) {
        retries--;
        if (retries === 0) {
          throw new Error(`Database connectivity test failed: ${(error as Error).message}`);
        }
        // Wait 100ms before retry
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
  }

  /**
   * Check if service is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Get service name
   */
  getServiceName(): string {
    return this.serviceName;
  }

  /**
   * Shutdown the service
   * Can be overridden by concrete classes for cleanup logic
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info(`${this.serviceName} shutdown completed`);
  }

  /**
   * Reset service state (useful for testing)
   */
  protected reset(): void {
    this.initialized = false;
  }

  /**
   * Modern error handling wrapper for service operations
   * Returns ServiceResult instead of throwing
   */
  protected async withErrorHandling<T>(
    operation: () => Promise<T>,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return safeExecute(async () => {
      const initResult = await this.ensureInitialized();
      if (!initResult.success) {
        throw new Error(initResult.error!);
      }
      
      return await operation();
    }, {
      service: this.serviceName,
      operation: operationName
    });
  }

  /**
   * Legacy error handling wrapper - throws errors for backward compatibility
   * @deprecated Use withErrorHandling() which returns ServiceResult
   */
  protected async withErrorHandlingLegacy<T>(
    operation: () => Promise<T>,
    operationName: string
  ): Promise<T> {
    try {
      await this.ensureInitializedLegacy();
      return await operation();
    } catch (error) {
      const err = error as Error;
      logger.error(`${this.serviceName} ${operationName} failed:`, {
        error: err.message,
        stack: err.stack
      });
      throw error;
    }
  }
}

/**
 * Base class specifically for services that require database access
 */
export abstract class DatabaseService extends BaseService {
  protected db: DatabaseServiceType;

  constructor(serviceName: string, db: DatabaseServiceType) {
    super(serviceName, db);
    if (!db) {
      throw new Error(`${serviceName} requires a database service`);
    }
    this.db = db;
  }

  /**
   * Get the database instance
   */
  protected getDatabase(): DatabaseServiceType {
    this.ensureInitializedSync();
    return this.db;
  }
} 
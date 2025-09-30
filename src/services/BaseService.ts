import { logger } from '../utils/logger';
import {
  DatabaseService as DatabaseServiceType,
  ServiceResult,
} from '../types/services';
import {
  safeExecute,
  requireValue,
  isServiceResult,
  ErrorMigrationHelpers,
} from '../utils/modernErrorHandling';
import {
  PerformanceMonitor,
  monitoredExecute,
} from '../utils/performanceMonitor';
import type { RepositoryManager } from '../repositories/RepositoryManager';

/**
 * Abstract base class for all services
 * Provides common initialization patterns and error handling
 * Eliminates code duplication across service implementations
 */
export abstract class BaseService {
  protected initialized = false;
  protected serviceName: string;
  protected db?: DatabaseServiceType;
  protected repositoryManager?: RepositoryManager;
  private initializationPromise: Promise<void> | null = null; // RACE CONDITION FIX
  protected performanceMonitor = new PerformanceMonitor();

  constructor(serviceName: string, db?: DatabaseServiceType, repositoryManager?: RepositoryManager) {
    this.serviceName = serviceName;
    this.db = db;
    this.repositoryManager = repositoryManager;
  }

  /**
   * Initialize the service with common error handling and logging
   * RACE CONDITION FIX: Uses promise-based synchronization to prevent concurrent initialization
   */
  async initialize(): Promise<void> {
    // If already initialized, return immediately
    if (this.initialized) {
      return;
    }

    // If initialization is in progress, wait for it to complete
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    // Start initialization and store the promise
    this.initializationPromise = this.performInitialization();

    try {
      await this.initializationPromise;
    } finally {
      // Clear the promise regardless of success/failure
      this.initializationPromise = null;
    }
  }

  private async performInitialization(): Promise<void> {
    try {
      // Double-check in case another thread completed initialization
      if (this.initialized) {
        return;
      }

      // Common database initialization if database is required
      if (this.db && !this.db.isConnected()) {
        await this.db.initialize();

        // Verify database connection
        const connectionCheck = ErrorMigrationHelpers.validateCondition(
          this.db.isConnected(),
          'Database failed to connect after initialization',
          { service: this.serviceName, operation: 'initialize' }
        );
        if (connectionCheck && 'error' in connectionCheck) {
          throw new Error(connectionCheck.error!);
        }

        // Test database connectivity with retries
        await this.verifyDatabaseConnection();
      }

      // Initialize repository manager if provided
      if (this.repositoryManager && !this.repositoryManager.isInitialized()) {
        await this.repositoryManager.initialize();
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
        stack: err.stack,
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
    return safeExecute(
      async () => {
        if (!this.initialized) {
          await this.initialize();
        }

        // Double check initialization
        const initCheck = requireValue(
          this.initialized,
          `${this.serviceName} not properly initialized`,
          { service: this.serviceName, operation: 'ensureInitialized' }
        );
        if (isServiceResult(initCheck)) {
          const serviceCheck = ErrorMigrationHelpers.validateCondition(
            false,
            initCheck.error!,
            { service: this.serviceName, operation: 'ensureInitialized' }
          );
          if (serviceCheck && 'error' in serviceCheck) {
            throw new Error(serviceCheck.error!);
          }
        }

        // Check database connection if required
        if (this.db && !this.db.isConnected()) {
          const dbConnectionCheck = ErrorMigrationHelpers.validateCondition(
            false,
            `${this.serviceName} database connection lost`,
            { service: this.serviceName, operation: 'ensureInitialized' }
          );
          if (dbConnectionCheck && 'error' in dbConnectionCheck) {
            throw new Error(dbConnectionCheck.error!);
          }
        }
      },
      {
        service: this.serviceName,
        operation: 'ensureInitialized',
      }
    );
  }

  /**
   * Synchronous version of ensureInitialized for cases where async is not possible
   */
  protected ensureInitializedSync(): void {
    const syncInitCheck = ErrorMigrationHelpers.validateCondition(
      this.initialized,
      `${this.serviceName} not initialized. Call initialize() first.`,
      { service: this.serviceName, operation: 'ensureInitializedSync' }
    );
    if (syncInitCheck && 'error' in syncInitCheck) {
      throw new Error(syncInitCheck.error!);
    }

    if (this.db && !this.db.isConnected()) {
      const syncDbCheck = ErrorMigrationHelpers.validateCondition(
        false,
        `${this.serviceName} database not connected`,
        { service: this.serviceName, operation: 'ensureInitializedSync' }
      );
      if (syncDbCheck && 'error' in syncDbCheck) {
        throw new Error(syncDbCheck.error!);
      }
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
          const connectivityCheck = ErrorMigrationHelpers.validateCondition(
            false,
            `Database connectivity test failed: ${(error as Error).message}`,
            { service: this.serviceName, operation: 'verifyDatabaseConnection' }
          );
          if (connectivityCheck && 'error' in connectivityCheck) {
            throw new Error(connectivityCheck.error!);
          }
        }
        // Wait 100ms before retry
        await new Promise((resolve) => setTimeout(resolve, 100));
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
    return safeExecute(
      async () => {
        const initResult = await this.ensureInitialized();
        if (!initResult.success) {
          const resultCheck = ErrorMigrationHelpers.validateCondition(
            initResult.success,
            initResult.error!,
            { service: this.serviceName, operation: 'withErrorHandling' }
          );
          if (resultCheck && 'error' in resultCheck) {
            throw new Error(resultCheck.error!);
          }
        }

        return await operation();
      },
      {
        service: this.serviceName,
        operation: operationName,
      }
    );
  }
}

/**
 * Base class specifically for services that require database access
 */
export abstract class DatabaseService extends BaseService {
  protected db: DatabaseServiceType;

  constructor(serviceName: string, db: DatabaseServiceType, repositoryManager?: RepositoryManager) {
    super(serviceName, db, repositoryManager);
    const dbServiceCheck = ErrorMigrationHelpers.requireService(
      db,
      'DatabaseService',
      { service: serviceName, operation: 'constructor' }
    );
    if (typeof dbServiceCheck === 'object' && 'error' in dbServiceCheck) {
      throw new Error(dbServiceCheck.error!);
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

  /**
   * Execute a query with performance monitoring
   */
  protected executeQuery<T>(sql: string, params: any[] = []): T[] {
    return monitoredExecute(
      sql,
      () => {
        if (!(this.db as any)?.db?.prepare) {
          throw new Error('Database not available');
        }
        const stmt = (this.db as any).db.prepare(sql);
        return stmt.all(...params);
      },
      params
    );
  }

  /**
   * Execute a single query with performance monitoring
   */
  protected executeQuerySingle<T>(sql: string, params: any[] = []): T | null {
    return monitoredExecute(
      sql,
      () => {
        if (!(this.db as any)?.db?.prepare) {
          throw new Error('Database not available');
        }
        const stmt = (this.db as any).db.prepare(sql);
        return stmt.get(...params) || null;
      },
      params
    );
  }

  /**
   * Execute a statement (INSERT/UPDATE/DELETE) with performance monitoring
   */
  protected executeStatement(
    sql: string,
    params: any[] = []
  ): { changes: number; lastInsertRowid: number } {
    return monitoredExecute(
      sql,
      () => {
        if (!(this.db as any)?.db?.prepare) {
          throw new Error('Database not available');
        }
        const stmt = (this.db as any).db.prepare(sql);
        return stmt.run(...params);
      },
      params
    );
  }

  /**
   * Get performance metrics for this service
   */
  getPerformanceMetrics() {
    return this.performanceMonitor.exportMetrics();
  }

  /**
   * Reset performance metrics for this service
   */
  resetPerformanceMetrics() {
    this.performanceMonitor.reset();
  }
}

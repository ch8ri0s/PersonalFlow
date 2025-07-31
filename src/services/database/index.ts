/**
 * Database Services Index - Main DatabaseService Coordinator
 * 
 * This file provides the main DatabaseService that coordinates between all the modular
 * database services, following the pattern used by Contact, Gmail, and KnowledgeGraph services.
 */

// @ts-nocheck
import { logger } from '../../utils/logger';
import { DatabaseService as DatabaseServiceInterface } from '../../types/services';

// Core Services
import { DatabaseConnectionService } from './core/DatabaseConnectionService';
import { DatabaseQueryService } from './core/DatabaseQueryService';
import { DatabaseTransactionService } from './core/DatabaseTransactionService';

// Security Services
import { DatabaseEncryptionService } from './security/DatabaseEncryptionService';

// Types
import { 
  DatabaseConnectionState, 
  DatabaseTestOverrides,
  DatabaseStats,
  EncryptionKeyStatus
} from './types';

export class DatabaseService implements DatabaseServiceInterface {
  private static _instance: DatabaseService | null = null;
  private static _initializing: boolean = false;
  private initialized = false;
  
  // Sub-services
  private connectionService: DatabaseConnectionService;
  private queryService: DatabaseQueryService;
  private transactionService: DatabaseTransactionService;
  private encryptionService: DatabaseEncryptionService;

  private constructor(testOverrides?: DatabaseTestOverrides) {
    // Initialize sub-services with dependency injection
    this.connectionService = new DatabaseConnectionService(testOverrides);
    this.queryService = new DatabaseQueryService(this.connectionService);
    this.transactionService = new DatabaseTransactionService(this.connectionService);
    this.encryptionService = new DatabaseEncryptionService(testOverrides?.keyPath);
  }

  /**
   * Singleton accessor
   */
  static async getInstance(): Promise<DatabaseService> {
    if (!DatabaseService._instance) {
      if (DatabaseService._initializing) {
        throw new Error('Database service is currently initializing');
      }
      DatabaseService._initializing = true;
      try {
        DatabaseService._instance = new DatabaseService();
        await DatabaseService._instance.initialize();
      } finally {
        DatabaseService._initializing = false;
      }
    }
    return DatabaseService._instance;
  }

  /**
   * Reset singleton (used for testing)
   */
  static resetSingletonForTest(): void {
    DatabaseService._instance = null;
  }

  /**
   * Create test instance (used for testing)
   */
  static createTestInstance(testOverrides: { dbPath: string; keyPath: string }): DatabaseService {
    return new DatabaseService(testOverrides);
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.info('DatabaseService already initialized');
      return;
    }

    try {
      logger.info('Initializing DatabaseService with modular architecture...');

      // Initialize services in correct order
      await this.encryptionService.initialize();
      await this.connectionService.initialize();
      await this.queryService.initialize();
      await this.transactionService.initialize();

      // Check if this is a new database or needs migration
      const isNewDatabase = await this.connectionService.isNewDatabase();
      
      if (isNewDatabase) {
        logger.info('New database detected, initializing schema...');
        await this.connectionService.initializeSchema();
      } else {
        logger.info('Existing database detected, running migrations...');
        try {
          await this.runPendingMigrations();
        } catch (error: any) {
          logger.warn('Migration execution failed in Electron app - this is expected. Use CLI for migrations.', { error: error.message });
        }
        // Note: _ensureCriticalColumns would need to be implemented if needed
      }

      this.initialized = true;
      logger.info('DatabaseService initialized successfully with modular architecture');
    } catch (error: any) {
      logger.error('DatabaseService initialization failed:', { error: error.message });
      throw error;
    }
  }

  // =============================================================================
  // CONNECTION OPERATIONS (delegate to ConnectionService)
  // =============================================================================
  
  isConnected(): boolean {
    return this.connectionService.isConnected();
  }

  close(): void {
    this.connectionService.close();
    this.initialized = false;
  }

  async shutdown(): Promise<void> {
    this.close();
  }

  async resetDatabase(): Promise<void> {
    await this.connectionService.resetDatabase();
    this.initialized = false;
  }

  getLastError(): Error | null {
    return this.connectionService.getLastError();
  }

  clearLastError(): void {
    this.connectionService.clearLastError();
  }

  setDatabasePaths(dbPath: string, keyPath: string): void {
    this.connectionService.setDatabasePaths(dbPath, keyPath);
  }

  // =============================================================================
  // QUERY OPERATIONS (delegate to QueryService)
  // =============================================================================

  async dbExec(sql: string): Promise<void> {
    return this.queryService.dbExec(sql);
  }

  prepare(sql: string): any {
    return this.queryService.prepare(sql);
  }

  async dbRun(sql: string, params: any[] = []): Promise<{ changes: number; lastID: number }> {
    return this.queryService.dbRun(sql, params);
  }

  async dbAll(sql: string, params: any[] = []): Promise<any[]> {
    return this.queryService.dbAll(sql, params);
  }

  async dbGet(sql: string, params: any[] = []): Promise<any> {
    return this.queryService.dbGet(sql, params);
  }

  async dbRunWithRetry(sql: string, params: any[] = [], maxRetries: number = 3): Promise<{ changes: number; lastID: number }> {
    return this.queryService.dbRunWithRetry(sql, params, maxRetries);
  }

  sqlEscape(value: any): string {
    return this.queryService.sqlEscape(value);
  }

  async getTableInfo(tableName: string): Promise<any[]> {
    return this.queryService.getTableInfo(tableName);
  }

  async getTableNames(): Promise<string[]> {
    return this.queryService.getTableNames();
  }

  async getIndexes(tableName: string): Promise<any[]> {
    return this.queryService.getIndexes(tableName);
  }

  async createIndex(tableName: string, columnName: string, unique = false): Promise<void> {
    return this.queryService.createIndex(tableName, columnName, unique);
  }

  async dropIndex(indexName: string): Promise<void> {
    return this.queryService.dropIndex(indexName);
  }

  async getVersion(): Promise<string> {
    return this.queryService.getVersion();
  }

  async getTableSchema(tableName: string): Promise<Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: any;
    pk: number;
  }>> {
    return this.queryService.getTableSchema(tableName);
  }

  // =============================================================================
  // TRANSACTION OPERATIONS (delegate to TransactionService)
  // =============================================================================

  async beginTransaction(): Promise<void> {
    return this.transactionService.beginTransaction();
  }

  async commitTransaction(): Promise<void> {
    return this.transactionService.commitTransaction();
  }

  async rollbackTransaction(): Promise<void> {
    return this.transactionService.rollbackTransaction();
  }

  // =============================================================================
  // ENCRYPTION OPERATIONS (delegate to EncryptionService)
  // =============================================================================

  async encrypt(data: any): Promise<string> {
    return this.encryptionService.encrypt(data);
  }

  async decrypt(encryptedData: string): Promise<any> {
    return this.encryptionService.decrypt(encryptedData);
  }

  async setupEncryption(): Promise<void> {
    return this.encryptionService.setupEncryption();
  }

  async regenerateEncryptionKey(): Promise<void> {
    return this.encryptionService.regenerateEncryptionKey();
  }

  async getEncryptionKeyStatus(): Promise<{
    isSecureStorageAvailable: boolean;
    hasSecureKey: boolean;
    hasLegacyKey: boolean;
    storageMethod: 'secure' | 'legacy' | 'none';
  }> {
    const status = await this.encryptionService.getEncryptionKeyStatus();
    return {
      isSecureStorageAvailable: status.source === 'secure-storage',
      hasSecureKey: status.source === 'secure-storage' && status.hasKey,
      hasLegacyKey: status.source === 'legacy-file' && status.hasKey,
      storageMethod: status.hasKey ? 
        (status.source === 'secure-storage' ? 'secure' : status.source === 'legacy-file' ? 'legacy' : 'none') :
        'none'
    };
  }

  async migrateLegacyEncryptionKey(): Promise<boolean> {
    return this.encryptionService.migrateLegacyEncryptionKey();
  }

  // =============================================================================
  // MIGRATION OPERATIONS (placeholder - would delegate to MigrationService)
  // =============================================================================

  async runPendingMigrations(): Promise<void> {
    // For now, use the migrator from connection service
    // This would be moved to a dedicated MigrationService in the future
    const migrator = this.connectionService.getMigrator();
    if (migrator) {
      await migrator.up();
      logger.info('Migrations executed successfully');
    } else {
      logger.info('Migration system not available - migrations should be run via CLI');
    }
  }

  async getPendingMigrations(): Promise<string[]> {
    const migrator = this.connectionService.getMigrator();
    if (migrator) {
      const pending = await migrator.pending();
      return pending.map(migration => migration.name || 'unknown');
    }
    return [];
  }

  async getExecutedMigrations(): Promise<string[]> {
    const migrator = this.connectionService.getMigrator();
    if (migrator) {
      const executed = await migrator.executed();
      return executed.map(migration => migration.name || 'unknown');
    }
    return [];
  }

  async revertLastMigration(): Promise<void> {
    const migrator = this.connectionService.getMigrator();
    if (migrator) {
      await migrator.down();
      logger.info('Last migration reverted successfully');
    }
  }

  async runMigrations(): Promise<void> {
    return this.runPendingMigrations();
  }

  createMigration(name: string): string {
    // This would be moved to a dedicated MigrationService in the future
    throw new Error('createMigration not implemented - use CLI migration commands');
  }

  async migrate(targetVersion?: string): Promise<void> {
    // For compatibility - delegate to migration execution
    await this.runPendingMigrations();
  }

  getRawDatabase(): any {
    return this.connectionService.getDatabase();
  }

  /**
   * Get current encryption key
   */
  getCurrentEncryptionKey(): Buffer | null {
    return this.encryptionService.getCurrentKey();
  }

  // =============================================================================
  // STUB METHODS (for compatibility - to be moved to specialized services)
  // =============================================================================

  async getDatabaseStats(): Promise<DatabaseStats> {
    // Placeholder implementation - would be moved to DatabaseStatsService
    const result = await this.queryService.dbGet('PRAGMA page_count');
    return {
      page_count: result?.page_count || 100,
      page_size: 4096,
      freelist_count: 0,
      schema_version: 0,
      user_version: 0,
      application_id: 0,
      auto_vacuum: 0,
      incremental_vacuum: 0,
      wal_autocheckpoint: 1000
    };
  }

  async checkIntegrity(): Promise<boolean> {
    // Placeholder implementation - would be moved to DatabaseMaintenanceService
    try {
      const result = await this.queryService.dbGet('PRAGMA integrity_check');
      return result && result.integrity_check === 'ok';
    } catch (error) {
      return false;
    }
  }

  async vacuum(): Promise<void> {
    // Placeholder implementation - would be moved to DatabaseOptimizationService
    await this.queryService.dbExec('VACUUM');
  }

  async optimizePerformance(): Promise<void> {
    // Placeholder implementation - would be moved to DatabaseOptimizationService
    await this.queryService.dbExec('PRAGMA optimize');
  }

  async backup(targetPath: string): Promise<void> {
    // Placeholder implementation - would be moved to DatabaseBackupService
    throw new Error('Backup functionality not yet implemented in modular architecture');
  }

  async restore(sourcePath: string): Promise<void> {
    // Placeholder implementation - would be moved to DatabaseBackupService
    throw new Error('Restore functionality not yet implemented in modular architecture');
  }

  async enableForeignKeys(): Promise<void> {
    await this.queryService.dbExec('PRAGMA foreign_keys = ON');
  }

  async recoverFromCorruption(): Promise<boolean> {
    // Placeholder implementation - would be moved to DatabaseRecoveryService
    try {
      await this.queryService.dbExec('REINDEX');
      return await this.checkIntegrity();
    } catch (error) {
      return false;
    }
  }

  async detectSchemaChanges(expectedSchema: Record<string, any>): Promise<Record<string, any>> {
    // Placeholder implementation - would be moved to DatabaseAnalysisService
    return {};
  }
}

// Export the main service as default
export default DatabaseService;

// Export individual services for direct use if needed
export {
  DatabaseConnectionService,
  DatabaseQueryService,
  DatabaseTransactionService,
  DatabaseEncryptionService
};

// Export types
export type {
  DatabaseConnectionState,
  DatabaseTestOverrides,
  DatabaseStats,
  EncryptionKeyStatus
}; 
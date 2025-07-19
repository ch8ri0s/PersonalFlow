/**
 * DatabaseTransactionService - Transaction Management
 * 
 * Handles database transaction lifecycle, rollback, and commit operations.
 * Follows the modular pattern used by Contact, Gmail, and KnowledgeGraph services.
 */

import { logger } from '../../../utils/logger';
import { DatabaseConnectionService } from './DatabaseConnectionService';
import { DatabaseServiceBase } from '../types';

export class DatabaseTransactionService implements DatabaseServiceBase {
  private connectionService: DatabaseConnectionService;
  private initialized = false;
  private inTransaction = false;

  constructor(connectionService: DatabaseConnectionService) {
    this.connectionService = connectionService;
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.info('DatabaseTransactionService already initialized');
      return;
    }
    
    // Ensure connection service is ready
    if (!this.connectionService.isConnected()) {
      throw new Error('Connection service must be initialized first');
    }
    
    this.initialized = true;
    logger.info('DatabaseTransactionService initialized');
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Begin a database transaction
   */
  async beginTransaction(): Promise<void> {
    this.ensureInitialized();
    
    if (this.inTransaction) {
      logger.warn('Transaction already in progress, ignoring begin request');
      return;
    }

    try {
      const db = this.connectionService.getDatabase();
      db.exec('BEGIN TRANSACTION');
      this.inTransaction = true;
      logger.debug('Transaction started');
    } catch (error: any) {
      logger.error('Failed to begin transaction', { error: error.message });
      throw error;
    }
  }

  /**
   * Commit the current transaction
   */
  async commitTransaction(): Promise<void> {
    this.ensureInitialized();
    
    if (!this.inTransaction) {
      logger.warn('No transaction in progress, ignoring commit request');
      return;
    }

    try {
      const db = this.connectionService.getDatabase();
      db.exec('COMMIT');
      this.inTransaction = false;
      logger.debug('Transaction committed');
    } catch (error: any) {
      logger.error('Failed to commit transaction', { error: error.message });
      this.inTransaction = false; // Reset state even on error
      throw error;
    }
  }

  /**
   * Rollback the current transaction
   */
  async rollbackTransaction(): Promise<void> {
    this.ensureInitialized();
    
    if (!this.inTransaction) {
      logger.warn('No transaction in progress, ignoring rollback request');
      return;
    }

    try {
      const db = this.connectionService.getDatabase();
      db.exec('ROLLBACK');
      this.inTransaction = false;
      logger.debug('Transaction rolled back');
    } catch (error: any) {
      logger.error('Failed to rollback transaction', { error: error.message });
      this.inTransaction = false; // Reset state even on error
      throw error;
    }
  }

  /**
   * Check if currently in a transaction
   */
  isInTransaction(): boolean {
    return this.inTransaction;
  }

  /**
   * Execute a function within a transaction
   * Automatically commits on success, rolls back on error
   */
  async withTransaction<T>(fn: () => Promise<T>): Promise<T> {
    this.ensureInitialized();
    
    await this.beginTransaction();
    
    try {
      const result = await fn();
      await this.commitTransaction();
      return result;
    } catch (error) {
      await this.rollbackTransaction();
      throw error;
    }
  }

  /**
   * Execute a synchronous function within a transaction
   * Automatically commits on success, rolls back on error
   */
  async withTransactionSync<T>(fn: () => T): Promise<T> {
    this.ensureInitialized();
    
    await this.beginTransaction();
    
    try {
      const result = fn();
      await this.commitTransaction();
      return result;
    } catch (error) {
      await this.rollbackTransaction();
      throw error;
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('DatabaseTransactionService not initialized');
    }
    
    if (!this.connectionService.isConnected()) {
      throw new Error('Database connection not available');
    }
  }
} 
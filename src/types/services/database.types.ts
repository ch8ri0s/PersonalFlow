// SPDX-License-Identifier: EUPL-1.2
/**
 * Database service type definitions.
 */
import type { Database as SqliteDatabase } from 'better-sqlite3-multiple-ciphers';
import type { BaseService } from './base.types';

// Database service constructor interface
export interface DatabaseServiceConstructor {
  getInstance(): Promise<DatabaseService>;
}

// Database service types
export interface DatabaseService extends BaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  isConnected(): boolean;
  // Direct database access (properly typed)
  readonly db: SqliteDatabase;
  dbGet(sql: string, params?: any[]): Promise<any>;
  dbAll(sql: string, params?: any[]): Promise<any[]>;
  all(sql: string, params?: any[]): Promise<any[]>;
  dbRun(
    sql: string,
    params?: any[]
  ): Promise<{ changes: number; lastID: number }>;
  dbExec(sql: string): Promise<void>;
  prepare(sql: string): any;
  beginTransaction(): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
  backup(targetPath: string): Promise<void>;
  restore(sourcePath: string): Promise<void>;
  vacuum(): Promise<void>;
  getTableInfo(tableName: string): Promise<any[]>;
  getTableNames(): Promise<string[]>;
  getIndexes(tableName: string): Promise<any[]>;
  createIndex(
    tableName: string,
    columnName: string,
    unique?: boolean
  ): Promise<void>;
  dropIndex(indexName: string): Promise<void>;
  getVersion(): Promise<string>;
  migrate(targetVersion?: string): Promise<void>;
  // Migration methods
  runMigrations(): Promise<void>;
  revertLastMigration(): Promise<void>;
  createMigration(name: string): string;
  getPendingMigrations(): Promise<string[]>;
  getExecutedMigrations(): Promise<string[]>;
  // Database statistics and monitoring
  getDatabaseStats(): Promise<{
    page_count: number;
    page_size: number;
    freelist_count: number;
    schema_version: number;
    user_version: number;
    application_id: number;
    auto_vacuum: number;
    incremental_vacuum: number;
    wal_autocheckpoint: number;
  }>;
  // Raw database access for special cases
  getRawDatabase(): SqliteDatabase;
  // Encryption key management methods
  getEncryptionKeyStatus(): Promise<{
    isSecureStorageAvailable: boolean;
    hasSecureKey: boolean;
    hasLegacyKey: boolean;
    storageMethod: 'secure' | 'legacy' | 'none';
  }>;
  migrateLegacyEncryptionKey(): Promise<boolean>;
  regenerateEncryptionKey(): Promise<void>;
  getCurrentEncryptionKey(): Buffer | null;
}

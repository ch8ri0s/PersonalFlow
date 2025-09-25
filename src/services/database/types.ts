/**
 * Shared Database Types and Interfaces
 * 
 * Common types used across all database services following the modular pattern
 * established by Contact, Gmail, and KnowledgeGraph services.
 */

import { Database } from 'better-sqlite3-multiple-ciphers';
import { Umzug } from 'umzug';

export type DatabaseConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface DatabasePaths {
  dbPath: string;
  keyPath?: string; // Legacy - kept for migration
}

export interface DatabaseTestOverrides {
  dbPath?: string;
  keyPath?: string;
}

export interface DbRunResult {
  changes: number;
  lastInsertRowid?: number;
}

export interface DatabaseStats {
  page_count: number;
  page_size: number;
  freelist_count: number;
  schema_version: number;
  user_version: number;
  application_id: number;
  auto_vacuum: number;
  incremental_vacuum: number;
  wal_autocheckpoint: number;
}

export interface TableSchema {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: any;
  pk: number;
}

export interface EncryptionKeyStatus {
  hasKey: boolean;
  source: 'secure-storage' | 'legacy-file' | 'generated';
  keyId?: string;
}

/**
 * Base interface for database service initialization
 */
export interface DatabaseServiceBase {
  initialize(): Promise<void>;
  isInitialized(): boolean;
}

/**
 * Database connection interface
 */
export interface DatabaseConnection {
  isConnected(): boolean;
  getDatabase(): Database;
  close(): void;
}

/**
 * Migration service interface
 */
export interface DatabaseMigration {
  runPendingMigrations(): Promise<void>;
  getPendingMigrations(): Promise<string[]>;
  getExecutedMigrations(): Promise<string[]>;
  revertLastMigration(): Promise<void>;
}

/**
 * Encryption service interface
 */
export interface DatabaseEncryption {
  encrypt(data: any): Promise<string>;
  decrypt(encryptedData: string): Promise<any>;
  setupEncryption(): Promise<void>;
  regenerateEncryptionKey(): Promise<void>;
}

/**
 * Service result type for consistent error handling
 */
export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

export type { Database }; 
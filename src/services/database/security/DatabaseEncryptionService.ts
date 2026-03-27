// SPDX-License-Identifier: EUPL-1.2
/**
 * Database Encryption Service
 * Manages SQLCipher encryption for PersonalFlow CRM database
 * Uses AES-256 in CBC mode via better-sqlite3-multiple-ciphers
 */

import { randomBytes, pbkdf2Sync } from 'crypto';
import * as fs from 'fs';
import { logger } from '../../../utils/logger';
import { secureStorage } from '../../SecureStorageService';
import { getDatabaseConstructor } from '../../../database/sqliteLoader';
import * as MigrationHelper from './helpers/DatabaseMigrationHelper';
import { paths } from '../../../electron/appSetup';

export interface EncryptionConfig {
  algorithm?: 'sqlcipher' | 'chacha20' | 'aes256cbc';
  kdf_iter?: number; // Key derivation iterations (default: 256000 for SQLCipher 4)
  page_size?: number; // Database page size (default: 4096)
  cipher_page_size?: number; // Encrypted page size (default: 4096)
  cipher_use_hmac?: boolean; // Use HMAC for authentication (default: true)
  legacy?: boolean; // Support for SQLCipher 3 databases
}

export class DatabaseEncryptionService {
  private static instance: DatabaseEncryptionService;
  private encryptionKey: Buffer | null = null;
  private isInitialized = false;

  static getInstance(): DatabaseEncryptionService {
    if (!DatabaseEncryptionService.instance) {
      DatabaseEncryptionService.instance = new DatabaseEncryptionService();
    }
    return DatabaseEncryptionService.instance;
  }

  /**
   * Initialize the encryption service
   * Generates or retrieves the encryption key
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      logger.debug('DatabaseEncryptionService already initialized');
      return;
    }

    try {
      // Try to get existing key
      this.encryptionKey = await secureStorage.getEncryptionKey();

      if (!this.encryptionKey) {
        // Safety check: if an encrypted database already exists, generating a
        // new key would make it unreadable. Abort instead of silently corrupting.
        const dbPath = paths.dbPath;
        if (fs.existsSync(dbPath)) {
          const isEncrypted = await this.isDatabaseEncrypted(dbPath);
          if (isEncrypted) {
            throw new Error(
              'Encryption key could not be retrieved but an encrypted database ' +
                `already exists at "${dbPath}". Generating a new key would make ` +
                'the database unreadable. Restore the encryption key from backup ' +
                'or set DATABASE_ENCRYPTION=false to disable encryption.'
            );
          }
        }

        // No encrypted database exists — safe to generate a new key
        logger.info('No encryption key found, generating new one');
        this.encryptionKey = await secureStorage.generateEncryptionKey();
      }

      this.isInitialized = true;
      logger.info('DatabaseEncryptionService initialized successfully');
    } catch (error) {
      logger.error(
        'Failed to initialize DatabaseEncryptionService',
        error as Error
      );
      throw error instanceof Error
        ? error
        : new Error('Failed to initialize database encryption');
    }
  }

  /**
   * Get SQLite3MultipleCiphers PRAGMA statements for database initialization
   * These must be executed immediately after opening the database
   * Cipher must be set before key. See: https://utelle.github.io/SQLite3MultipleCiphers/
   */
  getEncryptionPragmas(): string[] {
    if (!this.encryptionKey) {
      throw new Error('Encryption service not initialized');
    }

    const key = this.getKeyAsHex();
    const pragmas: string[] = [];

    // Select cipher algorithm (must be set before key)
    // Valid names: aes128cbc, aes256cbc, chacha20, sqlcipher, rc4, ascon128, aegis
    pragmas.push("PRAGMA cipher = 'aes256cbc'");
    // Set the encryption key
    pragmas.push(`PRAGMA key = "x'${key}'"`);

    return pragmas;
  }

  /**
   * Get migration PRAGMA statements for converting unencrypted database
   * Used with ATTACH DATABASE to encrypt an existing database
   */
  getMigrationPragmas(attachedDbAlias: string = 'encrypted'): string[] {
    if (!this.encryptionKey) {
      throw new Error('Encryption service not initialized');
    }

    const key = this.getKeyAsHex();
    const pragmas: string[] = [];

    // Set encryption parameters for attached database (cipher before key)
    pragmas.push(`PRAGMA ${attachedDbAlias}.cipher = 'aes256cbc'`);
    pragmas.push(`PRAGMA ${attachedDbAlias}.key = "x'${key}'"`);

    return pragmas;
  }

  /**
   * Check if a database is encrypted
   * @param dbPath Path to the database file
   */
  async isDatabaseEncrypted(dbPath: string): Promise<boolean> {
    const fs = require('fs').promises;

    try {
      const buffer = await this.readDatabaseHeader(fs, dbPath);
      return this.isHeaderEncrypted(buffer);
    } catch (error) {
      logger.error('Failed to check if database is encrypted', error as Error);
      return false;
    }
  }

  /**
   * Read database file header
   */
  private async readDatabaseHeader(fs: any, dbPath: string): Promise<Buffer> {
    const buffer = Buffer.alloc(16);
    const fd = await fs.open(dbPath, 'r');
    await fd.read(buffer, 0, 16, 0);
    await fd.close();
    return buffer;
  }

  /**
   * Check if database header indicates encryption
   */
  private isHeaderEncrypted(buffer: Buffer): boolean {
    // SQLite header is "SQLite format 3\x00"
    const sqliteHeader = Buffer.from('SQLite format 3\x00');
    return !buffer.equals(sqliteHeader);
  }

  /**
   * Migrate an unencrypted database to encrypted format
   * Creates a new encrypted database and copies all data
   */
  async migrateToEncrypted(
    sourcePath: string,
    targetPath: string,
    progressCallback?: (percent: number, message: string) => void
  ): Promise<void> {
    const DatabaseConstructor = getDatabaseConstructor();
    const fs = require('fs').promises;

    try {
      // Validate source database
      const canMigrate = await this.validateMigrationSource(
        fs,
        sourcePath,
        progressCallback
      );
      if (!canMigrate) return;

      // Perform migration
      await this.executeMigration(
        DatabaseConstructor,
        sourcePath,
        targetPath,
        progressCallback
      );

      logger.info('Successfully migrated database to encrypted format');
    } catch (error) {
      logger.error(
        'Failed to migrate database to encrypted format',
        error as Error
      );
      throw error;
    }
  }

  /**
   * Validate migration source database
   */
  private async validateMigrationSource(
    fs: any,
    sourcePath: string,
    progressCallback?: (percent: number, message: string) => void
  ): Promise<boolean> {
    progressCallback?.(0, 'Starting database encryption migration');

    // Check if source database exists
    await fs.access(sourcePath);

    // Check if already encrypted
    const isEncrypted = await this.isDatabaseEncrypted(sourcePath);
    if (isEncrypted) {
      logger.info('Database is already encrypted, skipping migration');
      progressCallback?.(100, 'Database already encrypted');
      return false;
    }

    return true;
  }

  /**
   * Execute the database migration
   */
  private async executeMigration(
    DatabaseConstructor: any,
    sourcePath: string,
    targetPath: string,
    progressCallback?: (percent: number, message: string) => void
  ): Promise<void> {
    progressCallback?.(10, 'Opening source database');

    // Open databases
    const sourceDb = new DatabaseConstructor(sourcePath, { readonly: true });
    const targetDb = this.createEncryptedDatabase(
      DatabaseConstructor,
      targetPath
    );

    try {
      progressCallback?.(20, 'Creating encrypted database');
      progressCallback?.(30, 'Copying schema and data');

      // Disable FK enforcement during copy — tables may be created in schema
      // order that violates FK constraints (e.g. ai_suggestion_audit before
      // ai_suggestions). Re-enabled implicitly when the connection is closed.
      targetDb.exec('PRAGMA foreign_keys = OFF');

      // Copy all database content
      const tables = MigrationHelper.getAllTables(sourceDb);
      MigrationHelper.copyTables(sourceDb, targetDb, tables, progressCallback);

      progressCallback?.(85, 'Copying virtual tables');
      MigrationHelper.copyVirtualTables(sourceDb, targetDb);

      progressCallback?.(90, 'Copying indexes and triggers');
      MigrationHelper.copyIndexes(sourceDb, targetDb);
      MigrationHelper.copyTriggers(sourceDb, targetDb);

      progressCallback?.(95, 'Finalizing migration');
      MigrationHelper.verifyDatabaseIntegrity(targetDb);

      progressCallback?.(100, 'Database encryption migration completed');
    } finally {
      // Always close databases
      sourceDb.close();
      targetDb.close();
    }
  }

  /**
   * Create an encrypted database with proper configuration
   */
  private createEncryptedDatabase(
    DatabaseConstructor: any,
    targetPath: string
  ): any {
    const targetDb = new DatabaseConstructor(targetPath);

    // Apply encryption pragmas to target
    const encryptionPragmas = this.getEncryptionPragmas();
    for (const pragma of encryptionPragmas) {
      targetDb.exec(pragma);
    }

    return targetDb;
  }

  /**
   * Export encrypted database to a plaintext SQLite file.
   * Intended for dev/debug use — the exported file is unencrypted.
   */
  async exportToPlaintext(
    sourcePath: string,
    targetPath: string,
    progressCallback?: (percent: number, message: string) => void
  ): Promise<void> {
    const DatabaseConstructor = getDatabaseConstructor();
    const fs = require('fs');

    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }

    progressCallback?.(0, 'Opening encrypted database');
    const sourceDb = new DatabaseConstructor(sourcePath);
    const encryptionPragmas = this.getEncryptionPragmas();
    for (const pragma of encryptionPragmas) {
      sourceDb.exec(pragma);
    }

    progressCallback?.(10, 'Creating plaintext database');
    const targetDb = new DatabaseConstructor(targetPath);
    // Disable FK enforcement during copy — tables may be in schema order that
    // violates FK constraints (e.g. audit table before its referenced table).
    targetDb.exec('PRAGMA foreign_keys = OFF');

    try {
      const tables = MigrationHelper.getAllTables(sourceDb);
      MigrationHelper.copyTables(sourceDb, targetDb, tables, progressCallback);

      progressCallback?.(85, 'Copying virtual tables');
      MigrationHelper.copyVirtualTables(sourceDb, targetDb);

      progressCallback?.(90, 'Copying indexes and triggers');
      MigrationHelper.copyIndexes(sourceDb, targetDb);
      MigrationHelper.copyTriggers(sourceDb, targetDb);

      MigrationHelper.verifyDatabaseIntegrity(targetDb);
      progressCallback?.(100, 'Export complete');

      logger.info('Successfully exported database to plaintext', {
        targetPath,
      });
    } finally {
      sourceDb.close();
      targetDb.close();
    }
  }

  /**
   * Change the encryption key for an existing encrypted database
   * Uses SQLCipher's PRAGMA rekey command
   */
  async rekeyDatabase(dbPath: string, newKey?: Buffer): Promise<void> {
    const DatabaseConstructor = getDatabaseConstructor();

    try {
      // Generate new key if not provided
      if (!newKey) {
        newKey = await secureStorage.rotateEncryptionKey();
      }

      // Open database with current key
      const db = new DatabaseConstructor(dbPath);
      const currentPragmas = this.getEncryptionPragmas();
      for (const pragma of currentPragmas) {
        db.exec(pragma);
      }

      // Rekey the database
      const newKeyHex = newKey.toString('hex');
      db.pragma(`rekey = "x'${newKeyHex}'"`);

      // Verify the rekey operation
      const integrityCheck = db.pragma('integrity_check') as Array<{
        integrity_check: string;
      }>;
      if (integrityCheck[0]?.integrity_check !== 'ok') {
        throw new Error('Database rekey failed - integrity check failed');
      }

      db.close();

      // Update stored key
      this.encryptionKey = newKey;
      await secureStorage.updateEncryptionKey(newKey);

      logger.info('Successfully rekeyed database');
    } catch (error) {
      logger.error('Failed to rekey database', error as Error);
      throw error;
    }
  }

  /**
   * Get the encryption key as a hexadecimal string
   * SQLCipher expects keys in hex format
   */
  private getKeyAsHex(): string {
    if (!this.encryptionKey) {
      throw new Error('No encryption key available');
    }
    return this.encryptionKey.toString('hex');
  }

  /**
   * Validate that the encryption key works with the database
   */
  async validateKey(dbPath: string): Promise<boolean> {
    const DatabaseConstructor = getDatabaseConstructor();

    try {
      const db = new DatabaseConstructor(dbPath);

      // Apply encryption pragmas
      const pragmas = this.getEncryptionPragmas();
      for (const pragma of pragmas) {
        db.exec(pragma);
      }

      // Try to read from the database
      db.pragma('user_version');

      db.close();
      return true;
    } catch (error) {
      logger.debug('Key validation failed', error as Error);
      return false;
    }
  }

  /**
   * Check if encryption is enabled.
   * Encryption is ON by default for data-at-rest security (AC1).
   * Can be disabled via environment variable for testing only.
   */
  static isEncryptionEnabled(): boolean {
    return process.env.DATABASE_ENCRYPTION !== 'false';
  }

  /**
   * Generate a random encryption key for initial setup
   */
  static generateRandomKey(): Buffer {
    return randomBytes(32); // 256-bit key
  }

  /**
   * Derive a key from a password using PBKDF2
   */
  static deriveKeyFromPassword(password: string, salt?: Buffer): Buffer {
    const useSalt = salt || randomBytes(16);
    // Use PBKDF2 with SHA-256, 100000 iterations for secure key derivation
    return pbkdf2Sync(password, useSalt, 100000, 32, 'sha256');
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (this.encryptionKey) {
      // Zero out the key buffer
      this.encryptionKey.fill(0);
      this.encryptionKey = null;
    }
    this.isInitialized = false;
  }
}

export default DatabaseEncryptionService;

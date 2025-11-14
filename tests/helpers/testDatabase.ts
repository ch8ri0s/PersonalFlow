/**
 * Test Database Helper
 * Provides utilities for creating test database instances with secure encryption key handling
 */

import DatabaseService from '../../src/services/database';
import { logger } from '../../src/utils/logger';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';

/**
 * Generate a secure test encryption key
 */
function generateSecureTestKey(): string {
  try {
    // Generate a random 32-byte key for AES-256
    const key = crypto.randomBytes(32);
    return key.toString('hex');
  } catch (error) {
    logger.error('Failed to generate secure test encryption key:', error);
    // Fallback to a deterministic but secure key for tests
    return crypto.createHash('sha256').update('test-encryption-fallback-key').digest('hex');
  }
}

/**
 * Create a secure temporary key file for testing
 */
function createSecureTestKeyFile(): string {
  try {
    const tempDir = os.tmpdir();
    const keyFileName = `test-encryption-key-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const keyPath = path.join(tempDir, keyFileName);

    // Generate secure key
    const key = generateSecureTestKey();

    // Write key file with restricted permissions (owner read/write only)
    fs.writeFileSync(keyPath, key, { mode: 0o600 });

    logger.debug(`Created secure test encryption key at: ${keyPath}`);
    return keyPath;
  } catch (error) {
    logger.error('Failed to create secure test key file:', error);
    throw new Error(`Encryption key security error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Creates a test database instance with in-memory storage and secure encryption
 */
export async function createTestDatabase(): Promise<DatabaseService> {
  let keyPath: string | null = null;

  try {
    // Create secure encryption key
    keyPath = createSecureTestKeyFile();

    const testDatabase = DatabaseService.createTestInstance({
      dbPath: ':memory:',
      keyPath: keyPath
    });

    await testDatabase.initialize();
    logger.info('Test database initialized successfully with secure encryption');
    return testDatabase;
  } catch (error) {
    // Cleanup key file on failure
    if (keyPath && fs.existsSync(keyPath)) {
      try {
        fs.unlinkSync(keyPath);
        logger.debug(`Cleaned up test encryption key file: ${keyPath}`);
      } catch (cleanupError) {
        logger.warn('Failed to cleanup test encryption key file:', cleanupError);
      }
    }

    logger.error('Failed to initialize test database:', error);
    throw new Error(`Test database initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Creates a test database with specific overrides for testing
 */
export async function createTestDatabaseWithOverrides(overrides: {
  dbPath?: string;
  keyPath?: string;
}): Promise<DatabaseService> {
  let keyPath: string;

  try {
    // Use provided keyPath or create a secure one
    if (overrides.keyPath) {
      keyPath = overrides.keyPath;
    } else {
      keyPath = createSecureTestKeyFile();
    }

    const testDatabase = DatabaseService.createTestInstance({
      dbPath: overrides.dbPath || ':memory:',
      keyPath: keyPath
    });

    await testDatabase.initialize();
    return testDatabase;
  } catch (error) {
    // Cleanup auto-generated key file on failure
    if (!overrides.keyPath && keyPath && fs.existsSync(keyPath)) {
      try {
        fs.unlinkSync(keyPath);
      } catch (cleanupError) {
        logger.warn('Failed to cleanup test encryption key file:', cleanupError);
      }
    }

    throw new Error(`Test database with overrides initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Cleanup test database and associated encryption keys
 */
export async function cleanupTestDatabase(db: DatabaseService): Promise<void> {
  try {
    if (db && typeof db.isConnected === 'function' && db.isConnected()) {
      // Get key path before shutdown for cleanup
      let keyPath: string | null = null;
      try {
        // Try to get the key path if available
        keyPath = (db as any).keyPath;
      } catch (error) {
        logger.debug('Could not retrieve key path for cleanup:', error);
      }

      await db.shutdown();

      // Cleanup encryption key file if it was auto-generated for tests
      if (keyPath && typeof keyPath === 'string' && keyPath.includes('test-encryption-key')) {
        try {
          if (fs.existsSync(keyPath)) {
            fs.unlinkSync(keyPath);
            logger.debug(`Cleaned up test encryption key: ${keyPath}`);
          }
        } catch (cleanupError) {
          logger.warn('Failed to cleanup test encryption key file:', cleanupError);
        }
      }
    }
  } catch (error) {
    logger.error('Error during test database cleanup:', error);
    // Don't throw - cleanup should be best-effort
  }
}

/**
 * Secure key cleanup utility for test teardown
 */
export function cleanupTestEncryptionKey(keyPath: string): void {
  try {
    if (fs.existsSync(keyPath)) {
      // Overwrite the key file with random data before deletion for security
      const randomData = crypto.randomBytes(64);
      fs.writeFileSync(keyPath, randomData);
      fs.unlinkSync(keyPath);
      logger.debug(`Securely cleaned up encryption key: ${keyPath}`);
    }
  } catch (error) {
    logger.warn('Failed to securely cleanup encryption key:', error);
  }
}
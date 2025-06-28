import { randomBytes, pbkdf2Sync, createCipheriv, createDecipheriv } from 'crypto';
import { Database } from 'better-sqlite3';
import { logger } from '../utils/logger';
import keychain from '../utils/keychain';

interface LinkedInCredentials {
  email: string;
  password: string;
  lastValidated?: string;
}

import SettingsService from './SettingsService';
import { DatabaseService } from '../types/services';

export class LinkedInCredentialsService {
  private db: DatabaseService;
  private settingsService: SettingsService;
  private keychain = keychain;
  private readonly KEYCHAIN_SERVICE = 'PersonalFlow-LinkedIn';
  private readonly KEYCHAIN_ACCOUNT = 'default';
  private readonly ENCRYPTION_ALGORITHM = 'aes-256-gcm';
  private readonly KEY_LENGTH = 32;
  private readonly SALT_LENGTH = 16;
  private readonly IV_LENGTH = 12;
  private readonly ITERATIONS = 100000;

  constructor(settingsService: SettingsService, db: DatabaseService) {
    this.settingsService = settingsService;
    this.db = db;
  }

  async initialize(): Promise<void> {
    logger.info('LinkedInCredentialsService initialized.');
  }

  async shutdown(): Promise<void> {
    logger.info('LinkedInCredentialsService shut down.');
  }

  /**
   * Save LinkedIn credentials securely with enhanced validation
   */
  async saveCredentials(credentials: LinkedInCredentials): Promise<void> {
    try {
      logger.info('Attempting to save LinkedIn credentials', { email: credentials.email });
      
      // Enhanced input validation
      if (!credentials.email || !credentials.password) {
        throw new Error('Email and password are required');
      }
      
      if (!this.isValidEmail(credentials.email)) {
        throw new Error('Invalid email format');
      }
      
      if (credentials.password.length < 8) {
        throw new Error('Password must be at least 8 characters long');
      }
      
      // Generate encryption parameters
      const salt = randomBytes(this.SALT_LENGTH);
      const iv = randomBytes(this.IV_LENGTH);

      // Get encryption key from keychain or generate new one
      let encryptionKey = await this.getEncryptionKeyFromKeychain();
      if (!encryptionKey) {
        logger.info('No encryption key found in keychain, generating new one');
        encryptionKey = randomBytes(this.KEY_LENGTH);
        await this.saveEncryptionKeyToKeychain(encryptionKey);
        logger.info('New encryption key saved to keychain');
      } else {
        logger.info('Using existing encryption key from keychain');
      }

      // Derive key using PBKDF2
      const key = pbkdf2Sync(
        encryptionKey,
        salt,
        this.ITERATIONS,
        this.KEY_LENGTH,
        'sha256'
      );

      // Encrypt password with AES-256-GCM
      const cipher = createCipheriv(this.ENCRYPTION_ALGORITHM, key, iv);
      const encryptedPasswordData = cipher.update(credentials.password, 'utf8');
      const finalData = cipher.final();
      const authTag = cipher.getAuthTag(); // Get authentication tag for GCM

      // Combine encrypted data with auth tag
      const encryptedPassword = Buffer.concat([encryptedPasswordData, finalData, authTag]);

      const now = Date.now();

      // Save to database with integrity check
      const result = await this.db.dbRun(`
        INSERT OR REPLACE INTO linkedin_credentials (
          id, email, encrypted_password, iv, salt,
          last_validated, created_at, updated_at
        ) VALUES (
          'default', ?, ?, ?, ?, ?, ?, ?
        )
      `, [
        credentials.email,
        encryptedPassword,
        iv,
        salt,
        credentials.lastValidated || null,
        now,
        now
      ]);

      // Verify the data was actually saved by attempting to read it back
      const verification = await this.verifyCredentialsIntegrity(credentials.email);
      if (!verification.valid) {
        throw new Error('Failed to verify credential storage integrity');
      }

      logger.info('LinkedIn credentials saved and verified successfully', { 
        changes: result.changes,
        lastInsertRowid: result.lastID,
        integrityCheck: verification.valid
      });
    } catch (error: any) {
      logger.error('Error saving LinkedIn credentials:', { error: error?.message || String(error) });
      throw new Error(`Failed to save LinkedIn credentials: ${error?.message || String(error)}`);
    }
  }

  /**
   * Retrieve LinkedIn credentials with enhanced error handling and validation
   */
  async getCredentials(): Promise<LinkedInCredentials | null> {
    try {
      logger.info('Attempting to retrieve LinkedIn credentials from database');
      
      const row = await this.db.dbGet(`
        SELECT email, encrypted_password, iv, salt, last_validated
        FROM linkedin_credentials
        WHERE id = 'default'
      `) as {
        email: string;
        encrypted_password: Buffer;
        iv: Buffer;
        salt: Buffer;
        last_validated: string | null;
      } | undefined;

      if (!row) {
        logger.info('No LinkedIn credentials found in database');
        return null;
      }

      logger.info('Found LinkedIn credentials in database', { email: row.email });

      // Get encryption key from keychain
      const encryptionKey = await this.getEncryptionKeyFromKeychain();
      if (!encryptionKey) {
        logger.error('Encryption key not found in keychain');
        throw new Error('Encryption key not found in keychain. Please re-enter your LinkedIn credentials.');
      }

      logger.info('Retrieved encryption key from keychain');

      // Derive key using PBKDF2
      const key = pbkdf2Sync(
        encryptionKey,
        row.salt,
        this.ITERATIONS,
        this.KEY_LENGTH,
        'sha256'
      );

      logger.info('Derived decryption key using PBKDF2');

      // Enhanced validation of encrypted data format
      const encryptedData = Buffer.from(row.encrypted_password);
      const authTagLength = 16; // AES-GCM auth tag is 16 bytes
      
      if (encryptedData.length < authTagLength + 1) {
        throw new Error('Invalid encrypted data format - data too short');
      }
      
      const authTag = encryptedData.slice(-authTagLength);
      const ciphertext = encryptedData.slice(0, -authTagLength);

      logger.info('Split encrypted data and auth tag', { 
        totalLength: encryptedData.length,
        ciphertextLength: ciphertext.length,
        authTagLength: authTag.length
      });

      // Decrypt password with AES-256-GCM
      const decipher = createDecipheriv(
        this.ENCRYPTION_ALGORITHM,
        key,
        row.iv
      );
      
      try {
        decipher.setAuthTag(authTag); // Set authentication tag for GCM
        
        logger.info('Created decipher and set auth tag');
        
        const decryptedPasswordData = decipher.update(ciphertext);
        logger.info('Performed decipher update');
        
        const finalData = decipher.final();
        logger.info('Performed decipher final');
        
        const decryptedPassword = Buffer.concat([decryptedPasswordData, finalData]).toString('utf8');
        
        // Additional validation of decrypted password
        if (!decryptedPassword || decryptedPassword.length < 8) {
          throw new Error('Decrypted password appears to be invalid');
        }
        
        logger.info('Successfully decrypted and validated LinkedIn password');

        return {
          email: row.email,
          password: decryptedPassword,
          lastValidated: row.last_validated || undefined
        };
      } catch (decryptError: any) {
        logger.error('Decryption failed:', { error: decryptError?.message });
        throw new Error('Failed to decrypt credentials. The stored credentials may be corrupted or the encryption key has changed.');
      }
    } catch (error: any) {
      logger.error('Error retrieving LinkedIn credentials:', { 
        error: error?.message || String(error),
        stack: error?.stack,
        name: error?.name
      });
      throw new Error(`Failed to retrieve LinkedIn credentials: ${error?.message || String(error)}`);
    }
  }

  /**
   * Test credentials on app startup to ensure they're valid and accessible
   */
  async validateCredentialsOnStartup(): Promise<{
    hasCredentials: boolean;
    accessible: boolean;
    lastValidated: string | null;
    email?: string;
  }> {
    try {
      logger.info('Validating LinkedIn credentials on app startup');
      
      const credentials = await this.getCredentials();
      
      if (!credentials) {
        return {
          hasCredentials: false,
          accessible: false,
          lastValidated: null
        };
      }
      
      // Additional integrity check
      const integrityCheck = await this.verifyCredentialsIntegrity(credentials.email);
      
      return {
        hasCredentials: true,
        accessible: integrityCheck.valid,
        lastValidated: credentials.lastValidated || null,
        email: credentials.email
      };
    } catch (error: any) {
      logger.error('Error validating credentials on startup:', { error: error?.message });
      return {
        hasCredentials: true, // We know they exist but can't access them
        accessible: false,
        lastValidated: null
      };
    }
  }

  /**
   * Clear LinkedIn credentials with enhanced cleanup
   */
  async clearCredentials(): Promise<void> {
    try {
      logger.info('Clearing LinkedIn credentials');
      
      // Remove from database
      const result = await this.db.dbRun(`
        DELETE FROM linkedin_credentials
        WHERE id = 'default'
      `);

      // Remove encryption key from keychain
      try {
        await this.keychain.deletePassword(
          this.KEYCHAIN_SERVICE,
          this.KEYCHAIN_ACCOUNT
        );
      } catch (keychainError: any) {
        // Log but don't fail if keychain deletion fails
        logger.warn('Failed to delete encryption key from keychain:', { error: keychainError?.message });
      }

      // Verify credentials were actually removed
      const verificationRow = await this.db.dbGet(`
        SELECT COUNT(*) as count FROM linkedin_credentials WHERE id = 'default'
      `) as { count: number };
      
      if (verificationRow.count > 0) {
        throw new Error('Failed to completely remove credentials from database');
      }

      logger.info('LinkedIn credentials cleared successfully', { 
        removedRows: result.changes,
        verificationPassed: verificationRow.count === 0
      });
    } catch (error: any) {
      logger.error('Error clearing LinkedIn credentials:', { error: error?.message || String(error) });
      throw new Error(`Failed to clear LinkedIn credentials: ${error?.message || String(error)}`);
    }
  }

  /**
   * Update last validated timestamp with verification
   */
  async updateLastValidated(timestamp?: string): Promise<void> {
    try {
      const validationTime = timestamp || new Date().toISOString();
      
      const result = await this.db.dbRun(`
        UPDATE linkedin_credentials
        SET last_validated = ?, updated_at = ?
        WHERE id = 'default'
      `, [validationTime, Date.now()]);
      
      if (result.changes === 0) {
        throw new Error('No credentials found to update');
      }
      
      logger.info('Last validated timestamp updated successfully', { 
        timestamp: validationTime,
        changes: result.changes
      });
    } catch (error: any) {
      logger.error('Error updating last validated timestamp:', { error: error?.message || String(error) });
      throw new Error(`Failed to update last validated timestamp: ${error?.message || String(error)}`);
    }
  }

  /**
   * Verify the integrity of stored credentials
   */
  private async verifyCredentialsIntegrity(expectedEmail: string): Promise<{ valid: boolean; error?: string }> {
    try {
      const credentials = await this.getCredentials();
      
      if (!credentials) {
        return { valid: false, error: 'No credentials found' };
      }
      
      if (credentials.email !== expectedEmail) {
        return { valid: false, error: 'Email mismatch' };
      }
      
      if (!credentials.password || credentials.password.length < 8) {
        return { valid: false, error: 'Invalid password format' };
      }
      
      return { valid: true };
    } catch (error: any) {
      return { valid: false, error: error?.message || String(error) };
    }
  }

  /**
   * Validate email format
   */
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private async getEncryptionKeyFromKeychain(): Promise<Buffer | null> {
    try {
      const key = await this.keychain.getPassword(
        this.KEYCHAIN_SERVICE,
        this.KEYCHAIN_ACCOUNT
      );
      return key ? Buffer.from(key, 'hex') : null;
    } catch (error: any) {
      logger.error('Error getting encryption key from keychain:', { error: error?.message || String(error) });
      return null;
    }
  }

  private async saveEncryptionKeyToKeychain(key: Buffer): Promise<void> {
    try {
      await this.keychain.setPassword(
        this.KEYCHAIN_SERVICE,
        this.KEYCHAIN_ACCOUNT,
        key.toString('hex')
      );
    } catch (error: any) {
      logger.error('Error saving encryption key to keychain:', { error: error?.message || String(error) });
      throw new Error('Failed to save encryption key to keychain');
    }
  }
} 
import { randomBytes, pbkdf2Sync, createCipheriv, createDecipheriv } from 'crypto';
import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';
import keychain from '../../utils/keychain';

interface LinkedInCredentials {
  email: string;
  password: string;
  lastValidated?: string;
}

import SettingsService from '../SettingsService';
import { DatabaseService } from '../../types/services';
import BiometricAuthenticationService from '../BiometricAuthenticationService';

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
  private biometricService: BiometricAuthenticationService | null = null;
  private userId: string = 'default-user';

  constructor(settingsService: SettingsService, db: DatabaseService) {
    this.settingsService = settingsService;
    this.db = db;
  }

  /**
   * Set biometric service for authentication
   */
  setBiometricService(biometricService: BiometricAuthenticationService): void {
    this.biometricService = biometricService;
    logger.info('Biometric service configured for LinkedInCredentialsService');
  }

  /**
   * Set user ID for biometric authentication
   */
  setUserId(userId: string): void {
    this.userId = userId;
    logger.info('User ID set for LinkedIn credentials biometric auth', { 
      userId: userId.substring(0, 8) + '...'
    });
  }

  /**
   * Check if biometric authentication should be enforced
   */
  private async shouldUseBiometricAuth(): Promise<boolean> {
    if (!this.biometricService) {
      return false;
    }

    try {
      // Check if biometric is enabled for this user
      const statusResult = await this.biometricService.getStatus(this.userId);
      if (!statusResult.success || !statusResult.data) {
        return false;
      }
      return statusResult.data.enabled && statusResult.data.available;
    } catch (error) {
      logger.warn('Failed to check biometric status for LinkedIn credentials', { 
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * Perform biometric authentication if enabled
   */
  private async authenticateIfRequired(operation: string): Promise<void> {
    const shouldAuth = await this.shouldUseBiometricAuth();
    
    if (!shouldAuth) {
      return; // No biometric required, proceed
    }

    try {
      logger.info('Biometric authentication required for LinkedIn credential access', {
        operation,
        userId: this.userId.substring(0, 8) + '...'
      });

      const result = await this.biometricService!.authenticate(
        `PersonalFlow needs biometric authentication to access your LinkedIn credentials for ${operation}.`
      );

      if (!result.success) {
        throw new Error(`Biometric authentication failed: ${result.error || 'Authentication denied'}`);
      }

      logger.info('Biometric authentication successful for LinkedIn credential access', {
        operation
      });
    } catch (error) {
      logger.error('Biometric authentication failed for LinkedIn credential access', {
        error: error instanceof Error ? error.message : String(error),
        operation
      });
      throw new Error(`Biometric authentication required but failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async initialize(): Promise<void> {
    try {
      // Check if the linkedin_credentials table has the correct schema
      await this.ensureCorrectSchema();
      logger.info('LinkedInCredentialsService initialized.');
    } catch (error) {
      logger.error('Failed to initialize LinkedInCredentialsService', { error });
      throw error;
    }
  }

  /**
   * Ensure the linkedin_credentials table has the correct schema
   */
  private async ensureCorrectSchema(): Promise<void> {
    try {
      // Check if the table exists and has the required columns
      const tableInfo = await this.db.dbAll(`PRAGMA table_info(linkedin_credentials)`);
      const columns = tableInfo.map((col: any) => col.name);
      
      if (!columns.includes('encrypted_password')) {
        logger.warn('LinkedIn credentials table missing encrypted_password column, running migration...');
        
        // Check if table exists at all
        const tableExists = await this.db.dbGet(`
          SELECT name FROM sqlite_master WHERE type='table' AND name='linkedin_credentials'
        `);

        if (tableExists) {
          // Table exists but missing columns, need to recreate it
          logger.info('Recreating LinkedIn credentials table with correct schema');
          
          // Drop the old table and recreate with correct schema
          await this.db.dbRun('DROP TABLE IF EXISTS linkedin_credentials');
        }

        // Create the table with the correct schema
        await this.db.dbRun(`
          CREATE TABLE IF NOT EXISTS linkedin_credentials (
            id TEXT PRIMARY KEY CHECK (id = 'default'),
            email TEXT NOT NULL,
            encrypted_password BLOB NOT NULL,
            iv BLOB NOT NULL,
            salt BLOB NOT NULL,
            last_validated TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )
        `);
        
        logger.info('LinkedIn credentials table created with correct schema');
      } else {
        logger.info('LinkedIn credentials table schema is correct');
      }
    } catch (error) {
      logger.error('Failed to ensure LinkedIn credentials table schema', { error });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    logger.info('LinkedInCredentialsService shut down.');
  }

  /**
   * Save LinkedIn credentials securely with enhanced validation
   */
  async saveCredentials(credentials: LinkedInCredentials): Promise<void> {
    // Require biometric authentication for storing credentials
    await this.authenticateIfRequired('store LinkedIn credentials');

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
    // Require biometric authentication for accessing credentials
    await this.authenticateIfRequired('access LinkedIn credentials');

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

      logger.info('Retrieved encryption key from keychain (biometric protected)');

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
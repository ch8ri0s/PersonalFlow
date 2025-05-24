import { randomBytes, pbkdf2Sync, createCipheriv, createDecipheriv } from 'crypto';
import { Database } from 'better-sqlite3';
import { logger } from '../utils/logger';
import { getKeychain } from '../utils/keychain';

interface LinkedInCredentials {
  email: string;
  password: string;
  lastValidated?: string;
}

export class LinkedInCredentialsService {
  private db: Database;
  private keychain = getKeychain();
  private readonly KEYCHAIN_SERVICE = 'PersonalFlow-LinkedIn';
  private readonly KEYCHAIN_ACCOUNT = 'default';
  private readonly ENCRYPTION_ALGORITHM = 'aes-256-gcm';
  private readonly KEY_LENGTH = 32;
  private readonly SALT_LENGTH = 16;
  private readonly IV_LENGTH = 12;
  private readonly ITERATIONS = 100000;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Save LinkedIn credentials securely
   */
  async saveCredentials(credentials: LinkedInCredentials): Promise<void> {
    try {
      logger.info('Attempting to save LinkedIn credentials', { email: credentials.email });
      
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

      // Encrypt password
      const cipher = createCipheriv(this.ENCRYPTION_ALGORITHM, key, iv);
      const encryptedPassword = Buffer.concat([
        cipher.update(credentials.password, 'utf8'),
        cipher.final()
      ]);

      const now = Date.now();

      // Save to database
      const result = this.db.prepare(`
        INSERT OR REPLACE INTO linkedin_credentials (
          id, email, encrypted_password, iv, salt,
          last_validated, created_at, updated_at
        ) VALUES (
          'default', ?, ?, ?, ?, ?, ?, ?
        )
      `).run(
        credentials.email,
        encryptedPassword,
        iv,
        salt,
        credentials.lastValidated || null,
        now,
        now
      );

      logger.info('LinkedIn credentials saved successfully', { 
        changes: result.changes,
        lastInsertRowid: result.lastInsertRowid
      });
    } catch (error) {
      logger.error('Error saving LinkedIn credentials:', error);
      throw new Error('Failed to save LinkedIn credentials');
    }
  }

  /**
   * Retrieve LinkedIn credentials
   */
  async getCredentials(): Promise<LinkedInCredentials | null> {
    try {
      const row = this.db.prepare(`
        SELECT email, encrypted_password, iv, salt, last_validated
        FROM linkedin_credentials
        WHERE id = 'default'
      `).get();

      if (!row) {
        return null;
      }

      // Get encryption key from keychain
      const encryptionKey = await this.getEncryptionKeyFromKeychain();
      if (!encryptionKey) {
        throw new Error('Encryption key not found in keychain');
      }

      // Derive key using PBKDF2
      const key = pbkdf2Sync(
        encryptionKey,
        row.salt,
        this.ITERATIONS,
        this.KEY_LENGTH,
        'sha256'
      );

      // Decrypt password
      const decipher = createDecipheriv(
        this.ENCRYPTION_ALGORITHM,
        key,
        row.iv
      );
      const decryptedPassword = Buffer.concat([
        decipher.update(row.encrypted_password),
        decipher.final()
      ]).toString('utf8');

      return {
        email: row.email,
        password: decryptedPassword,
        lastValidated: row.last_validated
      };
    } catch (error) {
      logger.error('Error retrieving LinkedIn credentials:', error);
      throw new Error('Failed to retrieve LinkedIn credentials');
    }
  }

  /**
   * Clear LinkedIn credentials
   */
  async clearCredentials(): Promise<void> {
    try {
      // Remove from database
      this.db.prepare(`
        DELETE FROM linkedin_credentials
        WHERE id = 'default'
      `).run();

      // Remove encryption key from keychain
      await this.keychain.deletePassword(
        this.KEYCHAIN_SERVICE,
        this.KEYCHAIN_ACCOUNT
      );

      logger.info('LinkedIn credentials cleared successfully');
    } catch (error) {
      logger.error('Error clearing LinkedIn credentials:', error);
      throw new Error('Failed to clear LinkedIn credentials');
    }
  }

  /**
   * Update last validated timestamp
   */
  async updateLastValidated(timestamp: string): Promise<void> {
    try {
      this.db.prepare(`
        UPDATE linkedin_credentials
        SET last_validated = ?, updated_at = ?
        WHERE id = 'default'
      `).run(timestamp, Date.now());
    } catch (error) {
      logger.error('Error updating last validated timestamp:', error);
      throw new Error('Failed to update last validated timestamp');
    }
  }

  private async getEncryptionKeyFromKeychain(): Promise<Buffer | null> {
    try {
      const key = await this.keychain.getPassword(
        this.KEYCHAIN_SERVICE,
        this.KEYCHAIN_ACCOUNT
      );
      return key ? Buffer.from(key, 'hex') : null;
    } catch (error) {
      logger.error('Error getting encryption key from keychain:', error);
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
    } catch (error) {
      logger.error('Error saving encryption key to keychain:', error);
      throw new Error('Failed to save encryption key to keychain');
    }
  }
} 
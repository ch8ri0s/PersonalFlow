/**
 * LinkedIn Credential Manager
 *
 * Manages secure storage and retrieval of LinkedIn OAuth tokens and session data,
 * following the same pattern as GmailCredentialManager.
 */

import * as keytar from 'keytar';
import { app } from 'electron';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { logger } from '../../../utils/logger';

const SERVICE_NAME = 'PersonalFlow-LinkedIn';
const ACCOUNT_NAME = 'linkedin-oauth';
const ENCRYPTION_ALGORITHM = 'aes-256-gcm';

export interface LinkedInStoredCredentials {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  expiry_date?: number;
  user_email?: string;
  user_name?: string;
  session_cookies?: string; // For authenticated session support
  last_connected?: string;
}

export interface LinkedInConnectionStatus {
  isConnected: boolean;
  userEmail?: string;
  userName?: string;
  lastConnected?: Date;
  tokenExpiry?: Date;
}

/**
 * Manages LinkedIn credentials with secure storage
 */
export class LinkedInCredentialManager {
  private credentials: LinkedInStoredCredentials | null = null;
  private credentialsPath: string;
  private encryptionKey: Buffer | null = null;

  constructor() {
    // Store credentials in app data directory
    const userDataPath = app.getPath('userData');
    this.credentialsPath = path.join(userDataPath, 'linkedin-credentials.enc');
  }

  /**
   * Initialize encryption key
   */
  private async initializeEncryptionKey(): Promise<Buffer> {
    if (this.encryptionKey) {
      return this.encryptionKey;
    }

    try {
      // Try to get existing key from keychain
      const storedKey = await keytar.getPassword(SERVICE_NAME, 'encryption-key');

      if (storedKey) {
        this.encryptionKey = Buffer.from(storedKey, 'hex');
        return this.encryptionKey;
      }

      // Generate new key if not exists
      this.encryptionKey = crypto.randomBytes(32);
      await keytar.setPassword(
        SERVICE_NAME,
        'encryption-key',
        this.encryptionKey.toString('hex')
      );

      logger.info('Generated new LinkedIn encryption key');
      return this.encryptionKey;
    } catch (error) {
      logger.error('Failed to initialize LinkedIn encryption key', { error });
      // Fallback to derived key from machine ID
      const machineId = app.getPath('userData');
      this.encryptionKey = crypto.scryptSync(machineId, 'linkedin-salt', 32);
      return this.encryptionKey;
    }
  }

  /**
   * Encrypt data using AES-256-GCM
   */
  private async encrypt(data: string): Promise<string> {
    const key = await this.initializeEncryptionKey();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, key, iv);

    const encrypted = Buffer.concat([
      cipher.update(data, 'utf8'),
      cipher.final()
    ]);

    const authTag = cipher.getAuthTag();

    // Combine iv + authTag + encrypted data
    const combined = Buffer.concat([iv, authTag, encrypted]);
    return combined.toString('base64');
  }

  /**
   * Decrypt data using AES-256-GCM
   */
  private async decrypt(encryptedData: string): Promise<string> {
    const key = await this.initializeEncryptionKey();
    const combined = Buffer.from(encryptedData, 'base64');

    // Extract components
    const iv = combined.slice(0, 16);
    const authTag = combined.slice(16, 32);
    const encrypted = combined.slice(32);

    const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);

    return decrypted.toString('utf8');
  }

  /**
   * Store LinkedIn credentials securely
   */
  async storeCredentials(
    tokens: any,
    userEmail?: string,
    userName?: string,
    sessionCookies?: string
  ): Promise<void> {
    try {
      const credentials: LinkedInStoredCredentials = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        expiry_date: tokens.expiry_date,
        user_email: userEmail,
        user_name: userName,
        session_cookies: sessionCookies,
        last_connected: new Date().toISOString()
      };

      // Encrypt and save to file
      const encrypted = await this.encrypt(JSON.stringify(credentials));
      await fs.writeFile(this.credentialsPath, encrypted, 'utf8');

      // Also store in keychain for quick access
      await keytar.setPassword(
        SERVICE_NAME,
        ACCOUNT_NAME,
        tokens.access_token
      );

      // Store user email separately for easy retrieval
      if (userEmail) {
        await keytar.setPassword(
          SERVICE_NAME,
          'user-email',
          userEmail
        );
      }

      this.credentials = credentials;
      logger.info('LinkedIn credentials stored successfully', {
        userEmail,
        hasRefreshToken: !!tokens.refresh_token,
        hasSessionCookies: !!sessionCookies
      });
    } catch (error) {
      logger.error('Failed to store LinkedIn credentials', { error });
      throw new Error('Failed to store LinkedIn credentials securely');
    }
  }

  /**
   * Load stored credentials
   */
  async loadStoredCredentials(): Promise<void> {
    try {
      // Check if credentials file exists
      await fs.access(this.credentialsPath);

      // Read and decrypt credentials
      const encrypted = await fs.readFile(this.credentialsPath, 'utf8');
      const decrypted = await this.decrypt(encrypted);
      this.credentials = JSON.parse(decrypted);

      logger.info('LinkedIn credentials loaded successfully', {
        userEmail: this.credentials?.user_email,
        hasSessionCookies: !!this.credentials?.session_cookies
      });
    } catch (error) {
      // File doesn't exist or decryption failed
      logger.debug('No stored LinkedIn credentials found');
      this.credentials = null;
    }
  }

  /**
   * Get current credentials
   */
  getCredentials(): LinkedInStoredCredentials | null {
    return this.credentials;
  }

  /**
   * Update specific credential fields
   */
  async updateCredentials(updates: Partial<LinkedInStoredCredentials>): Promise<void> {
    if (!this.credentials) {
      throw new Error('No credentials to update');
    }

    this.credentials = {
      ...this.credentials,
      ...updates,
      last_connected: new Date().toISOString()
    };

    // Re-save credentials
    await this.storeCredentials(
      this.credentials,
      this.credentials.user_email,
      this.credentials.user_name,
      this.credentials.session_cookies
    );
  }

  /**
   * Update session cookies
   */
  async updateSessionCookies(cookies: string): Promise<void> {
    await this.updateCredentials({ session_cookies: cookies });
    logger.info('LinkedIn session cookies updated');
  }

  /**
   * Get connection status
   */
  async getConnectionStatus(): Promise<LinkedInConnectionStatus> {
    try {
      // Try to get user email from keychain for quick check
      const userEmail = await keytar.getPassword(SERVICE_NAME, 'user-email');

      if (!userEmail && !this.credentials) {
        return {
          isConnected: false
        };
      }

      // Load credentials if not already loaded
      if (!this.credentials) {
        await this.loadStoredCredentials();
      }

      if (!this.credentials) {
        return {
          isConnected: false
        };
      }

      // Check if token is expired
      const isExpired = this.credentials.expiry_date
        ? Date.now() >= this.credentials.expiry_date
        : false;

      return {
        isConnected: !isExpired,
        userEmail: this.credentials.user_email,
        userName: this.credentials.user_name,
        lastConnected: this.credentials.last_connected
          ? new Date(this.credentials.last_connected)
          : undefined,
        tokenExpiry: this.credentials.expiry_date
          ? new Date(this.credentials.expiry_date)
          : undefined
      };
    } catch (error) {
      logger.error('Failed to get LinkedIn connection status', { error });
      return {
        isConnected: false
      };
    }
  }

  /**
   * Clear all stored credentials
   */
  async clearCredentials(): Promise<void> {
    try {
      // Clear from keychain
      await keytar.deletePassword(SERVICE_NAME, ACCOUNT_NAME);
      await keytar.deletePassword(SERVICE_NAME, 'user-email');

      // Delete credentials file
      try {
        await fs.unlink(this.credentialsPath);
      } catch (error) {
        // File might not exist
      }

      this.credentials = null;
      logger.info('LinkedIn credentials cleared successfully');
    } catch (error) {
      logger.error('Failed to clear LinkedIn credentials', { error });
      throw new Error('Failed to clear LinkedIn credentials');
    }
  }

  /**
   * Get user email if available
   */
  getUserEmail(): string | null {
    return this.credentials?.user_email || null;
  }

  /**
   * Get user name if available
   */
  getUserName(): string | null {
    return this.credentials?.user_name || null;
  }

  /**
   * Get session cookies if available
   */
  getSessionCookies(): string | null {
    return this.credentials?.session_cookies || null;
  }

  /**
   * Check if we have valid session cookies
   */
  hasValidSession(): boolean {
    return !!this.credentials?.session_cookies;
  }
}
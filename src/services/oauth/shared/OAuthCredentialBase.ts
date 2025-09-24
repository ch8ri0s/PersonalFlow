/**
 * OAuth Credential Base Manager
 * Base class for OAuth credential management using SecureStorage
 */

import { logger } from '../../../utils/logger';
import { SecureStorage } from '../../security/secureStorage';
import { OAuthTokens } from '../interfaces/IOAuthProvider';
import type BiometricAuthenticationService from '../../security/BiometricAuthenticationService';

export interface StoredOAuthCredentials extends OAuthTokens {
  userEmail?: string;
  userName?: string;
  lastUpdated?: number;
  provider?: string;
}

/**
 * Base class for OAuth credential managers
 * Provides secure storage with biometric authentication support
 */
export abstract class OAuthCredentialBase {
  protected secureStorage: SecureStorage;
  protected credentials: StoredOAuthCredentials | null = null;
  protected userEmail: string | null = null;
  protected userName: string | null = null;
  protected biometricService: BiometricAuthenticationService | null = null;
  protected readonly storageKey: string;
  protected readonly serviceName: string;
  protected readonly provider: string;

  constructor(provider: string, serviceName?: string) {
    this.provider = provider;
    this.serviceName = serviceName || `PersonalFlow-${provider}`;
    this.storageKey = `${provider.toLowerCase()}-credentials`;

    // Initialize secure storage with proper service name
    this.secureStorage = new SecureStorage({
      service: this.serviceName,
      biometricService: undefined, // Will be set later if available
    });

    logger.info(`Initialized OAuth credential manager for ${provider}`, {
      serviceName: this.serviceName,
      storageKey: this.storageKey
    });
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: BiometricAuthenticationService): void {
    this.biometricService = biometricService;

    if (this.secureStorage && biometricService) {
      this.secureStorage.setBiometricService(biometricService);
      logger.info(`Biometric service configured for ${this.provider} credential manager`);

      // Try to load stored credentials with biometric service available
      this.loadStoredCredentials()
        .then(() => {
          logger.info(`Successfully loaded credentials after setting biometric service for ${this.provider}`, {
            hasCredentials: !!this.credentials,
            userEmail: this.userEmail,
          });

          // Migrate to biometric storage if credentials exist
          if (this.credentials) {
            this.migrateToBiometricStorage();
          }
        })
        .catch((error) => {
          logger.warn(`Failed to load credentials after setting biometric service for ${this.provider}`, {
            error: error instanceof Error ? error.message : String(error)
          });
        });
    }
  }

  /**
   * Store OAuth credentials securely
   */
  async storeCredentials(
    tokens: OAuthTokens,
    userEmail?: string,
    userName?: string
  ): Promise<void> {
    try {
      const credentialsToStore: StoredOAuthCredentials = {
        ...tokens,
        userEmail: userEmail || this.userEmail || undefined,
        userName: userName || this.userName || undefined,
        lastUpdated: Date.now(),
        provider: this.provider
      };

      logger.info(`Attempting to store ${this.provider} credentials`, {
        hasSecureStorage: !!this.secureStorage,
        userEmailProvided: !!userEmail,
        userNameProvided: !!userName,
        hasBiometricService: !!this.biometricService,
      });

      // The SecureStorage already has biometric authentication if the service is set
      // No need for separate biometric storage

      // Always store in regular secure storage as backup
      await this.secureStorage.setItem(this.storageKey, JSON.stringify(credentialsToStore));

      // Update in-memory credentials
      this.credentials = credentialsToStore;
      this.userEmail = credentialsToStore.userEmail || null;
      this.userName = credentialsToStore.userName || null;

      logger.info(`✅ ${this.provider} credentials stored successfully`, {
        userEmail: this.userEmail,
        userName: this.userName,
        hasAccessToken: !!credentialsToStore.access_token,
        hasRefreshToken: !!credentialsToStore.refresh_token,
      });
    } catch (error) {
      logger.error(`Failed to store ${this.provider} credentials`, {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Load stored credentials
   */
  async loadStoredCredentials(): Promise<void> {
    try {
      logger.info(`🔄 Loading stored ${this.provider} credentials`);

      // SecureStorage will handle biometric authentication if configured

      // Fall back to regular secure storage
      logger.info(`🗂️ Attempting to load ${this.provider} credentials from secure storage`);
      const storedCredentials = await this.secureStorage.getItem(this.storageKey);

      if (storedCredentials) {
        const credentials = JSON.parse(storedCredentials) as StoredOAuthCredentials;
        this.credentials = credentials;
        this.userEmail = credentials.userEmail || null;
        this.userName = credentials.userName || null;

        logger.info(`✅ Successfully loaded ${this.provider} credentials from secure storage`, {
          userEmail: this.userEmail,
          userName: this.userName,
          hasAccessToken: !!credentials.access_token,
          hasRefreshToken: !!credentials.refresh_token,
        });
      } else {
        logger.info(`ℹ️ No stored ${this.provider} credentials found`);
      }
    } catch (error) {
      logger.error(`Failed to load ${this.provider} credentials`, {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Clear stored credentials
   */
  async clearCredentials(): Promise<void> {
    try {
      logger.info(`🗑️ Clearing ${this.provider} credentials`);

      // SecureStorage will handle credential deletion

      // Clear from regular secure storage
      await this.secureStorage.removeItem(this.storageKey);

      // Clear in-memory credentials
      this.credentials = null;
      this.userEmail = null;
      this.userName = null;

      logger.info(`✅ ${this.provider} credentials cleared successfully`);
    } catch (error) {
      logger.error(`Failed to clear ${this.provider} credentials`, {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Migrate existing credentials to biometric-protected storage
   */
  protected async migrateToBiometricStorage(): Promise<void> {
    // The SecureStorage already handles biometric authentication when configured
    // No separate migration needed
    logger.info(`${this.provider} credentials already use secure storage with biometric support`);
  }

  /**
   * Get current access token
   */
  getAccessToken(): string | null {
    return this.credentials?.access_token || null;
  }

  /**
   * Get refresh token
   */
  getRefreshToken(): string | null {
    return this.credentials?.refresh_token || null;
  }

  /**
   * Get all stored credentials
   */
  getCredentials(): StoredOAuthCredentials | null {
    return this.credentials ? { ...this.credentials } : null;
  }

  /**
   * Check if credentials are expired
   */
  isTokenExpired(): boolean {
    if (!this.credentials || !this.credentials.expiry_date) {
      return true;
    }
    return Date.now() >= this.credentials.expiry_date;
  }

  /**
   * Update token expiry
   */
  updateTokenExpiry(expiresIn: number): void {
    if (this.credentials) {
      this.credentials.expires_in = expiresIn;
      this.credentials.expiry_date = Date.now() + (expiresIn * 1000);
      this.credentials.lastUpdated = Date.now();

      // Save updated credentials
      this.storeCredentials(this.credentials).catch(error => {
        logger.error(`Failed to update token expiry for ${this.provider}`, {
          error: error instanceof Error ? error.message : String(error)
        });
      });
    }
  }

  /**
   * Get connection status
   */
  getConnectionStatus(): {
    isConnected: boolean;
    userEmail?: string;
    userName?: string;
    tokenExpiry?: Date;
    lastUpdated?: Date;
  } {
    const isConnected = !!(this.credentials && this.credentials.access_token);

    return {
      isConnected,
      userEmail: this.userEmail || undefined,
      userName: this.userName || undefined,
      tokenExpiry: this.credentials?.expiry_date
        ? new Date(this.credentials.expiry_date)
        : undefined,
      lastUpdated: this.credentials?.lastUpdated
        ? new Date(this.credentials.lastUpdated)
        : undefined
    };
  }
}
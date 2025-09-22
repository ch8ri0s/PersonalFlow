import { google } from 'googleapis';
import { logger } from '../../../utils/logger';
import { SecureStorage } from '../../security/secureStorage';
import type { GmailTokens } from '../types';

/**
 * Gmail Credential Manager - Handles credential storage and retrieval
 * Focuses on secure token management and validation
 */
export class GmailCredentialManager {
  private secureStorage: SecureStorage;
  private credentials: GmailTokens | null = null;
  private userEmail: string | null = null;
  private biometricService: any = null;

  constructor() {
    this.secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail',
      // Biometric service will be set later by service manager
      biometricService: undefined,
    });
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: any): void {
    this.biometricService = biometricService;

    // Also configure the secure storage with biometric authentication
    if (this.secureStorage && biometricService) {
      this.secureStorage.setBiometricService(biometricService);
      logger.info('Biometric service configured for Gmail credential manager');

      // Always try to load stored credentials when biometric service is set
      // This ensures we can access credentials that were stored before biometric was available
      logger.info(
        'Attempting to load credentials with biometric service available'
      );
      this.loadStoredCredentials()
        .then(() => {
          logger.info(
            'Successfully loaded credentials after setting biometric service',
            {
              hasCredentials: !!this.credentials,
              userEmail: this.userEmail,
            }
          );

          // If we loaded credentials and they exist, ensure they're also in biometric storage
          if (this.credentials) {
            this.migrateToBiometricStorage();
          }
        })
        .catch((error) => {
          logger.warn(
            'Failed to load credentials after setting biometric service',
            { error }
          );
        });
    } else {
      logger.info('Biometric service configured for Gmail credential manager');
    }
  }

  /**
   * Store credentials securely
   */
  async storeCredentials(
    tokens: GmailTokens,
    userEmail?: string
  ): Promise<void> {
    try {
      const credentialsToStore = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        scope: tokens.scope,
        token_type: tokens.token_type,
        expiry_date: tokens.expiry_date,
        userEmail: userEmail || this.userEmail,
      };

      logger.info('Attempting to store credentials...', {
        hasSecureStorage: !!this.secureStorage,
        userEmailProvided: !!userEmail,
        userEmailToStore: credentialsToStore.userEmail,
        currentUserEmail: this.userEmail,
        credentialsKeys: Object.keys(credentialsToStore),
      });

      // Store credentials - prefer biometric storage when available
      let credentialsStored = false;

      // Try biometric storage first if available
      if (this.biometricService) {
        try {
          await this.biometricService.storeCredentials(
            'gmail',
            credentialsToStore
          );
          logger.info('Credentials stored with biometric protection');
          credentialsStored = true;
        } catch (error) {
          logger.warn('Failed to store credentials with biometric protection', {
            error,
          });
        }
      }

      // Fall back to regular secure storage if biometric failed or unavailable
      if (!credentialsStored) {
        try {
          await this.secureStorage.setItem(
            'gmail-credentials',
            JSON.stringify(credentialsToStore)
          );
          logger.info('Credentials stored in secure storage successfully');
        } catch (storageError) {
          logger.error('Failed to store credentials in secure storage', {
            error:
              storageError instanceof Error
                ? storageError.message
                : String(storageError),
            stack:
              storageError instanceof Error ? storageError.stack : undefined,
          });
          throw storageError;
        }
      }

      // Store connection metadata (always in regular storage as it's not sensitive)
      const connectionInfo = {
        lastConnected: new Date().toISOString(),
        userEmail: userEmail || this.userEmail,
      };

      try {
        await this.secureStorage.setItem(
          'gmail-connection-info',
          JSON.stringify(connectionInfo)
        );
        logger.info('Connection info stored successfully');
      } catch (infoError) {
        logger.warn('Failed to store connection info', { error: infoError });
        // Don't throw for connection info failure
      }

      // Update in-memory state
      this.credentials = tokens;
      this.userEmail = userEmail || this.userEmail;

      logger.info('Gmail credentials stored securely');
    } catch (error) {
      logger.error('Failed to store Gmail credentials', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      throw new Error(
        `Failed to store authentication credentials: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Load stored credentials
   */
  async loadStoredCredentials(): Promise<void> {
    try {
      logger.info('Starting to load stored Gmail credentials', {
        hasBiometricService: !!this.biometricService,
        hasSecureStorage: !!this.secureStorage,
      });

      // Try biometric storage first if available
      if (this.biometricService) {
        try {
          logger.info('🔑 Attempting to load credentials from biometric storage');
          const biometricCreds =
            await this.biometricService.getCredentials('gmail');
          if (biometricCreds) {
            this.credentials = biometricCreds;
            this.userEmail = biometricCreds.userEmail || null;

            logger.info(
              '✅ Successfully loaded credentials from biometric storage',
              {
                userEmail: this.userEmail,
                hasAccessToken: !!biometricCreds.access_token,
                hasRefreshToken: !!biometricCreds.refresh_token,
                accessTokenPrefix: biometricCreds.access_token ? biometricCreds.access_token.substring(0, 10) + '...' : 'none',
              }
            );
            return;
          } else {
            logger.info('🔍 No credentials found in biometric storage');
          }
        } catch (error) {
          logger.warn('⚠️ Failed to load credentials from biometric storage', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      } else {
        logger.info('🔍 No biometric service available, skipping biometric storage check');
      }

      // Fall back to regular secure storage
      logger.info('🗂️ Attempting to load credentials from regular secure storage');
      const storedCredentials =
        await this.secureStorage.getItem('gmail-credentials');
      if (storedCredentials) {
        const credentials = JSON.parse(storedCredentials);
        this.credentials = credentials;
        this.userEmail = credentials.userEmail || null;

        logger.info(
          '✅ Successfully loaded credentials from regular secure storage',
          {
            userEmail: this.userEmail,
            hasAccessToken: !!this.credentials?.access_token,
            hasRefreshToken: !!this.credentials?.refresh_token,
            accessTokenPrefix: this.credentials?.access_token ? this.credentials.access_token.substring(0, 10) + '...' : 'none',
            credentialKeys: Object.keys(credentials),
          }
        );
      } else {
        logger.info('🔍 No credentials found in regular secure storage');
      }
    } catch (error) {
      logger.warn('Failed to load stored credentials', { error });
      // Continue without stored credentials
    }
  }

  /**
   * Get current credentials
   */
  getCredentials(): GmailTokens | null {
    return this.credentials;
  }

  /**
   * Get current user email
   */
  getUserEmail(): string | null {
    return this.userEmail;
  }

  /**
   * Get current access token
   */
  getAccessToken(): string | null {
    return this.credentials?.access_token || null;
  }

  /**
   * Check if token needs refresh
   */
  needsTokenRefresh(): boolean {
    if (!this.credentials?.expiry_date) return false;

    const expiryTime = new Date(this.credentials.expiry_date);
    const now = new Date();
    const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);

    return expiryTime <= fiveMinutesFromNow;
  }

  /**
   * Update credentials (after refresh)
   */
  updateCredentials(newCredentials: Partial<GmailTokens>): void {
    if (this.credentials) {
      this.credentials = { ...this.credentials, ...newCredentials };
    }
  }

  /**
   * Clear all stored credentials
   */
  async clearStoredCredentials(): Promise<void> {
    try {
      await this.secureStorage.removeItem('gmail-credentials');
      await this.secureStorage.removeItem('gmail-connection-info');

      if (this.biometricService) {
        try {
          await this.biometricService.removeCredentials('gmail');
        } catch (error) {
          logger.warn('Failed to clear biometric credentials', { error });
        }
      }

      // Clear in-memory state
      this.credentials = null;
      this.userEmail = null;

      logger.info('Cleared stored Gmail credentials');
    } catch (error) {
      logger.error('Failed to clear stored credentials', { error });
      // Don't throw - we want disconnect to succeed even if cleanup fails
    }
  }

  /**
   * Force reload credentials from storage - useful after biometric setup
   */
  async forceReloadCredentials(): Promise<void> {
    logger.info('🔄 Force reloading Gmail credentials from storage...');
    // Clear current credentials to force reload
    this.credentials = null;
    this.userEmail = null;

    // Try to load from storage
    await this.loadStoredCredentials();

    if (this.credentials) {
      const creds = this.credentials as GmailTokens;
      logger.info('✅ Successfully force-reloaded credentials', {
        userEmail: this.userEmail,
        hasAccessToken: !!creds.access_token,
        hasRefreshToken: !!creds.refresh_token,
      });
    } else {
      logger.warn('❌ No credentials found during force reload');
    }
  }

  /**
   * Get connection status for credentials
   */
  async getConnectionStatus(): Promise<{
    isConnected: boolean;
    userEmail?: string;
    lastConnected?: Date;
    tokenExpiry?: Date;
  }> {
    await this.ensureCredentialsLoaded();
    this.logConnectionStatusDebug();

    const isConnected = !!(this.credentials && this.credentials.access_token);
    this.handleMissingUserEmail(isConnected);

    const status = await this.buildConnectionStatus(isConnected);
    this.logConnectionStatusResult(status);

    return status;
  }

  private async ensureCredentialsLoaded(): Promise<void> {
    if (!this.credentials) {
      logger.info(
        '🔄 No credentials in memory, attempting to load from storage...'
      );
      try {
        await this.loadStoredCredentials();
      } catch (error) {
        logger.warn(
          'Failed to load credentials when checking connection status',
          { error }
        );
      }
    }
  }

  private logConnectionStatusDebug(): void {
    logger.info('🔍 Gmail connection status check:', {
      hasCredentials: !!this.credentials,
      hasAccessToken: !!(this.credentials?.access_token),
      userEmail: this.userEmail,
      hasBiometricService: !!this.biometricService,
      credentialKeys: this.credentials ? Object.keys(this.credentials) : [],
      credentialExpiryDate: this.credentials?.expiry_date,
      isUserEmailDefined: this.userEmail !== null && this.userEmail !== undefined,
    });
  }

  private handleMissingUserEmail(isConnected: boolean): void {
    if (isConnected && (!this.userEmail || this.userEmail === null)) {
      logger.info('🔄 Connected but missing userEmail, attempting to fetch from Google API...');
      logger.warn('Missing userEmail for connected Gmail account - may need profile refetch');
    }
  }

  private async buildConnectionStatus(isConnected: boolean): Promise<any> {
    const status: any = {
      isConnected,
      userEmail: this.userEmail || undefined,
    };

    if (this.credentials?.expiry_date) {
      status.tokenExpiry = new Date(this.credentials.expiry_date);
    }

    if (this.credentials) {
      const lastConnected = await this.getLastConnectedDate();
      if (lastConnected) {
        status.lastConnected = lastConnected;
      }
    }

    return status;
  }

  private async getLastConnectedDate(): Promise<Date | null> {
    try {
      const storedData = await this.secureStorage.getItem('gmail-connection-info');
      if (storedData) {
        const connectionInfo = JSON.parse(storedData);
        if (connectionInfo.lastConnected) {
          return new Date(connectionInfo.lastConnected);
        }
      }
    } catch (error) {
      logger.warn('Failed to read connection info', { error });
    }
    return null;
  }

  private logConnectionStatusResult(status: any): void {
    logger.info('📤 Gmail connection status result:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      tokenExpiry: status.tokenExpiry,
      lastConnected: status.lastConnected,
      statusKeys: Object.keys(status),
    });
  }

  /**
   * Validate current credentials by making a test API call
   */
  async validateCredentials(oauth2Client: any): Promise<boolean> {
    if (!this.credentials || !this.credentials.access_token) {
      return false;
    }

    try {
      // Try to make a simple API call to validate credentials
      const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
      await gmail.users.getProfile({ userId: 'me' });
      return true;
    } catch (error) {
      logger.warn('Credential validation failed', { error });
      return false;
    }
  }

  /**
   * Migrate existing credentials to biometric storage
   */
  private async migrateToBiometricStorage(): Promise<void> {
    if (!this.biometricService || !this.credentials) {
      return;
    }

    try {
      const credentialsToStore = {
        access_token: this.credentials.access_token,
        refresh_token: this.credentials.refresh_token,
        scope: this.credentials.scope,
        token_type: this.credentials.token_type,
        expiry_date: this.credentials.expiry_date,
        userEmail: this.userEmail,
      };

      await this.biometricService.storeCredentials('gmail', credentialsToStore);
      logger.info(
        'Successfully migrated Gmail credentials to biometric storage'
      );
    } catch (error) {
      logger.warn('Failed to migrate credentials to biometric storage', {
        error,
      });
    }
  }
}

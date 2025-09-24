/**
 * Secure Storage Service with Keytar and Biometric Authentication
 * Provides secure credential storage using system keychain
 * NO FALLBACK MECHANISMS - Fails explicitly if secure storage is unavailable
 */
const keytar = require('keytar');
import { logger } from '../../utils/logger';
import BiometricAuthenticationService from './BiometricAuthenticationService';

interface SecureStoreOptions {
  service: string;
  biometricService?: BiometricAuthenticationService;
  userId?: string;
}

export class SecureStorage {
  private service: string;
  private biometricService: BiometricAuthenticationService | null = null;
  private userId: string;

  constructor(options: SecureStoreOptions) {
    this.service = options.service;
    this.biometricService = options.biometricService || null;
    this.userId = options.userId || 'default-user';
  }

  /**
   * Set biometric service for authentication
   */
  setBiometricService(biometricService: BiometricAuthenticationService): void {
    this.biometricService = biometricService;
    logger.info('Biometric service configured for SecureStorage', {
      service: this.service
    });
  }

  /**
   * Set user ID for biometric authentication
   */
  setUserId(userId: string): void {
    this.userId = userId;
    logger.info('User ID set for SecureStorage biometric auth', {
      service: this.service,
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
      logger.warn('Failed to check biometric status in SecureStorage', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service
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
      logger.info('Biometric authentication required for credential access', {
        service: this.service,
        operation,
        userId: this.userId.substring(0, 8) + '...'
      });

      const result = await this.biometricService!.authenticate(
        `PersonalFlow needs biometric authentication to access your ${this.service} credentials for ${operation}.`
      );

      if (!result.success) {
        throw new Error(`Biometric authentication failed: ${result.error || 'Authentication denied'}`);
      }

      logger.info('Biometric authentication successful for credential access', {
        service: this.service,
        operation
      });
    } catch (error) {
      logger.error('Biometric authentication failed for credential access', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        operation
      });

      // No fallback - biometric failure means access denied
      throw new Error(`Biometric authentication required but failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Store credentials securely - NO FALLBACK
   * Throws error if keytar is unavailable
   */
  async setCredentials(account: string, credentials: string): Promise<void> {
    // Require biometric authentication for storing credentials
    await this.authenticateIfRequired('store credentials');

    try {
      await keytar.setPassword(this.service, account, credentials);

      // Verify the storage worked
      const verification = await keytar.getPassword(this.service, account);
      if (verification !== credentials) {
        throw new Error('Keytar storage verification failed - credential was not stored correctly');
      }

      logger.info('Credentials stored successfully with keytar (biometric protected)', {
        service: this.service,
        account,
        method: 'keytar',
        biometricProtected: await this.shouldUseBiometricAuth(),
        severity: 'info'
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to store credentials in keytar - no fallback available', {
        error: errorMessage,
        service: this.service,
        account
      });
      throw new Error(`Failed to store credentials securely: ${errorMessage}`);
    }
  }

  /**
   * Retrieve credentials - NO FALLBACK
   * Returns null if not found, throws error if keytar fails
   */
  async getCredentials(account: string): Promise<string | null> {
    // Require biometric authentication for accessing credentials
    await this.authenticateIfRequired('access credentials');

    try {
      const credentials = await keytar.getPassword(this.service, account);

      if (credentials) {
        logger.info('Credentials retrieved from keytar (biometric protected)', {
          service: this.service,
          account,
          method: 'keytar',
          biometricProtected: await this.shouldUseBiometricAuth(),
          severity: 'info'
        });
        return credentials;
      }

      // No credentials found is not an error
      return null;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to retrieve credentials from keytar - no fallback available', {
        error: errorMessage,
        service: this.service,
        account
      });
      throw new Error(`Failed to retrieve credentials securely: ${errorMessage}`);
    }
  }

  /**
   * Delete credentials from keytar
   */
  async deleteCredentials(account: string): Promise<void> {
    try {
      const existed = await keytar.getPassword(this.service, account) !== null;
      await keytar.deletePassword(this.service, account);

      if (existed) {
        logger.info('Credentials deleted successfully from keytar', {
          service: this.service,
          account,
          severity: 'info'
        });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to delete credentials from keytar', {
        error: errorMessage,
        service: this.service,
        account
      });
      throw new Error(`Failed to delete credentials: ${errorMessage}`);
    }
  }

  /**
   * Check if keytar is working
   */
  async getStorageStatus(): Promise<{
    keytar: boolean;
    activeMethod: 'keytar' | 'none';
  }> {
    try {
      const testKey = `${this.service}-test`;
      const testValue = 'test-' + Date.now();

      await keytar.setPassword(testKey, 'test-account', testValue);
      const retrieved = await keytar.getPassword(testKey, 'test-account');

      if (retrieved === testValue) {
        await keytar.deletePassword(testKey, 'test-account');
        return {
          keytar: true,
          activeMethod: 'keytar'
        };
      }

      return {
        keytar: false,
        activeMethod: 'none'
      };
    } catch {
      // Keytar test failed
      return {
        keytar: false,
        activeMethod: 'none'
      };
    }
  }

  /**
   * Store item using key-value interface (compatibility method)
   */
  async setItem(key: string, value: string): Promise<void> {
    await this.setCredentials(key, value);
  }

  /**
   * Retrieve item using key-value interface (compatibility method)
   */
  async getItem(key: string): Promise<string | null> {
    return await this.getCredentials(key);
  }

  /**
   * Remove item using key-value interface (compatibility method)
   */
  async removeItem(key: string): Promise<void> {
    await this.deleteCredentials(key);
  }
}
/**
 * Secure Storage Service with Keytar fallback and Biometric Authentication
 * Provides secure credential storage with automatic fallback to encrypted electron-store
 * and optional biometric authentication protection
 */
const keytar = require('keytar');
import Store from 'electron-store';
import { createHash } from 'crypto';
import { logger } from '../../utils/logger';
import BiometricAuthenticationService from './BiometricAuthenticationService';

interface SecureStoreOptions {
  service: string;
  fallbackKey?: string;
  biometricService?: BiometricAuthenticationService;
  userId?: string;
}

interface StoredCredential {
  data: string;
  encrypted: boolean;
  method: 'keytar' | 'electron-store';
  timestamp: number;
  version: string;
}

export class SecureStorage {
  private service: string;
  private fallbackStore: Store<any> | null = null;
  private fallbackKey: string;
  private biometricService: BiometricAuthenticationService | null = null;
  private userId: string;

  constructor(options: SecureStoreOptions) {
    this.service = options.service;
    this.fallbackKey = options.fallbackKey || this.generateFallbackKey();
    this.biometricService = options.biometricService || null;
    this.userId = options.userId || 'default-user';
    
    // Initialize electron-store as fallback
    try {
      this.fallbackStore = new Store<any>({
        name: `${this.service}-secure-fallback`,
        encryptionKey: this.fallbackKey,
        clearInvalidConfig: true
      });
    } catch (error) {
      logger.error('Failed to initialize secure storage fallback', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        context: 'SecureStorage.constructor'
      });
    }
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
      
      // In test environments or when biometric fails, allow fallback to regular storage
      // This ensures the app doesn't break if biometric auth is unavailable
      if (process.env.NODE_ENV === 'test' || process.env.DISABLE_BIOMETRIC_AUTH === 'true') {
        logger.warn('Biometric authentication failed but allowing access in test/disabled mode', {
          service: this.service,
          operation,
          nodeEnv: process.env.NODE_ENV
        });
        return;
      }
      
      throw new Error(`Biometric authentication required but failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Store credentials securely with automatic fallback and biometric protection
   */
  async setCredentials(account: string, credentials: string): Promise<void> {
    // Require biometric authentication for storing credentials
    await this.authenticateIfRequired('store credentials');

    // Try keytar first (most secure)
    try {
      await keytar.setPassword(this.service, account, credentials);
      
      // Verify the storage worked
      const verification = await keytar.getPassword(this.service, account);
      if (verification === credentials) {
        logger.info('Credentials stored successfully with keytar (biometric protected)', {
          service: this.service,
          account,
          method: 'keytar',
          biometricProtected: await this.shouldUseBiometricAuth(),
          severity: 'info'
        });
        
        // Clear any fallback storage since keytar is working
        await this.clearFallbackCredentials(account);
        return;
      } else {
        throw new Error('Keytar verification failed');
      }
    } catch (keytarError) {
      logger.error('Keytar storage failed, attempting fallback', {
        error: keytarError instanceof Error ? keytarError.message : String(keytarError),
        service: this.service,
        account
      });

      // Fallback to electron-store
      await this.setFallbackCredentials(account, credentials);
    }
  }

  /**
   * Retrieve credentials with automatic fallback checking and biometric protection
   */
  async getCredentials(account: string): Promise<string | null> {
    // Require biometric authentication for accessing credentials
    await this.authenticateIfRequired('access credentials');

    // Try keytar first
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
    } catch (keytarError) {
      logger.error('Keytar retrieval failed, trying fallback', {
        error: keytarError instanceof Error ? keytarError.message : String(keytarError),
        service: this.service,
        account
      });
    }

    // Try fallback storage
    return await this.getFallbackCredentials(account);
  }

  /**
   * Delete credentials from all storage methods
   */
  async deleteCredentials(account: string): Promise<void> {
    const errors: Error[] = [];

    // Try to delete from keytar
    try {
      await keytar.deletePassword(this.service, account);
    } catch (keytarError) {
      const error = keytarError instanceof Error ? keytarError : new Error(String(keytarError));
      errors.push(error);
      logger.error('Failed to delete credentials from keytar', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        account
      });
    }

    // Try to delete from fallback
    try {
      await this.clearFallbackCredentials(account);
    } catch (fallbackError) {
      const error = fallbackError instanceof Error ? fallbackError : new Error(String(fallbackError));
      errors.push(error);
      logger.error('Failed to delete credentials from fallback storage', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        account
      });
    }

    if (errors.length === 2) {
      throw new Error(`Failed to delete credentials from all storage methods: ${errors.map(e => e.message).join(', ')}`);
    }

    logger.info('Credentials deleted successfully', {
      service: this.service,
      account,
      severity: 'info',
      keytarErrors: errors.length > 0 ? errors[0].message : null
    });
  }

  /**
   * Check which storage method is currently working
   */
  async getStorageStatus(): Promise<{
    keytar: boolean;
    fallback: boolean;
    activeMethod: 'keytar' | 'fallback' | 'none';
  }> {
    let keytarWorking = false;
    let fallbackWorking = false;

    // Test keytar
    try {
      const testKey = `${this.service}-test`;
      const testValue = 'test-' + Date.now();
      
      await keytar.setPassword(testKey, 'test-account', testValue);
      const retrieved = await keytar.getPassword(testKey, 'test-account');
      
      if (retrieved === testValue) {
        keytarWorking = true;
        await keytar.deletePassword(testKey, 'test-account');
      }
    } catch (error) {
      // Keytar not working
    }

    // Test fallback
    try {
      if (this.fallbackStore) {
        const testKey = 'test-fallback';
        const testValue = 'test-' + Date.now();
        
        (this.fallbackStore as any).set(testKey, testValue);
        const retrieved = (this.fallbackStore as any).get(testKey);
        
        if (retrieved === testValue) {
          fallbackWorking = true;
          (this.fallbackStore as any).delete(testKey);
        }
      }
    } catch (error) {
      // Fallback not working
    }

    let activeMethod: 'keytar' | 'fallback' | 'none' = 'none';
    if (keytarWorking) {
      activeMethod = 'keytar';
    } else if (fallbackWorking) {
      activeMethod = 'fallback';
    }

    return {
      keytar: keytarWorking,
      fallback: fallbackWorking,
      activeMethod
    };
  }

  /**
   * Store credentials in electron-store fallback
   */
  private async setFallbackCredentials(account: string, credentials: string): Promise<void> {
    if (!this.fallbackStore) {
      throw new Error('Fallback storage not available');
    }

    try {
      const storedData: StoredCredential = {
        data: credentials,
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0'
      };

      (this.fallbackStore as any).set(account, storedData);
      
      // Verify the storage
      const verification = (this.fallbackStore as any).get(account) as StoredCredential;
      if (verification?.data !== credentials) {
        throw new Error('Fallback storage verification failed');
      }

      logger.info('Credentials stored successfully with fallback', {
        service: this.service,
        account,
        method: 'electron-store',
        severity: 'info'
      });
    } catch (error) {
      logger.error('Fallback storage failed', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        account
      });
      throw new Error('All secure storage methods failed');
    }
  }

  /**
   * Retrieve credentials from electron-store fallback
   */
  private async getFallbackCredentials(account: string): Promise<string | null> {
    if (!this.fallbackStore) {
      return null;
    }

    try {
      const storedData = (this.fallbackStore as any).get(account) as StoredCredential;
      if (storedData?.data) {
        logger.info('Credentials retrieved from fallback storage', {
          service: this.service,
          account,
          method: storedData.method || 'electron-store',
          severity: 'info'
        });
        return storedData.data;
      }
    } catch (error) {
      logger.error('Fallback credential retrieval failed', {
        error: error instanceof Error ? error.message : String(error),
        service: this.service,
        account
      });
    }

    return null;
  }

  /**
   * Clear credentials from fallback storage
   */
  private async clearFallbackCredentials(account: string): Promise<void> {
    if (this.fallbackStore && (this.fallbackStore as any).has(account)) {
      (this.fallbackStore as any).delete(account);
    }
  }

  /**
   * Generate a fallback encryption key based on the service name
   */
  private generateFallbackKey(): string {
    // Create a deterministic but secure key based on service name
    const hash = createHash('sha256');
    hash.update(this.service + '-secure-storage-key');
    return hash.digest('hex');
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
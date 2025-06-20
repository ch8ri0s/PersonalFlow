/**
 * Secure Storage Service with Keytar fallback
 * Provides secure credential storage with automatic fallback to encrypted electron-store
 */
import keytar from 'keytar';
import Store from 'electron-store';
import { createHash } from 'crypto';
import { logError } from '../utils/logger';

interface SecureStoreOptions {
  service: string;
  fallbackKey?: string;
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
  private fallbackStore: Store | null = null;
  private fallbackKey: string;

  constructor(options: SecureStoreOptions) {
    this.service = options.service;
    this.fallbackKey = options.fallbackKey || this.generateFallbackKey();
    
    // Initialize electron-store as fallback
    try {
      this.fallbackStore = new Store({
        name: `${this.service}-secure-fallback`,
        encryptionKey: this.fallbackKey,
        clearInvalidConfig: true
      });
    } catch (error) {
      logError('Failed to initialize secure storage fallback', error, {
        service: this.service,
        context: 'SecureStorage.constructor'
      });
    }
  }

  /**
   * Store credentials securely with automatic fallback
   */
  async setCredentials(account: string, credentials: string): Promise<void> {
    // Try keytar first (most secure)
    try {
      await keytar.setPassword(this.service, account, credentials);
      
      // Verify the storage worked
      const verification = await keytar.getPassword(this.service, account);
      if (verification === credentials) {
        logError('Credentials stored successfully with keytar', new Error('Storage success'), {
          service: this.service,
          account,
          method: 'keytar',
          severity: 'info'
        });
        
        // Clear any fallback storage since keytar is working
        await this.clearFallbackCredentials(account);
        return;
      } else {
        throw new Error('Keytar verification failed');
      }
    } catch (keytarError) {
      logError('Keytar storage failed, attempting fallback', keytarError, {
        service: this.service,
        account,
        keytarError: keytarError instanceof Error ? keytarError.message : String(keytarError)
      });

      // Fallback to electron-store
      await this.setFallbackCredentials(account, credentials);
    }
  }

  /**
   * Retrieve credentials with automatic fallback checking
   */
  async getCredentials(account: string): Promise<string | null> {
    // Try keytar first
    try {
      const credentials = await keytar.getPassword(this.service, account);
      if (credentials) {
        logError('Credentials retrieved from keytar', new Error('Retrieval success'), {
          service: this.service,
          account,
          method: 'keytar',
          severity: 'info'
        });
        return credentials;
      }
    } catch (keytarError) {
      logError('Keytar retrieval failed, trying fallback', keytarError, {
        service: this.service,
        account,
        keytarError: keytarError instanceof Error ? keytarError.message : String(keytarError)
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
      logError('Failed to delete credentials from keytar', error, {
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
      logError('Failed to delete credentials from fallback storage', error, {
        service: this.service,
        account
      });
    }

    if (errors.length === 2) {
      throw new Error(`Failed to delete credentials from all storage methods: ${errors.map(e => e.message).join(', ')}`);
    }

    logError('Credentials deleted successfully', new Error('Deletion success'), {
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
        
        this.fallbackStore.set(testKey, testValue);
        const retrieved = this.fallbackStore.get(testKey);
        
        if (retrieved === testValue) {
          fallbackWorking = true;
          this.fallbackStore.delete(testKey);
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

      this.fallbackStore.set(account, storedData);
      
      // Verify the storage
      const verification = this.fallbackStore.get(account) as StoredCredential;
      if (verification?.data !== credentials) {
        throw new Error('Fallback storage verification failed');
      }

      logError('Credentials stored successfully with fallback', new Error('Fallback storage success'), {
        service: this.service,
        account,
        method: 'electron-store',
        severity: 'info'
      });
    } catch (error) {
      logError('Fallback storage failed', error, {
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
      const storedData = this.fallbackStore.get(account) as StoredCredential;
      if (storedData?.data) {
        logError('Credentials retrieved from fallback storage', new Error('Fallback retrieval success'), {
          service: this.service,
          account,
          method: storedData.method || 'electron-store',
          severity: 'info'
        });
        return storedData.data;
      }
    } catch (error) {
      logError('Fallback credential retrieval failed', error, {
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
    if (this.fallbackStore && this.fallbackStore.has(account)) {
      this.fallbackStore.delete(account);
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
} 
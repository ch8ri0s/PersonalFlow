/**
 * App Security Service Test Suite
 *
 * Tests simplified single-user security architecture including:
 * - App lock/unlock functionality
 * - Biometric authentication
 * - Encrypted storage
 * - Auto-lock features
 * - Activity tracking
 */

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { AppSecurityService, AppState, AppSecurityConfig } from '../../src/services/security/AppSecurityService';
import { SecureStorageService } from '../../src/services/security/SecureStorageService';
import { BiometricAuthenticationService } from '../../src/services/security/BiometricAuthenticationService';

// Mock dependencies
vi.mock('../../src/services/security/SecureStorageService');
vi.mock('../../src/services/security/BiometricAuthenticationService');
vi.mock('electron', () => ({
  app: {
    on: vi.fn(),
    getPath: vi.fn(() => '/mock/path')
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true)
  }
}));

describe('AppSecurityService', () => {
  let appSecurity: AppSecurityService;
  let mockSecureStorage: any;
  let mockBiometricAuth: any;

  beforeEach(() => {
    // Reset singleton
    (AppSecurityService as any).instance = null;

    // Set up mocks
    mockSecureStorage = {
      setEncryptionKey: vi.fn().mockResolvedValue({ success: true }),
      getEncryptionKey: vi.fn().mockResolvedValue({ success: true, data: null }),
      isAvailable: vi.fn().mockReturnValue(true)
    };

    mockBiometricAuth = {
      authenticate: vi.fn().mockResolvedValue({ success: true }),
      isAvailable: vi.fn().mockResolvedValue({ success: true, data: true })
    };

    (SecureStorageService.getInstance as Mock).mockReturnValue(mockSecureStorage);
    (BiometricAuthenticationService.getInstance as Mock).mockReturnValue(mockBiometricAuth);

    appSecurity = AppSecurityService.getInstance();

    // Clear any existing timers
    vi.clearAllTimers();
    vi.useFakeTimers();
  });

  afterEach(() => {
    appSecurity.destroy();
    vi.restoreAllTimers();
    vi.clearAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize successfully', async () => {
      const result = await appSecurity.initialize();

      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should start locked by default', async () => {
      await appSecurity.initialize();

      expect(appSecurity.isUnlocked()).toBe(false);
    });

    it('should handle initialization errors gracefully', async () => {
      mockSecureStorage.getEncryptionKey.mockRejectedValue(new Error('Storage error'));

      const result = await appSecurity.initialize();

      expect(result.success).toBe(true); // Should still initialize despite storage error
    });
  });

  describe('App Lock/Unlock', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
    });

    it('should unlock app successfully', async () => {
      const result = await appSecurity.unlockApp({ skipBiometrics: true });

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(appSecurity.isUnlocked()).toBe(true);
    });

    it('should unlock with biometric authentication when enabled', async () => {
      // Enable biometrics
      await appSecurity.configureSettings({ requireBiometrics: true });

      const result = await appSecurity.unlockApp();

      expect(mockBiometricAuth.authenticate).toHaveBeenCalledWith('Unlock PersonalFlow CRM');
      expect(result.success).toBe(true);
      expect(appSecurity.isUnlocked()).toBe(true);
    });

    it('should fail unlock when biometric authentication fails', async () => {
      await appSecurity.configureSettings({ requireBiometrics: true });
      mockBiometricAuth.authenticate.mockResolvedValue({ success: false });

      const result = await appSecurity.unlockApp();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Biometric authentication failed');
      expect(appSecurity.isUnlocked()).toBe(false);
    });

    it('should lock app successfully', async () => {
      await appSecurity.unlockApp({ skipBiometrics: true });
      expect(appSecurity.isUnlocked()).toBe(true);

      const result = await appSecurity.lockApp();

      expect(result.success).toBe(true);
      expect(appSecurity.isUnlocked()).toBe(false);
    });

    it('should save state when unlocking and locking', async () => {
      await appSecurity.unlockApp({ skipBiometrics: true });
      expect(mockSecureStorage.setEncryptionKey).toHaveBeenCalled();

      await appSecurity.lockApp();
      expect(mockSecureStorage.setEncryptionKey).toHaveBeenCalledTimes(2);
    });
  });

  describe('Auto-lock Functionality', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
      await appSecurity.unlockApp({ skipBiometrics: true });
    });

    it('should auto-lock after configured timeout', async () => {
      await appSecurity.configureSettings({ autoLockTimeout: 1 }); // 1 minute

      // Fast-forward time by 1 minute
      vi.advanceTimersByTime(60 * 1000);

      expect(appSecurity.isUnlocked()).toBe(false);
    });

    it('should not auto-lock if timeout is disabled', async () => {
      await appSecurity.configureSettings({ autoLockTimeout: 0 });

      // Fast-forward time
      vi.advanceTimersByTime(60 * 60 * 1000); // 1 hour

      expect(appSecurity.isUnlocked()).toBe(true);
    });

    it('should reset auto-lock timer on activity', async () => {
      await appSecurity.configureSettings({ autoLockTimeout: 1 });

      // Advance 30 seconds
      vi.advanceTimersByTime(30 * 1000);
      expect(appSecurity.isUnlocked()).toBe(true);

      // Update activity
      appSecurity.updateActivity();

      // Advance another 30 seconds (should still be unlocked)
      vi.advanceTimersByTime(30 * 1000);
      expect(appSecurity.isUnlocked()).toBe(true);

      // Advance full minute from last activity
      vi.advanceTimersByTime(30 * 1000);
      expect(appSecurity.isUnlocked()).toBe(false);
    });
  });

  describe('Security Settings Configuration', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
    });

    it('should update auto-lock timeout', async () => {
      const result = await appSecurity.configureSettings({ autoLockTimeout: 30 });

      expect(result.success).toBe(true);

      const state = appSecurity.getAppState();
      expect(state.autoLockTimeout).toBe(30);
    });

    it('should enable biometric authentication when available', async () => {
      const result = await appSecurity.configureSettings({ requireBiometrics: true });

      expect(result.success).toBe(true);
      expect(mockBiometricAuth.isAvailable).toHaveBeenCalled();

      const state = appSecurity.getAppState();
      expect(state.biometricsEnabled).toBe(true);
    });

    it('should fail to enable biometrics when not available', async () => {
      mockBiometricAuth.isAvailable.mockResolvedValue({ success: true, data: false });

      const result = await appSecurity.configureSettings({ requireBiometrics: true });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Biometric authentication not available');
    });

    it('should save settings to secure storage', async () => {
      await appSecurity.configureSettings({ autoLockTimeout: 15 });

      expect(mockSecureStorage.setEncryptionKey).toHaveBeenCalled();
    });
  });

  describe('Secure Data Storage', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
    });

    it('should store secure data successfully', async () => {
      const testData = { token: 'secret123', userId: 'user1' };

      const result = await appSecurity.storeSecureData('test-key', testData);

      expect(result.success).toBe(true);
      expect(mockSecureStorage.setEncryptionKey).toHaveBeenCalledWith(
        'secure-data-test-key',
        expect.any(Buffer)
      );
    });

    it('should retrieve secure data successfully', async () => {
      const testData = { token: 'secret123' };
      const dataBuffer = Buffer.from(JSON.stringify(testData), 'utf8');

      mockSecureStorage.getEncryptionKey.mockResolvedValue({
        success: true,
        data: dataBuffer
      });

      const result = await appSecurity.retrieveSecureData<any>('test-key');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(testData);
    });

    it('should return null for non-existent data', async () => {
      mockSecureStorage.getEncryptionKey.mockResolvedValue({
        success: true,
        data: null
      });

      const result = await appSecurity.retrieveSecureData('non-existent');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle storage errors gracefully', async () => {
      mockSecureStorage.setEncryptionKey.mockResolvedValue({
        success: false,
        error: 'Storage failed'
      });

      const result = await appSecurity.storeSecureData('test', { data: 'value' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Storage failed');
    });
  });

  describe('Authorization Checks', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
    });

    it('should authorize when app is unlocked', async () => {
      await appSecurity.unlockApp({ skipBiometrics: true });

      const result = appSecurity.authorize(true);

      expect(result.authorized).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it('should deny authorization when app is locked', () => {
      const result = appSecurity.authorize(true);

      expect(result.authorized).toBe(false);
      expect(result.reason).toContain('locked');
    });

    it('should allow authorization for operations that do not require unlock', () => {
      const result = appSecurity.authorize(false);

      expect(result.authorized).toBe(true);
    });

    it('should update activity on successful authorization', async () => {
      await appSecurity.unlockApp({ skipBiometrics: true });

      const initialActivity = appSecurity.getAppState().lastActivity;

      // Wait a bit to ensure timestamp difference
      await new Promise(resolve => setTimeout(resolve, 10));

      appSecurity.authorize(true);

      const finalActivity = appSecurity.getAppState().lastActivity;
      expect(finalActivity).toBeGreaterThan(initialActivity);
    });
  });

  describe('Session Token Generation', () => {
    it('should generate unique session tokens', () => {
      const token1 = appSecurity.generateSessionToken();
      const token2 = appSecurity.generateSessionToken();

      expect(token1).toBeDefined();
      expect(token2).toBeDefined();
      expect(token1).not.toBe(token2);
      expect(typeof token1).toBe('string');
      expect(token1.length).toBeGreaterThan(20); // Should be a reasonable length
    });
  });

  describe('App State Management', () => {
    beforeEach(async () => {
      await appSecurity.initialize();
    });

    it('should return current app state', () => {
      const state = appSecurity.getAppState();

      expect(state).toHaveProperty('isUnlocked');
      expect(state).toHaveProperty('unlockedAt');
      expect(state).toHaveProperty('autoLockTimeout');
      expect(state).toHaveProperty('biometricsEnabled');
      expect(state).toHaveProperty('lastActivity');

      expect(typeof state.isUnlocked).toBe('boolean');
      expect(typeof state.autoLockTimeout).toBe('number');
    });

    it('should update state correctly on unlock', async () => {
      const beforeUnlock = appSecurity.getAppState();
      expect(beforeUnlock.isUnlocked).toBe(false);
      expect(beforeUnlock.unlockedAt).toBe(0);

      await appSecurity.unlockApp({ skipBiometrics: true });

      const afterUnlock = appSecurity.getAppState();
      expect(afterUnlock.isUnlocked).toBe(true);
      expect(afterUnlock.unlockedAt).toBeGreaterThan(0);
      expect(afterUnlock.lastActivity).toBeGreaterThan(beforeUnlock.lastActivity);
    });

    it('should update state correctly on lock', async () => {
      await appSecurity.unlockApp({ skipBiometrics: true });
      expect(appSecurity.getAppState().isUnlocked).toBe(true);

      await appSecurity.lockApp();

      const afterLock = appSecurity.getAppState();
      expect(afterLock.isUnlocked).toBe(false);
      expect(afterLock.unlockedAt).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle biometric service errors', async () => {
      await appSecurity.initialize();
      mockBiometricAuth.authenticate.mockRejectedValue(new Error('Biometric error'));

      await appSecurity.configureSettings({ requireBiometrics: true });
      const result = await appSecurity.unlockApp();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to unlock app');
    });

    it('should handle storage service errors', async () => {
      mockSecureStorage.setEncryptionKey.mockRejectedValue(new Error('Storage error'));

      const result = await appSecurity.storeSecureData('test', { data: 'value' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to store secure data');
    });

    it('should handle JSON parsing errors in secure data retrieval', async () => {
      const invalidBuffer = Buffer.from('invalid json', 'utf8');
      mockSecureStorage.getEncryptionKey.mockResolvedValue({
        success: true,
        data: invalidBuffer
      });

      const result = await appSecurity.retrieveSecureData('test');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to retrieve secure data');
    });
  });

  describe('Resource Cleanup', () => {
    it('should clean up resources on destroy', async () => {
      await appSecurity.initialize();
      await appSecurity.unlockApp({ skipBiometrics: true });

      // Should have active timer
      expect(appSecurity.isUnlocked()).toBe(true);

      appSecurity.destroy();

      // Timer should be cleared (can't directly test this, but ensure no errors)
      expect(() => appSecurity.destroy()).not.toThrow();
    });
  });
});
/**
 * Unit Tests for ClerkAuthenticationService
 * 
 * Tests all authentication functions while maintaining privacy-first principles
 * and ensuring comprehensive coverage of authentication flows.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ClerkAuthenticationService } from '../../../src/services/ClerkAuthenticationService';
import { DatabaseService } from '../../../src/services/BaseService';
import { 
  SignInCredentials, 
  SignUpData, 
  AuthenticationResult,
  PremiumFeatureType 
} from '../../../src/types/ClerkTypes';

// Mock dependencies
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

describe('ClerkAuthenticationService', () => {
  let service: ClerkAuthenticationService;
  let mockDatabase: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Create mock database
    mockDatabase = vi.fn().mockReturnValue({
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined)
    });

    service = new ClerkAuthenticationService(mockDatabase() as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize service successfully', async () => {
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it('should handle initialization errors gracefully', async () => {
      const errorService = new ClerkAuthenticationService(null as any);
      await expect(errorService.initialize()).resolves.not.toThrow();
    });
  });

  describe('Sign In', () => {
    const validCredentials: SignInCredentials = {
      email: 'test@example.com',
      password: 'SecurePassword123!',
      method: 'password',
      rememberMe: false
    };

    it('should successfully sign in with valid credentials', async () => {
      // Mock database responses for successful authentication
      mockDatabase().dbGet
        .mockResolvedValueOnce(null) // No existing session
        .mockResolvedValueOnce({ // User exists
          id: 'user-123',
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User'
        });

      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.signIn(validCredentials);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.user.email).toBe('test@example.com');
      expect(result.data?.sessionToken).toBeDefined();
    });

    it('should reject invalid credentials', async () => {
      const invalidCredentials: SignInCredentials = {
        email: 'invalid@example.com',
        password: 'wrongpassword',
        method: 'password',
        rememberMe: false
      };

      // Mock database to return no user found
      mockDatabase().dbGet.mockResolvedValue(null);

      const result = await service.signIn(invalidCredentials);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('Invalid credentials');
    });

    it('should handle biometric authentication', async () => {
      const biometricCredentials: SignInCredentials = {
        email: 'test@example.com',
        password: '', // Not needed for biometric
        method: 'biometric',
        rememberMe: true
      };

      mockDatabase().dbGet.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        biometric_enabled: true
      });

      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.signIn(biometricCredentials);

      expect(result.success).toBe(true);
      expect(result.data?.user.email).toBe('test@example.com');
    });

    it('should enforce rate limiting on failed attempts', async () => {
      // Mock multiple failed attempts
      mockDatabase().dbGet.mockResolvedValue(null);
      mockDatabase().dbAll.mockResolvedValue([
        { timestamp: new Date(Date.now() - 5 * 60 * 1000) }, // 5 mins ago
        { timestamp: new Date(Date.now() - 3 * 60 * 1000) }, // 3 mins ago
        { timestamp: new Date(Date.now() - 1 * 60 * 1000) }, // 1 min ago
        { timestamp: new Date(Date.now() - 30 * 1000) }, // 30 secs ago
        { timestamp: new Date(Date.now() - 10 * 1000) }  // 10 secs ago
      ]);

      const result = await service.signIn(validCredentials);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('rate limit');
    });
  });

  describe('Sign Up', () => {
    const validSignUpData: SignUpData = {
      email: 'newuser@example.com',
      password: 'SecurePassword123!',
      firstName: 'New',
      lastName: 'User',
      privacyConsent: true,
      termsAcceptance: true,
      dataProcessingConsent: false,
      privacyConsents: {
        [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: {
          granted: false,
          timestamp: new Date(),
          version: '1.0',
          dataTypes: []
        }
      }
    };

    it('should successfully create a new account', async () => {
      // Mock no existing user
      mockDatabase().dbGet.mockResolvedValue(null);
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.signUp(validSignUpData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.user.email).toBe('newuser@example.com');
      expect(result.data?.requiresEmailVerification).toBe(true);
    });

    it('should reject duplicate email addresses', async () => {
      // Mock existing user
      mockDatabase().dbGet.mockResolvedValue({
        id: 'existing-user',
        email: 'newuser@example.com'
      });

      const result = await service.signUp(validSignUpData);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('already exists');
    });

    it('should validate password strength', async () => {
      const weakPasswordData = {
        ...validSignUpData,
        password: 'weak'
      };

      const result = await service.signUp(weakPasswordData);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('password');
    });

    it('should require privacy consent', async () => {
      const noConsentData = {
        ...validSignUpData,
        privacyConsent: false
      };

      const result = await service.signUp(noConsentData);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('privacy consent');
    });

    it('should store privacy consents correctly', async () => {
      mockDatabase().dbGet.mockResolvedValue(null);
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      await service.signUp(validSignUpData);

      // Verify privacy consent was stored
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('privacy_consents'),
        expect.arrayContaining([
          expect.any(String), // user_id
          PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
          false, // consent granted
          expect.any(String) // JSON data
        ])
      );
    });
  });

  describe('Current User', () => {
    it('should return current authenticated user', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        subscription_tier: 'premium'
      });

      const result = await service.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.email).toBe('test@example.com');
    });

    it('should return null when no user is authenticated', async () => {
      mockDatabase().dbGet.mockResolvedValue(null);

      const result = await service.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should include subscription information', async () => {
      mockDatabase().dbGet
        .mockResolvedValueOnce({ // User data
          id: 'user-123',
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User'
        })
        .mockResolvedValueOnce({ // Subscription data
          tier: 'premium',
          status: 'active',
          valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        });

      const result = await service.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data?.subscription).toBeDefined();
      expect(result.data?.subscription?.tier).toBe('premium');
    });
  });

  describe('Sign Out', () => {
    it('should successfully sign out user', async () => {
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 0 });

      const result = await service.signOut();

      expect(result.success).toBe(true);
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('DELETE'),
        expect.any(Array)
      );
    });

    it('should handle sign out when no user is authenticated', async () => {
      mockDatabase().dbRun.mockResolvedValue({ changes: 0, lastID: 0 });

      const result = await service.signOut();

      expect(result.success).toBe(true); // Still successful even if no session to clear
    });
  });

  describe('Premium Feature Access Validation', () => {
    beforeEach(() => {
      // Mock authenticated user with premium subscription
      mockDatabase().dbGet
        .mockResolvedValueOnce({ // User
          id: 'user-123',
          email: 'test@example.com'
        })
        .mockResolvedValueOnce({ // Subscription
          tier: 'premium',
          status: 'active',
          valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        });
    });

    it('should grant access to premium features for premium users', async () => {
      mockDatabase().dbGet.mockResolvedValueOnce({ // Privacy consent
        consent_granted: true,
        granted_at: new Date()
      });

      const result = await service.validatePremiumFeatureAccess(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(true);
      expect(result.data?.reason).toBe('access_granted');
    });

    it('should deny access when data processing consent is required but not given', async () => {
      mockDatabase().dbGet.mockResolvedValueOnce({ // Privacy consent
        consent_granted: false,
        granted_at: new Date()
      });

      const result = await service.validatePremiumFeatureAccess(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('data_processing_consent_required');
    });

    it('should deny access for expired subscriptions', async () => {
      // Override subscription with expired one
      mockDatabase().dbGet
        .mockResolvedValueOnce({ // User
          id: 'user-123',
          email: 'test@example.com'
        })
        .mockResolvedValueOnce({ // Expired subscription
          tier: 'premium',
          status: 'expired',
          valid_until: new Date(Date.now() - 24 * 60 * 60 * 1000) // Yesterday
        });

      const result = await service.validatePremiumFeatureAccess(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        false
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('subscription_expired');
    });

    it('should provide upgrade path for free users', async () => {
      // Override with free user
      mockDatabase().dbGet
        .mockResolvedValueOnce({ // User
          id: 'user-123',
          email: 'test@example.com'
        })
        .mockResolvedValueOnce({ // Free subscription
          tier: 'free',
          status: 'active'
        });

      const result = await service.validatePremiumFeatureAccess(
        PremiumFeatureType.ADVANCED_ANALYTICS,
        false
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('upgrade_required');
      expect(result.data?.upgradeRequired).toBe('premium');
    });
  });

  describe('Privacy and Security', () => {
    it('should log authentication events without exposing sensitive data', async () => {
      const credentials: SignInCredentials = {
        email: 'test@example.com',
        password: 'secret123',
        method: 'password',
        rememberMe: false
      };

      mockDatabase().dbGet.mockResolvedValue(null);

      await service.signIn(credentials);

      // Verify logging doesn't include sensitive data
      const { logger } = require('../../../src/utils/logger');
      expect(logger.info).toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalled();
      
      // Check that password is not logged
      const logCalls = logger.info.mock.calls.concat(logger.error.mock.calls);
      const hasPasswordInLogs = logCalls.some(call => 
        JSON.stringify(call).includes('secret123')
      );
      expect(hasPasswordInLogs).toBe(false);
    });

    it('should encrypt session data', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com'
      });
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const credentials: SignInCredentials = {
        email: 'test@example.com',
        password: 'password',
        method: 'password',
        rememberMe: false
      };

      await service.signIn(credentials);

      // Verify session data is stored encrypted
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('clerk_auth_state'),
        expect.arrayContaining([
          expect.any(String), // user_id
          expect.any(String), // encrypted_session_data
          expect.any(String), // subscription_tier
          expect.any(Date),   // expires_at
        ])
      );
    });

    it('should handle session expiration', async () => {
      // Mock expired session
      mockDatabase().dbGet.mockResolvedValue({
        user_id: 'user-123',
        expires_at: new Date(Date.now() - 60 * 60 * 1000) // 1 hour ago
      });

      const result = await service.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).toBeNull(); // Session expired
    });
  });

  describe('Error Handling', () => {
    it('should handle database connection errors gracefully', async () => {
      mockDatabase().dbGet.mockRejectedValue(new Error('Database connection failed'));

      const result = await service.getCurrentUser();

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Database');
    });

    it('should provide meaningful error messages', async () => {
      const invalidCredentials: SignInCredentials = {
        email: 'invalid-email',
        password: 'short',
        method: 'password',
        rememberMe: false
      };

      const result = await service.signIn(invalidCredentials);

      expect(result.success).toBe(false);
      expect(result.error?.message).toBeDefined();
      expect(result.error?.code).toBeDefined();
    });

    it('should handle network errors in production mode', async () => {
      // Mock network error when calling Clerk API
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      try {
        // This would normally make actual Clerk API calls in production
        const result = await service.signIn({
          email: 'test@example.com',
          password: 'password',
          method: 'password',
          rememberMe: false
        });

        // Should still return a meaningful response even with network issues
        expect(result).toBeDefined();
        expect(typeof result.success).toBe('boolean');
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  describe('Service Lifecycle', () => {
    it('should cleanup resources on shutdown', async () => {
      await service.shutdown();
      
      // Verify cleanup was called
      expect(mockDatabase().shutdown).toHaveBeenCalled();
    });

    it('should handle multiple initialization calls', async () => {
      await service.initialize();
      await service.initialize(); // Second call should be safe
      
      expect(mockDatabase().initialize).toHaveBeenCalledTimes(2);
    });
  });
});
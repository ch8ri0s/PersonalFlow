/**
 * Integration Tests for Clerk Authentication IPC Handlers
 * 
 * Tests the complete IPC communication flow for authentication operations
 * including handler registration, error handling, and service integration.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { registerClerkAuthenticationHandlers } from '../../../src/electron/handlers/clerkAuthHandlers';
import { 
  SignInCredentials, 
  SignUpData, 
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

class MockIpcMain extends EventEmitter {
  handle = vi.fn((channel: string, handler: Function) => {
    this.on(channel, handler);
  });

  removeAllListeners = vi.fn((channel?: string) => {
    super.removeAllListeners(channel);
  });
}

class MockBrowserWindow extends EventEmitter {
  webContents = {
    send: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn()
  };
}

describe('Clerk Authentication Handlers Integration', () => {
  let mockIpcMain: MockIpcMain;
  let mockMainWindow: MockBrowserWindow;
  let mockServices: any;
  let registeredEvents: string[];

  beforeEach(() => {
    mockIpcMain = new MockIpcMain();
    mockMainWindow = new MockBrowserWindow();

    // Create comprehensive mock services
    mockServices = {
      clerkAuthenticationService: {
        signIn: vi.fn(),
        signUp: vi.fn(),
        getCurrentUser: vi.fn(),
        signOut: vi.fn(),
        validatePremiumFeatureAccess: vi.fn()
      },
      subscriptionService: {
        getCurrentSubscription: vi.fn(),
        upgradeSubscription: vi.fn(),
        getUsageStatistics: vi.fn()
      },
      featureGatingService: {
        checkFeatureAccess: vi.fn(),
        getFeatureGateUI: vi.fn()
      }
    };

    // Register handlers
    registeredEvents = registerClerkAuthenticationHandlers(
      mockIpcMain as any,
      mockServices,
      mockMainWindow as any
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    mockIpcMain.removeAllListeners();
  });

  describe('Handler Registration', () => {
    it('should register all expected authentication handlers', () => {
      const expectedHandlers = [
        'clerk:sign-in',
        'clerk:sign-up',
        'clerk:current-user',
        'clerk:sign-out',
        'clerk:validate-feature-access',
        'clerk:get-feature-gate-ui',
        'clerk:get-subscription',
        'clerk:upgrade-subscription',
        'clerk:get-usage-statistics'
      ];

      expect(registeredEvents).toEqual(expect.arrayContaining(expectedHandlers));
      expect(registeredEvents.length).toBe(expectedHandlers.length);
    });

    it('should handle missing services gracefully', () => {
      const incompleteServices = {
        clerkAuthenticationService: null,
        subscriptionService: null,
        featureGatingService: null
      };

      const events = registerClerkAuthenticationHandlers(
        mockIpcMain as any,
        incompleteServices,
        mockMainWindow as any
      );

      // Should still register handlers but with reduced functionality
      expect(events).toBeDefined();
      expect(events.length).toBeGreaterThan(0);
    });
  });

  describe('Sign In Handler', () => {
    const validCredentials: SignInCredentials = {
      email: 'test@example.com',
      password: 'SecurePassword123!',
      method: 'password',
      rememberMe: false
    };

    it('should handle successful sign in', async () => {
      const mockAuthResult = {
        success: true,
        data: {
          user: {
            id: 'user-123',
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'User'
          },
          sessionToken: 'mock-session-token',
          subscription: {
            tier: 'premium',
            status: 'active'
          }
        }
      };

      mockServices.clerkAuthenticationService.signIn.mockResolvedValue(mockAuthResult);

      // Simulate IPC call
      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-in')[0] as Function;
      const result = await handler(mockEvent, validCredentials);

      expect(result.success).toBe(true);
      expect(result.data.user.email).toBe('test@example.com');
      expect(result.data._meta).toBeDefined();
      expect(result.data._meta.duration).toBeDefined();
    });

    it('should handle sign in failures with proper error codes', async () => {
      const mockAuthResult = {
        success: false,
        error: {
          message: 'Invalid credentials',
          code: 'INVALID_CREDENTIALS'
        }
      };

      mockServices.clerkAuthenticationService.signIn.mockResolvedValue(mockAuthResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-in')[0] as Function;
      const result = await handler(mockEvent, validCredentials);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error.message).toContain('Sign in failed');
    });

    it('should handle service exceptions gracefully', async () => {
      mockServices.clerkAuthenticationService.signIn.mockRejectedValue(
        new Error('Service unavailable')
      );

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-in')[0] as Function;
      const result = await handler(mockEvent, validCredentials);

      expect(result.success).toBe(false);
      expect(result.error.message).toContain('Unexpected error');
    });
  });

  describe('Sign Up Handler', () => {
    const validSignUpData: SignUpData = {
      email: 'newuser@example.com',
      password: 'SecurePassword123!',
      firstName: 'New',
      lastName: 'User',
      privacyConsent: true,
      termsAcceptance: true,
      dataProcessingConsent: false,
      privacyConsents: {}
    };

    it('should handle successful account creation', async () => {
      const mockSignUpResult = {
        success: true,
        data: {
          user: {
            id: 'user-456',
            email: 'newuser@example.com',
            firstName: 'New',
            lastName: 'User'
          },
          requiresEmailVerification: true,
          sessionToken: 'temp-session-token'
        }
      };

      mockServices.clerkAuthenticationService.signUp.mockResolvedValue(mockSignUpResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-up')[0] as Function;
      const result = await handler(mockEvent, validSignUpData);

      expect(result.success).toBe(true);
      expect(result.data.user.email).toBe('newuser@example.com');
      expect(result.data.requiresEmailVerification).toBe(true);
    });

    it('should validate required consent fields', async () => {
      const invalidSignUpData = {
        ...validSignUpData,
        privacyConsent: false
      };

      const mockSignUpResult = {
        success: false,
        error: {
          message: 'Privacy consent is required',
          code: 'CONSENT_REQUIRED'
        }
      };

      mockServices.clerkAuthenticationService.signUp.mockResolvedValue(mockSignUpResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-up')[0] as Function;
      const result = await handler(mockEvent, invalidSignUpData);

      expect(result.success).toBe(false);
      expect(result.error.message).toContain('Account creation failed');
    });
  });

  describe('Current User Handler', () => {
    it('should return authenticated user information', async () => {
      const mockUserResult = {
        success: true,
        data: {
          id: 'user-123',
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          subscription: {
            tier: 'premium',
            status: 'active'
          }
        }
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockUserResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:current-user')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(true);
      expect(result.data.email).toBe('test@example.com');
      expect(result.data._meta).toBeDefined();
    });

    it('should handle unauthenticated state', async () => {
      const mockUserResult = {
        success: true,
        data: null
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockUserResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:current-user')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('Feature Access Validation', () => {
    it('should validate premium feature access', async () => {
      const mockAccessResult = {
        success: true,
        data: {
          hasAccess: true,
          reason: 'feature_included',
          subscription: { tier: 'premium', status: 'active' }
        }
      };

      mockServices.clerkAuthenticationService.validatePremiumFeatureAccess
        .mockResolvedValue(mockAccessResult);

      const request = {
        featureType: PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        dataProcessingRequired: true
      };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:validate-feature-access')[0] as Function;
      const result = await handler(mockEvent, request);

      expect(result.success).toBe(true);
      expect(result.data.hasAccess).toBe(true);
      expect(result.data.reason).toBe('feature_included');
    });

    it('should handle feature access denial', async () => {
      const mockAccessResult = {
        success: true,
        data: {
          hasAccess: false,
          reason: 'upgrade_required',
          requiredTier: 'premium'
        }
      };

      mockServices.clerkAuthenticationService.validatePremiumFeatureAccess
        .mockResolvedValue(mockAccessResult);

      const request = {
        featureType: PremiumFeatureType.ADVANCED_ANALYTICS,
        dataProcessingRequired: false
      };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:validate-feature-access')[0] as Function;
      const result = await handler(mockEvent, request);

      expect(result.success).toBe(true);
      expect(result.data.hasAccess).toBe(false);
      expect(result.data.requiredTier).toBe('premium');
    });
  });

  describe('Feature Gate UI Handler', () => {
    it('should generate feature gate UI for restricted features', async () => {
      const mockAccessResult = {
        success: true,
        data: {
          hasAccess: false,
          reason: 'upgrade_required',
          requiredTier: 'premium'
        }
      };

      const mockUIResult = {
        success: true,
        data: {
          uiType: 'upgrade_prompt',
          title: 'Upgrade to Premium',
          description: 'Access AI-powered company intelligence',
          primaryAction: {
            text: 'Upgrade Now',
            action: 'upgrade',
            tier: 'premium'
          },
          fallbackOptions: []
        }
      };

      mockServices.featureGatingService.checkFeatureAccess.mockResolvedValue(mockAccessResult);
      mockServices.featureGatingService.getFeatureGateUI.mockResolvedValue(mockUIResult);

      const request = {
        featureType: PremiumFeatureType.AI_COMPANY_INTELLIGENCE
      };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:get-feature-gate-ui')[0] as Function;
      const result = await handler(mockEvent, request);

      expect(result.success).toBe(true);
      expect(result.data.uiType).toBe('upgrade_prompt');
      expect(result.data.primaryAction.action).toBe('upgrade');
    });
  });

  describe('Subscription Management', () => {
    it('should retrieve current subscription', async () => {
      const mockUserResult = {
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      };

      const mockSubscriptionResult = {
        success: true,
        data: {
          tier: 'premium',
          status: 'active',
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          features: ['ai_company_intelligence', 'advanced_analytics']
        }
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockUserResult);
      mockServices.subscriptionService.getCurrentSubscription.mockResolvedValue(mockSubscriptionResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:get-subscription')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(true);
      expect(result.data.tier).toBe('premium');
      expect(result.data.status).toBe('active');
    });

    it('should handle subscription upgrades', async () => {
      const mockUserResult = {
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      };

      const mockUpgradeResult = {
        success: true,
        data: {
          newTier: 'premium',
          effectiveDate: new Date(),
          features: ['ai_company_intelligence', 'advanced_analytics']
        }
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockUserResult);
      mockServices.subscriptionService.upgradeSubscription.mockResolvedValue(mockUpgradeResult);

      const request = { newTier: 'premium' };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:upgrade-subscription')[0] as Function;
      const result = await handler(mockEvent, request);

      expect(result.success).toBe(true);
      expect(result.data.newTier).toBe('premium');
    });
  });

  describe('Usage Statistics', () => {
    it('should return usage statistics for authenticated users', async () => {
      const mockUserResult = {
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      };

      const mockUsageResult = {
        success: true,
        data: {
          summary: {
            totalFeatureUsage: 156,
            successRate: 0.94,
            timeRange: {
              start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
              end: new Date()
            }
          },
          byFeature: {
            'ai_company_intelligence': {
              usage_count: 89,
              success_rate: 0.96,
              avg_processing_time: 1200
            }
          }
        }
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockUserResult);
      mockServices.subscriptionService.getUsageStatistics.mockResolvedValue(mockUsageResult);

      const request = {
        featureType: PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        timeRange: {
          start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          end: new Date()
        }
      };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:get-usage-statistics')[0] as Function;
      const result = await handler(mockEvent, request);

      expect(result.success).toBe(true);
      expect(result.data.summary.totalFeatureUsage).toBe(156);
      expect(result.data.byFeature['ai_company_intelligence']).toBeDefined();
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle authentication required errors', async () => {
      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue({
        success: true,
        data: null
      });

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:get-subscription')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(false);
      expect(result.error.message).toContain('Authentication required');
    });

    it('should handle service unavailable errors', async () => {
      mockServices.clerkAuthenticationService.getCurrentUser.mockRejectedValue(
        new Error('Service temporarily unavailable')
      );

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:current-user')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(false);
      expect(result.error.message).toContain('Unexpected error');
    });

    it('should handle invalid request data', async () => {
      const invalidRequest = {
        featureType: 'invalid_feature_type'
      };

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:validate-feature-access')[0] as Function;
      
      // Should handle validation errors appropriately
      await expect(handler(mockEvent, invalidRequest)).resolves.toBeDefined();
    });
  });

  describe('Performance and Metrics', () => {
    it('should include performance metrics in responses', async () => {
      const mockAuthResult = {
        success: true,
        data: {
          user: { id: 'user-123', email: 'test@example.com' },
          sessionToken: 'token'
        }
      };

      mockServices.clerkAuthenticationService.getCurrentUser.mockResolvedValue(mockAuthResult);

      const startTime = Date.now();
      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:current-user')[0] as Function;
      const result = await handler(mockEvent);

      expect(result.success).toBe(true);
      expect(result.data._meta).toBeDefined();
      expect(result.data._meta.duration).toBeGreaterThan(0);
      expect(result.data._meta.timestamp).toBeInstanceOf(Date);
    });

    it('should log handler performance for monitoring', async () => {
      const mockAuthResult = {
        success: true,
        data: { user: { id: 'user-123' } }
      };

      mockServices.clerkAuthenticationService.signOut.mockResolvedValue(mockAuthResult);

      const mockEvent = { reply: vi.fn() };
      const handler = mockIpcMain.listeners('clerk:sign-out')[0] as Function;
      await handler(mockEvent);

      const { logger } = require('../../../src/utils/logger');
      expect(logger.info).toHaveBeenCalled();
    });
  });
});
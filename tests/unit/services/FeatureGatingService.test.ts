/**
 * Unit Tests for FeatureGatingService
 * 
 * Tests fine-grained feature access control, graceful degradation,
 * and user-friendly upgrade messaging while maintaining privacy.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FeatureGatingService } from '../../../src/services/FeatureGatingService';
import { DatabaseService } from '../../../src/services/BaseService';
import { ClerkAuthenticationService } from '../../../src/services/ClerkAuthenticationService';
import { SubscriptionService } from '../../../src/services/SubscriptionService';
import { 
  PremiumFeatureType, 
  SubscriptionTier,
  FeatureAccessInfo 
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

describe('FeatureGatingService', () => {
  let service: FeatureGatingService;
  let mockDatabase: ReturnType<typeof vi.fn>;
  let mockAuthService: ReturnType<typeof vi.fn>;
  let mockSubscriptionService: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockDatabase = vi.fn().mockReturnValue({
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined)
    });

    mockAuthService = vi.fn().mockReturnValue({
      getCurrentUser: vi.fn(),
      validatePremiumFeatureAccess: vi.fn()
    });

    mockSubscriptionService = vi.fn().mockReturnValue({
      getCurrentSubscription: vi.fn(),
      validateFeatureAccess: vi.fn(),
      checkUsageLimits: vi.fn()
    });

    service = new FeatureGatingService(
      mockDatabase() as any,
      mockAuthService() as any,
      mockSubscriptionService() as any
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Feature Access Control', () => {
    it('should grant access to users with valid subscriptions', async () => {
      // Mock authenticated user with premium subscription
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      });

      mockSubscriptionService().validateFeatureAccess.mockResolvedValue({
        success: true,
        data: {
          hasAccess: true,
          reason: 'feature_included',
          subscription: { tier: 'premium', status: 'active' }
        }
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(true);
      expect(result.data?.reason).toBe('feature_included');
    });

    it('should deny access to unauthenticated users for premium features', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: null // No authenticated user
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.ADVANCED_ANALYTICS);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('authentication_required');
      expect(result.data?.fallbackAvailable).toBe(true);
    });

    it('should allow access to free features for all users', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: null // No authenticated user
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.CONTACT_MANAGEMENT);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(true);
      expect(result.data?.reason).toBe('free_feature');
    });

    it('should handle usage limit enforcement', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      });

      mockSubscriptionService().validateFeatureAccess.mockResolvedValue({
        success: true,
        data: { hasAccess: true, reason: 'feature_included' }
      });

      mockSubscriptionService().checkUsageLimits.mockResolvedValue({
        success: true,
        data: {
          withinLimits: false,
          limitExceeded: 'ai_calls_limit',
          usage: { ai_calls_used: 100, ai_calls_limit: 100 }
        }
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('usage_limit_exceeded');
      expect(result.data?.limitInfo).toBeDefined();
    });
  });

  describe('Graceful Degradation', () => {
    it('should provide fallback options for premium features', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123', email: 'test@example.com' }
      });

      mockSubscriptionService().validateFeatureAccess.mockResolvedValue({
        success: true,
        data: { hasAccess: false, reason: 'upgrade_required', requiredTier: 'premium' }
      });

      // Mock feature gate configuration
      mockDatabase().dbGet.mockResolvedValue({
        feature_type: 'ai_company_intelligence',
        required_tier: 'premium',
        enabled: true,
        configuration: JSON.stringify({
          fallback_enabled: true,
          fallback_limits: { max_requests: 3 }
        })
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.fallbackAvailable).toBe(true);
      expect(result.data?.fallbackLimits).toBeDefined();
    });

    it('should generate appropriate fallback features', async () => {
      const result = await service.getFallbackFeatures(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.fallbacks).toBeDefined();
      expect(result.data?.fallbacks.length).toBeGreaterThan(0);
      
      const fallback = result.data?.fallbacks[0];
      expect(fallback?.name).toBeDefined();
      expect(fallback?.description).toBeDefined();
      expect(fallback?.available).toBe(true);
    });

    it('should respect user privacy in fallback suggestions', async () => {
      const result = await service.getFallbackFeatures(PremiumFeatureType.ADVANCED_ANALYTICS);

      expect(result.success).toBe(true);
      
      // Verify fallback suggestions don't expose user data
      const fallbacks = JSON.stringify(result.data?.fallbacks);
      expect(fallbacks).not.toContain('@'); // No email addresses
      expect(fallbacks).not.toContain('user-'); // No user IDs
    });
  });

  describe('Feature Gate UI Generation', () => {
    const mockAccessInfo: FeatureAccessInfo = {
      hasAccess: false,
      reason: 'upgrade_required',
      requiredTier: 'premium',
      currentTier: 'free',
      fallbackAvailable: true
    };

    it('should generate upgrade prompts for free users', async () => {
      const result = await service.getFeatureGateUI(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        mockAccessInfo
      );

      expect(result.success).toBe(true);
      expect(result.data?.uiType).toBe('upgrade_prompt');
      expect(result.data?.title).toContain('Premium');
      expect(result.data?.description).toBeDefined();
      expect(result.data?.primaryAction).toEqual({
        text: 'Upgrade to Premium',
        action: 'upgrade',
        tier: 'premium'
      });
    });

    it('should generate authentication prompts for non-authenticated users', async () => {
      const authRequiredInfo: FeatureAccessInfo = {
        hasAccess: false,
        reason: 'authentication_required',
        fallbackAvailable: true
      };

      const result = await service.getFeatureGateUI(
        PremiumFeatureType.CLOUD_BACKUP,
        authRequiredInfo
      );

      expect(result.success).toBe(true);
      expect(result.data?.uiType).toBe('auth_prompt');
      expect(result.data?.primaryAction?.action).toBe('sign_in');
      expect(result.data?.secondaryAction?.action).toBe('sign_up');
    });

    it('should generate usage limit notifications', async () => {
      const limitInfo: FeatureAccessInfo = {
        hasAccess: false,
        reason: 'usage_limit_exceeded',
        currentTier: 'premium',
        limitInfo: {
          limitType: 'ai_calls_limit',
          used: 100,
          limit: 100,
          resetDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      };

      const result = await service.getFeatureGateUI(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        limitInfo
      );

      expect(result.success).toBe(true);
      expect(result.data?.uiType).toBe('limit_exceeded');
      expect(result.data?.description).toContain('100');
      expect(result.data?.resetInfo).toBeDefined();
    });

    it('should include privacy information in UI prompts', async () => {
      const result = await service.getFeatureGateUI(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        mockAccessInfo
      );

      expect(result.success).toBe(true);
      expect(result.data?.privacyInfo).toBeDefined();
      expect(result.data?.privacyInfo?.dataProcessing).toBeDefined();
      expect(result.data?.privacyInfo?.localFirst).toBe(true);
    });
  });

  describe('Feature Configuration', () => {
    it('should load feature gate configuration from database', async () => {
      const mockConfig = {
        feature_type: 'ai_company_intelligence',
        required_tier: 'premium',
        requires_data_processing: true,
        enabled: true,
        configuration: JSON.stringify({
          max_concurrent_requests: 5,
          fallback_enabled: true
        })
      };

      mockDatabase().dbGet.mockResolvedValue(mockConfig);

      const result = await service.getFeatureConfiguration(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.requiredTier).toBe('premium');
      expect(result.data?.requiresDataProcessing).toBe(true);
      expect(result.data?.config.max_concurrent_requests).toBe(5);
    });

    it('should use default configuration for unconfigured features', async () => {
      mockDatabase().dbGet.mockResolvedValue(null);

      const result = await service.getFeatureConfiguration(PremiumFeatureType.CUSTOM_FIELDS);

      expect(result.success).toBe(true);
      expect(result.data?.requiredTier).toBeDefined();
      expect(result.data?.enabled).toBe(true);
    });

    it('should respect feature enable/disable flags', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        feature_type: 'team_collaboration',
        required_tier: 'enterprise',
        enabled: false
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.TEAM_COLLABORATION);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('feature_disabled');
    });
  });

  describe('Tier-based Access Control', () => {
    it('should properly validate free tier features', async () => {
      const freeTierFeatures = [
        PremiumFeatureType.CONTACT_MANAGEMENT,
        PremiumFeatureType.NOTES,
        PremiumFeatureType.CSV_IMPORT_EXPORT
      ];

      for (const feature of freeTierFeatures) {
        const result = await service.checkFeatureAccess(feature);
        expect(result.success).toBe(true);
        expect(result.data?.hasAccess).toBe(true);
      }
    });

    it('should properly validate premium tier requirements', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123' }
      });

      mockSubscriptionService().validateFeatureAccess.mockResolvedValue({
        success: true,
        data: { hasAccess: false, reason: 'upgrade_required', requiredTier: 'premium' }
      });

      const premiumFeatures = [
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        PremiumFeatureType.ADVANCED_ANALYTICS,
        PremiumFeatureType.CLOUD_BACKUP
      ];

      for (const feature of premiumFeatures) {
        const result = await service.checkFeatureAccess(feature);
        expect(result.success).toBe(true);
        expect(result.data?.hasAccess).toBe(false);
        expect(result.data?.requiredTier).toBe('premium');
      }
    });

    it('should properly validate enterprise tier requirements', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123' }
      });

      mockSubscriptionService().validateFeatureAccess.mockResolvedValue({
        success: true,
        data: { hasAccess: false, reason: 'upgrade_required', requiredTier: 'enterprise' }
      });

      const enterpriseFeatures = [
        PremiumFeatureType.TEAM_COLLABORATION,
        PremiumFeatureType.ENTERPRISE_SSO,
        PremiumFeatureType.PRIORITY_SUPPORT
      ];

      for (const feature of enterpriseFeatures) {
        const result = await service.checkFeatureAccess(feature);
        expect(result.success).toBe(true);
        expect(result.data?.requiredTier).toBe('enterprise');
      }
    });
  });

  describe('Privacy and Data Processing', () => {
    it('should check data processing consent for AI features', async () => {
      mockAuthService().getCurrentUser.mockResolvedValue({
        success: true,
        data: { id: 'user-123' }
      });

      mockAuthService().validatePremiumFeatureAccess.mockResolvedValue({
        success: true,
        data: {
          hasAccess: false,
          reason: 'data_processing_consent_required',
          consentRequired: true
        }
      });

      const result = await service.checkFeatureAccess(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('data_processing_consent_required');
      expect(result.data?.consentRequired).toBe(true);
    });

    it('should provide clear privacy information in UI', async () => {
      const accessInfo: FeatureAccessInfo = {
        hasAccess: false,
        reason: 'data_processing_consent_required',
        consentRequired: true
      };

      const result = await service.getFeatureGateUI(
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        accessInfo
      );

      expect(result.success).toBe(true);
      expect(result.data?.uiType).toBe('consent_required');
      expect(result.data?.privacyInfo?.dataProcessing).toBeDefined();
      expect(result.data?.privacyInfo?.consentOptions).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle service dependencies gracefully', async () => {
      mockAuthService().getCurrentUser.mockRejectedValue(new Error('Auth service unavailable'));

      const result = await service.checkFeatureAccess(PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Auth service');
    });

    it('should provide fallback when database is unavailable', async () => {
      mockDatabase().dbGet.mockRejectedValue(new Error('Database error'));

      const result = await service.getFeatureConfiguration(PremiumFeatureType.ADVANCED_ANALYTICS);

      expect(result.success).toBe(true); // Should use default config
      expect(result.data?.requiredTier).toBeDefined();
    });

    it('should handle invalid feature types gracefully', async () => {
      const result = await service.checkFeatureAccess('invalid_feature' as PremiumFeatureType);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Invalid feature type');
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize with proper dependencies', async () => {
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it('should cleanup resources on shutdown', async () => {
      await service.shutdown();
      expect(mockDatabase().shutdown).toHaveBeenCalled();
    });

    it('should handle missing dependencies during initialization', async () => {
      const serviceWithoutDeps = new FeatureGatingService(
        null as any,
        null as any,
        null as any
      );

      await expect(serviceWithoutDeps.initialize()).resolves.not.toThrow();
    });
  });
});
/**
 * Unit Tests for SubscriptionService
 * 
 * Tests subscription validation, feature access control, and usage tracking
 * while maintaining PersonalFlow's privacy-first principles.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SubscriptionService } from '../../../src/services/SubscriptionService';
import { DatabaseService } from '../../../src/services/BaseService';
import { 
  SubscriptionTier, 
  SubscriptionStatus, 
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

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let mockDatabase: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockDatabase = vi.fn().mockReturnValue({
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined)
    });

    service = new SubscriptionService(mockDatabase() as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Subscription Retrieval', () => {
    const userId = 'user-123';

    it('should return current subscription for valid user', async () => {
      const mockSubscription = {
        user_id: userId,
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        features: JSON.stringify(['ai_company_intelligence', 'advanced_analytics']),
        usage_data: JSON.stringify({ api_calls: 150, storage_gb: 2.5 })
      };

      mockDatabase().dbGet.mockResolvedValue(mockSubscription);

      const result = await service.getCurrentSubscription(userId);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.tier).toBe('premium');
      expect(result.data?.status).toBe('active');
      expect(result.data?.features).toContain('ai_company_intelligence');
    });

    it('should return null for user without subscription', async () => {
      mockDatabase().dbGet.mockResolvedValue(null);

      const result = await service.getCurrentSubscription(userId);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle expired subscriptions', async () => {
      const expiredSubscription = {
        user_id: userId,
        tier: 'premium',
        status: 'expired',
        valid_until: new Date(Date.now() - 24 * 60 * 60 * 1000), // Yesterday
        features: JSON.stringify([]),
        usage_data: JSON.stringify({})
      };

      mockDatabase().dbGet.mockResolvedValue(expiredSubscription);

      const result = await service.getCurrentSubscription(userId);

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('expired');
      expect(result.data?.isValid).toBe(false);
    });
  });

  describe('Feature Access Validation', () => {
    const userId = 'user-123';

    beforeEach(() => {
      // Mock active premium subscription by default
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        features: JSON.stringify([
          'ai_company_intelligence', 
          'advanced_analytics',
          'cloud_backup'
        ])
      });
    });

    it('should grant access to features included in subscription', async () => {
      const result = await service.validateFeatureAccess(
        userId, 
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(true);
      expect(result.data?.reason).toBe('feature_included');
    });

    it('should deny access to features not in subscription', async () => {
      const result = await service.validateFeatureAccess(
        userId, 
        PremiumFeatureType.TEAM_COLLABORATION // Enterprise feature
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('feature_not_included');
      expect(result.data?.requiredTier).toBe('enterprise');
    });

    it('should deny access for expired subscriptions', async () => {
      // Override with expired subscription
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'expired',
        valid_until: new Date(Date.now() - 24 * 60 * 60 * 1000),
        features: JSON.stringify(['ai_company_intelligence'])
      });

      const result = await service.validateFeatureAccess(
        userId, 
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE
      );

      expect(result.success).toBe(true);
      expect(result.data?.hasAccess).toBe(false);
      expect(result.data?.reason).toBe('subscription_expired');
    });

    it('should handle free tier users appropriately', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'free',
        status: 'active',
        valid_until: null,
        features: JSON.stringify(['contact_management', 'notes'])
      });

      const premiumResult = await service.validateFeatureAccess(
        userId, 
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE
      );

      expect(premiumResult.success).toBe(true);
      expect(premiumResult.data?.hasAccess).toBe(false);
      expect(premiumResult.data?.reason).toBe('upgrade_required');

      const freeResult = await service.validateFeatureAccess(
        userId, 
        PremiumFeatureType.CONTACT_MANAGEMENT
      );

      expect(freeResult.success).toBe(true);
      expect(freeResult.data?.hasAccess).toBe(true);
    });
  });

  describe('Usage Tracking', () => {
    const userId = 'user-123';

    it('should track feature usage successfully', async () => {
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.trackFeatureUsage(
        userId,
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        {
          processing_time: 1500,
          tokens_used: 250,
          api_endpoint: '/analyze-company'
        }
      );

      expect(result.success).toBe(true);
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('feature_usage'),
        expect.arrayContaining([
          userId,
          PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
          expect.any(String), // JSON metrics
          expect.any(String), // session_id
          true, // success
          1500 // processing_duration
        ])
      );
    });

    it('should track failed usage attempts', async () => {
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.trackFeatureUsage(
        userId,
        PremiumFeatureType.ADVANCED_ANALYTICS,
        {
          error_code: 'RATE_LIMIT_EXCEEDED',
          attempted_operation: 'generate_report'
        },
        false, // success = false
        'Rate limit exceeded for premium features'
      );

      expect(result.success).toBe(true);
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('feature_usage'),
        expect.arrayContaining([
          userId,
          PremiumFeatureType.ADVANCED_ANALYTICS,
          expect.stringContaining('RATE_LIMIT_EXCEEDED'),
          expect.any(String), // session_id
          false, // success
          0, // processing_duration
          'Rate limit exceeded for premium features'
        ])
      );
    });

    it('should calculate usage limits correctly', async () => {
      // Mock subscription with usage limits
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        usage_data: JSON.stringify({
          ai_calls_used: 75,
          ai_calls_limit: 100,
          storage_used_gb: 1.5,
          storage_limit_gb: 5.0
        })
      });

      const result = await service.checkUsageLimits(userId, PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.withinLimits).toBe(true);
      expect(result.data?.usage.ai_calls_used).toBe(75);
      expect(result.data?.usage.ai_calls_remaining).toBe(25);
    });

    it('should enforce usage limits', async () => {
      // Mock subscription at usage limit
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        usage_data: JSON.stringify({
          ai_calls_used: 100,
          ai_calls_limit: 100
        })
      });

      const result = await service.checkUsageLimits(userId, PremiumFeatureType.AI_COMPANY_INTELLIGENCE);

      expect(result.success).toBe(true);
      expect(result.data?.withinLimits).toBe(false);
      expect(result.data?.limitExceeded).toBe('ai_calls_limit');
    });
  });

  describe('Subscription Management', () => {
    const userId = 'user-123';

    it('should upgrade subscription successfully', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'free',
        status: 'active'
      });

      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.upgradeSubscription(userId, SubscriptionTier.PREMIUM);

      expect(result.success).toBe(true);
      expect(result.data?.newTier).toBe('premium');
      expect(result.data?.effectiveDate).toBeDefined();

      // Verify database update
      expect(mockDatabase().dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE subscription_cache'),
        expect.arrayContaining([
          'premium',
          'active',
          expect.any(Date),
          expect.any(String), // features JSON
          userId
        ])
      );
    });

    it('should handle downgrade restrictions', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'enterprise',
        status: 'active',
        valid_until: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000) // 15 days left
      });

      const result = await service.upgradeSubscription(userId, SubscriptionTier.FREE);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('downgrade');
    });

    it('should cancel subscription with proper grace period', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)
      });

      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.cancelSubscription(userId);

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('cancelled');
      expect(result.data?.accessUntil).toBeDefined();

      // Should maintain access until current period expires
      expect(result.data?.immediateRevocation).toBe(false);
    });
  });

  describe('Usage Statistics', () => {
    const userId = 'user-123';

    it('should generate comprehensive usage statistics', async () => {
      const mockUsageData = [
        {
          feature_type: 'ai_company_intelligence',
          usage_count: 45,
          total_processing_time: 67500,
          success_rate: 0.96,
          last_used: new Date()
        },
        {
          feature_type: 'advanced_analytics',
          usage_count: 23,
          total_processing_time: 12300,
          success_rate: 1.0,
          last_used: new Date()
        }
      ];

      mockDatabase().dbAll.mockResolvedValue(mockUsageData);

      const result = await service.getUsageStatistics(
        userId,
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        {
          start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          end: new Date()
        }
      );

      expect(result.success).toBe(true);
      expect(result.data?.summary).toBeDefined();
      expect(result.data?.byFeature).toBeDefined();
      expect(result.data?.byFeature['ai_company_intelligence'].usage_count).toBe(45);
    });

    it('should respect privacy in usage statistics', async () => {
      mockDatabase().dbAll.mockResolvedValue([
        {
          feature_type: 'ai_company_intelligence',
          usage_count: 10,
          total_processing_time: 15000,
          success_rate: 0.9
          // Note: No sensitive user data included
        }
      ]);

      const result = await service.getUsageStatistics(userId);

      expect(result.success).toBe(true);
      
      // Ensure no sensitive data is included in statistics
      const stats = JSON.stringify(result.data);
      expect(stats).not.toContain('@');  // No email addresses
      expect(stats).not.toContain('user-123'); // No user IDs
    });
  });

  describe('Billing Integration', () => {
    const userId = 'user-123';

    it('should validate billing status', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'active',
        billing_valid: true,
        last_synced: new Date()
      });

      const result = await service.validateBillingStatus(userId);

      expect(result.success).toBe(true);
      expect(result.data?.billingValid).toBe(true);
      expect(result.data?.requiresPaymentUpdate).toBe(false);
    });

    it('should handle billing issues gracefully', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        status: 'past_due',
        billing_valid: false,
        last_synced: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 days ago
      });

      const result = await service.validateBillingStatus(userId);

      expect(result.success).toBe(true);
      expect(result.data?.billingValid).toBe(false);
      expect(result.data?.status).toBe('past_due');
      expect(result.data?.requiresPaymentUpdate).toBe(true);
    });

    it('should sync with external billing provider', async () => {
      mockDatabase().dbRun.mockResolvedValue({ changes: 1, lastID: 1 });

      const result = await service.syncBillingStatus(userId);

      expect(result.success).toBe(true);
      expect(result.data?.syncCompleted).toBe(true);
      expect(result.data?.lastSyncTime).toBeDefined();
    });
  });

  describe('Error Handling and Edge Cases', () => {
    const userId = 'user-123';

    it('should handle database errors gracefully', async () => {
      mockDatabase().dbGet.mockRejectedValue(new Error('Database connection failed'));

      const result = await service.getCurrentSubscription(userId);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Database');
    });

    it('should handle invalid user IDs', async () => {
      const result = await service.getCurrentSubscription('');

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('user ID');
    });

    it('should handle malformed subscription data', async () => {
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'premium',
        features: 'invalid-json',
        usage_data: 'also-invalid'
      });

      const result = await service.getCurrentSubscription(userId);

      expect(result.success).toBe(true);
      expect(result.data?.features).toEqual([]); // Should default to empty array
    });

    it('should handle concurrent subscription modifications', async () => {
      // Mock scenario where subscription is modified between read and write
      mockDatabase().dbGet.mockResolvedValue({
        user_id: userId,
        tier: 'free',
        status: 'active'
      });

      mockDatabase().dbRun.mockRejectedValue(new Error('Constraint violation'));

      const result = await service.upgradeSubscription(userId, SubscriptionTier.PREMIUM);

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('modification conflict');
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize service successfully', async () => {
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it('should cleanup resources on shutdown', async () => {
      await service.shutdown();
      expect(mockDatabase().shutdown).toHaveBeenCalled();
    });

    it('should handle service restarts gracefully', async () => {
      await service.shutdown();
      await service.initialize();
      
      // Service should be functional after restart
      const result = await service.getCurrentSubscription('user-123');
      expect(result).toBeDefined();
    });
  });
});
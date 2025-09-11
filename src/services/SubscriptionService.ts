/**
 * Subscription Service
 * 
 * Manages subscription validation, feature access control, and usage tracking
 * while maintaining PersonalFlow's privacy-first principles and local caching.
 */

import { DatabaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { logger } from '../utils/logger';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import {
  SubscriptionInfo,
  SubscriptionTier,
  SubscriptionStatus,
  PremiumFeatureType,
  FeatureAccessInfo,
  UsageInfo,
  FeatureUsage,
  UsageMetrics,
  SubscriptionServiceMethods
} from '../types/ClerkTypes';

interface CachedSubscription {
  subscription: SubscriptionInfo;
  timestamp: number;
}

interface FeatureUsageStats {
  featureType: PremiumFeatureType;
  usageCount: number;
  successCount: number;
  successRate: number;
  averageDuration: number;
  firstUsage: Date;
  lastUsage: Date;
}

interface UsageStats {
  userId: string;
  features: FeatureUsageStats[];
  totalUsage: number;
  period?: { start: Date; end: Date };
}

/**
 * SubscriptionService - Manages user subscriptions and feature access
 * 
 * Features:
 * - Subscription validation and caching
 * - Feature access control with usage limits
 * - Performance-optimized with local caching
 * - Usage tracking and analytics
 * - Offline-first with graceful degradation
 */
export class SubscriptionService extends DatabaseService implements SubscriptionServiceMethods {
  private subscriptionCache = new Map<string, CachedSubscription>();
  private readonly CACHE_TTL = 10 * 60 * 1000; // 10 minutes
  
  // Feature tier mappings
  private readonly featureTierMap = new Map<PremiumFeatureType, SubscriptionTier>([
    // Free tier features
    [PremiumFeatureType.CONTACT_MANAGEMENT, SubscriptionTier.FREE],
    [PremiumFeatureType.COMPANY_BASIC, SubscriptionTier.FREE],
    [PremiumFeatureType.NOTES, SubscriptionTier.FREE],
    [PremiumFeatureType.CSV_IMPORT_EXPORT, SubscriptionTier.FREE],
    [PremiumFeatureType.BASIC_SEARCH, SubscriptionTier.FREE],
    
    // Premium tier features
    [PremiumFeatureType.AI_COMPANY_INTELLIGENCE, SubscriptionTier.PREMIUM],
    [PremiumFeatureType.ADVANCED_ANALYTICS, SubscriptionTier.PREMIUM],
    [PremiumFeatureType.CLOUD_BACKUP, SubscriptionTier.PREMIUM],
    [PremiumFeatureType.PREMIUM_SUPPORT, SubscriptionTier.PREMIUM],
    
    // Enterprise tier features
    [PremiumFeatureType.TEAM_COLLABORATION, SubscriptionTier.ENTERPRISE],
    [PremiumFeatureType.ADVANCED_INTEGRATIONS, SubscriptionTier.ENTERPRISE],
    [PremiumFeatureType.ENTERPRISE_SSO, SubscriptionTier.ENTERPRISE],
    [PremiumFeatureType.PRIORITY_SUPPORT, SubscriptionTier.ENTERPRISE],
    [PremiumFeatureType.CUSTOM_FIELDS, SubscriptionTier.ENTERPRISE]
  ]);

  constructor(db: DatabaseServiceType) {
    super('SubscriptionService', db);
  }

  /**
   * Initialize the service
   */
  protected async initializeService(): Promise<void> {
    try {
      // Ensure subscription tables exist
      await this.ensureSubscriptionTables();
      
      // Load active subscriptions into cache
      await this.loadActiveSubscriptions();
      
      logger.info('SubscriptionService initialized successfully', {
        cachedSubscriptions: this.subscriptionCache.size
      });
    } catch (error) {
      logger.error('Failed to initialize SubscriptionService:', error);
      throw error;
    }
  }

  /**
   * Validate and cache user subscription
   */
  async validateAndCache(
    userId: string,
    subscriptionTier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();
      
      // Check cache first
      const cached = this.subscriptionCache.get(userId);
      if (cached && this.isCacheValid(cached)) {
        logger.debug('Subscription cache hit for user', { userId, tier: cached.subscription.tier });
        return ServiceResultBuilder.success(cached.subscription);
      }

      // Load from database
      const dbResult = await this.getSubscriptionFromDatabase(userId);
      if (dbResult.success && dbResult.data) {
        // Update cache
        this.subscriptionCache.set(userId, {
          subscription: dbResult.data,
          timestamp: Date.now()
        });
        return ServiceResultBuilder.success(dbResult.data);
      }

      // Create default subscription if none exists
      const defaultSubscription = await this.createDefaultSubscription(userId, subscriptionTier);
      if (defaultSubscription.success) {
        this.subscriptionCache.set(userId, {
          subscription: defaultSubscription.data,
          timestamp: Date.now()
        });
        return ServiceResultBuilder.success(defaultSubscription.data);
      }

      return ServiceResultBuilder.error(
        new Error('Failed to create default subscription'),
        'Unable to validate subscription'
      );
    } catch (error) {
      logger.error('Subscription validation failed:', { error, userId, subscriptionTier });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    } finally {
      const duration = Date.now() - startTime;
      logger.debug('Subscription validation completed', { userId, duration });
    }
  }

  /**
   * Validate feature access for a user
   */
  async validateFeatureAccess(
    userId: string,
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<FeatureAccessInfo>> {
    try {
      await this.ensureInitialized();
      
      // Get current subscription
      const subscription = await this.getCurrentSubscription(userId);
      if (!subscription.success || !subscription.data) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'no_subscription',
          requiredTier: this.getRequiredTierForFeature(featureType),
          currentTier: 'none'
        });
      }

      const sub = subscription.data;

      // Check if subscription is active
      if (sub.status !== SubscriptionStatus.ACTIVE || sub.validUntil < new Date()) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'subscription_expired',
          requiredTier: this.getRequiredTierForFeature(featureType),
          currentTier: sub.tier
        });
      }

      // Check if feature is included in tier
      const hasFeatureInTier = sub.features.includes(featureType);
      if (!hasFeatureInTier) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'feature_not_included',
          requiredTier: this.getRequiredTierForFeature(featureType),
          currentTier: sub.tier
        });
      }

      // Check usage limits for metered features
      const usageCheck = await this.checkUsageLimits(userId, featureType);
      if (!usageCheck.success || usageCheck.data.exceeded) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'usage_limit_exceeded',
          requiredTier: sub.tier,
          currentTier: sub.tier,
          usageInfo: usageCheck.data
        });
      }

      return ServiceResultBuilder.success({
        hasAccess: true,
        reason: 'authorized',
        tier: sub.tier,
        currentTier: sub.tier
      });

    } catch (error) {
      logger.error('Feature access validation failed:', { error, userId, featureType });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get current subscription for user
   */
  async getCurrentSubscription(userId: string): Promise<ServiceResult<SubscriptionInfo | null>> {
    try {
      await this.ensureInitialized();
      
      // Check cache first
      const cached = this.subscriptionCache.get(userId);
      if (cached && this.isCacheValid(cached)) {
        return ServiceResultBuilder.success(cached.subscription);
      }

      // Load from database
      const result = await this.db.query<any>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE user_id = ? AND status = 'active'
         ORDER BY last_synced DESC 
         LIMIT 1`,
        [userId]
      );

      if (result.length > 0) {
        const subscription = this.deserializeSubscription(result[0]);
        
        // Update cache
        this.subscriptionCache.set(userId, {
          subscription,
          timestamp: Date.now()
        });

        return ServiceResultBuilder.success(subscription);
      }

      return ServiceResultBuilder.success(null);
    } catch (error) {
      logger.error('Failed to get current subscription:', { error, userId });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Track feature usage
   */
  async trackFeatureUsage(
    userId: string,
    featureType: PremiumFeatureType,
    usageMetrics: UsageMetrics
  ): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();
      
      const usage: FeatureUsage = {
        userId,
        featureType,
        timestamp: new Date(),
        metrics: usageMetrics,
        sessionId: await this.getCurrentSessionId(),
        success: true,
        processingDuration: usageMetrics.processingDuration || 0
      };

      // Store usage record
      await this.db.dbAll(
        `INSERT INTO feature_usage 
         (user_id, feature_type, timestamp, metrics, session_id, success, processing_duration)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          usage.userId,
          usage.featureType,
          usage.timestamp.toISOString(),
          JSON.stringify(usage.metrics),
          usage.sessionId,
          usage.success ? 1 : 0,
          usage.processingDuration
        ]
      );

      // Update cached usage counters (async, don't wait)
      this.updateUsageCounters(userId, featureType, usageMetrics).catch(error => {
        logger.warn('Failed to update usage counters:', { error, userId, featureType });
      });

      logger.debug('Feature usage tracked', { userId, featureType, duration: usage.processingDuration });
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to track feature usage:', { error, userId, featureType });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get usage statistics for user
   */
  async getUsageStats(
    userId: string,
    featureType?: PremiumFeatureType,
    timeRange?: { start: Date; end: Date }
  ): Promise<ServiceResult<UsageStats>> {
    try {
      await this.ensureInitialized();
      
      let query = `
        SELECT 
          feature_type,
          COUNT(*) as usage_count,
          AVG(processing_duration) as avg_duration,
          SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as success_count,
          MIN(timestamp) as first_usage,
          MAX(timestamp) as last_usage
        FROM feature_usage 
        WHERE user_id = ?
      `;
      
      const params: any[] = [userId];

      if (featureType) {
        query += ` AND feature_type = ?`;
        params.push(featureType);
      }

      if (timeRange) {
        query += ` AND timestamp BETWEEN ? AND ?`;
        params.push(timeRange.start.toISOString(), timeRange.end.toISOString());
      }

      query += ` GROUP BY feature_type ORDER BY usage_count DESC`;

      const result = await this.db.query<any>(query, params);

      const stats: UsageStats = {
        userId,
        features: result.map(row => ({
          featureType: row.feature_type as PremiumFeatureType,
          usageCount: row.usage_count,
          successCount: row.success_count,
          averageDuration: row.avg_duration || 0,
          firstUsage: new Date(row.first_usage),
          lastUsage: new Date(row.last_usage),
          successRate: row.success_count / row.usage_count
        })),
        totalUsage: result.reduce((sum, row) => sum + row.usage_count, 0),
        period: timeRange
      };

      return ServiceResultBuilder.success(stats);
    } catch (error) {
      logger.error('Failed to get usage statistics:', { error, userId, featureType });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Upgrade user subscription
   */
  async upgradeSubscription(
    userId: string,
    newTier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    try {
      await this.ensureInitialized();
      
      // Validate upgrade path
      const currentSub = await this.getCurrentSubscription(userId);
      if (!currentSub.success || !currentSub.data) {
        return ServiceResultBuilder.error(
          new Error('No current subscription found'),
          'Cannot upgrade without existing subscription'
        );
      }

      const validUpgrade = this.isValidUpgrade(currentSub.data.tier, newTier);
      if (!validUpgrade) {
        return ServiceResultBuilder.error(
          new Error('Invalid upgrade path'),
          `Cannot upgrade from ${currentSub.data.tier} to ${newTier}`
        );
      }

      // Create new subscription record
      const newSubscription: SubscriptionInfo = {
        userId,
        tier: newTier,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        features: this.getFeaturesByTier(newTier),
        usage: await this.initializeUsageForTier(userId, newTier),
        billingValid: true,
        lastValidated: new Date()
      };

      // Update database
      await this.upsertSubscription(newSubscription);

      // Update cache
      this.subscriptionCache.set(userId, {
        subscription: newSubscription,
        timestamp: Date.now()
      });

      logger.info('Subscription upgraded successfully', { userId, oldTier: currentSub.data.tier, newTier });
      return ServiceResultBuilder.success(newSubscription);
    } catch (error) {
      logger.error('Subscription upgrade failed:', { error, userId, newTier });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  // Private helper methods

  private async ensureSubscriptionTables(): Promise<void> {
    const tables = ['subscription_cache', 'feature_usage', 'privacy_consents'];

    for (const table of tables) {
      const exists = await this.db.dbAll(
        `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
        [table]
      );
      
      if (exists.length === 0) {
        throw new Error(`Required table ${table} does not exist. Run migrations first.`);
      }
    }
  }

  private async loadActiveSubscriptions(): Promise<void> {
    try {
      const result = await this.db.query<any>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE status = 'active' AND valid_until > datetime('now')`,
        []
      );

      result.forEach(row => {
        const subscription = this.deserializeSubscription(row);
        this.subscriptionCache.set(row.user_id, {
          subscription,
          timestamp: Date.now()
        });
      });
      
      logger.info(`Loaded ${result.length} active subscriptions into cache`);
    } catch (error) {
      logger.warn('Failed to load active subscriptions:', error);
    }
  }

  private isCacheValid(cached: CachedSubscription): boolean {
    return Date.now() - cached.timestamp < this.CACHE_TTL;
  }

  private async getSubscriptionFromDatabase(userId: string): Promise<ServiceResult<SubscriptionInfo | null>> {
    try {
      const result = await this.db.query<any>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE user_id = ?
         ORDER BY last_synced DESC 
         LIMIT 1`,
        [userId]
      );

      if (result.length > 0) {
        const subscription = this.deserializeSubscription(result[0]);
        return ServiceResultBuilder.success(subscription);
      }

      return ServiceResultBuilder.success(null);
    } catch (error) {
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  private async createDefaultSubscription(
    userId: string, 
    tier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    try {
      const subscription: SubscriptionInfo = {
        userId,
        tier,
        status: SubscriptionStatus.ACTIVE,
        validUntil: tier === SubscriptionTier.FREE 
          ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) // 1 year for free
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),  // 30 days for paid
        features: this.getFeaturesByTier(tier),
        usage: await this.initializeUsageForTier(userId, tier),
        billingValid: true,
        lastValidated: new Date()
      };

      await this.upsertSubscription(subscription);
      
      return ServiceResultBuilder.success(subscription);
    } catch (error) {
      return ServiceResultBuilder.error(error instanceof Error ? error.message : String(error));
    }
  }

  private async upsertSubscription(subscription: SubscriptionInfo): Promise<void> {
    await this.db.dbAll(
      `INSERT OR REPLACE INTO subscription_cache 
       (user_id, tier, status, valid_until, features, billing_valid, last_synced)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        subscription.userId,
        subscription.tier,
        subscription.status,
        subscription.validUntil.toISOString(),
        JSON.stringify(subscription.features),
        subscription.billingValid ? 1 : 0,
        subscription.lastValidated.toISOString()
      ]
    );
  }

  private deserializeSubscription(row: any): SubscriptionInfo {
    return {
      userId: row.user_id,
      tier: row.tier as SubscriptionTier,
      status: row.status as SubscriptionStatus,
      validUntil: new Date(row.valid_until),
      features: JSON.parse(row.features),
      usage: {}, // Load usage separately if needed
      billingValid: Boolean(row.billing_valid),
      lastValidated: new Date(row.last_synced)
    };
  }

  private getFeaturesByTier(tier: SubscriptionTier): PremiumFeatureType[] {
    const featureMap: Record<SubscriptionTier, PremiumFeatureType[]> = {
      [SubscriptionTier.FREE]: [
        PremiumFeatureType.CONTACT_MANAGEMENT,
        PremiumFeatureType.COMPANY_BASIC,
        PremiumFeatureType.NOTES,
        PremiumFeatureType.CSV_IMPORT_EXPORT,
        PremiumFeatureType.BASIC_SEARCH
      ],
      [SubscriptionTier.PREMIUM]: [
        PremiumFeatureType.CONTACT_MANAGEMENT,
        PremiumFeatureType.COMPANY_BASIC,
        PremiumFeatureType.NOTES,
        PremiumFeatureType.CSV_IMPORT_EXPORT,
        PremiumFeatureType.BASIC_SEARCH,
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        PremiumFeatureType.ADVANCED_ANALYTICS,
        PremiumFeatureType.CLOUD_BACKUP,
        PremiumFeatureType.PREMIUM_SUPPORT
      ],
      [SubscriptionTier.ENTERPRISE]: Object.values(PremiumFeatureType)
    };

    return featureMap[tier] || featureMap[SubscriptionTier.FREE];
  }

  private getRequiredTierForFeature(featureType: PremiumFeatureType): SubscriptionTier {
    return this.featureTierMap.get(featureType) || SubscriptionTier.FREE;
  }

  private async checkUsageLimits(
    userId: string, 
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<{ exceeded: boolean; current: number; limit: number }>> {
    // For now, return no limits exceeded
    // In the future, implement specific limits per tier and feature
    return ServiceResultBuilder.success({
      exceeded: false,
      current: 0,
      limit: 1000
    });
  }

  private async updateUsageCounters(
    userId: string,
    featureType: PremiumFeatureType,
    metrics: UsageMetrics
  ): Promise<void> {
    // Update cached usage counters for performance
    // This is a background operation, errors are logged but not thrown
  }

  private async getCurrentSessionId(): Promise<string> {
    // Get current session ID for usage tracking
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async initializeUsageForTier(userId: string, tier: SubscriptionTier): Promise<UsageInfo> {
    // Initialize usage tracking for the subscription tier
    return {};
  }

  private isValidUpgrade(currentTier: SubscriptionTier, newTier: SubscriptionTier): boolean {
    const tierOrder = [SubscriptionTier.FREE, SubscriptionTier.PREMIUM, SubscriptionTier.ENTERPRISE];
    const currentIndex = tierOrder.indexOf(currentTier);
    const newIndex = tierOrder.indexOf(newTier);
    
    return newIndex > currentIndex;
  }
}
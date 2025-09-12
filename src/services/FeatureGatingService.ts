/**
 * Feature Gating Service
 * 
 * Provides fine-grained access control for premium features with graceful
 * degradation and clear user guidance. Integrates with authentication and
 * subscription services to control feature access.
 */

import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { logger } from '../utils/logger';
import { ClerkAuthenticationService } from './ClerkAuthenticationService';
import { SubscriptionService } from './SubscriptionService';
import {
  PremiumFeatureType,
  FeatureGateResult,
  FeatureGateUI,
  FeatureContext,
  FallbackFeature,
  FeatureGateUIConfig,
  SubscriptionTier,
  FeatureGatingServiceMethods
} from '../types/ClerkTypes';

interface FeatureGateCache {
  result: FeatureGateResult;
  timestamp: number;
  userId?: string;
}

/**
 * FeatureGatingService - Controls access to premium features
 * 
 * Features:
 * - Fine-grained feature access control
 * - Graceful degradation with fallback options
 * - Performance-optimized caching
 * - Clear user guidance for upgrades
 * - Privacy-compliant access logging
 */
export class FeatureGatingService extends BaseService implements FeatureGatingServiceMethods {
  private gateCache = new Map<string, FeatureGateCache>();
  private readonly CACHE_TTL = 2 * 60 * 1000; // 2 minutes
  
  // Service dependencies (injected via DI)
  private authService: ClerkAuthenticationService | null = null;
  private subscriptionService: SubscriptionService | null = null;
  private privacyConsentService: any = null; // TODO: Create PrivacyConsentService interface

  constructor() {
    super('FeatureGatingService');
  }

  /**
   * Initialize the service
   */
  protected async initializeService(): Promise<void> {
    try {
      // Service dependencies will be injected via DI container
      logger.info('FeatureGatingService initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize FeatureGatingService:', error);
      throw error;
    }
  }

  /**
   * Set service dependencies (called by DI container)
   */
  setDependencies(dependencies: {
    authService: any;
    subscriptionService: any;
    privacyConsentService: any;
  }): void {
    this.authService = dependencies.authService;
    this.subscriptionService = dependencies.subscriptionService;
    this.privacyConsentService = dependencies.privacyConsentService;
  }

  /**
   * Check feature access with comprehensive gating logic
   */
  async checkFeatureAccess(
    featureType: PremiumFeatureType,
    context?: FeatureContext
  ): Promise<ServiceResult<FeatureGateResult>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();
      
      // Check cache first
      const cacheKey = this.getCacheKey(featureType, context);
      const cached = this.gateCache.get(cacheKey);
      if (cached && this.isCacheValid(cached)) {
        logger.debug('Feature gate cache hit', { featureType, cacheKey });
        return ServiceResultBuilder.success(cached.result);
      }

      // Check authentication requirement
      const authResult = await this.checkAuthenticationRequirement(featureType);
      if (!authResult.success || !authResult.data.hasAccess) {
        const result: FeatureGateResult = {
          allowed: false,
          gate: 'authentication',
          message: authResult.data.message,
          upgradeOptions: authResult.data.upgradeOptions,
          fallbackFeatures: this.getFallbackFeatures(featureType)
        };
        
        this.updateCache(cacheKey, result);
        return ServiceResultBuilder.success(result);
      }

      const userId = authResult.data.userId;

      // Check subscription requirement
      const subscriptionResult = await this.subscriptionService.validateFeatureAccess(
        userId,
        featureType
      );

      if (!subscriptionResult.success || !subscriptionResult.data.hasAccess) {
        const result: FeatureGateResult = {
          allowed: false,
          gate: 'subscription',
          message: this.getSubscriptionGateMessage(featureType, subscriptionResult.data),
          upgradeOptions: this.getUpgradeOptions(subscriptionResult.data),
          fallbackFeatures: this.getFallbackFeatures(featureType)
        };
        
        this.updateCache(cacheKey, result, userId);
        return ServiceResultBuilder.success(result);
      }

      // Check privacy consent for data processing features
      if (this.requiresDataProcessing(featureType)) {
        const consentResult = await this.privacyConsentService?.validateDataProcessingConsent(
          userId,
          featureType
        );

        if (consentResult && (!consentResult.success || !consentResult.data.hasConsent)) {
          const result: FeatureGateResult = {
            allowed: false,
            gate: 'privacy_consent',
            message: this.getPrivacyConsentMessage(featureType),
            upgradeOptions: this.getConsentOptions(featureType),
            fallbackFeatures: this.getFallbackFeatures(featureType)
          };
          
          this.updateCache(cacheKey, result, userId);
          return ServiceResultBuilder.success(result);
        }
      }

      // All gates passed
      const result: FeatureGateResult = {
        allowed: true,
        gate: 'none',
        message: 'Feature access granted',
        featureConfig: await this.getFeatureConfiguration(featureType, context)
      };
      
      this.updateCache(cacheKey, result, userId);
      return ServiceResultBuilder.success(result);

    } catch (error) {
      logger.error('Feature gate check failed:', { error, featureType, context });
      return ServiceResultBuilder.error(error, 'Feature gate check failed');
    } finally {
      const duration = Date.now() - startTime;
      logger.debug('Feature gate check completed', { featureType, duration });
    }
  }

  /**
   * Generate UI configuration for feature gates
   */
  async getFeatureGateUI(
    featureType: PremiumFeatureType,
    gateResult: FeatureGateResult
  ): Promise<ServiceResult<FeatureGateUI>> {
    try {
      await this.ensureInitialized();
      
      const gateUIConfig = this.getGateUIConfig(featureType, gateResult);
      
      const ui: FeatureGateUI = {
        config: gateUIConfig,
        fallbackFeatures: gateResult.fallbackFeatures || [],
        contextualHelp: await this.getContextualHelp(featureType, gateResult.gate)
      };

      return ServiceResultBuilder.success(ui);
    } catch (error) {
      logger.error('Failed to generate feature gate UI:', { error, featureType });
      return ServiceResultBuilder.error(error, 'Failed to generate feature gate UI');
    }
  }

  /**
   * Reset all gates to free tier (used on sign out)
   */
  async resetToFreeTier(): Promise<ServiceResult<void>> {
    try {
      // Clear all cached gates
      this.gateCache.clear();
      
      logger.info('Feature gates reset to free tier');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to reset feature gates:', error);
      return ServiceResultBuilder.error(error, 'Failed to reset feature gates');
    }
  }

  // Private helper methods

  private async checkAuthenticationRequirement(
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<{ hasAccess: boolean; userId?: string; message: string; upgradeOptions?: any }>> {
    try {
      // Check if feature requires authentication
      if (this.isFreeTierFeature(featureType)) {
        return ServiceResultBuilder.success({
          hasAccess: true,
          message: 'Free tier feature access granted'
        });
      }

      // Check current authentication state
      const currentUser = await this.authService?.getCurrentUser();
      if (!currentUser?.success || !currentUser.data) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          message: 'Sign in required to access premium features',
          upgradeOptions: {
            actions: ['create_account', 'sign_in', 'learn_more'],
            primaryAction: 'sign_in',
            secondaryAction: 'create_account'
          }
        });
      }

      return ServiceResultBuilder.success({
        hasAccess: true,
        userId: currentUser.data.id,
        message: 'Authentication verified'
      });
    } catch (error) {
      logger.error('Authentication requirement check failed:', { error, featureType });
      return ServiceResultBuilder.error(error, 'Authentication check failed');
    }
  }

  private getGateUIConfig(
    featureType: PremiumFeatureType,
    gateResult: FeatureGateResult
  ): FeatureGateUIConfig {
    const configs: Record<string, FeatureGateUIConfig> = {
      authentication: {
        title: `Sign In to Access ${this.getFeatureDisplayName(featureType)}`,
        description: this.getFeatureDescription(featureType),
        primaryAction: {
          label: 'Sign In',
          action: 'open_sign_in',
          variant: 'primary'
        },
        secondaryAction: {
          label: 'Create Account',
          action: 'open_sign_up',
          variant: 'secondary'
        },
        privacyNote: 'Your data remains local and encrypted. Authentication enables premium features.',
        showFallbackFeatures: true
      },
      subscription: {
        title: `Upgrade to Access ${this.getFeatureDisplayName(featureType)}`,
        description: this.getFeatureDescription(featureType),
        primaryAction: {
          label: `Upgrade to Premium`,
          action: 'open_billing',
          variant: 'primary'
        },
        secondaryAction: {
          label: 'Learn More',
          action: 'show_feature_comparison',
          variant: 'secondary'
        },
        pricingPreview: this.getPricingPreview('premium'),
        showFallbackFeatures: true
      },
      privacy_consent: {
        title: `Grant Permission for ${this.getFeatureDisplayName(featureType)}`,
        description: `${this.getFeatureDescription(featureType)}\n\nThis feature processes your data with AI services. You can revoke this permission at any time.`,
        primaryAction: {
          label: 'Review Privacy Settings',
          action: 'open_privacy_settings',
          variant: 'primary'
        },
        secondaryAction: {
          label: 'Learn About Data Processing',
          action: 'show_data_processing_info',
          variant: 'secondary'
        },
        privacyNote: 'You maintain complete control over your data. Processing can be stopped at any time.',
        showDataProcessingDetails: true
      }
    };

    return configs[gateResult.gate] || configs.authentication;
  }

  private getFallbackFeatures(featureType: PremiumFeatureType): FallbackFeature[] {
    const fallbackMap: Record<PremiumFeatureType, FallbackFeature[]> = {
      [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: [
        {
          name: 'Manual Company Entry',
          description: 'Add company information manually',
          action: 'open_company_form'
        },
        {
          name: 'Basic Company Search',
          description: 'Search existing companies in your database',
          action: 'open_company_search'
        }
      ],
      [PremiumFeatureType.ADVANCED_ANALYTICS]: [
        {
          name: 'Basic Contact List',
          description: 'View and sort your contacts',
          action: 'open_contact_list'
        },
        {
          name: 'Simple Search',
          description: 'Search contacts by name, company, or email',
          action: 'open_search'
        }
      ],
      [PremiumFeatureType.CLOUD_BACKUP]: [
        {
          name: 'CSV Export',
          description: 'Export your data as CSV files for backup',
          action: 'open_csv_export'
        },
        {
          name: 'Local Backup',
          description: 'Create local database backups',
          action: 'open_local_backup'
        }
      ],
      [PremiumFeatureType.TEAM_COLLABORATION]: [
        {
          name: 'Contact Sharing',
          description: 'Export contacts to share with team',
          action: 'open_export_dialog'
        }
      ]
    };

    // Default fallback features for any premium feature
    const defaultFallbacks: FallbackFeature[] = [
      {
        name: 'Basic CRM Features',
        description: 'Access core contact management features',
        action: 'open_contacts'
      }
    ];

    return fallbackMap[featureType] || defaultFallbacks;
  }

  private getFeatureDisplayName(featureType: PremiumFeatureType): string {
    const displayNames: Record<PremiumFeatureType, string> = {
      [PremiumFeatureType.CONTACT_MANAGEMENT]: 'Contact Management',
      [PremiumFeatureType.COMPANY_BASIC]: 'Company Information',
      [PremiumFeatureType.NOTES]: 'Notes & Comments',
      [PremiumFeatureType.CSV_IMPORT_EXPORT]: 'CSV Import/Export',
      [PremiumFeatureType.BASIC_SEARCH]: 'Basic Search',
      [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: 'AI Company Intelligence',
      [PremiumFeatureType.ADVANCED_ANALYTICS]: 'Advanced Analytics',
      [PremiumFeatureType.CLOUD_BACKUP]: 'Cloud Backup',
      [PremiumFeatureType.PREMIUM_SUPPORT]: 'Premium Support',
      [PremiumFeatureType.TEAM_COLLABORATION]: 'Team Collaboration',
      [PremiumFeatureType.ADVANCED_INTEGRATIONS]: 'Advanced Integrations',
      [PremiumFeatureType.ENTERPRISE_SSO]: 'Enterprise SSO',
      [PremiumFeatureType.PRIORITY_SUPPORT]: 'Priority Support',
      [PremiumFeatureType.CUSTOM_FIELDS]: 'Custom Fields'
    };
    return displayNames[featureType] || featureType;
  }

  private getFeatureDescription(featureType: PremiumFeatureType): string {
    const descriptions: Record<PremiumFeatureType, string> = {
      [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: 'Automatically extract and analyze company information using AI to enhance your relationship management.',
      [PremiumFeatureType.ADVANCED_ANALYTICS]: 'Get deep insights into your relationship network with advanced analytics and visualizations.',
      [PremiumFeatureType.CLOUD_BACKUP]: 'Securely backup your data to the cloud with encryption and privacy controls.',
      [PremiumFeatureType.TEAM_COLLABORATION]: 'Share contacts and collaborate with your team while maintaining privacy boundaries.',
      [PremiumFeatureType.PREMIUM_SUPPORT]: 'Get priority support with faster response times and dedicated assistance.'
    };
    return descriptions[featureType] || 'Access premium features to enhance your CRM experience.';
  }

  private isFreeTierFeature(featureType: PremiumFeatureType): boolean {
    const freeTierFeatures = [
      PremiumFeatureType.CONTACT_MANAGEMENT,
      PremiumFeatureType.COMPANY_BASIC,
      PremiumFeatureType.NOTES,
      PremiumFeatureType.CSV_IMPORT_EXPORT,
      PremiumFeatureType.BASIC_SEARCH
    ];
    return freeTierFeatures.includes(featureType);
  }

  private requiresDataProcessing(featureType: PremiumFeatureType): boolean {
    const dataProcessingFeatures = [
      PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
      PremiumFeatureType.ADVANCED_ANALYTICS
    ];
    return dataProcessingFeatures.includes(featureType);
  }

  private getSubscriptionGateMessage(featureType: PremiumFeatureType, accessInfo: any): string {
    const requiredTier = accessInfo?.requiredTier || 'premium';
    return `${this.getFeatureDisplayName(featureType)} requires a ${requiredTier} subscription.`;
  }

  private getPrivacyConsentMessage(featureType: PremiumFeatureType): string {
    return `${this.getFeatureDisplayName(featureType)} requires permission to process your data with AI services.`;
  }

  private getUpgradeOptions(accessInfo: any): any {
    return {
      requiredTier: accessInfo?.requiredTier || 'premium',
      currentTier: accessInfo?.currentTier || 'free',
      actions: ['upgrade_subscription', 'view_pricing'],
      primaryAction: 'upgrade_subscription'
    };
  }

  private getConsentOptions(featureType: PremiumFeatureType): any {
    return {
      featureType,
      actions: ['review_privacy_settings', 'grant_consent'],
      primaryAction: 'review_privacy_settings'
    };
  }

  private async getFeatureConfiguration(
    featureType: PremiumFeatureType,
    context?: FeatureContext
  ): Promise<any> {
    // Return feature-specific configuration
    return {
      featureType,
      context,
      timestamp: new Date().toISOString()
    };
  }

  private async getContextualHelp(featureType: PremiumFeatureType, gate: string): Promise<any> {
    return {
      featureType,
      gate,
      helpText: `Learn more about ${this.getFeatureDisplayName(featureType)} and how to access it.`,
      links: [
        { text: 'Feature Documentation', url: '#docs' },
        { text: 'Pricing Information', url: '#pricing' }
      ]
    };
  }

  private getPricingPreview(tier: string): any {
    const pricing = {
      premium: {
        price: '$9.99/month',
        features: ['AI Company Intelligence', 'Advanced Analytics', 'Cloud Backup', 'Premium Support']
      },
      enterprise: {
        price: '$29.99/month',
        features: ['All Premium Features', 'Team Collaboration', 'Advanced Integrations', 'Priority Support']
      }
    };
    return pricing[tier as keyof typeof pricing];
  }

  private getCacheKey(featureType: PremiumFeatureType, context?: FeatureContext): string {
    const contextKey = context ? JSON.stringify(context) : '';
    return `${featureType}_${contextKey}`;
  }

  private isCacheValid(cached: FeatureGateCache): boolean {
    return Date.now() - cached.timestamp < this.CACHE_TTL;
  }

  private updateCache(cacheKey: string, result: FeatureGateResult, userId?: string): void {
    this.gateCache.set(cacheKey, {
      result,
      timestamp: Date.now(),
      userId
    });
  }
}
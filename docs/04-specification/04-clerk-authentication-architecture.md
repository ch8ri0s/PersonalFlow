# PersonalFlow CRM - Clerk Authentication Architecture Specification

## Document Status
**Status**: Ready for Implementation  
**Version**: 1.0  
**Last Updated**: 2025-09-10  
**Created By**: Software Architect  
**Review Status**: Pending Quality Review  

## Executive Summary

This specification defines the comprehensive technical architecture for integrating Clerk.com authentication into PersonalFlow CRM while maintaining privacy-first principles, local-first data architecture, and seamless premium feature monetization.

**Key Architecture Principles:**
- **Privacy-First Integration**: All authentication data encrypted, local data sovereignty maintained
- **Optional Authentication**: Core features accessible without account, premium features require subscription
- **Service Architecture Alignment**: Extends existing BaseService patterns with full ServiceResult integration
- **Performance Maintenance**: All operations maintain <500ms targets with graceful degradation
- **Comprehensive Security**: Multi-layered security with biometric integration and audit trails

---

## System Architecture Overview

### Authentication Integration Model

```
┌─────────────────────────────────────────────────────────────────┐
│                     PersonalFlow Application                    │
├─────────────────────────────────────────────────────────────────┤
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────────┐   │
│  │ Renderer UI   │  │ Premium Gates │  │ Privacy Controls  │   │
│  │ Components    │  │ & Indicators  │  │ & Consent Mgmt    │   │
│  └───────┬───────┘  └───────┬───────┘  └─────────┬─────────┘   │
├──────────┼──────────────────┼──────────────────────┼─────────────┤
│          │       IPC Handlers (UnifiedHandlerFactory)  │         │
├──────────┼──────────────────┼──────────────────────┼─────────────┤
│  ┌───────▼───────┐  ┌───────▼───────┐  ┌─────────▼─────────┐   │
│  │ ClerkAuth     │  │ Subscription  │  │ FeatureGating     │   │
│  │ Service       │  │ Service       │  │ Service           │   │
│  └───────┬───────┘  └───────┬───────┘  └─────────┬─────────┘   │
│          │                  │                    │             │
│  ┌───────▼───────────────────▼────────────────────▼─────────┐   │
│  │         DIContainer & Service Manager                   │   │
│  └───────┬─────────────────────────────────────────────────┘   │
│          │                                                     │
│  ┌───────▼───────┐  ┌───────────────┐  ┌───────────────────┐   │
│  │ Security      │  │ Database      │  │ Existing Core     │   │
│  │ Service       │  │ Service       │  │ Services          │   │
│  └───────────────┘  └───────────────┘  └───────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              │
                    ┌─────────▼─────────┐
                    │   Clerk.com API   │
                    │ Authentication &  │
                    │  Subscription     │
                    └───────────────────┘
```

### Service Hierarchy Integration

```
Core Services (Phase 0)
├── DatabaseService (Enhanced with subscription tables)
├── SecurityService (Enhanced with Clerk credential storage)
└── UserService (Enhanced with subscription management)

Business Services (Phase 1)
├── ClerkAuthenticationService (New - Manages Clerk integration)
├── SubscriptionService (New - Validates and manages subscriptions)
├── FeatureGatingService (New - Controls premium feature access)
└── PrivacyConsentService (New - Manages granular permissions)

Intelligence Services (Phase 2) - Premium Features
├── CompanyIntelligenceService (Enhanced with premium gating)
├── AnalyticsService (Enhanced with subscription validation)
└── AIProcessingService (Enhanced with privacy consent)

Integration Services (Phase 2)
├── ClerkWebhookService (New - Handles subscription events)
└── BillingIntegrationService (New - Manages payment events)
```

---

## Core Service Specifications

### ClerkAuthenticationService

**Purpose**: Primary interface for all Clerk.com authentication operations while maintaining PersonalFlow's privacy-first architecture.

```typescript
export class ClerkAuthenticationService extends BaseService {
  private clerkClient: ClerkClient;
  private securityService: SecurityService;
  private subscriptionService: SubscriptionService;
  private privacyConsentService: PrivacyConsentService;

  // Core Authentication Methods
  async initializeClerkClient(): Promise<ServiceResult<void>> {
    try {
      this.clerkClient = new ClerkClient({
        publishableKey: await this.getEncryptedClerkKey(),
        environment: this.getEnvironment(),
        // Privacy-focused configuration
        telemetry: false,
        dataCollection: 'minimal'
      });
      
      return ServiceResultBuilder.success(undefined, 'Clerk client initialized');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to initialize Clerk client');
    }
  }

  async signIn(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>> {
    try {
      // Validate local prerequisites
      await this.validateSecurityRequirements();
      
      // Perform Clerk authentication
      const clerkResult = await this.clerkClient.signIn(credentials);
      
      // Store authentication state securely
      const authState = await this.securityService.encryptAndStore({
        userId: clerkResult.userId,
        sessionToken: clerkResult.sessionToken,
        subscriptionTier: clerkResult.subscriptionTier,
        expiresAt: clerkResult.expiresAt
      }, 'clerk_auth_state');

      // Initialize subscription validation
      const subscriptionResult = await this.subscriptionService.validateAndCache(
        clerkResult.userId,
        clerkResult.subscriptionTier
      );

      // Audit authentication event
      await this.auditService.logSecurityEvent({
        event: 'user_authentication',
        userId: clerkResult.userId,
        method: credentials.method,
        timestamp: new Date(),
        ipAddress: await this.getClientIP(),
        userAgent: await this.getUserAgent()
      });

      return ServiceResultBuilder.success({
        user: clerkResult.user,
        subscription: subscriptionResult.data,
        sessionValid: true,
        requiresPrivacyConsent: await this.checkPrivacyConsentRequired(clerkResult.userId)
      }, 'Authentication successful');

    } catch (error) {
      await this.auditService.logSecurityEvent({
        event: 'authentication_failure',
        error: error.message,
        timestamp: new Date()
      });
      
      return ServiceResultBuilder.error(error, 'Authentication failed');
    }
  }

  async signUp(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>> {
    try {
      // Privacy consent validation
      if (!userData.privacyConsent || !userData.termsAcceptance) {
        return ServiceResultBuilder.error(
          new Error('Privacy consent required'),
          'Privacy consent and terms acceptance required for account creation'
        );
      }

      // Create Clerk user with minimal data
      const clerkResult = await this.clerkClient.signUp({
        emailAddress: userData.email,
        password: userData.password,
        firstName: userData.firstName,
        lastName: userData.lastName,
        // Explicitly opt out of marketing
        unsafeMetadata: {
          marketing_consent: false,
          data_processing_consent: userData.dataProcessingConsent,
          created_via: 'personalflow_desktop'
        }
      });

      // Store authentication state
      const authState = await this.securityService.encryptAndStore({
        userId: clerkResult.userId,
        sessionToken: clerkResult.sessionToken,
        subscriptionTier: 'free',
        createdAt: new Date(),
        privacyConsents: userData.privacyConsents
      }, 'clerk_auth_state');

      // Initialize privacy consent tracking
      await this.privacyConsentService.initializeUserConsents(
        clerkResult.userId,
        userData.privacyConsents
      );

      // Initialize free tier subscription
      await this.subscriptionService.initializeFreeTier(clerkResult.userId);

      return ServiceResultBuilder.success({
        user: clerkResult.user,
        subscription: { tier: 'free', features: FREE_TIER_FEATURES },
        sessionValid: true,
        requiresEmailVerification: !clerkResult.emailVerified
      }, 'Account created successfully');

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Account creation failed');
    }
  }

  async signOut(): Promise<ServiceResult<void>> {
    try {
      // Clear Clerk session
      await this.clerkClient.signOut();
      
      // Clear local authentication state
      await this.securityService.clearSecureData('clerk_auth_state');
      
      // Clear subscription cache
      await this.subscriptionService.clearCache();
      
      // Audit sign out event
      const currentUser = await this.getCurrentUser();
      if (currentUser.success) {
        await this.auditService.logSecurityEvent({
          event: 'user_signout',
          userId: currentUser.data.id,
          timestamp: new Date()
        });
      }

      // Reset feature gates to free tier
      await this.featureGatingService.resetToFreeTier();

      return ServiceResultBuilder.success(undefined, 'Signed out successfully');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Sign out failed');
    }
  }

  async getCurrentUser(): Promise<ServiceResult<AuthenticatedUser | null>> {
    try {
      // Check local authentication state first
      const authState = await this.securityService.getSecureData('clerk_auth_state');
      if (!authState.success) {
        return ServiceResultBuilder.success(null, 'No authenticated user');
      }

      // Validate session with Clerk
      const sessionValid = await this.validateSession(authState.data.sessionToken);
      if (!sessionValid.success) {
        // Clear invalid session
        await this.clearAuthenticationState();
        return ServiceResultBuilder.success(null, 'Session expired');
      }

      // Get current subscription status
      const subscription = await this.subscriptionService.getCurrentSubscription(
        authState.data.userId
      );

      return ServiceResultBuilder.success({
        id: authState.data.userId,
        email: sessionValid.data.emailAddress,
        name: sessionValid.data.name,
        subscription: subscription.data,
        sessionExpiresAt: authState.data.expiresAt,
        privacyConsents: await this.privacyConsentService.getUserConsents(authState.data.userId)
      }, 'Current user retrieved');

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to get current user');
    }
  }

  // Premium Feature Access Control
  async validatePremiumFeatureAccess(
    featureType: PremiumFeatureType,
    dataProcessingRequired: boolean = false
  ): Promise<ServiceResult<FeatureAccessResult>> {
    try {
      const currentUser = await this.getCurrentUser();
      if (!currentUser.success || !currentUser.data) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'authentication_required',
          upgradePrompt: 'Sign in to access premium features',
          allowedActions: ['view_upgrade_info', 'create_account']
        });
      }

      // Validate subscription
      const subscriptionAccess = await this.subscriptionService.validateFeatureAccess(
        currentUser.data.id,
        featureType
      );

      if (!subscriptionAccess.success || !subscriptionAccess.data.hasAccess) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'subscription_required',
          upgradePrompt: `Upgrade to ${subscriptionAccess.data.requiredTier} to access ${featureType}`,
          allowedActions: ['view_pricing', 'upgrade_subscription']
        });
      }

      // Check privacy consent for data processing
      if (dataProcessingRequired) {
        const consentResult = await this.privacyConsentService.validateDataProcessingConsent(
          currentUser.data.id,
          featureType
        );

        if (!consentResult.success || !consentResult.data.hasConsent) {
          return ServiceResultBuilder.success({
            hasAccess: false,
            reason: 'consent_required',
            upgradePrompt: `Grant data processing consent to use ${featureType}`,
            allowedActions: ['review_privacy_settings', 'grant_consent']
          });
        }
      }

      return ServiceResultBuilder.success({
        hasAccess: true,
        reason: 'authorized',
        featureType,
        subscriptionTier: subscriptionAccess.data.tier,
        consentGranted: dataProcessingRequired
      });

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Feature access validation failed');
    }
  }

  // Session Management
  async refreshSession(): Promise<ServiceResult<void>> {
    try {
      const authState = await this.securityService.getSecureData('clerk_auth_state');
      if (!authState.success) {
        return ServiceResultBuilder.error(
          new Error('No active session'),
          'No authentication state found'
        );
      }

      // Refresh with Clerk
      const refreshResult = await this.clerkClient.sessions.refreshSession(
        authState.data.sessionToken
      );

      // Update stored authentication state
      const updatedAuthState = {
        ...authState.data,
        sessionToken: refreshResult.sessionToken,
        expiresAt: refreshResult.expiresAt
      };

      await this.securityService.encryptAndStore(updatedAuthState, 'clerk_auth_state');

      return ServiceResultBuilder.success(undefined, 'Session refreshed successfully');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Session refresh failed');
    }
  }

  // Privacy and Security Helpers
  private async validateSecurityRequirements(): Promise<ServiceResult<void>> {
    // Ensure biometric auth is available and configured
    const biometricResult = await this.securityService.isBiometricAvailable();
    if (!biometricResult.success || !biometricResult.data) {
      // Fall back to system keychain if biometric not available
      const keychainAvailable = await this.securityService.isKeychainAvailable();
      if (!keychainAvailable.success) {
        return ServiceResultBuilder.error(
          new Error('No secure credential storage available'),
          'Biometric or keychain authentication required'
        );
      }
    }

    return ServiceResultBuilder.success(undefined);
  }

  private async getEncryptedClerkKey(): Promise<string> {
    const keyResult = await this.securityService.getSecureData('clerk_publishable_key');
    if (!keyResult.success) {
      throw new Error('Clerk publishable key not found in secure storage');
    }
    return keyResult.data;
  }

  private getEnvironment(): 'production' | 'development' {
    return process.env.NODE_ENV === 'production' ? 'production' : 'development';
  }
}
```

### SubscriptionService

**Purpose**: Manages subscription validation, feature access control, and billing integration while maintaining local-first architecture.

```typescript
export class SubscriptionService extends DatabaseService {
  private clerkClient: ClerkClient;
  private billingService: BillingIntegrationService;
  private auditService: AuditService;

  // Subscription Validation
  async validateAndCache(
    userId: string,
    subscriptionTier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    try {
      // Check local cache first
      const cachedSubscription = await this.getCachedSubscription(userId);
      if (cachedSubscription.success && this.isCacheValid(cachedSubscription.data)) {
        return ServiceResultBuilder.success(cachedSubscription.data);
      }

      // Validate with Clerk
      const clerkSubscription = await this.clerkClient.subscriptions.getSubscription(userId);
      
      // Validate with billing provider
      const billingValidation = await this.billingService.validateSubscription(
        userId,
        clerkSubscription.subscriptionId
      );

      const subscriptionInfo: SubscriptionInfo = {
        userId,
        tier: subscriptionTier,
        status: clerkSubscription.status,
        validUntil: clerkSubscription.currentPeriodEnd,
        features: this.getFeaturesByTier(subscriptionTier),
        usage: await this.getCurrentUsage(userId),
        billingValid: billingValidation.data.valid,
        lastValidated: new Date()
      };

      // Cache subscription info locally
      await this.cacheSubscription(userId, subscriptionInfo);

      return ServiceResultBuilder.success(subscriptionInfo);
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Subscription validation failed');
    }
  }

  async validateFeatureAccess(
    userId: string,
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<FeatureAccessInfo>> {
    try {
      const subscription = await this.getCurrentSubscription(userId);
      if (!subscription.success) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'no_subscription',
          requiredTier: this.getRequiredTierForFeature(featureType),
          currentTier: 'none'
        });
      }

      const hasFeatureAccess = subscription.data.features.includes(featureType);
      const hasValidSubscription = subscription.data.status === 'active' && 
                                 subscription.data.validUntil > new Date();

      if (!hasFeatureAccess || !hasValidSubscription) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: hasValidSubscription ? 'feature_not_included' : 'subscription_expired',
          requiredTier: this.getRequiredTierForFeature(featureType),
          currentTier: subscription.data.tier
        });
      }

      // Check usage limits for metered features
      const usageCheck = await this.checkUsageLimits(userId, featureType);
      if (!usageCheck.success || usageCheck.data.exceeded) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'usage_limit_exceeded',
          requiredTier: subscription.data.tier,
          currentTier: subscription.data.tier,
          usageInfo: usageCheck.data
        });
      }

      return ServiceResultBuilder.success({
        hasAccess: true,
        reason: 'authorized',
        tier: subscription.data.tier,
        currentTier: subscription.data.tier
      });

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Feature access validation failed');
    }
  }

  // Usage Tracking
  async trackFeatureUsage(
    userId: string,
    featureType: PremiumFeatureType,
    usageMetrics: UsageMetrics
  ): Promise<ServiceResult<void>> {
    try {
      const usage: FeatureUsage = {
        userId,
        featureType,
        timestamp: new Date(),
        metrics: usageMetrics,
        sessionId: await this.getCurrentSessionId()
      };

      // Store in local database
      await this.executeQuery(
        `INSERT INTO feature_usage (user_id, feature_type, timestamp, metrics, session_id)
         VALUES (?, ?, ?, ?, ?)`,
        [usage.userId, usage.featureType, usage.timestamp, JSON.stringify(usage.metrics), usage.sessionId]
      );

      // Update cached usage counters
      await this.updateUsageCounters(userId, featureType, usageMetrics);

      // Check if we need to sync usage to billing provider
      const syncNeeded = await this.shouldSyncUsage(userId, featureType);
      if (syncNeeded.success && syncNeeded.data) {
        void this.syncUsageToBilling(userId, featureType); // Background sync
      }

      return ServiceResultBuilder.success(undefined, 'Feature usage tracked');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to track feature usage');
    }
  }

  private getFeaturesByTier(tier: SubscriptionTier): PremiumFeatureType[] {
    const featureMap: Record<SubscriptionTier, PremiumFeatureType[]> = {
      free: [
        'contact_management',
        'company_basic',
        'notes',
        'csv_import_export',
        'basic_search'
      ],
      premium: [
        'contact_management',
        'company_basic',
        'notes',
        'csv_import_export',
        'basic_search',
        'ai_company_intelligence',
        'advanced_analytics',
        'cloud_backup',
        'premium_support'
      ],
      enterprise: [
        'contact_management',
        'company_basic',
        'notes',
        'csv_import_export',
        'basic_search',
        'ai_company_intelligence',
        'advanced_analytics',
        'cloud_backup',
        'premium_support',
        'team_collaboration',
        'advanced_integrations',
        'enterprise_sso',
        'priority_support',
        'custom_fields'
      ]
    };

    return featureMap[tier] || featureMap.free;
  }
}
```

### FeatureGatingService

**Purpose**: Provides fine-grained access control for premium features with graceful degradation and clear user guidance.

```typescript
export class FeatureGatingService extends BaseService {
  private subscriptionService: SubscriptionService;
  private privacyConsentService: PrivacyConsentService;
  private authService: ClerkAuthenticationService;

  async checkFeatureAccess(
    featureType: PremiumFeatureType,
    context?: FeatureContext
  ): Promise<ServiceResult<FeatureGateResult>> {
    try {
      // Check authentication requirement
      const authResult = await this.checkAuthenticationRequirement(featureType);
      if (!authResult.success || !authResult.data.hasAccess) {
        return ServiceResultBuilder.success({
          allowed: false,
          gate: 'authentication',
          message: authResult.data.message,
          upgradeOptions: authResult.data.upgradeOptions,
          fallbackFeatures: this.getFallbackFeatures(featureType)
        });
      }

      // Check subscription requirement
      const subscriptionResult = await this.subscriptionService.validateFeatureAccess(
        authResult.data.userId,
        featureType
      );

      if (!subscriptionResult.success || !subscriptionResult.data.hasAccess) {
        return ServiceResultBuilder.success({
          allowed: false,
          gate: 'subscription',
          message: this.getSubscriptionGateMessage(featureType, subscriptionResult.data),
          upgradeOptions: this.getUpgradeOptions(subscriptionResult.data),
          fallbackFeatures: this.getFallbackFeatures(featureType)
        });
      }

      // Check privacy consent for data processing features
      if (this.requiresDataProcessing(featureType)) {
        const consentResult = await this.privacyConsentService.validateDataProcessingConsent(
          authResult.data.userId,
          featureType
        );

        if (!consentResult.success || !consentResult.data.hasConsent) {
          return ServiceResultBuilder.success({
            allowed: false,
            gate: 'privacy_consent',
            message: this.getPrivacyConsentMessage(featureType),
            upgradeOptions: this.getConsentOptions(featureType),
            fallbackFeatures: this.getFallbackFeatures(featureType)
          });
        }
      }

      // All gates passed
      return ServiceResultBuilder.success({
        allowed: true,
        gate: 'none',
        message: 'Feature access granted',
        featureConfig: await this.getFeatureConfiguration(featureType, context)
      });

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Feature gate check failed');
    }
  }

  // Feature Gate UI Components
  async getFeatureGateUI(
    featureType: PremiumFeatureType,
    gateResult: FeatureGateResult
  ): Promise<ServiceResult<FeatureGateUI>> {
    try {
      const gateUIConfig: Record<string, FeatureGateUIConfig> = {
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
          title: `Upgrade to ${gateResult.upgradeOptions?.requiredTier} for ${this.getFeatureDisplayName(featureType)}`,
          description: this.getFeatureDescription(featureType),
          primaryAction: {
            label: `Upgrade to ${gateResult.upgradeOptions?.requiredTier}`,
            action: 'open_billing',
            variant: 'primary'
          },
          secondaryAction: {
            label: 'Learn More',
            action: 'show_feature_comparison',
            variant: 'secondary'
          },
          pricingPreview: await this.getPricingPreview(gateResult.upgradeOptions?.requiredTier),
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

      return ServiceResultBuilder.success({
        config: gateUIConfig[gateResult.gate],
        fallbackFeatures: gateResult.fallbackFeatures,
        contextualHelp: await this.getContextualHelp(featureType, gateResult.gate)
      });

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to generate feature gate UI');
    }
  }

  private getFallbackFeatures(featureType: PremiumFeatureType): FallbackFeature[] {
    const fallbackMap: Record<PremiumFeatureType, FallbackFeature[]> = {
      ai_company_intelligence: [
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
      advanced_analytics: [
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
      cloud_backup: [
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
      ]
    };

    return fallbackMap[featureType] || [];
  }
}
```

---

## Database Schema Enhancements

### Authentication and Subscription Tables

```sql
-- Clerk Authentication State (Encrypted)
CREATE TABLE clerk_auth_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT UNIQUE NOT NULL,
  encrypted_session_data TEXT NOT NULL, -- Encrypted JSON with session info
  subscription_tier TEXT NOT NULL DEFAULT 'free',
  last_validated DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Subscription Information Cache
CREATE TABLE subscription_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT UNIQUE NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL, -- active, expired, cancelled, past_due
  valid_until DATETIME NOT NULL,
  features TEXT NOT NULL, -- JSON array of enabled features
  billing_valid BOOLEAN DEFAULT true,
  last_synced DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Privacy Consent Tracking
CREATE TABLE privacy_consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  feature_type TEXT NOT NULL,
  consent_granted BOOLEAN NOT NULL,
  consent_version TEXT NOT NULL,
  granted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  data_processing_details TEXT, -- JSON with processing specifics
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, feature_type)
);

-- Feature Usage Tracking
CREATE TABLE feature_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  feature_type TEXT NOT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  metrics TEXT NOT NULL, -- JSON with usage metrics
  session_id TEXT,
  success BOOLEAN DEFAULT true,
  processing_duration INTEGER, -- milliseconds
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Audit Log for Security and Compliance
CREATE TABLE security_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  event_type TEXT NOT NULL,
  event_data TEXT, -- JSON with event details
  ip_address TEXT,
  user_agent TEXT,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  severity TEXT DEFAULT 'info' -- info, warning, error, critical
);

-- Indexes for Performance
CREATE INDEX idx_clerk_auth_user_id ON clerk_auth_state(user_id);
CREATE INDEX idx_clerk_auth_expires ON clerk_auth_state(expires_at);
CREATE INDEX idx_subscription_cache_user_id ON subscription_cache(user_id);
CREATE INDEX idx_subscription_cache_status ON subscription_cache(status, valid_until);
CREATE INDEX idx_privacy_consents_user_feature ON privacy_consents(user_id, feature_type);
CREATE INDEX idx_feature_usage_user_feature ON feature_usage(user_id, feature_type);
CREATE INDEX idx_feature_usage_timestamp ON feature_usage(timestamp);
CREATE INDEX idx_security_audit_user_id ON security_audit_log(user_id);
CREATE INDEX idx_security_audit_timestamp ON security_audit_log(timestamp);
```

---

## IPC Handler Implementation

### Authentication Handlers

```typescript
// Enhanced IPC handlers using UnifiedHandlerFactory
import { UnifiedHandlerFactory } from '../../utils/UnifiedHandlerFactory';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';

export function registerClerkAuthenticationHandlers(
  ipcMain: IpcMain,
  serviceManager: ServiceManager
): string[] {
  const registeredEvents: string[] = [];
  
  const clerkAuthService = serviceManager.getService<ClerkAuthenticationService>('ClerkAuthenticationService');
  const subscriptionService = serviceManager.getService<SubscriptionService>('SubscriptionService');
  const featureGatingService = serviceManager.getService<FeatureGatingService>('FeatureGatingService');

  // Sign In Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:sign-in',
      async (event, credentials: SignInCredentials) => {
        const result = await clerkAuthService.signIn(credentials);
        
        if (result.success) {
          return createSuccessResult(result.data, 'Sign in successful');
        }
        
        return createErrorResult(
          result.error,
          IpcErrorCode.AUTHENTICATION_ERROR,
          'Sign in failed'
        );
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8 }
            },
            required: ['email', 'password']
          }
        },
        rateLimiting: {
          windowMs: 15 * 60 * 1000, // 15 minutes
          maxAttempts: 5
        },
        auditLogging: true
      }
    )
  );

  // Sign Up Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:sign-up',
      async (event, userData: SignUpData) => {
        const result = await clerkAuthService.signUp(userData);
        
        if (result.success) {
          return createSuccessResult(result.data, 'Account created successfully');
        }
        
        return createErrorResult(
          result.error,
          IpcErrorCode.VALIDATION_ERROR,
          'Account creation failed'
        );
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8 },
              firstName: { type: 'string', minLength: 1 },
              lastName: { type: 'string', minLength: 1 },
              privacyConsent: { type: 'boolean', const: true },
              termsAcceptance: { type: 'boolean', const: true },
              dataProcessingConsent: { type: 'boolean' }
            },
            required: ['email', 'password', 'firstName', 'lastName', 'privacyConsent', 'termsAcceptance']
          }
        },
        rateLimiting: {
          windowMs: 60 * 60 * 1000, // 1 hour
          maxAttempts: 3
        },
        auditLogging: true
      }
    )
  );

  // Current User Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:current-user',
      async (event) => {
        const result = await clerkAuthService.getCurrentUser();
        
        if (result.success) {
          return createSuccessResult(result.data, 'Current user retrieved');
        }
        
        return createErrorResult(
          result.error,
          IpcErrorCode.AUTHENTICATION_ERROR,
          'Failed to get current user'
        );
      },
      {
        rateLimiting: {
          windowMs: 60 * 1000, // 1 minute
          maxAttempts: 60 // Allow frequent checks
        }
      }
    )
  );

  // Feature Access Validation Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:validate-feature-access',
      async (event, { featureType, dataProcessingRequired }: FeatureAccessRequest) => {
        const result = await clerkAuthService.validatePremiumFeatureAccess(
          featureType,
          dataProcessingRequired
        );
        
        if (result.success) {
          return createSuccessResult(result.data, 'Feature access validated');
        }
        
        return createErrorResult(
          result.error,
          IpcErrorCode.ACCESS_DENIED,
          'Feature access validation failed'
        );
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              featureType: { type: 'string', enum: Object.values(PremiumFeatureType) },
              dataProcessingRequired: { type: 'boolean' }
            },
            required: ['featureType']
          }
        },
        rateLimiting: {
          windowMs: 60 * 1000,
          maxAttempts: 100 // Allow frequent feature checks
        }
      }
    )
  );

  // Feature Gate UI Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:get-feature-gate-ui',
      async (event, { featureType }: FeatureGateUIRequest) => {
        const accessResult = await featureGatingService.checkFeatureAccess(featureType);
        if (!accessResult.success) {
          return createErrorResult(
            accessResult.error,
            IpcErrorCode.INTERNAL_ERROR,
            'Failed to check feature access'
          );
        }

        const uiResult = await featureGatingService.getFeatureGateUI(
          featureType,
          accessResult.data
        );

        if (uiResult.success) {
          return createSuccessResult(uiResult.data, 'Feature gate UI generated');
        }

        return createErrorResult(
          uiResult.error,
          IpcErrorCode.INTERNAL_ERROR,
          'Failed to generate feature gate UI'
        );
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              featureType: { type: 'string', enum: Object.values(PremiumFeatureType) }
            },
            required: ['featureType']
          }
        }
      }
    )
  );

  return registeredEvents;
}
```

---

## Security and Privacy Implementation

### Credential Storage Security

```typescript
// Enhanced SecurityService integration
export class ClerkCredentialManager {
  private securityService: SecurityService;
  private auditService: AuditService;

  constructor(securityService: SecurityService, auditService: AuditService) {
    this.securityService = securityService;
    this.auditService = auditService;
  }

  async storeClerkCredentials(credentials: ClerkCredentials): Promise<ServiceResult<void>> {
    try {
      // Encrypt credentials with user's master key
      const encryptedData = await this.securityService.encryptData(
        JSON.stringify(credentials),
        'user_master_key'
      );

      // Store in system keychain with biometric protection
      const keychainResult = await this.securityService.storeInKeychain(
        'clerk_credentials',
        encryptedData.data.encryptedData,
        {
          requireBiometric: true,
          accessGroup: 'personalflow.auth',
          synchronizable: false // Never sync auth data
        }
      );

      if (!keychainResult.success) {
        return ServiceResultBuilder.error(
          keychainResult.error,
          'Failed to store credentials securely'
        );
      }

      // Audit credential storage
      await this.auditService.logSecurityEvent({
        event: 'credential_storage',
        timestamp: new Date(),
        success: true,
        metadata: {
          storageMethod: 'keychain_biometric',
          encryptionMethod: 'aes256_user_key'
        }
      });

      return ServiceResultBuilder.success(undefined, 'Credentials stored securely');
    } catch (error) {
      await this.auditService.logSecurityEvent({
        event: 'credential_storage_failure',
        timestamp: new Date(),
        success: false,
        error: error.message
      });

      return ServiceResultBuilder.error(error, 'Credential storage failed');
    }
  }

  async retrieveClerkCredentials(): Promise<ServiceResult<ClerkCredentials | null>> {
    try {
      // Attempt biometric authentication first
      const biometricAuth = await this.securityService.authenticateWithBiometrics();
      if (!biometricAuth.success) {
        return ServiceResultBuilder.error(
          biometricAuth.error,
          'Biometric authentication required for credential access'
        );
      }

      // Retrieve encrypted data from keychain
      const keychainData = await this.securityService.retrieveFromKeychain('clerk_credentials');
      if (!keychainData.success) {
        return ServiceResultBuilder.success(null, 'No stored credentials found');
      }

      // Decrypt credentials
      const decryptedData = await this.securityService.decryptData({
        encryptedData: keychainData.data,
        keyId: 'user_master_key'
      });

      if (!decryptedData.success) {
        return ServiceResultBuilder.error(
          decryptedData.error,
          'Failed to decrypt stored credentials'
        );
      }

      const credentials = JSON.parse(decryptedData.data) as ClerkCredentials;

      // Audit credential access
      await this.auditService.logSecurityEvent({
        event: 'credential_access',
        timestamp: new Date(),
        success: true,
        metadata: {
          authMethod: 'biometric',
          accessReason: 'authentication_flow'
        }
      });

      return ServiceResultBuilder.success(credentials, 'Credentials retrieved successfully');
    } catch (error) {
      await this.auditService.logSecurityEvent({
        event: 'credential_access_failure',
        timestamp: new Date(),
        success: false,
        error: error.message
      });

      return ServiceResultBuilder.error(error, 'Credential retrieval failed');
    }
  }
}
```

---

## Performance Optimization

### Caching Strategy

```typescript
export class ClerkCacheManager {
  private static readonly CACHE_TTL = {
    USER_INFO: 5 * 60 * 1000,        // 5 minutes
    SUBSCRIPTION: 10 * 60 * 1000,    // 10 minutes
    FEATURE_ACCESS: 2 * 60 * 1000,   // 2 minutes
    PRIVACY_CONSENTS: 30 * 60 * 1000 // 30 minutes
  };

  private cache = new Map<string, CacheEntry>();
  private databaseService: DatabaseService;

  async getCachedUserInfo(userId: string): Promise<ServiceResult<AuthenticatedUser | null>> {
    const cacheKey = `user_info:${userId}`;
    const cached = this.cache.get(cacheKey);
    
    if (cached && this.isCacheValid(cached, ClerkCacheManager.CACHE_TTL.USER_INFO)) {
      return ServiceResultBuilder.success(cached.data);
    }

    return ServiceResultBuilder.success(null, 'Cache miss');
  }

  async setCachedUserInfo(userId: string, userInfo: AuthenticatedUser): Promise<void> {
    const cacheKey = `user_info:${userId}`;
    this.cache.set(cacheKey, {
      data: userInfo,
      timestamp: Date.now(),
      ttl: ClerkCacheManager.CACHE_TTL.USER_INFO
    });

    // Also persist to database for offline access
    await this.databaseService.executeQuery(
      `INSERT OR REPLACE INTO user_info_cache (user_id, data, expires_at)
       VALUES (?, ?, ?)`,
      [
        userId,
        JSON.stringify(userInfo),
        new Date(Date.now() + ClerkCacheManager.CACHE_TTL.USER_INFO)
      ]
    );
  }

  // Background cache warming
  async warmCache(userId: string): Promise<void> {
    try {
      // Pre-load frequently accessed data
      const promises = [
        this.preloadUserInfo(userId),
        this.preloadSubscriptionInfo(userId),
        this.preloadPrivacyConsents(userId)
      ];

      await Promise.all(promises);
    } catch (error) {
      // Cache warming failures should not block normal operation
      console.warn('Cache warming failed:', error);
    }
  }

  private isCacheValid(entry: CacheEntry, ttl: number): boolean {
    return Date.now() - entry.timestamp < ttl;
  }
}
```

---

## Error Handling and Recovery

### Comprehensive Error Scenarios

```typescript
export class ClerkErrorHandler {
  static async handleAuthenticationError(
    error: ClerkError,
    context: AuthenticationContext
  ): Promise<ServiceResult<ErrorRecovery>> {
    switch (error.code) {
      case 'session_expired':
        return await this.handleSessionExpiry(context);
      
      case 'invalid_credentials':
        return await this.handleInvalidCredentials(error, context);
      
      case 'network_error':
        return await this.handleNetworkError(context);
      
      case 'subscription_expired':
        return await this.handleSubscriptionExpiry(context);
      
      default:
        return await this.handleUnknownError(error, context);
    }
  }

  private static async handleSessionExpiry(
    context: AuthenticationContext
  ): Promise<ServiceResult<ErrorRecovery>> {
    return ServiceResultBuilder.success({
      recoveryAction: 'refresh_session',
      userMessage: 'Your session has expired. Please sign in again.',
      allowRetry: true,
      fallbackOptions: [
        {
          action: 'continue_offline',
          label: 'Continue without premium features'
        }
      ]
    });
  }

  private static async handleNetworkError(
    context: AuthenticationContext
  ): Promise<ServiceResult<ErrorRecovery>> {
    return ServiceResultBuilder.success({
      recoveryAction: 'offline_mode',
      userMessage: 'Network unavailable. Using cached authentication.',
      allowRetry: true,
      fallbackOptions: [
        {
          action: 'retry_connection',
          label: 'Try again'
        },
        {
          action: 'continue_offline',
          label: 'Work offline'
        }
      ]
    });
  }
}
```

---

## Testing Strategy

### BDD Test Scenarios Integration

```typescript
// Integration with Vitest for comprehensive testing
describe('Clerk Authentication Integration', () => {
  let authService: ClerkAuthenticationService;
  let subscriptionService: SubscriptionService;
  let mockClerkClient: jest.Mocked<ClerkClient>;

  beforeEach(async () => {
    // Setup test services with mocked dependencies
    mockClerkClient = createMockClerkClient();
    authService = new ClerkAuthenticationService(
      mockClerkClient,
      mockSecurityService,
      mockSubscriptionService
    );
  });

  describe('Feature: Optional Authentication for Core Features', () => {
    describe('Scenario: First-time user accesses core features', () => {
      test('Given I am a first-time PersonalFlow user', async () => {
        // Arrange
        const mockUser = null;
        
        // When I launch the application
        const featureAccess = await authService.validatePremiumFeatureAccess('contact_management');
        
        // Then I should be able to use core features
        expect(featureAccess.success).toBe(true);
        expect(featureAccess.data?.hasAccess).toBe(true);
      });

      test('When I attempt to access an AI-powered feature without authentication', async () => {
        // Arrange - no authenticated user
        
        // When
        const aiFeatureAccess = await authService.validatePremiumFeatureAccess('ai_company_intelligence');
        
        // Then
        expect(aiFeatureAccess.success).toBe(true);
        expect(aiFeatureAccess.data?.hasAccess).toBe(false);
        expect(aiFeatureAccess.data?.reason).toBe('authentication_required');
      });
    });
  });

  describe('Feature: Premium Feature Gating', () => {
    describe('Scenario: Premium user accesses AI company features', () => {
      test('Given I am authenticated with an active premium subscription', async () => {
        // Arrange
        mockClerkClient.getCurrentUser.mockResolvedValue({
          id: 'user123',
          subscription: { tier: 'premium', status: 'active' }
        });
        
        // When
        const aiAccess = await authService.validatePremiumFeatureAccess(
          'ai_company_intelligence',
          true // requires data processing
        );
        
        // Then
        expect(aiAccess.success).toBe(true);
        expect(aiAccess.data?.hasAccess).toBe(true);
      });
    });
  });
});
```

---

## Deployment and Configuration

### Environment Configuration

```typescript
export interface ClerkConfig {
  publishableKey: string;
  secretKey: string;
  environment: 'production' | 'development';
  webhookSecret: string;
  features: {
    biometricAuth: boolean;
    offlineMode: boolean;
    enterpriseSSO: boolean;
  };
  privacy: {
    dataRetentionDays: number;
    requireExplicitConsent: boolean;
    enableAuditLogs: boolean;
  };
  performance: {
    cacheTimeouts: CacheTimeouts;
    maxRetryAttempts: number;
    requestTimeoutMs: number;
  };
}

export const getClerkConfig = async (): Promise<ClerkConfig> => {
  const isProd = process.env.NODE_ENV === 'production';
  
  return {
    publishableKey: await getSecureEnvVar('CLERK_PUBLISHABLE_KEY'),
    secretKey: await getSecureEnvVar('CLERK_SECRET_KEY'),
    environment: isProd ? 'production' : 'development',
    webhookSecret: await getSecureEnvVar('CLERK_WEBHOOK_SECRET'),
    features: {
      biometricAuth: true,
      offlineMode: true,
      enterpriseSSO: isProd
    },
    privacy: {
      dataRetentionDays: 90,
      requireExplicitConsent: true,
      enableAuditLogs: true
    },
    performance: {
      cacheTimeouts: {
        userInfo: 5 * 60 * 1000,
        subscription: 10 * 60 * 1000,
        featureAccess: 2 * 60 * 1000
      },
      maxRetryAttempts: 3,
      requestTimeoutMs: 10000
    }
  };
};
```

---

## Migration and Rollback Strategy

### Safe Deployment Process

```typescript
export class ClerkMigrationService extends BaseService {
  async migrateExistingUsers(): Promise<ServiceResult<MigrationResult>> {
    try {
      // Phase 1: Add authentication tables without affecting existing data
      await this.createAuthenticationTables();
      
      // Phase 2: Migrate existing user preferences to new privacy consent system
      await this.migratePrivacySettings();
      
      // Phase 3: Initialize all existing users with free tier access
      await this.initializeFreeTierForExistingUsers();
      
      // Phase 4: Enable feature gating gradually
      await this.enableFeatureGatingPhase();

      return ServiceResultBuilder.success({
        usersProcessed: await this.getUserCount(),
        featuresEnabled: this.getEnabledFeatures(),
        rollbackAvailable: true
      });
    } catch (error) {
      await this.initiateRollback();
      return ServiceResultBuilder.error(error, 'Migration failed, rollback initiated');
    }
  }

  async rollbackClerkIntegration(): Promise<ServiceResult<void>> {
    try {
      // Disable all authentication requirements
      await this.disableAuthenticationGates();
      
      // Ensure all features remain accessible without authentication
      await this.enableAllFeaturesForAnonymous();
      
      // Preserve all user data
      await this.preserveUserData();

      return ServiceResultBuilder.success(undefined, 'Rollback completed successfully');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Rollback failed - manual intervention required');
    }
  }
}
```

---

## Success Metrics and Monitoring

### Key Performance Indicators

```typescript
export interface ClerkIntegrationMetrics {
  authentication: {
    signUpConversionRate: number;
    signInSuccessRate: number;
    sessionDurationAvg: number;
    biometricAuthAdoption: number;
  };
  subscription: {
    freeToPremiumConversion: number;
    subscriptionChurnRate: number;
    featureUsageByTier: Record<SubscriptionTier, FeatureUsageStats>;
    revenuePerUser: number;
  };
  privacy: {
    consentGrantRate: number;
    dataExportRequests: number;
    privacySettingsModification: number;
    auditLogAccuracy: number;
  };
  performance: {
    authenticationLatency: number;
    featureGateResponseTime: number;
    offlineModeFallbackRate: number;
    errorRecoveryRate: number;
  };
  userExperience: {
    supportTicketVolume: number;
    featureDiscoveryRate: number;
    upgradeIntentSignals: number;
    userSatisfactionScore: number;
  };
}
```

---

**This comprehensive technical specification provides a complete foundation for implementing Clerk.com authentication integration while maintaining PersonalFlow's privacy-first principles, local-first architecture, and premium feature monetization strategy. The architecture is designed for scalability, security, and seamless user experience across all subscription tiers.**
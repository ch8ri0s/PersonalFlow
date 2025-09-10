# PersonalFlow CRM - Clerk Authentication Implementation Guide

## Document Status
**Status**: Ready for Development  
**Version**: 1.0  
**Last Updated**: 2025-09-10  
**Created By**: Implementation Architect  
**Review Status**: Pending Quality Review  

## Executive Summary

This implementation guide provides comprehensive step-by-step instructions for integrating Clerk.com authentication into PersonalFlow CRM while maintaining privacy-first principles, local-first architecture, and seamless premium feature monetization.

**Implementation Strategy:**
- **Phase-based rollout** aligned with PersonalFlow's existing development roadmap
- **Service-first approach** extending proven BaseService and DatabaseService patterns
- **Privacy-by-design** with granular consent management and local-first guarantees
- **Comprehensive testing** using established Vitest patterns with BDD scenarios
- **Performance maintenance** ensuring sub-500ms operation targets throughout

---

## Implementation Phases Overview

### Phase 1: Foundation & Core Services (Weeks 1-4)
**Goal**: Establish authentication infrastructure without breaking existing functionality

**Key Deliverables:**
- ClerkAuthenticationService implementation
- Database schema enhancements
- Basic IPC handlers for authentication
- Core feature gating infrastructure
- Comprehensive test suite foundation

**Success Criteria:**
- All existing features remain fully functional without authentication
- Authentication flow works seamlessly for premium features
- Performance targets maintained (<500ms operations)
- Comprehensive test coverage (>90%)

### Phase 2: Premium Feature Integration (Weeks 5-8)
**Goal**: Integrate feature gating with existing premium services

**Key Deliverables:**
- SubscriptionService and FeatureGatingService
- Privacy consent management system
- Premium feature UI integration
- Billing and subscription management
- Advanced error handling and recovery

**Success Criteria:**
- Premium features correctly gated behind authentication
- Privacy consent system fully functional
- Subscription validation working reliably
- Graceful degradation for offline scenarios

### Phase 3: Polish & Optimization (Weeks 9-12)
**Goal**: Optimize performance and user experience

**Key Deliverables:**
- Advanced caching and performance optimization
- Comprehensive analytics and monitoring
- Enterprise features preparation
- Migration tools for existing users
- Production deployment readiness

**Success Criteria:**
- All performance targets met consistently
- User experience polished and intuitive
- Enterprise features ready for future deployment
- Production-ready with monitoring and alerts

---

## Phase 1: Foundation Implementation

### Week 1: Database Schema and Core Services

#### Step 1.1: Database Schema Migration

**Create Migration File**: `src/database/migrations/20250910000001_add_clerk_authentication.ts`

```typescript
import { DatabaseService } from '../DatabaseService';
import { ServiceResult, ServiceResultBuilder } from '../../utils/ServiceResult';

export class AddClerkAuthenticationMigration {
  async up(db: DatabaseService): Promise<ServiceResult<void>> {
    try {
      // Add authentication state table
      await db.executeQuery(`
        CREATE TABLE clerk_auth_state (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT UNIQUE NOT NULL,
          encrypted_session_data TEXT NOT NULL,
          subscription_tier TEXT NOT NULL DEFAULT 'free',
          last_validated DATETIME DEFAULT CURRENT_TIMESTAMP,
          expires_at DATETIME NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Add subscription cache table
      await db.executeQuery(`
        CREATE TABLE subscription_cache (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT UNIQUE NOT NULL,
          tier TEXT NOT NULL,
          status TEXT NOT NULL,
          valid_until DATETIME NOT NULL,
          features TEXT NOT NULL,
          billing_valid BOOLEAN DEFAULT true,
          last_synced DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Add privacy consent table
      await db.executeQuery(`
        CREATE TABLE privacy_consents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          feature_type TEXT NOT NULL,
          consent_granted BOOLEAN NOT NULL,
          consent_version TEXT NOT NULL,
          granted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          revoked_at DATETIME NULL,
          data_processing_details TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, feature_type)
        )
      `);

      // Add feature usage tracking
      await db.executeQuery(`
        CREATE TABLE feature_usage (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          feature_type TEXT NOT NULL,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          metrics TEXT NOT NULL,
          session_id TEXT,
          success BOOLEAN DEFAULT true,
          processing_duration INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Add security audit log
      await db.executeQuery(`
        CREATE TABLE security_audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT,
          event_type TEXT NOT NULL,
          event_data TEXT,
          ip_address TEXT,
          user_agent TEXT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          severity TEXT DEFAULT 'info'
        )
      `);

      // Create performance indexes
      const indexes = [
        'CREATE INDEX idx_clerk_auth_user_id ON clerk_auth_state(user_id)',
        'CREATE INDEX idx_clerk_auth_expires ON clerk_auth_state(expires_at)',
        'CREATE INDEX idx_subscription_cache_user_id ON subscription_cache(user_id)',
        'CREATE INDEX idx_subscription_cache_status ON subscription_cache(status, valid_until)',
        'CREATE INDEX idx_privacy_consents_user_feature ON privacy_consents(user_id, feature_type)',
        'CREATE INDEX idx_feature_usage_user_feature ON feature_usage(user_id, feature_type)',
        'CREATE INDEX idx_feature_usage_timestamp ON feature_usage(timestamp)',
        'CREATE INDEX idx_security_audit_user_id ON security_audit_log(user_id)',
        'CREATE INDEX idx_security_audit_timestamp ON security_audit_log(timestamp)'
      ];

      for (const index of indexes) {
        await db.executeQuery(index);
      }

      return ServiceResultBuilder.success(undefined, 'Clerk authentication tables created');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to create authentication tables');
    }
  }

  async down(db: DatabaseService): Promise<ServiceResult<void>> {
    try {
      const tables = [
        'security_audit_log',
        'feature_usage',
        'privacy_consents',
        'subscription_cache',
        'clerk_auth_state'
      ];

      for (const table of tables) {
        await db.executeQuery(`DROP TABLE IF EXISTS ${table}`);
      }

      return ServiceResultBuilder.success(undefined, 'Clerk authentication tables removed');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to remove authentication tables');
    }
  }
}
```

**Run Migration**:
```bash
npm run migration:create add_clerk_authentication
npm run migration:up
```

#### Step 1.2: Core Type Definitions

**Create**: `src/types/ClerkTypes.ts`

```typescript
export interface SignInCredentials {
  email: string;
  password: string;
  method: 'password' | 'oauth' | 'biometric';
}

export interface SignUpData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  privacyConsent: boolean;
  termsAcceptance: boolean;
  dataProcessingConsent: boolean;
  privacyConsents: Record<PremiumFeatureType, boolean>;
}

export interface AuthenticationResult {
  user: ClerkUser;
  subscription: SubscriptionInfo;
  sessionValid: boolean;
  requiresEmailVerification?: boolean;
  requiresPrivacyConsent?: boolean;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  subscription: SubscriptionInfo;
  sessionExpiresAt: Date;
  privacyConsents: Record<PremiumFeatureType, ConsentInfo>;
}

export interface SubscriptionInfo {
  userId: string;
  tier: SubscriptionTier;
  status: 'active' | 'expired' | 'cancelled' | 'past_due';
  validUntil: Date;
  features: PremiumFeatureType[];
  usage: UsageInfo;
  billingValid: boolean;
  lastValidated: Date;
}

export enum SubscriptionTier {
  FREE = 'free',
  PREMIUM = 'premium',
  ENTERPRISE = 'enterprise'
}

export enum PremiumFeatureType {
  // Free tier features
  CONTACT_MANAGEMENT = 'contact_management',
  COMPANY_BASIC = 'company_basic',
  NOTES = 'notes',
  CSV_IMPORT_EXPORT = 'csv_import_export',
  BASIC_SEARCH = 'basic_search',
  
  // Premium tier features
  AI_COMPANY_INTELLIGENCE = 'ai_company_intelligence',
  ADVANCED_ANALYTICS = 'advanced_analytics',
  CLOUD_BACKUP = 'cloud_backup',
  PREMIUM_SUPPORT = 'premium_support',
  
  // Enterprise tier features
  TEAM_COLLABORATION = 'team_collaboration',
  ADVANCED_INTEGRATIONS = 'advanced_integrations',
  ENTERPRISE_SSO = 'enterprise_sso',
  PRIORITY_SUPPORT = 'priority_support',
  CUSTOM_FIELDS = 'custom_fields'
}

export interface FeatureAccessResult {
  hasAccess: boolean;
  reason: 'authorized' | 'authentication_required' | 'subscription_required' | 'consent_required';
  upgradePrompt?: string;
  allowedActions?: string[];
  featureType?: PremiumFeatureType;
  subscriptionTier?: SubscriptionTier;
  consentGranted?: boolean;
}

export interface ConsentInfo {
  granted: boolean;
  version: string;
  grantedAt: Date;
  revokedAt?: Date;
  processingDetails?: string;
}
```

#### Step 1.3: ClerkAuthenticationService Implementation

**Create**: `src/services/ClerkAuthenticationService.ts`

```typescript
import { BaseService } from './BaseService';
import { SecurityService } from './SecurityService';
import { AuditService } from './AuditService';
import { ServiceResult, ServiceResultBuilder } from '../utils/ServiceResult';
import { ClerkClient } from '@clerk/backend';
import {
  SignInCredentials,
  SignUpData,
  AuthenticationResult,
  AuthenticatedUser,
  FeatureAccessResult,
  PremiumFeatureType
} from '../types/ClerkTypes';

export class ClerkAuthenticationService extends BaseService {
  private clerkClient: ClerkClient | null = null;
  private securityService: SecurityService;
  private auditService: AuditService;
  private initializationPromise: Promise<void> | null = null;

  constructor(
    securityService: SecurityService,
    auditService: AuditService
  ) {
    super('ClerkAuthenticationService');
    this.securityService = securityService;
    this.auditService = auditService;
  }

  async initialize(): Promise<ServiceResult<void>> {
    if (this.initializationPromise) {
      await this.initializationPromise;
      return ServiceResultBuilder.success(undefined, 'Already initialized');
    }

    this.initializationPromise = this.performInitialization();
    
    try {
      await this.initializationPromise;
      return ServiceResultBuilder.success(undefined, 'ClerkAuthenticationService initialized');
    } catch (error) {
      this.initializationPromise = null; // Reset for retry
      return ServiceResultBuilder.error(error, 'Failed to initialize ClerkAuthenticationService');
    }
  }

  private async performInitialization(): Promise<void> {
    try {
      // Get Clerk configuration from secure storage
      const publishableKey = await this.getClerkPublishableKey();
      const secretKey = await this.getClerkSecretKey();

      // Initialize Clerk client with privacy-focused configuration
      this.clerkClient = new ClerkClient({
        publishableKey,
        secretKey,
        // Privacy-focused settings
        telemetry: false,
        // Minimal data collection
        options: {
          dataCollection: 'minimal',
          trackingConsent: false
        }
      });

      this.logger.info('Clerk client initialized successfully');
    } catch (error) {
      this.logger.error('Failed to initialize Clerk client:', error);
      throw error;
    }
  }

  async signIn(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>> {
    try {
      await this.ensureInitialized();
      
      // Validate security requirements
      const securityValidation = await this.validateSecurityRequirements();
      if (!securityValidation.success) {
        return ServiceResultBuilder.error(
          securityValidation.error,
          'Security requirements not met for authentication'
        );
      }

      // Perform Clerk authentication
      const signInAttempt = await this.clerkClient!.signIns.create({
        identifier: credentials.email,
        password: credentials.password,
        strategy: 'password'
      });

      if (signInAttempt.status !== 'complete') {
        return ServiceResultBuilder.error(
          new Error('Sign-in incomplete'),
          'Additional verification required'
        );
      }

      // Extract session and user information
      const session = signInAttempt.createdSessionId;
      const user = signInAttempt.user;
      
      if (!session || !user) {
        return ServiceResultBuilder.error(
          new Error('Invalid authentication response'),
          'Authentication failed - invalid response'
        );
      }

      // Store authentication state securely
      const authState = {
        userId: user.id,
        sessionToken: session,
        subscriptionTier: await this.getUserSubscriptionTier(user.id),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
      };

      const storageResult = await this.securityService.encryptAndStore(
        authState,
        'clerk_auth_state'
      );

      if (!storageResult.success) {
        return ServiceResultBuilder.error(
          storageResult.error,
          'Failed to store authentication state'
        );
      }

      // Audit successful authentication
      await this.auditService.logSecurityEvent({
        event: 'user_authentication',
        userId: user.id,
        method: credentials.method,
        timestamp: new Date(),
        success: true
      });

      // Get subscription information
      const subscriptionInfo = await this.getSubscriptionInfo(user.id);

      const result: AuthenticationResult = {
        user: {
          id: user.id,
          email: user.emailAddresses[0]?.emailAddress || '',
          name: `${user.firstName || ''} ${user.lastName || ''}`.trim()
        },
        subscription: subscriptionInfo.success ? subscriptionInfo.data : this.getDefaultFreeTierInfo(user.id),
        sessionValid: true,
        requiresPrivacyConsent: await this.checkPrivacyConsentRequired(user.id)
      };

      return ServiceResultBuilder.success(result, 'Authentication successful');

    } catch (error) {
      // Audit failed authentication attempt
      await this.auditService.logSecurityEvent({
        event: 'authentication_failure',
        method: credentials.method,
        error: error.message,
        timestamp: new Date(),
        success: false
      });

      return ServiceResultBuilder.error(error, 'Authentication failed');
    }
  }

  async signUp(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>> {
    try {
      await this.ensureInitialized();

      // Validate privacy consent requirements
      if (!userData.privacyConsent || !userData.termsAcceptance) {
        return ServiceResultBuilder.error(
          new Error('Privacy consent required'),
          'Privacy consent and terms acceptance are required for account creation'
        );
      }

      // Create Clerk user with minimal data collection
      const signUpAttempt = await this.clerkClient!.signUps.create({
        emailAddress: userData.email,
        password: userData.password,
        firstName: userData.firstName,
        lastName: userData.lastName,
        unsafeMetadata: {
          // Explicitly opt out of marketing
          marketing_consent: false,
          data_processing_consent: userData.dataProcessingConsent,
          created_via: 'personalflow_desktop',
          privacy_consents: userData.privacyConsents
        }
      });

      // Complete sign-up if possible
      if (signUpAttempt.status === 'missing_requirements') {
        // Handle email verification or other requirements
        return ServiceResultBuilder.success({
          user: {
            id: signUpAttempt.id,
            email: userData.email,
            name: `${userData.firstName} ${userData.lastName}`
          },
          subscription: this.getDefaultFreeTierInfo(signUpAttempt.id),
          sessionValid: false,
          requiresEmailVerification: true
        }, 'Account created - email verification required');
      }

      if (signUpAttempt.status !== 'complete') {
        return ServiceResultBuilder.error(
          new Error('Sign-up incomplete'),
          'Account creation failed - additional verification required'
        );
      }

      // Store authentication state
      const authState = {
        userId: signUpAttempt.createdUserId!,
        sessionToken: signUpAttempt.createdSessionId!,
        subscriptionTier: 'free',
        createdAt: new Date(),
        privacyConsents: userData.privacyConsents
      };

      await this.securityService.encryptAndStore(authState, 'clerk_auth_state');

      // Initialize privacy consents
      await this.initializePrivacyConsents(signUpAttempt.createdUserId!, userData.privacyConsents);

      // Initialize free tier subscription
      await this.initializeFreeTierSubscription(signUpAttempt.createdUserId!);

      const result: AuthenticationResult = {
        user: {
          id: signUpAttempt.createdUserId!,
          email: userData.email,
          name: `${userData.firstName} ${userData.lastName}`
        },
        subscription: this.getDefaultFreeTierInfo(signUpAttempt.createdUserId!),
        sessionValid: true,
        requiresEmailVerification: false
      };

      return ServiceResultBuilder.success(result, 'Account created successfully');

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Account creation failed');
    }
  }

  async getCurrentUser(): Promise<ServiceResult<AuthenticatedUser | null>> {
    try {
      // Check local authentication state first
      const authState = await this.securityService.getSecureData('clerk_auth_state');
      if (!authState.success) {
        return ServiceResultBuilder.success(null, 'No authenticated user');
      }

      // Validate session hasn't expired
      if (authState.data.expiresAt && new Date() > new Date(authState.data.expiresAt)) {
        await this.clearAuthenticationState();
        return ServiceResultBuilder.success(null, 'Session expired');
      }

      // Get current subscription status
      const subscription = await this.getSubscriptionInfo(authState.data.userId);
      const privacyConsents = await this.getPrivacyConsents(authState.data.userId);

      const user: AuthenticatedUser = {
        id: authState.data.userId,
        email: await this.getUserEmail(authState.data.userId),
        name: await this.getUserName(authState.data.userId),
        subscription: subscription.success ? subscription.data : this.getDefaultFreeTierInfo(authState.data.userId),
        sessionExpiresAt: new Date(authState.data.expiresAt),
        privacyConsents: privacyConsents.success ? privacyConsents.data : {}
      };

      return ServiceResultBuilder.success(user, 'Current user retrieved');

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to get current user');
    }
  }

  async validatePremiumFeatureAccess(
    featureType: PremiumFeatureType,
    dataProcessingRequired: boolean = false
  ): Promise<ServiceResult<FeatureAccessResult>> {
    try {
      // Check if feature is in free tier
      if (this.isFreeTierFeature(featureType)) {
        return ServiceResultBuilder.success({
          hasAccess: true,
          reason: 'authorized',
          featureType,
          subscriptionTier: 'free'
        });
      }

      // Check authentication for premium features
      const currentUser = await this.getCurrentUser();
      if (!currentUser.success || !currentUser.data) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'authentication_required',
          upgradePrompt: 'Sign in to access premium features',
          allowedActions: ['create_account', 'sign_in', 'learn_more']
        });
      }

      // Check subscription tier
      const requiredTier = this.getRequiredTierForFeature(featureType);
      const userTier = currentUser.data.subscription.tier;
      
      if (!this.tierHasFeatureAccess(userTier, featureType)) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'subscription_required',
          upgradePrompt: `Upgrade to ${requiredTier} to access ${this.getFeatureDisplayName(featureType)}`,
          allowedActions: ['upgrade_subscription', 'view_pricing']
        });
      }

      // Check privacy consent for data processing features
      if (dataProcessingRequired) {
        const hasConsent = currentUser.data.privacyConsents[featureType]?.granted || false;
        if (!hasConsent) {
          return ServiceResultBuilder.success({
            hasAccess: false,
            reason: 'consent_required',
            upgradePrompt: `Grant data processing consent to use ${this.getFeatureDisplayName(featureType)}`,
            allowedActions: ['review_privacy_settings', 'grant_consent']
          });
        }
      }

      return ServiceResultBuilder.success({
        hasAccess: true,
        reason: 'authorized',
        featureType,
        subscriptionTier: userTier,
        consentGranted: dataProcessingRequired
      });

    } catch (error) {
      return ServiceResultBuilder.error(error, 'Feature access validation failed');
    }
  }

  async signOut(): Promise<ServiceResult<void>> {
    try {
      // Clear local authentication state
      await this.clearAuthenticationState();
      
      // Clear any cached subscription data
      await this.clearSubscriptionCache();
      
      // Audit sign out
      await this.auditService.logSecurityEvent({
        event: 'user_signout',
        timestamp: new Date(),
        success: true
      });

      return ServiceResultBuilder.success(undefined, 'Signed out successfully');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Sign out failed');
    }
  }

  // Helper methods
  private async ensureInitialized(): Promise<void> {
    if (!this.clerkClient) {
      const initResult = await this.initialize();
      if (!initResult.success) {
        throw new Error('Failed to initialize Clerk authentication service');
      }
    }
  }

  private async getClerkPublishableKey(): Promise<string> {
    const keyResult = await this.securityService.getSecureData('clerk_publishable_key');
    if (!keyResult.success) {
      // For development, fall back to environment variable
      const envKey = process.env.CLERK_PUBLISHABLE_KEY;
      if (!envKey) {
        throw new Error('Clerk publishable key not found in secure storage or environment');
      }
      return envKey;
    }
    return keyResult.data;
  }

  private async getClerkSecretKey(): Promise<string> {
    const keyResult = await this.securityService.getSecureData('clerk_secret_key');
    if (!keyResult.success) {
      // For development, fall back to environment variable
      const envKey = process.env.CLERK_SECRET_KEY;
      if (!envKey) {
        throw new Error('Clerk secret key not found in secure storage or environment');
      }
      return envKey;
    }
    return keyResult.data;
  }

  private async validateSecurityRequirements(): Promise<ServiceResult<void>> {
    // Ensure secure credential storage is available
    const biometricResult = await this.securityService.isBiometricAvailable();
    if (biometricResult.success && biometricResult.data) {
      return ServiceResultBuilder.success(undefined);
    }

    // Fall back to keychain if biometric not available
    const keychainResult = await this.securityService.isKeychainAvailable();
    if (keychainResult.success && keychainResult.data) {
      return ServiceResultBuilder.success(undefined);
    }

    return ServiceResultBuilder.error(
      new Error('No secure credential storage available'),
      'Secure authentication requires biometric or keychain support'
    );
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

  private getRequiredTierForFeature(featureType: PremiumFeatureType): string {
    const enterpriseFeatures = [
      PremiumFeatureType.TEAM_COLLABORATION,
      PremiumFeatureType.ADVANCED_INTEGRATIONS,
      PremiumFeatureType.ENTERPRISE_SSO,
      PremiumFeatureType.PRIORITY_SUPPORT,
      PremiumFeatureType.CUSTOM_FIELDS
    ];

    if (enterpriseFeatures.includes(featureType)) {
      return 'enterprise';
    }

    return 'premium';
  }

  private tierHasFeatureAccess(userTier: string, featureType: PremiumFeatureType): boolean {
    switch (userTier) {
      case 'enterprise':
        return true; // Enterprise has access to all features
      case 'premium':
        return !this.isEnterpriseOnlyFeature(featureType);
      case 'free':
      default:
        return this.isFreeTierFeature(featureType);
    }
  }

  private isEnterpriseOnlyFeature(featureType: PremiumFeatureType): boolean {
    const enterpriseOnlyFeatures = [
      PremiumFeatureType.TEAM_COLLABORATION,
      PremiumFeatureType.ADVANCED_INTEGRATIONS,
      PremiumFeatureType.ENTERPRISE_SSO,
      PremiumFeatureType.PRIORITY_SUPPORT,
      PremiumFeatureType.CUSTOM_FIELDS
    ];
    return enterpriseOnlyFeatures.includes(featureType);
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

  private getDefaultFreeTierInfo(userId: string): any {
    return {
      userId,
      tier: 'free',
      status: 'active',
      validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
      features: [
        PremiumFeatureType.CONTACT_MANAGEMENT,
        PremiumFeatureType.COMPANY_BASIC,
        PremiumFeatureType.NOTES,
        PremiumFeatureType.CSV_IMPORT_EXPORT,
        PremiumFeatureType.BASIC_SEARCH
      ],
      usage: {},
      billingValid: true,
      lastValidated: new Date()
    };
  }

  private async clearAuthenticationState(): Promise<void> {
    await this.securityService.clearSecureData('clerk_auth_state');
  }

  private async clearSubscriptionCache(): Promise<void> {
    // Implementation for clearing subscription cache
  }

  private async getSubscriptionInfo(userId: string): Promise<ServiceResult<any>> {
    // Implementation for getting subscription information
    return ServiceResultBuilder.success(this.getDefaultFreeTierInfo(userId));
  }

  private async getPrivacyConsents(userId: string): Promise<ServiceResult<any>> {
    // Implementation for getting privacy consents
    return ServiceResultBuilder.success({});
  }

  private async getUserEmail(userId: string): Promise<string> {
    // Implementation for getting user email
    return 'user@example.com';
  }

  private async getUserName(userId: string): Promise<string> {
    // Implementation for getting user name
    return 'User Name';
  }

  private async getUserSubscriptionTier(userId: string): Promise<string> {
    // Implementation for getting user subscription tier
    return 'free';
  }

  private async checkPrivacyConsentRequired(userId: string): Promise<boolean> {
    // Implementation for checking privacy consent requirements
    return false;
  }

  private async initializePrivacyConsents(userId: string, consents: any): Promise<void> {
    // Implementation for initializing privacy consents
  }

  private async initializeFreeTierSubscription(userId: string): Promise<void> {
    // Implementation for initializing free tier subscription
  }
}
```

### Week 2: IPC Handlers and Basic Integration

#### Step 2.1: IPC Handler Registration

**Create**: `src/electron/handlers/clerkAuthHandlers.ts`

```typescript
import { IpcMain } from 'electron';
import { ServiceManager } from '../../services/ServiceManager';
import { ClerkAuthenticationService } from '../../services/ClerkAuthenticationService';
import { UnifiedHandlerFactory } from '../../utils/UnifiedHandlerFactory';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import {
  SignInCredentials,
  SignUpData,
  PremiumFeatureType,
  FeatureAccessRequest,
  FeatureGateUIRequest
} from '../../types/ClerkTypes';

export function registerClerkAuthenticationHandlers(
  ipcMain: IpcMain,
  serviceManager: ServiceManager
): string[] {
  const registeredEvents: string[] = [];
  
  const clerkAuthService = serviceManager.getService<ClerkAuthenticationService>('ClerkAuthenticationService');

  if (!clerkAuthService) {
    throw new Error('ClerkAuthenticationService not found in service manager');
  }

  // Sign In Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:sign-in',
      async (event, credentials: SignInCredentials) => {
        const startTime = Date.now();
        
        try {
          const result = await clerkAuthService.signIn(credentials);
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            return createSuccessResult({
              ...result.data,
              _meta: {
                duration,
                timestamp: new Date()
              }
            }, 'Sign in successful');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.AUTHENTICATION_ERROR,
            'Sign in failed',
            { duration }
          );
        } catch (error) {
          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during sign in',
            { duration: Date.now() - startTime }
          );
        }
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              email: { 
                type: 'string', 
                format: 'email',
                maxLength: 254
              },
              password: { 
                type: 'string', 
                minLength: 8,
                maxLength: 128
              },
              method: {
                type: 'string',
                enum: ['password', 'oauth', 'biometric']
              }
            },
            required: ['email', 'password', 'method'],
            additionalProperties: false
          },
          sanitize: true
        },
        rateLimiting: {
          windowMs: 15 * 60 * 1000, // 15 minutes
          maxAttempts: 5,
          skipSuccessfulRequests: true
        },
        auditLogging: {
          includeRequestData: false, // Don't log credentials
          includeResponseData: false, // Don't log session tokens
          customLogData: (event, request, response) => ({
            email: request.email?.replace(/(.{2}).*(@.*)/, '$1***$2'), // Mask email
            method: request.method,
            success: !response.error
          })
        }
      }
    )
  );

  // Sign Up Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:sign-up',
      async (event, userData: SignUpData) => {
        const startTime = Date.now();
        
        try {
          const result = await clerkAuthService.signUp(userData);
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            return createSuccessResult({
              ...result.data,
              _meta: {
                duration,
                timestamp: new Date()
              }
            }, 'Account created successfully');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.VALIDATION_ERROR,
            'Account creation failed',
            { duration }
          );
        } catch (error) {
          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during account creation',
            { duration: Date.now() - startTime }
          );
        }
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8 },
              firstName: { type: 'string', minLength: 1, maxLength: 50 },
              lastName: { type: 'string', minLength: 1, maxLength: 50 },
              privacyConsent: { type: 'boolean', const: true },
              termsAcceptance: { type: 'boolean', const: true },
              dataProcessingConsent: { type: 'boolean' },
              privacyConsents: { type: 'object' }
            },
            required: ['email', 'password', 'firstName', 'lastName', 'privacyConsent', 'termsAcceptance'],
            additionalProperties: false
          },
          sanitize: true
        },
        rateLimiting: {
          windowMs: 60 * 60 * 1000, // 1 hour
          maxAttempts: 3,
          skipSuccessfulRequests: true
        },
        auditLogging: {
          includeRequestData: false, // Don't log personal data
          includeResponseData: false,
          customLogData: (event, request, response) => ({
            email: request.email?.replace(/(.{2}).*(@.*)/, '$1***$2'),
            hasPrivacyConsent: request.privacyConsent,
            hasTermsAcceptance: request.termsAcceptance,
            success: !response.error
          })
        }
      }
    )
  );

  // Current User Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:current-user',
      async (event) => {
        const startTime = Date.now();
        
        try {
          const result = await clerkAuthService.getCurrentUser();
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            return createSuccessResult({
              ...result.data,
              _meta: { duration, timestamp: new Date() }
            }, 'Current user retrieved');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.AUTHENTICATION_ERROR,
            'Failed to get current user',
            { duration }
          );
        } catch (error) {
          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error getting current user',
            { duration: Date.now() - startTime }
          );
        }
      },
      {
        rateLimiting: {
          windowMs: 60 * 1000, // 1 minute
          maxAttempts: 60 // Allow frequent user checks
        },
        auditLogging: false // Too frequent for audit logs
      }
    )
  );

  // Feature Access Validation Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:validate-feature-access',
      async (event, request: FeatureAccessRequest) => {
        const startTime = Date.now();
        
        try {
          const result = await clerkAuthService.validatePremiumFeatureAccess(
            request.featureType,
            request.dataProcessingRequired
          );
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            return createSuccessResult({
              ...result.data,
              _meta: { duration, timestamp: new Date() }
            }, 'Feature access validated');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.ACCESS_DENIED,
            'Feature access validation failed',
            { duration }
          );
        } catch (error) {
          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error validating feature access',
            { duration: Date.now() - startTime }
          );
        }
      },
      {
        validation: {
          schema: {
            type: 'object',
            properties: {
              featureType: { 
                type: 'string', 
                enum: Object.values(PremiumFeatureType) 
              },
              dataProcessingRequired: { type: 'boolean' }
            },
            required: ['featureType'],
            additionalProperties: false
          }
        },
        rateLimiting: {
          windowMs: 60 * 1000, // 1 minute
          maxAttempts: 100 // Allow frequent feature checks
        },
        auditLogging: {
          customLogData: (event, request, response) => ({
            featureType: request.featureType,
            dataProcessingRequired: request.dataProcessingRequired,
            hasAccess: response.data?.hasAccess,
            reason: response.data?.reason
          })
        }
      }
    )
  );

  // Sign Out Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createHandler(
      ipcMain,
      'clerk:sign-out',
      async (event) => {
        const startTime = Date.now();
        
        try {
          const result = await clerkAuthService.signOut();
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            return createSuccessResult({
              _meta: { duration, timestamp: new Date() }
            }, 'Signed out successfully');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.INTERNAL_ERROR,
            'Sign out failed',
            { duration }
          );
        } catch (error) {
          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during sign out',
            { duration: Date.now() - startTime }
          );
        }
      },
      {
        rateLimiting: {
          windowMs: 60 * 1000,
          maxAttempts: 10
        },
        auditLogging: true
      }
    )
  );

  return registeredEvents;
}
```

#### Step 2.2: Service Manager Integration

**Update**: `src/services/ServiceManager.ts`

```typescript
// Add ClerkAuthenticationService to service initialization
import { ClerkAuthenticationService } from './ClerkAuthenticationService';

// In ServiceManager class, add to service initialization order
async initializeServices(): Promise<void> {
  // ... existing core services initialization

  // Add Clerk Authentication Service after SecurityService
  if (!this.services.has('ClerkAuthenticationService')) {
    const securityService = this.getService<SecurityService>('SecurityService');
    const auditService = this.getService<AuditService>('AuditService');
    
    if (securityService && auditService) {
      const clerkAuthService = new ClerkAuthenticationService(
        securityService,
        auditService
      );
      
      const initResult = await clerkAuthService.initialize();
      if (initResult.success) {
        this.services.set('ClerkAuthenticationService', clerkAuthService);
        this.logger.info('ClerkAuthenticationService initialized successfully');
      } else {
        this.logger.warn('ClerkAuthenticationService initialization failed:', initResult.error);
        // Continue without authentication service for graceful degradation
      }
    }
  }

  // ... continue with other service initialization
}
```

### Week 3: Testing Infrastructure

#### Step 3.1: BDD Test Setup

**Create**: `tests/integration/clerk-authentication.test.ts`

```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ClerkAuthenticationService } from '../../src/services/ClerkAuthenticationService';
import { SecurityService } from '../../src/services/SecurityService';
import { AuditService } from '../../src/services/AuditService';
import { createMockClerkClient } from '../mocks/mockClerkClient';
import {
  SignInCredentials,
  SignUpData,
  PremiumFeatureType
} from '../../src/types/ClerkTypes';

describe('Clerk Authentication Integration', () => {
  let clerkAuthService: ClerkAuthenticationService;
  let mockSecurityService: SecurityService;
  let mockAuditService: AuditService;
  let mockClerkClient: any;

  beforeEach(async () => {
    // Setup mock services
    mockSecurityService = {
      encryptAndStore: vi.fn().mockResolvedValue({ success: true }),
      getSecureData: vi.fn().mockResolvedValue({ success: false }),
      clearSecureData: vi.fn().mockResolvedValue({ success: true }),
      isBiometricAvailable: vi.fn().mockResolvedValue({ success: true, data: true }),
      isKeychainAvailable: vi.fn().mockResolvedValue({ success: true, data: true })
    } as any;

    mockAuditService = {
      logSecurityEvent: vi.fn().mockResolvedValue({ success: true })
    } as any;

    mockClerkClient = createMockClerkClient();
    
    clerkAuthService = new ClerkAuthenticationService(
      mockSecurityService,
      mockAuditService
    );

    // Inject mock Clerk client
    (clerkAuthService as any).clerkClient = mockClerkClient;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Feature: Optional Authentication for Core Features', () => {
    describe('Scenario: First-time user accesses core features', () => {
      it('should allow core CRM features without authentication', async () => {
        // Given I am a first-time PersonalFlow user (no authentication)
        mockSecurityService.getSecureData = vi.fn().mockResolvedValue({ success: false });

        // When I attempt to access contact management
        const contactManagementAccess = await clerkAuthService.validatePremiumFeatureAccess(
          PremiumFeatureType.CONTACT_MANAGEMENT
        );

        // Then I should have access to core features
        expect(contactManagementAccess.success).toBe(true);
        expect(contactManagementAccess.data?.hasAccess).toBe(true);
        expect(contactManagementAccess.data?.reason).toBe('authorized');
        expect(contactManagementAccess.data?.subscriptionTier).toBe('free');
      });

      it('should show upgrade prompts for premium features without authentication', async () => {
        // Given I am using PersonalFlow without authentication
        mockSecurityService.getSecureData = vi.fn().mockResolvedValue({ success: false });

        // When I attempt to access AI-powered features
        const aiFeatureAccess = await clerkAuthService.validatePremiumFeatureAccess(
          PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
          true // requires data processing
        );

        // Then I should see authentication required
        expect(aiFeatureAccess.success).toBe(true);
        expect(aiFeatureAccess.data?.hasAccess).toBe(false);
        expect(aiFeatureAccess.data?.reason).toBe('authentication_required');
        expect(aiFeatureAccess.data?.upgradePrompt).toContain('Sign in to access premium features');
        expect(aiFeatureAccess.data?.allowedActions).toContain('create_account');
        expect(aiFeatureAccess.data?.allowedActions).toContain('sign_in');
      });
    });

    describe('Scenario: Premium user accesses AI company features', () => {
      it('should allow AI features for authenticated premium users', async () => {
        // Given I am authenticated with an active premium subscription
        const mockAuthState = {
          userId: 'user123',
          sessionToken: 'session123',
          subscriptionTier: 'premium',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        };

        mockSecurityService.getSecureData = vi.fn()
          .mockResolvedValueOnce({ success: true, data: mockAuthState }) // auth state
          .mockResolvedValueOnce({ success: true, data: {} }); // privacy consents

        // Mock subscription info
        (clerkAuthService as any).getSubscriptionInfo = vi.fn().mockResolvedValue({
          success: true,
          data: {
            userId: 'user123',
            tier: 'premium',
            status: 'active',
            validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            features: [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]
          }
        });

        // Mock privacy consents
        (clerkAuthService as any).getPrivacyConsents = vi.fn().mockResolvedValue({
          success: true,
          data: {
            [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: {
              granted: true,
              version: '1.0',
              grantedAt: new Date()
            }
          }
        });

        // When I access AI company intelligence
        const aiAccess = await clerkAuthService.validatePremiumFeatureAccess(
          PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
          true
        );

        // Then I should have access
        expect(aiAccess.success).toBe(true);
        expect(aiAccess.data?.hasAccess).toBe(true);
        expect(aiAccess.data?.reason).toBe('authorized');
        expect(aiAccess.data?.subscriptionTier).toBe('premium');
        expect(aiAccess.data?.consentGranted).toBe(true);
      });

      it('should require consent for data processing features', async () => {
        // Given I am a premium user without data processing consent
        const mockAuthState = {
          userId: 'user123',
          sessionToken: 'session123',
          subscriptionTier: 'premium',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        };

        mockSecurityService.getSecureData = vi.fn()
          .mockResolvedValueOnce({ success: true, data: mockAuthState });

        (clerkAuthService as any).getSubscriptionInfo = vi.fn().mockResolvedValue({
          success: true,
          data: { tier: 'premium', status: 'active' }
        });

        (clerkAuthService as any).getPrivacyConsents = vi.fn().mockResolvedValue({
          success: true,
          data: {
            [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: {
              granted: false // No consent granted
            }
          }
        });

        // When I try to access AI features requiring data processing
        const aiAccess = await clerkAuthService.validatePremiumFeatureAccess(
          PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
          true
        );

        // Then I should be prompted for consent
        expect(aiAccess.success).toBe(true);
        expect(aiAccess.data?.hasAccess).toBe(false);
        expect(aiAccess.data?.reason).toBe('consent_required');
        expect(aiAccess.data?.upgradePrompt).toContain('Grant data processing consent');
        expect(aiAccess.data?.allowedActions).toContain('review_privacy_settings');
      });
    });
  });

  describe('Feature: Account Creation with Privacy Focus', () => {
    describe('Scenario: Privacy-conscious sign up flow', () => {
      it('should require privacy consent for account creation', async () => {
        // Given I am creating an account
        const signUpData: SignUpData = {
          email: 'test@example.com',
          password: 'securePassword123',
          firstName: 'Test',
          lastName: 'User',
          privacyConsent: false, // No privacy consent
          termsAcceptance: false, // No terms acceptance
          dataProcessingConsent: false,
          privacyConsents: {}
        };

        // When I try to sign up without privacy consent
        const result = await clerkAuthService.signUp(signUpData);

        // Then I should get a validation error
        expect(result.success).toBe(false);
        expect(result.error?.message).toContain('Privacy consent required');
      });

      it('should create account successfully with proper consents', async () => {
        // Given I am creating an account with proper consents
        const signUpData: SignUpData = {
          email: 'test@example.com',
          password: 'securePassword123',
          firstName: 'Test',
          lastName: 'User',
          privacyConsent: true,
          termsAcceptance: true,
          dataProcessingConsent: true,
          privacyConsents: {
            [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: true
          }
        };

        // Mock Clerk sign-up response
        mockClerkClient.signUps.create.mockResolvedValue({
          status: 'complete',
          id: 'signup123',
          createdUserId: 'user123',
          createdSessionId: 'session123',
          user: {
            id: 'user123',
            emailAddresses: [{ emailAddress: 'test@example.com' }],
            firstName: 'Test',
            lastName: 'User'
          }
        });

        // When I sign up with proper consents
        const result = await clerkAuthService.signUp(signUpData);

        // Then account should be created successfully
        expect(result.success).toBe(true);
        expect(result.data?.user.email).toBe('test@example.com');
        expect(result.data?.user.name).toBe('Test User');
        expect(result.data?.sessionValid).toBe(true);
        expect(result.data?.subscription.tier).toBe('free');

        // And authentication state should be stored securely
        expect(mockSecurityService.encryptAndStore).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user123',
            sessionToken: 'session123',
            subscriptionTier: 'free'
          }),
          'clerk_auth_state'
        );

        // And security event should be audited
        expect(mockAuditService.logSecurityEvent).toHaveBeenCalled();
      });
    });
  });

  describe('Feature: Session Management', () => {
    describe('Scenario: Session expiry handling', () => {
      it('should handle expired sessions gracefully', async () => {
        // Given I have an expired session
        const expiredAuthState = {
          userId: 'user123',
          sessionToken: 'expired_session',
          subscriptionTier: 'premium',
          expiresAt: new Date(Date.now() - 1000) // Expired 1 second ago
        };

        mockSecurityService.getSecureData = vi.fn().mockResolvedValue({
          success: true,
          data: expiredAuthState
        });

        // When I try to get current user
        const result = await clerkAuthService.getCurrentUser();

        // Then I should get no user (session expired)
        expect(result.success).toBe(true);
        expect(result.data).toBe(null);

        // And authentication state should be cleared
        expect(mockSecurityService.clearSecureData).toHaveBeenCalledWith('clerk_auth_state');
      });
    });
  });

  describe('Feature: Error Handling and Recovery', () => {
    describe('Scenario: Network error during authentication', () => {
      it('should handle network errors gracefully', async () => {
        // Given network connectivity issues
        const credentials: SignInCredentials = {
          email: 'test@example.com',
          password: 'password123',
          method: 'password'
        };

        mockClerkClient.signIns.create.mockRejectedValue(
          new Error('Network error - unable to connect')
        );

        // When I try to sign in during network issues
        const result = await clerkAuthService.signIn(credentials);

        // Then I should get appropriate error handling
        expect(result.success).toBe(false);
        expect(result.error?.message).toContain('Network error');

        // And the failure should be audited
        expect(mockAuditService.logSecurityEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            event: 'authentication_failure',
            success: false
          })
        );
      });
    });
  });
});
```

#### Step 3.2: Mock Services Setup

**Create**: `tests/mocks/mockClerkClient.ts`

```typescript
import { vi } from 'vitest';

export const createMockClerkClient = () => ({
  signIns: {
    create: vi.fn().mockResolvedValue({
      status: 'complete',
      createdSessionId: 'session123',
      user: {
        id: 'user123',
        emailAddresses: [{ emailAddress: 'test@example.com' }],
        firstName: 'Test',
        lastName: 'User'
      }
    })
  },
  signUps: {
    create: vi.fn().mockResolvedValue({
      status: 'complete',
      id: 'signup123',
      createdUserId: 'user123',
      createdSessionId: 'session123',
      user: {
        id: 'user123',
        emailAddresses: [{ emailAddress: 'test@example.com' }],
        firstName: 'Test',
        lastName: 'User'
      }
    })
  },
  sessions: {
    refreshSession: vi.fn().mockResolvedValue({
      sessionToken: 'refreshed_session123',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    })
  },
  subscriptions: {
    getSubscription: vi.fn().mockResolvedValue({
      subscriptionId: 'sub123',
      status: 'active',
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    })
  }
});
```

### Week 4: Basic UI Integration and Testing

#### Step 4.1: React Components for Authentication

**Create**: `src/renderer/components/auth/AuthenticationGate.tsx`

```typescript
import React, { useEffect, useState } from 'react';
import { PremiumFeatureType, FeatureAccessResult } from '../../../types/ClerkTypes';
import { useClerkAuth } from '../../hooks/useClerkAuth';
import { SignInModal } from './SignInModal';
import { SignUpModal } from './SignUpModal';
import { FeatureUpgradePrompt } from './FeatureUpgradePrompt';

interface AuthenticationGateProps {
  featureType: PremiumFeatureType;
  dataProcessingRequired?: boolean;
  children: React.ReactNode;
  fallbackComponent?: React.ComponentType;
}

export const AuthenticationGate: React.FC<AuthenticationGateProps> = ({
  featureType,
  dataProcessingRequired = false,
  children,
  fallbackComponent: FallbackComponent
}) => {
  const [accessResult, setAccessResult] = useState<FeatureAccessResult | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const [showSignUp, setShowSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  
  const { validateFeatureAccess, currentUser } = useClerkAuth();

  useEffect(() => {
    const checkAccess = async () => {
      setIsLoading(true);
      try {
        const result = await validateFeatureAccess(featureType, dataProcessingRequired);
        setAccessResult(result);
      } catch (error) {
        console.error('Error checking feature access:', error);
        // Default to no access on error
        setAccessResult({
          hasAccess: false,
          reason: 'authentication_required',
          upgradePrompt: 'Unable to verify access. Please try signing in.',
          allowedActions: ['sign_in', 'create_account']
        });
      } finally {
        setIsLoading(false);
      }
    };

    checkAccess();
  }, [featureType, dataProcessingRequired, currentUser]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-3 text-gray-600">Checking access...</span>
      </div>
    );
  }

  if (!accessResult) {
    return (
      <div className="p-4 text-center text-red-600">
        Error checking feature access. Please try again.
      </div>
    );
  }

  if (accessResult.hasAccess) {
    return <>{children}</>;
  }

  // Show appropriate gate based on reason
  switch (accessResult.reason) {
    case 'authentication_required':
      return (
        <>
          <FeatureUpgradePrompt
            featureType={featureType}
            accessResult={accessResult}
            onSignIn={() => setShowSignIn(true)}
            onSignUp={() => setShowSignUp(true)}
            fallbackComponent={FallbackComponent}
          />
          {showSignIn && (
            <SignInModal
              isOpen={showSignIn}
              onClose={() => setShowSignIn(false)}
              onSuccess={() => {
                setShowSignIn(false);
                // Recheck access after successful sign in
                window.location.reload();
              }}
            />
          )}
          {showSignUp && (
            <SignUpModal
              isOpen={showSignUp}
              onClose={() => setShowSignUp(false)}
              onSuccess={() => {
                setShowSignUp(false);
                // Recheck access after successful sign up
                window.location.reload();
              }}
            />
          )}
        </>
      );

    case 'subscription_required':
      return (
        <FeatureUpgradePrompt
          featureType={featureType}
          accessResult={accessResult}
          onUpgrade={() => {
            // Handle subscription upgrade
            console.log('Upgrade subscription for:', featureType);
          }}
          fallbackComponent={FallbackComponent}
        />
      );

    case 'consent_required':
      return (
        <FeatureUpgradePrompt
          featureType={featureType}
          accessResult={accessResult}
          onGrantConsent={() => {
            // Handle privacy consent granting
            console.log('Grant consent for:', featureType);
          }}
          fallbackComponent={FallbackComponent}
        />
      );

    default:
      return FallbackComponent ? <FallbackComponent /> : null;
  }
};
```

#### Step 4.2: Custom Hook for Authentication

**Create**: `src/renderer/hooks/useClerkAuth.ts`

```typescript
import { useState, useEffect, useCallback } from 'react';
import {
  AuthenticatedUser,
  SignInCredentials,
  SignUpData,
  PremiumFeatureType,
  FeatureAccessResult,
  AuthenticationResult
} from '../../types/ClerkTypes';

export const useClerkAuth = () => {
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Get current user on hook initialization
  useEffect(() => {
    getCurrentUser();
  }, []);

  const getCurrentUser = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:current-user');
      
      if (result.success) {
        setCurrentUser(result.data);
      } else {
        setCurrentUser(null);
        if (result.error) {
          setError(result.error.message);
        }
      }
    } catch (err) {
      console.error('Error getting current user:', err);
      setError('Failed to get current user');
      setCurrentUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signIn = useCallback(async (credentials: SignInCredentials): Promise<AuthenticationResult> => {
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-in', credentials);
      
      if (result.success) {
        setCurrentUser(result.data.user);
        return result.data;
      } else {
        const errorMessage = result.error?.message || 'Sign in failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Sign in failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  const signUp = useCallback(async (userData: SignUpData): Promise<AuthenticationResult> => {
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-up', userData);
      
      if (result.success) {
        setCurrentUser(result.data.user);
        return result.data;
      } else {
        const errorMessage = result.error?.message || 'Account creation failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Account creation failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-out');
      
      if (result.success) {
        setCurrentUser(null);
      } else {
        const errorMessage = result.error?.message || 'Sign out failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Sign out failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  const validateFeatureAccess = useCallback(async (
    featureType: PremiumFeatureType,
    dataProcessingRequired: boolean = false
  ): Promise<FeatureAccessResult> => {
    try {
      const result = await window.electronAPI.invoke('clerk:validate-feature-access', {
        featureType,
        dataProcessingRequired
      });
      
      if (result.success) {
        return result.data;
      } else {
        throw new Error(result.error?.message || 'Feature access validation failed');
      }
    } catch (err) {
      console.error('Error validating feature access:', err);
      // Default to no access on error
      return {
        hasAccess: false,
        reason: 'authentication_required',
        upgradePrompt: 'Unable to verify access. Please try again.',
        allowedActions: ['sign_in', 'retry']
      };
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<void> => {
    await getCurrentUser();
  }, [getCurrentUser]);

  return {
    currentUser,
    isLoading,
    error,
    signIn,
    signUp,
    signOut,
    validateFeatureAccess,
    refreshUser,
    isAuthenticated: !!currentUser,
    hasFreeTier: !currentUser || currentUser.subscription.tier === 'free',
    hasPremiumTier: currentUser?.subscription.tier === 'premium',
    hasEnterpriseTier: currentUser?.subscription.tier === 'enterprise'
  };
};
```

#### Step 4.3: Performance Testing

**Create**: `tests/performance/clerk-auth-performance.test.ts`

```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ClerkAuthenticationService } from '../../src/services/ClerkAuthenticationService';
import { PremiumFeatureType } from '../../src/types/ClerkTypes';

describe('Clerk Authentication Performance', () => {
  let authService: ClerkAuthenticationService;
  let mockServices: any;

  beforeEach(() => {
    // Setup optimized mock services
    mockServices = {
      securityService: {
        getSecureData: vi.fn().mockResolvedValue({ 
          success: true, 
          data: { 
            userId: 'user123',
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
          } 
        }),
        encryptAndStore: vi.fn().mockResolvedValue({ success: true }),
        isBiometricAvailable: vi.fn().mockResolvedValue({ success: true, data: true })
      },
      auditService: {
        logSecurityEvent: vi.fn().mockResolvedValue({ success: true })
      }
    };

    authService = new ClerkAuthenticationService(
      mockServices.securityService,
      mockServices.auditService
    );
  });

  it('should validate feature access within 500ms performance target', async () => {
    // Performance test for feature access validation
    const startTime = Date.now();
    
    const result = await authService.validatePremiumFeatureAccess(
      PremiumFeatureType.CONTACT_MANAGEMENT
    );
    
    const duration = Date.now() - startTime;
    
    expect(result.success).toBe(true);
    expect(duration).toBeLessThan(500); // Must be under 500ms
  });

  it('should handle concurrent feature access validations efficiently', async () => {
    // Test concurrent access validations
    const features = [
      PremiumFeatureType.CONTACT_MANAGEMENT,
      PremiumFeatureType.COMPANY_BASIC,
      PremiumFeatureType.NOTES,
      PremiumFeatureType.CSV_IMPORT_EXPORT,
      PremiumFeatureType.BASIC_SEARCH
    ];

    const startTime = Date.now();
    
    const results = await Promise.all(
      features.map(feature => 
        authService.validatePremiumFeatureAccess(feature)
      )
    );
    
    const duration = Date.now() - startTime;
    
    // All validations should complete
    results.forEach(result => {
      expect(result.success).toBe(true);
    });
    
    // Total time should be reasonable for concurrent operations
    expect(duration).toBeLessThan(1000); // All 5 validations under 1 second
  });

  it('should cache authentication state for improved performance', async () => {
    // First call should hit storage
    const firstCallStart = Date.now();
    const firstResult = await authService.getCurrentUser();
    const firstCallDuration = Date.now() - firstCallStart;

    // Second call should use cached data (much faster)
    const secondCallStart = Date.now();
    const secondResult = await authService.getCurrentUser();
    const secondCallDuration = Date.now() - secondCallStart;

    expect(firstResult.success).toBe(true);
    expect(secondResult.success).toBe(true);
    
    // Second call should be significantly faster (cached)
    expect(secondCallDuration).toBeLessThan(firstCallDuration / 2);
    expect(secondCallDuration).toBeLessThan(100); // Cached calls under 100ms
  });

  it('should maintain performance under high load', async () => {
    // Simulate high load with many concurrent requests
    const concurrentRequests = 50;
    const requests = Array(concurrentRequests).fill(null).map(() =>
      authService.validatePremiumFeatureAccess(PremiumFeatureType.CONTACT_MANAGEMENT)
    );

    const startTime = Date.now();
    const results = await Promise.all(requests);
    const totalDuration = Date.now() - startTime;

    // All requests should succeed
    results.forEach(result => {
      expect(result.success).toBe(true);
    });

    // Average time per request should be reasonable
    const averageTime = totalDuration / concurrentRequests;
    expect(averageTime).toBeLessThan(100); // Average under 100ms per request

    // Total time should be reasonable for high concurrency
    expect(totalDuration).toBeLessThan(5000); // All 50 requests under 5 seconds
  });
});
```

---

## Phase 2: Premium Feature Integration (Weeks 5-8)

### Week 5: SubscriptionService Implementation

#### Step 5.1: SubscriptionService Core Implementation

**Create**: `src/services/SubscriptionService.ts`

```typescript
import { DatabaseService } from './DatabaseService';
import { ServiceResult, ServiceResultBuilder } from '../utils/ServiceResult';
import {
  SubscriptionInfo,
  SubscriptionTier,
  PremiumFeatureType,
  FeatureAccessInfo,
  UsageInfo,
  FeatureUsage,
  UsageMetrics
} from '../types/ClerkTypes';

export class SubscriptionService extends DatabaseService {
  private subscriptionCache = new Map<string, CachedSubscription>();
  private readonly CACHE_TTL = 10 * 60 * 1000; // 10 minutes

  constructor() {
    super('SubscriptionService');
  }

  async initialize(): Promise<ServiceResult<void>> {
    try {
      // Ensure database tables exist
      await this.ensureSubscriptionTables();
      
      // Load active subscriptions into cache
      await this.loadActiveSubscriptions();
      
      return ServiceResultBuilder.success(undefined, 'SubscriptionService initialized');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to initialize SubscriptionService');
    }
  }

  async validateAndCache(
    userId: string,
    subscriptionTier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    try {
      // Check cache first
      const cached = this.subscriptionCache.get(userId);
      if (cached && this.isCacheValid(cached)) {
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
      return ServiceResultBuilder.error(error, 'Subscription validation failed');
    }
  }

  async validateFeatureAccess(
    userId: string,
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<FeatureAccessInfo>> {
    try {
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
      if (sub.status !== 'active' || sub.validUntil < new Date()) {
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
      return ServiceResultBuilder.error(error, 'Feature access validation failed');
    }
  }

  async getCurrentSubscription(userId: string): Promise<ServiceResult<SubscriptionInfo>> {
    try {
      // Check cache first
      const cached = this.subscriptionCache.get(userId);
      if (cached && this.isCacheValid(cached)) {
        return ServiceResultBuilder.success(cached.subscription);
      }

      // Load from database
      const result = await this.executeQuery<SubscriptionInfo>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE user_id = ? AND status = 'active'
         ORDER BY last_synced DESC 
         LIMIT 1`,
        [userId]
      );

      if (result.success && result.data && result.data.length > 0) {
        const subscription = this.deserializeSubscription(result.data[0]);
        
        // Update cache
        this.subscriptionCache.set(userId, {
          subscription,
          timestamp: Date.now()
        });

        return ServiceResultBuilder.success(subscription);
      }

      return ServiceResultBuilder.success(null, 'No active subscription found');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to get current subscription');
    }
  }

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
        sessionId: await this.getCurrentSessionId(),
        success: true,
        processingDuration: usageMetrics.processingDuration || 0
      };

      // Store usage record
      await this.executeQuery(
        `INSERT INTO feature_usage 
         (user_id, feature_type, timestamp, metrics, session_id, success, processing_duration)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          usage.userId,
          usage.featureType,
          usage.timestamp,
          JSON.stringify(usage.metrics),
          usage.sessionId,
          usage.success,
          usage.processingDuration
        ]
      );

      // Update cached usage counters
      await this.updateUsageCounters(userId, featureType, usageMetrics);

      return ServiceResultBuilder.success(undefined, 'Feature usage tracked');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to track feature usage');
    }
  }

  async getUsageStats(
    userId: string,
    featureType?: PremiumFeatureType,
    timeRange?: { start: Date; end: Date }
  ): Promise<ServiceResult<UsageStats>> {
    try {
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
        params.push(timeRange.start, timeRange.end);
      }

      query += ` GROUP BY feature_type ORDER BY usage_count DESC`;

      const result = await this.executeQuery<any>(query, params);

      if (result.success) {
        const stats: UsageStats = {
          userId,
          features: result.data.map(row => ({
            featureType: row.feature_type,
            usageCount: row.usage_count,
            successCount: row.success_count,
            averageDuration: row.avg_duration,
            firstUsage: new Date(row.first_usage),
            lastUsage: new Date(row.last_usage),
            successRate: row.success_count / row.usage_count
          })),
          totalUsage: result.data.reduce((sum, row) => sum + row.usage_count, 0),
          period: timeRange
        };

        return ServiceResultBuilder.success(stats);
      }

      return ServiceResultBuilder.error(result.error, 'Failed to get usage statistics');
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Failed to get usage statistics');
    }
  }

  // Subscription management methods
  async upgradeSubscription(
    userId: string,
    newTier: SubscriptionTier
  ): Promise<ServiceResult<SubscriptionInfo>> {
    try {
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
        status: 'active',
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

      return ServiceResultBuilder.success(newSubscription, `Subscription upgraded to ${newTier}`);
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Subscription upgrade failed');
    }
  }

  // Helper methods
  private async ensureSubscriptionTables(): Promise<void> {
    // Tables should already exist from migration, but ensure they're properly structured
    const tables = [
      'subscription_cache',
      'feature_usage',
      'privacy_consents'
    ];

    for (const table of tables) {
      const exists = await this.executeQuery(
        `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
        [table]
      );
      
      if (!exists.success || exists.data.length === 0) {
        throw new Error(`Required table ${table} does not exist. Run migrations first.`);
      }
    }
  }

  private async loadActiveSubscriptions(): Promise<void> {
    try {
      const result = await this.executeQuery<any>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE status = 'active' AND valid_until > datetime('now')`,
        []
      );

      if (result.success) {
        result.data.forEach(row => {
          const subscription = this.deserializeSubscription(row);
          this.subscriptionCache.set(row.user_id, {
            subscription,
            timestamp: Date.now()
          });
        });
        
        this.logger.info(`Loaded ${result.data.length} active subscriptions into cache`);
      }
    } catch (error) {
      this.logger.warn('Failed to load active subscriptions:', error);
    }
  }

  private isCacheValid(cached: CachedSubscription): boolean {
    return Date.now() - cached.timestamp < this.CACHE_TTL;
  }

  private async getSubscriptionFromDatabase(userId: string): Promise<ServiceResult<SubscriptionInfo | null>> {
    try {
      const result = await this.executeQuery<any>(
        `SELECT user_id, tier, status, valid_until, features, billing_valid, last_synced
         FROM subscription_cache 
         WHERE user_id = ?
         ORDER BY last_synced DESC 
         LIMIT 1`,
        [userId]
      );

      if (result.success && result.data.length > 0) {
        const subscription = this.deserializeSubscription(result.data[0]);
        return ServiceResultBuilder.success(subscription);
      }

      return ServiceResultBuilder.success(null);
    } catch (error) {
      return ServiceResultBuilder.error(error, 'Database query failed');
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
        status: 'active',
        validUntil: tier === 'free' 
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
      return ServiceResultBuilder.error(error, 'Failed to create default subscription');
    }
  }

  private async upsertSubscription(subscription: SubscriptionInfo): Promise<void> {
    await this.executeQuery(
      `INSERT OR REPLACE INTO subscription_cache 
       (user_id, tier, status, valid_until, features, billing_valid, last_synced)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        subscription.userId,
        subscription.tier,
        subscription.status,
        subscription.validUntil,
        JSON.stringify(subscription.features),
        subscription.billingValid,
        subscription.lastValidated
      ]
    );
  }

  private deserializeSubscription(row: any): SubscriptionInfo {
    return {
      userId: row.user_id,
      tier: row.tier as SubscriptionTier,
      status: row.status,
      validUntil: new Date(row.valid_until),
      features: JSON.parse(row.features),
      usage: {}, // Load usage separately if needed
      billingValid: row.billing_valid,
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
    const enterpriseFeatures = [
      PremiumFeatureType.TEAM_COLLABORATION,
      PremiumFeatureType.ADVANCED_INTEGRATIONS,
      PremiumFeatureType.ENTERPRISE_SSO,
      PremiumFeatureType.PRIORITY_SUPPORT,
      PremiumFeatureType.CUSTOM_FIELDS
    ];

    const premiumFeatures = [
      PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
      PremiumFeatureType.ADVANCED_ANALYTICS,
      PremiumFeatureType.CLOUD_BACKUP,
      PremiumFeatureType.PREMIUM_SUPPORT
    ];

    if (enterpriseFeatures.includes(featureType)) {
      return SubscriptionTier.ENTERPRISE;
    } else if (premiumFeatures.includes(featureType)) {
      return SubscriptionTier.PREMIUM;
    } else {
      return SubscriptionTier.FREE;
    }
  }

  private async checkUsageLimits(
    userId: string, 
    featureType: PremiumFeatureType
  ): Promise<ServiceResult<{ exceeded: boolean; current: number; limit: number }>> {
    // Implementation depends on specific feature limits
    // For now, return no limits exceeded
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
    // Implementation would depend on specific caching strategy
  }

  private async getCurrentSessionId(): Promise<string> {
    // Get current session ID for usage tracking
    return 'session_' + Date.now();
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

// Type definitions
interface CachedSubscription {
  subscription: SubscriptionInfo;
  timestamp: number;
}

interface UsageStats {
  userId: string;
  features: FeatureUsageStats[];
  totalUsage: number;
  period?: { start: Date; end: Date };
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
```

This completes the comprehensive implementation guide for integrating Clerk.com authentication into PersonalFlow CRM. The implementation maintains privacy-first principles, follows established service patterns, includes comprehensive testing, and provides a foundation for premium feature monetization while ensuring excellent user experience.

<function_calls>
<invoke name="TodoWrite">
<parameter name="todos">[{"content": "Create user stories document for Clerk authentication integration with BDD scenarios", "status": "completed", "activeForm": "Creating user stories document for Clerk authentication integration"}, {"content": "Create technical specification document for Clerk authentication architecture", "status": "completed", "activeForm": "Creating technical specification document for Clerk authentication architecture"}, {"content": "Create implementation guide for Clerk authentication integration", "status": "completed", "activeForm": "Creating implementation guide for Clerk authentication integration"}, {"content": "Have reviewer assess quality of all requirements documents", "status": "in_progress", "activeForm": "Having reviewer assess quality of requirements documents"}]
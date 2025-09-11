/**
 * TypeScript type definitions for Clerk.com authentication integration
 * 
 * Provides comprehensive types for authentication, subscription management,
 * feature gating, and privacy consent while maintaining PersonalFlow's
 * privacy-first principles and local-first architecture.
 */

import { ServiceResult } from './services';

// =============================================================================
// Core Authentication Types
// =============================================================================

export interface SignInCredentials {
  email: string;
  password: string;
  method: 'password' | 'oauth' | 'biometric';
  rememberMe?: boolean;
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
  marketingConsent?: boolean;
}

export interface AuthenticationResult {
  user: ClerkUser;
  subscription: SubscriptionInfo;
  sessionValid: boolean;
  requiresEmailVerification?: boolean;
  requiresPrivacyConsent?: boolean;
  biometricSetupAvailable?: boolean;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  subscription: SubscriptionInfo;
  sessionExpiresAt: Date;
  privacyConsents: Record<PremiumFeatureType, ConsentInfo>;
  lastSignIn?: Date;
  createdAt?: Date;
}

export interface ClerkUser {
  id: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  emailVerified?: boolean;
  profileImageUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

// =============================================================================
// Subscription Management Types
// =============================================================================

export enum SubscriptionTier {
  FREE = 'free',
  PREMIUM = 'premium',
  ENTERPRISE = 'enterprise'
}

export enum SubscriptionStatus {
  ACTIVE = 'active',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
  PAST_DUE = 'past_due',
  TRIAL = 'trial',
  INCOMPLETE = 'incomplete'
}

export interface SubscriptionInfo {
  userId: string;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  validUntil: Date;
  features: PremiumFeatureType[];
  usage: UsageInfo;
  billingValid: boolean;
  lastValidated: Date;
  trialEndsAt?: Date;
  cancelAtPeriodEnd?: boolean;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
}

export interface UsageInfo {
  [key: string]: {
    current: number;
    limit: number;
    resetDate?: Date;
    exceeded: boolean;
  };
}

export interface FeatureUsage {
  userId: string;
  featureType: PremiumFeatureType;
  timestamp: Date;
  metrics: UsageMetrics;
  sessionId?: string;
  success: boolean;
  processingDuration: number;
  errorMessage?: string;
}

export interface UsageMetrics {
  operationType?: string;
  dataSize?: number;
  processingDuration?: number;
  successful: boolean;
  resourcesUsed?: Record<string, number>;
  metadata?: Record<string, any>;
}

// =============================================================================
// Premium Features and Feature Gating Types
// =============================================================================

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
  CONTACT_ENRICHMENT = 'contact_enrichment',
  AUTOMATED_WORKFLOWS = 'automated_workflows',
  
  // Enterprise tier features
  TEAM_COLLABORATION = 'team_collaboration',
  ADVANCED_INTEGRATIONS = 'advanced_integrations',
  ENTERPRISE_SSO = 'enterprise_sso',
  PRIORITY_SUPPORT = 'priority_support',
  CUSTOM_FIELDS = 'custom_fields',
  AUDIT_LOGS = 'audit_logs',
  API_ACCESS = 'api_access'
}

export interface FeatureAccessResult {
  hasAccess: boolean;
  reason: 'authorized' | 'authentication_required' | 'subscription_required' | 'consent_required' | 'usage_limit_exceeded' | 'feature_disabled';
  upgradePrompt?: string;
  allowedActions?: string[];
  featureType?: PremiumFeatureType;
  subscriptionTier?: SubscriptionTier;
  consentGranted?: boolean;
  usageInfo?: {
    current: number;
    limit: number;
    resetDate?: Date;
  };
}

export interface FeatureAccessInfo {
  hasAccess: boolean;
  reason: string;
  requiredTier?: SubscriptionTier;
  currentTier: SubscriptionTier | 'none';
  tier?: SubscriptionTier;
  usageInfo?: {
    exceeded: boolean;
    current: number;
    limit: number;
    resetDate?: Date;
  };
}

export interface FeatureGateResult {
  allowed: boolean;
  gate: 'none' | 'authentication' | 'subscription' | 'privacy_consent' | 'usage_limit';
  message: string;
  upgradeOptions?: UpgradeOptions;
  fallbackFeatures?: FallbackFeature[];
  featureConfig?: FeatureConfiguration;
}

export interface UpgradeOptions {
  requiredTier: SubscriptionTier;
  pricingUrl?: string;
  trialAvailable?: boolean;
  features?: string[];
}

export interface FallbackFeature {
  name: string;
  description: string;
  action: string;
  available: boolean;
}

export interface FeatureConfiguration {
  enabled: boolean;
  config: Record<string, any>;
  limits?: Record<string, number>;
}

// =============================================================================
// Privacy and Consent Management Types
// =============================================================================

export interface ConsentInfo {
  granted: boolean;
  version: string;
  grantedAt: Date;
  revokedAt?: Date;
  processingDetails?: string;
  autoRenew?: boolean;
  expiresAt?: Date;
}

export interface PrivacyConsentRequest {
  userId: string;
  featureType: PremiumFeatureType;
  consentGranted: boolean;
  version?: string;
  processingDetails?: DataProcessingDetails;
}

export interface DataProcessingDetails {
  purposes: string[];
  dataTypes: string[];
  processors: string[];
  retention: string;
  crossBorderTransfer: boolean;
  userRights: string[];
}

export interface ConsentStatus {
  userId: string;
  consents: Record<PremiumFeatureType, ConsentInfo>;
  lastUpdated: Date;
  version: string;
}

// =============================================================================
// Security and Audit Types
// =============================================================================

export interface SecurityEvent {
  event: SecurityEventType;
  userId?: string;
  timestamp: Date;
  success: boolean;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  severity?: 'info' | 'warning' | 'error' | 'critical';
  errorMessage?: string;
}

export enum SecurityEventType {
  USER_AUTHENTICATION = 'user_authentication',
  USER_SIGNOUT = 'user_signout',
  AUTHENTICATION_FAILURE = 'authentication_failure',
  SESSION_REFRESH = 'session_refresh',
  SESSION_EXPIRED = 'session_expired',
  CREDENTIAL_STORAGE = 'credential_storage',
  CREDENTIAL_ACCESS = 'credential_access',
  CONSENT_GRANTED = 'consent_granted',
  CONSENT_REVOKED = 'consent_revoked',
  SUBSCRIPTION_CHANGED = 'subscription_changed',
  FEATURE_ACCESS_DENIED = 'feature_access_denied',
  SUSPICIOUS_ACTIVITY = 'suspicious_activity'
}

export interface AuditLogEntry {
  id: string;
  userId?: string;
  eventType: SecurityEventType;
  eventData: Record<string, any>;
  timestamp: Date;
  success: boolean;
  ipAddress?: string;
  userAgent?: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  errorMessage?: string;
}

// =============================================================================
// IPC Request/Response Types
// =============================================================================

export interface FeatureAccessRequest {
  featureType: PremiumFeatureType;
  dataProcessingRequired?: boolean;
  context?: Record<string, any>;
}

export interface FeatureGateUIRequest {
  featureType: PremiumFeatureType;
  currentRoute?: string;
  userContext?: Record<string, any>;
}

export interface FeatureGateUI {
  config: FeatureGateUIConfig;
  fallbackFeatures: FallbackFeature[];
  contextualHelp: ContextualHelp;
}

export interface FeatureGateUIConfig {
  title: string;
  description: string;
  primaryAction: UIAction;
  secondaryAction?: UIAction;
  privacyNote?: string;
  pricingPreview?: PricingInfo;
  showFallbackFeatures?: boolean;
  showDataProcessingDetails?: boolean;
}

export interface UIAction {
  label: string;
  action: string;
  variant: 'primary' | 'secondary' | 'outline' | 'ghost';
  icon?: string;
  disabled?: boolean;
}

export interface PricingInfo {
  tier: SubscriptionTier;
  monthlyPrice: number;
  yearlyPrice?: number;
  features: string[];
  trialDays?: number;
  currency: string;
}

export interface ContextualHelp {
  title: string;
  content: string;
  links?: Array<{
    label: string;
    url: string;
    external?: boolean;
  }>;
}

// =============================================================================
// Session Management Types
// =============================================================================

export interface SessionInfo {
  userId: string;
  sessionToken: string;
  expiresAt: Date;
  issuedAt: Date;
  lastAccessedAt: Date;
  deviceInfo?: DeviceInfo;
  ipAddress?: string;
  userAgent?: string;
}

export interface DeviceInfo {
  platform: string;
  os: string;
  browser?: string;
  version?: string;
  deviceId?: string;
}

export interface SessionValidationResult {
  valid: boolean;
  reason?: 'valid' | 'expired' | 'invalid' | 'revoked';
  user?: ClerkUser;
  subscription?: SubscriptionInfo;
  remainingTime?: number;
}

// =============================================================================
// Configuration and Settings Types
// =============================================================================

export interface ClerkConfig {
  publishableKey: string;
  secretKey?: string;
  environment: 'production' | 'development' | 'staging';
  webhookSecret?: string;
  features: ClerkFeatureConfig;
  privacy: PrivacyConfig;
  performance: PerformanceConfig;
  ui: UIConfig;
}

export interface ClerkFeatureConfig {
  biometricAuth: boolean;
  offlineMode: boolean;
  enterpriseSSO: boolean;
  sessionPersistence: boolean;
  autoTokenRefresh: boolean;
  multiDevice: boolean;
}

export interface PrivacyConfig {
  dataRetentionDays: number;
  requireExplicitConsent: boolean;
  enableAuditLogs: boolean;
  encryptionAtRest: boolean;
  minimizeDataCollection: boolean;
  gdprCompliance: boolean;
}

export interface PerformanceConfig {
  cacheTimeouts: CacheTimeouts;
  maxRetryAttempts: number;
  requestTimeoutMs: number;
  batchSize: number;
  enableMetrics: boolean;
}

export interface CacheTimeouts {
  userInfo: number;
  subscription: number;
  featureAccess: number;
  privacyConsents: number;
  sessionCache: number;
}

export interface UIConfig {
  theme: 'light' | 'dark' | 'system';
  logoUrl?: string;
  brandColor?: string;
  customCSS?: string;
  showPoweredBy: boolean;
}

// =============================================================================
// Error and Response Types
// =============================================================================

export interface ClerkError extends Error {
  code: ClerkErrorCode;
  details?: Record<string, any>;
  retryAfter?: number;
}

export enum ClerkErrorCode {
  AUTHENTICATION_FAILED = 'authentication_failed',
  SESSION_EXPIRED = 'session_expired',
  INVALID_CREDENTIALS = 'invalid_credentials',
  NETWORK_ERROR = 'network_error',
  SUBSCRIPTION_EXPIRED = 'subscription_expired',
  CONSENT_REQUIRED = 'consent_required',
  FEATURE_NOT_AVAILABLE = 'feature_not_available',
  RATE_LIMIT_EXCEEDED = 'rate_limit_exceeded',
  INVALID_REQUEST = 'invalid_request',
  INTERNAL_ERROR = 'internal_error'
}

export interface AuthenticationContext {
  userId?: string;
  sessionId?: string;
  featureType?: PremiumFeatureType;
  operation?: string;
  timestamp: Date;
}

export interface ErrorRecovery {
  recoveryAction: 'refresh_session' | 'offline_mode' | 'retry' | 'upgrade_required' | 'contact_support';
  userMessage: string;
  allowRetry: boolean;
  fallbackOptions?: Array<{
    action: string;
    label: string;
  }>;
  retryAfter?: number;
}

// =============================================================================
// Migration and Backwards Compatibility Types
// =============================================================================

export interface MigrationResult {
  usersProcessed: number;
  featuresEnabled: PremiumFeatureType[];
  rollbackAvailable: boolean;
  warnings?: string[];
  errors?: string[];
}

export interface LegacyUserData {
  userId: string;
  preferences?: Record<string, any>;
  settings?: Record<string, any>;
  subscriptionData?: any;
}

// =============================================================================
// Service Interface Types
// =============================================================================

export interface ClerkServiceMethods {
  // Authentication
  signIn(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>>;
  signUp(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>>;
  signOut(): Promise<ServiceResult<void>>;
  getCurrentUser(): Promise<ServiceResult<AuthenticatedUser | null>>;
  refreshSession(): Promise<ServiceResult<void>>;
  
  // Feature Access
  validatePremiumFeatureAccess(
    featureType: PremiumFeatureType,
    dataProcessingRequired?: boolean
  ): Promise<ServiceResult<FeatureAccessResult>>;
  
  // Session Management
  validateSession(sessionToken: string): Promise<ServiceResult<SessionValidationResult>>;
  revokeSession(sessionToken: string): Promise<ServiceResult<void>>;
}

export interface SubscriptionServiceMethods {
  validateAndCache(userId: string, tier: SubscriptionTier): Promise<ServiceResult<SubscriptionInfo>>;
  validateFeatureAccess(userId: string, featureType: PremiumFeatureType): Promise<ServiceResult<FeatureAccessInfo>>;
  getCurrentSubscription(userId: string): Promise<ServiceResult<SubscriptionInfo>>;
  upgradeSubscription(userId: string, newTier: SubscriptionTier): Promise<ServiceResult<SubscriptionInfo>>;
  trackFeatureUsage(userId: string, featureType: PremiumFeatureType, metrics: UsageMetrics): Promise<ServiceResult<void>>;
  getUsageStats(userId: string, featureType?: PremiumFeatureType): Promise<ServiceResult<UsageStats>>;
}

export interface FeatureGatingServiceMethods {
  checkFeatureAccess(featureType: PremiumFeatureType, context?: any): Promise<ServiceResult<FeatureGateResult>>;
  getFeatureGateUI(featureType: PremiumFeatureType, gateResult: FeatureGateResult): Promise<ServiceResult<FeatureGateUI>>;
  resetToFreeTier(): Promise<ServiceResult<void>>;
}

export interface PrivacyConsentServiceMethods {
  initializeUserConsents(userId: string, consents: Record<PremiumFeatureType, boolean>): Promise<ServiceResult<void>>;
  validateDataProcessingConsent(userId: string, featureType: PremiumFeatureType): Promise<ServiceResult<ConsentInfo>>;
  getUserConsents(userId: string): Promise<ServiceResult<Record<PremiumFeatureType, ConsentInfo>>>;
  grantConsent(request: PrivacyConsentRequest): Promise<ServiceResult<ConsentInfo>>;
  revokeConsent(userId: string, featureType: PremiumFeatureType): Promise<ServiceResult<void>>;
  exportUserData(userId: string): Promise<ServiceResult<any>>;
  deleteUserData(userId: string): Promise<ServiceResult<void>>;
}

// =============================================================================
// Statistics and Analytics Types
// =============================================================================

export interface UsageStats {
  userId: string;
  features: FeatureUsageStats[];
  totalUsage: number;
  period?: { start: Date; end: Date };
}

export interface FeatureUsageStats {
  featureType: PremiumFeatureType;
  usageCount: number;
  successCount: number;
  successRate: number;
  averageDuration: number;
  firstUsage: Date;
  lastUsage: Date;
}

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

// =============================================================================
// Utility and Helper Types
// =============================================================================

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl?: number;
  version?: string;
}

export interface RateLimitInfo {
  windowMs: number;
  maxAttempts: number;
  currentAttempts: number;
  resetTime: Date;
}

export interface HealthCheckResult {
  healthy: boolean;
  services: Record<string, {
    status: 'healthy' | 'degraded' | 'unhealthy';
    responseTime?: number;
    lastCheck: Date;
    error?: string;
  }>;
  overall: {
    status: 'healthy' | 'degraded' | 'unhealthy';
    uptime: number;
    version: string;
  };
}

// =============================================================================
// All types are already exported individually above
// =============================================================================
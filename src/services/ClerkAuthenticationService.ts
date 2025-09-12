/**
 * Clerk Authentication Service
 * 
 * Manages Clerk.com authentication integration while maintaining PersonalFlow's
 * privacy-first principles and local-first architecture. Handles authentication,
 * session management, and secure credential storage with graceful offline support.
 */

import * as crypto from 'crypto';
import { DatabaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { logger } from '../utils/logger';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import { ClerkSDKIntegration } from './clerk/ClerkSDKIntegration';
import { SecurityService } from './SecurityService';
import { SubscriptionService } from './SubscriptionService';
import {
  SignInCredentials,
  SignUpData,
  AuthenticationResult,
  AuthenticatedUser,
  ClerkUser,
  SessionInfo,
  SessionValidationResult,
  SubscriptionInfo,
  SubscriptionTier,
  SubscriptionStatus,
  SecurityEvent,
  SecurityEventType,
  ClerkErrorCode,
  ClerkError,
  PremiumFeatureType,
  FeatureAccessResult,
  ClerkServiceMethods
} from '../types/ClerkTypes';

interface CachedSession {
  sessionData: string; // Encrypted
  expiresAt: Date;
  lastValidated: Date;
  subscription: SubscriptionInfo;
}

interface ClerkAuthConfig {
  publishableKey: string;
  secretKey?: string;
  environment: 'production' | 'development' | 'staging';
  offlineMode: boolean;
  sessionTimeoutMs: number;
  maxRetryAttempts: number;
  enableBiometricAuth: boolean;
  encryptionEnabled: boolean;
  enableOfflinePasswordAuth?: boolean;
}

/**
 * ClerkAuthenticationService - Core authentication service integrating Clerk.com
 * 
 * Features:
 * - Secure authentication with encrypted session storage
 * - Offline-first architecture with graceful degradation
 * - Biometric authentication integration
 * - Privacy-compliant session management
 * - Performance-optimized caching with <500ms response times
 * - Comprehensive security audit logging
 */
export class ClerkAuthenticationService extends DatabaseService implements ClerkServiceMethods {
  private currentUser: AuthenticatedUser | null = null;
  private sessionCache = new Map<string, CachedSession>();
  private config: ClerkAuthConfig;
  private offlineMode = false;
  private securityService: SecurityService | null = null; // Will be injected via DI
  private subscriptionService: SubscriptionService | null = null; // Will be injected via DI
  private clerkSDK: ClerkSDKIntegration;
  
  // Performance monitoring
  private performanceMetrics = {
    authenticationLatency: [] as number[],
    sessionValidationLatency: [] as number[],
    cacheHitRate: { hits: 0, total: 0 },
    successfulAuthentications: 0,
    failedAuthentications: 0
  };

  constructor(db: DatabaseServiceType, config?: Partial<ClerkAuthConfig>) {
    super('ClerkAuthenticationService', db);
    
    this.config = {
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY || '',
      secretKey: process.env.CLERK_SECRET_KEY,
      environment: (process.env.NODE_ENV as any) || 'development',
      offlineMode: config?.offlineMode ?? true,
      sessionTimeoutMs: config?.sessionTimeoutMs ?? 24 * 60 * 60 * 1000, // 24 hours
      maxRetryAttempts: config?.maxRetryAttempts ?? 3,
      enableBiometricAuth: config?.enableBiometricAuth ?? true,
      encryptionEnabled: config?.encryptionEnabled ?? true,
      ...config
    };
    
    // Initialize Clerk SDK integration
    this.clerkSDK = new ClerkSDKIntegration({
      publishableKey: this.config.publishableKey,
      secretKey: this.config.secretKey || '',
      enableOfflineMode: this.config.offlineMode
    });
    
    logger.info('ClerkAuthenticationService configured', {
      environment: this.config.environment,
      offlineMode: this.config.offlineMode,
      biometricAuth: this.config.enableBiometricAuth,
      encryption: this.config.encryptionEnabled
    });
  }

  /**
   * Initialize the service and set up database tables
   */
  protected async initializeService(): Promise<void> {
    try {
      // Initialize Clerk SDK
      await this.clerkSDK.initialize();
      this.offlineMode = this.clerkSDK.isOfflineMode();
      
      // Ensure authentication tables exist (migration should handle this)
      await this.ensureAuthenticationTables();
      
      // Load cached session if available
      await this.loadCachedSession();
      
      // Clean up expired sessions
      await this.cleanupExpiredSessions();
      
      logger.info('ClerkAuthenticationService initialized successfully', {
        offlineMode: this.offlineMode,
        hasCachedSession: this.currentUser !== null
      });
    } catch (error) {
      logger.error('Failed to initialize ClerkAuthenticationService:', error);
      throw error;
    }
  }

  /**
   * Sign in user with credentials
   */
  async signIn(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();
      
      // Log security event
      await this.logSecurityEvent({
        event: SecurityEventType.USER_AUTHENTICATION,
        timestamp: new Date(),
        success: false, // Will update on success
        metadata: {
          method: credentials.method,
          email: credentials.email,
          rememberMe: credentials.rememberMe
        }
      });

      // Validate credentials format
      if (!this.validateCredentialsFormat(credentials)) {
        throw new ClerkError('Invalid credentials format', ClerkErrorCode.INVALID_CREDENTIALS);
      }

      let authResult: AuthenticationResult;

      if (this.offlineMode) {
        // Offline authentication using cached credentials
        authResult = await this.authenticateOffline(credentials);
      } else {
        // Online authentication via Clerk
        authResult = await this.authenticateOnline(credentials);
      }

      // Cache session securely
      if (authResult.sessionValid && authResult.user) {
        await this.cacheSession(authResult.user, authResult.subscription);
        this.currentUser = {
          ...authResult.user,
          subscription: authResult.subscription,
          sessionExpiresAt: new Date(Date.now() + this.config.sessionTimeoutMs),
          privacyConsents: this.getDefaultPrivacyConsents(), // Will be loaded from PrivacyConsentService
          lastSignIn: new Date()
        };
      }

      // Record performance metrics
      this.recordAuthenticationLatency(Date.now() - startTime);

      // Log successful authentication
      await this.logSecurityEvent({
        event: SecurityEventType.USER_AUTHENTICATION,
        userId: authResult.user.id,
        timestamp: new Date(),
        success: true,
        metadata: {
          method: credentials.method,
          offlineMode: this.offlineMode
        }
      });

      return ServiceResultBuilder.success(authResult);
    } catch (error) {
      const clerkError = this.normalizeError(error as Error);
      
      // Log failed authentication
      await this.logSecurityEvent({
        event: SecurityEventType.AUTHENTICATION_FAILURE,
        timestamp: new Date(),
        success: false,
        metadata: {
          method: credentials.method,
          email: credentials.email,
          error: clerkError.message
        }
      });

      logger.error('Authentication failed:', {
        error: clerkError.message,
        code: clerkError.code,
        method: credentials.method,
        offlineMode: this.offlineMode
      });

      return ServiceResultBuilder.error(clerkError.message);
    }
  }

  /**
   * Sign up new user
   */
  async signUp(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();

      // Validate required fields
      if (!this.validateSignUpData(userData)) {
        throw new ClerkError('Invalid sign up data', ClerkErrorCode.INVALID_REQUEST);
      }

      // Check privacy consents
      if (!userData.privacyConsent || !userData.termsAcceptance) {
        throw new ClerkError('Privacy consent and terms acceptance required', ClerkErrorCode.CONSENT_REQUIRED);
      }

      let authResult: AuthenticationResult;

      if (this.offlineMode) {
        // Offline sign up (limited functionality)
        authResult = await this.signUpOffline(userData);
      } else {
        // Online sign up via Clerk
        authResult = await this.signUpOnline(userData);
      }

      // Initialize privacy consents if provided
      if (userData.privacyConsents && this.subscriptionService) {
        // This would be handled by PrivacyConsentService
        logger.info('Privacy consents provided during signup:', userData.privacyConsents);
      }

      // Cache session
      if (authResult.sessionValid && authResult.user) {
        await this.cacheSession(authResult.user, authResult.subscription);
        this.currentUser = {
          ...authResult.user,
          subscription: authResult.subscription,
          sessionExpiresAt: new Date(Date.now() + this.config.sessionTimeoutMs),
          privacyConsents: {},
          createdAt: new Date()
        };
      }

      this.recordAuthenticationLatency(Date.now() - startTime);

      return ServiceResultBuilder.success(authResult);
    } catch (error) {
      const clerkError = this.normalizeError(error as Error);
      logger.error('Sign up failed:', {
        error: clerkError.message,
        code: clerkError.code,
        email: userData.email
      });
      
      return ServiceResultBuilder.error(clerkError.message);
    }
  }

  /**
   * Sign out current user
   */
  async signOut(): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      const userId = this.currentUser?.id;

      // Clear session cache
      await this.clearSessionCache(userId);

      // Log security event
      if (userId) {
        await this.logSecurityEvent({
          event: SecurityEventType.USER_SIGNOUT,
          userId,
          timestamp: new Date(),
          success: true
        });
      }

      // Reset current user
      this.currentUser = null;
      this.sessionCache.clear();

      logger.info('User signed out successfully', { userId });
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Sign out failed:', error);
      return ServiceResultBuilder.fromError(error as Error);
    }
  }

  /**
   * Get current authenticated user
   */
  async getCurrentUser(): Promise<ServiceResult<AuthenticatedUser | null>> {
    try {
      await this.ensureInitialized();

      // Check if current session is still valid
      if (this.currentUser) {
        const now = new Date();
        if (now < this.currentUser.sessionExpiresAt) {
          // Update cache hit rate
          this.performanceMetrics.cacheHitRate.hits++;
          this.performanceMetrics.cacheHitRate.total++;
          
          return ServiceResultBuilder.success(this.currentUser);
        } else {
          // Session expired
          await this.logSecurityEvent({
            event: SecurityEventType.SESSION_EXPIRED,
            userId: this.currentUser.id,
            timestamp: new Date(),
            success: false
          });
          
          this.currentUser = null;
        }
      }

      this.performanceMetrics.cacheHitRate.total++;
      return ServiceResultBuilder.success(null);
    } catch (error) {
      logger.error('Failed to get current user:', error);
      return ServiceResultBuilder.fromError(error as Error);
    }
  }

  /**
   * Refresh current session
   */
  async refreshSession(): Promise<ServiceResult<void>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();

      if (!this.currentUser) {
        throw new ClerkError('No active session to refresh', ClerkErrorCode.SESSION_EXPIRED);
      }

      if (this.offlineMode) {
        // Extend session locally
        this.currentUser.sessionExpiresAt = new Date(Date.now() + this.config.sessionTimeoutMs);
        await this.updateCachedSession(this.currentUser);
      } else {
        // Refresh via Clerk API
        const refreshedSession = await this.refreshSessionOnline(this.currentUser.id);
        if (refreshedSession) {
          this.currentUser.sessionExpiresAt = refreshedSession.expiresAt;
          await this.updateCachedSession(this.currentUser);
        }
      }

      // Log successful refresh
      await this.logSecurityEvent({
        event: SecurityEventType.SESSION_REFRESH,
        userId: this.currentUser.id,
        timestamp: new Date(),
        success: true,
        metadata: {
          offlineMode: this.offlineMode,
          refreshDuration: Date.now() - startTime
        }
      });

      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const clerkError = this.normalizeError(error as Error);
      logger.error('Session refresh failed:', clerkError);
      return ServiceResultBuilder.error(clerkError.message);
    }
  }

  /**
   * Validate session token
   */
  async validateSession(sessionToken: string): Promise<ServiceResult<SessionValidationResult>> {
    const startTime = Date.now();
    
    try {
      await this.ensureInitialized();

      // Check local cache first
      const cachedSession = this.sessionCache.get(sessionToken);
      if (cachedSession && cachedSession.expiresAt > new Date()) {
        this.recordSessionValidationLatency(Date.now() - startTime);
        
        return ServiceResultBuilder.success({
          valid: true,
          reason: 'valid',
          user: this.currentUser ? {
            id: this.currentUser.id,
            email: this.currentUser.email,
            name: this.currentUser.name,
            firstName: this.currentUser.firstName,
            lastName: this.currentUser.lastName
          } : undefined,
          subscription: cachedSession.subscription,
          remainingTime: cachedSession.expiresAt.getTime() - Date.now()
        });
      }

      // Validate with Clerk if online
      if (!this.offlineMode) {
        const onlineValidation = await this.validateSessionOnline(sessionToken);
        this.recordSessionValidationLatency(Date.now() - startTime);
        return ServiceResultBuilder.success(onlineValidation);
      }

      // Offline validation failed
      return ServiceResultBuilder.success({
        valid: false,
        reason: 'expired'
      });
    } catch (error) {
      logger.error('Session validation failed:', error);
      return ServiceResultBuilder.fromError(error as Error);
    }
  }

  /**
   * Revoke a session
   */
  async revokeSession(sessionToken: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      // Remove from cache
      this.sessionCache.delete(sessionToken);

      // Remove from database
      await this.db.dbRun(
        'DELETE FROM clerk_session_cache WHERE session_token_hash = ?',
        [this.hashSessionToken(sessionToken)]
      );

      // Revoke online if possible
      if (!this.offlineMode) {
        await this.revokeSessionOnline(sessionToken);
      }

      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Session revocation failed:', error);
      return ServiceResultBuilder.fromError(error as Error);
    }
  }

  /**
   * Validate premium feature access (integrated with SubscriptionService)
   */
  async validatePremiumFeatureAccess(
    featureType: PremiumFeatureType,
    dataProcessingRequired = false
  ): Promise<ServiceResult<FeatureAccessResult>> {
    try {
      await this.ensureInitialized();

      if (!this.currentUser) {
        return ServiceResultBuilder.success({
          hasAccess: false,
          reason: 'authentication_required'
        });
      }

      // This would typically delegate to FeatureGatingService
      // For now, provide basic access based on subscription
      const hasAccess = this.checkBasicFeatureAccess(
        featureType,
        this.currentUser.subscription
      );

      return ServiceResultBuilder.success({
        hasAccess,
        reason: hasAccess ? 'authorized' : 'subscription_required',
        featureType,
        subscriptionTier: this.currentUser.subscription.tier
      });
    } catch (error) {
      logger.error('Feature access validation failed:', error);
      return ServiceResultBuilder.fromError(error as Error);
    }
  }

  // =============================================================================
  // Private Helper Methods
  // =============================================================================

  /**
   * Ensure authentication tables exist
   */
  private async ensureAuthenticationTables(): Promise<void> {
    // Tables should be created by migration, but we can verify they exist
    const tables = await this.db.getTableNames();
    const requiredTables = [
      'clerk_auth_state',
      'subscription_cache',
      'privacy_consents',
      'security_audit_log',
      'clerk_session_cache'
    ];

    for (const table of requiredTables) {
      if (!tables.includes(table)) {
        logger.warn(`Authentication table ${table} not found - ensure migrations are run`);
      }
    }
  }

  /**
   * Load cached session on startup
   */
  private async loadCachedSession(): Promise<void> {
    try {
      const cachedAuth = await this.db.dbGet(
        'SELECT * FROM clerk_auth_state WHERE expires_at > datetime("now") ORDER BY last_validated DESC LIMIT 1'
      );

      if (cachedAuth) {
        // Decrypt session data
        const sessionData = await this.decryptSessionData(cachedAuth.encrypted_session_data);
        
        // Load subscription info
        const subscription = await this.loadUserSubscription(cachedAuth.user_id);
        
        this.currentUser = {
          ...sessionData.user,
          subscription,
          sessionExpiresAt: new Date(cachedAuth.expires_at),
          privacyConsents: {},
          lastSignIn: new Date(cachedAuth.updated_at)
        };

        logger.info('Cached session loaded successfully', {
          userId: cachedAuth.user_id,
          expiresAt: cachedAuth.expires_at
        });
      }
    } catch (error) {
      logger.error('Failed to load cached session:', error);
      // Continue without cached session
    }
  }

  /**
   * Check Clerk connectivity
   */
  private async checkClerkConnectivity(): Promise<boolean> {
    try {
      // Simple connectivity check - would implement actual Clerk API ping
      return false; // For now, assume offline mode
    } catch {
      return false;
    }
  }

  /**
   * Cleanup expired sessions
   */
  private async cleanupExpiredSessions(): Promise<void> {
    try {
      const result = await this.db.dbRun(
        'DELETE FROM clerk_session_cache WHERE expires_at < datetime("now")'
      );
      
      if (result.changes > 0) {
        logger.info(`Cleaned up ${result.changes} expired sessions`);
      }
    } catch (error) {
      logger.error('Failed to cleanup expired sessions:', error);
    }
  }

  /**
   * Validate credentials format
   */
  private validateCredentialsFormat(credentials: SignInCredentials): boolean {
    return !!(
      credentials.email &&
      credentials.password &&
      credentials.method &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credentials.email)
    );
  }

  /**
   * Validate sign up data
   */
  private validateSignUpData(userData: SignUpData): boolean {
    return !!(
      userData.email &&
      userData.password &&
      userData.firstName &&
      userData.lastName &&
      userData.privacyConsent &&
      userData.termsAcceptance &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userData.email)
    );
  }

  /**
   * Authenticate offline using cached credentials
   */
  private async authenticateOffline(credentials: SignInCredentials): Promise<AuthenticationResult> {
    try {
      // Check if we have cached credentials for this user
      const cachedUser = await this.db.dbGet(
        `SELECT * FROM clerk_auth_state WHERE user_id = ? OR email = ?`,
        [credentials.email, credentials.email]
      );

      if (!cachedUser) {
        throw new ClerkError('No cached credentials available for offline authentication', ClerkErrorCode.AUTHENTICATION_FAILED);
      }

      // Verify the password hash if stored (for offline-first scenarios)
      if (cachedUser.password_hash && credentials.method === 'password') {
        const securityService = this.securityService || new (require('./SecurityService').SecurityService)(this.db);
        const isValid = await securityService.verifyPassword(
          credentials.password,
          {
            hash: cachedUser.password_hash,
            salt: cachedUser.password_salt,
            algorithm: cachedUser.hash_algorithm || 'scrypt'
          }
        );

        if (!isValid.success || !isValid.data) {
          this.performanceMetrics.failedAuthentications++;
          throw new ClerkError('Invalid credentials', ClerkErrorCode.AUTHENTICATION_FAILED);
        }
      }

      // Decrypt session data
      const sessionData = await this.decryptSessionData(cachedUser.encrypted_session_data);
      
      // Create offline session
      const user: ClerkUser = sessionData.user;
      const subscription = await this.loadUserSubscription(user.id);

      // Update last login
      await this.db.dbRun(
        `UPDATE clerk_auth_state SET last_login = ? WHERE user_id = ?`,
        [new Date().toISOString(), user.id]
      );

      this.performanceMetrics.successfulAuthentications++;

      return {
        user: user as any,
        subscription,
        sessionValid: true,
        requiresEmailVerification: false
      };
    } catch (error) {
      logger.error('Offline authentication failed', { error, email: credentials.email });
      throw error;
    }
  }

  /**
   * Authenticate online via Clerk
   */
  private async authenticateOnline(credentials: SignInCredentials): Promise<AuthenticationResult> {
    try {
      // Use Clerk SDK for online authentication
      const result = await this.clerkSDK.authenticateUser(credentials);
      
      if (!result.success) {
        throw new ClerkError(result.error || 'Authentication failed', ClerkErrorCode.AUTHENTICATION_FAILED);
      }

      const authResult = result.data!;
      
      // Cache credentials for offline use if remember me is enabled
      if (credentials.rememberMe) {
        await this.cacheSession(authResult.user, authResult.subscription);
        
        // Optionally store password hash for offline authentication
        if (credentials.method === 'password' && this.config.enableOfflinePasswordAuth) {
          const securityService = this.securityService || new (require('./SecurityService').SecurityService)(this.db);
          const hashResult = await securityService.hashPassword(credentials.password);
          
          if (hashResult.success) {
            await this.db.dbRun(
              `UPDATE clerk_auth_state 
               SET password_hash = ?, password_salt = ?, hash_algorithm = ?
               WHERE user_id = ?`,
              [
                hashResult.data!.hash,
                hashResult.data!.salt,
                hashResult.data!.algorithm,
                authResult.user.id
              ]
            );
          }
        }
      }

      this.performanceMetrics.successfulAuthentications++;

      return authResult;
    } catch (error) {
      this.performanceMetrics.failedAuthentications++;
      logger.error('Online authentication failed', { error, email: credentials.email });
      throw error;
    }
  }

  /**
   * Sign up offline (limited functionality)
   */
  private async signUpOffline(userData: SignUpData): Promise<AuthenticationResult> {
    try {
      // Generate unique user ID for offline account
      const userId = `offline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Hash password for offline storage
      const securityService = this.securityService || new (require('./SecurityService').SecurityService)(this.db);
      const hashResult = await securityService.hashPassword(userData.password);
      
      if (!hashResult.success) {
        throw new ClerkError('Failed to secure password', ClerkErrorCode.INTERNAL_ERROR);
      }

      // Create offline user
      const user: ClerkUser = {
        id: userId,
        email: userData.email,
        name: `${userData.firstName} ${userData.lastName}`.trim(),
        firstName: userData.firstName,
        lastName: userData.lastName,
        profileImageUrl: '',
        emailVerified: false,
        createdAt: new Date().toISOString()
      };

      // Store offline account
      await this.db.dbRun(
        `INSERT INTO clerk_auth_state 
         (user_id, email, encrypted_session_data, password_hash, password_salt, hash_algorithm, 
          subscription_tier, is_offline_account, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          userData.email,
          await this.encryptSessionData({ user }),
          hashResult.data!.hash,
          hashResult.data!.salt,
          hashResult.data!.algorithm,
          'free',
          1,
          new Date().toISOString()
        ]
      );

      // Store privacy consents
      if (userData.privacyConsents) {
        for (const [feature, hasConsent] of Object.entries(userData.privacyConsents)) {
          await this.db.dbRun(
            `INSERT INTO privacy_consents (user_id, feature_type, has_consent, granted_at)
             VALUES (?, ?, ?, ?)`,
            [userId, feature, hasConsent ? 1 : 0, hasConsent ? new Date().toISOString() : null]
          );
        }
      }

      const subscription: SubscriptionInfo = {
        userId,
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        features: [PremiumFeatureType.CONTACT_MANAGEMENT],
        usage: {},
        billingValid: false,
        lastValidated: new Date()
      };

      return {
        user: user as any,
        subscription,
        sessionValid: true,
        requiresEmailVerification: true,
        biometricSetupAvailable: false
      };
    } catch (error) {
      logger.error('Offline sign up failed', { error, email: userData.email });
      throw error;
    }
  }

  /**
   * Sign up online via Clerk
   */
  private async signUpOnline(userData: SignUpData): Promise<AuthenticationResult> {
    try {
      // Use Clerk SDK for online sign up
      const result = await this.clerkSDK.createUser(userData);
      
      if (!result.success) {
        throw new ClerkError(result.error || 'Sign up failed', ClerkErrorCode.VALIDATION_ERROR);
      }

      const authResult = result.data!;
      
      // Cache new user session
      await this.cacheSession(authResult.user, authResult.subscription);
      
      // Store privacy consents
      if (userData.privacyConsents) {
        for (const [feature, hasConsent] of Object.entries(userData.privacyConsents)) {
          await this.db.dbRun(
            `INSERT INTO privacy_consents (user_id, feature_type, has_consent, granted_at)
             VALUES (?, ?, ?, ?)`,
            [authResult.user.id, feature, hasConsent ? 1 : 0, hasConsent ? new Date().toISOString() : null]
          );
        }
      }

      // Log privacy audit event
      await this.logSecurityEvent({
        type: 'user_registered',
        userId: authResult.user.id,
        email: userData.email,
        details: {
          hasPrivacyConsent: userData.privacyConsent,
          hasTermsAcceptance: userData.termsAcceptance,
          dataProcessingConsent: userData.dataProcessingConsent
        }
      });

      return authResult;
    } catch (error) {
      logger.error('Online sign up failed', { error, email: userData.email });
      throw error;
    }
  }

  /**
   * Cache session securely
   */
  private async cacheSession(user: ClerkUser, subscription: SubscriptionInfo): Promise<void> {
    try {
      const sessionData = {
        user,
        timestamp: new Date().toISOString()
      };

      const encryptedData = await this.encryptSessionData(sessionData);
      const expiresAt = new Date(Date.now() + this.config.sessionTimeoutMs);

      // Store in database
      await this.db.dbRun(`
        INSERT OR REPLACE INTO clerk_auth_state 
        (user_id, encrypted_session_data, subscription_tier, expires_at, last_validated)
        VALUES (?, ?, ?, ?, datetime('now'))
      `, [
        user.id,
        encryptedData,
        subscription.tier,
        expiresAt.toISOString()
      ]);

      logger.debug('Session cached successfully', { userId: user.id });
    } catch (error) {
      logger.error('Failed to cache session:', error);
      throw error;
    }
  }

  /**
   * Update cached session
   */
  private async updateCachedSession(user: AuthenticatedUser): Promise<void> {
    try {
      await this.db.dbRun(`
        UPDATE clerk_auth_state 
        SET expires_at = ?, last_validated = datetime('now')
        WHERE user_id = ?
      `, [
        user.sessionExpiresAt.toISOString(),
        user.id
      ]);
    } catch (error) {
      logger.error('Failed to update cached session:', error);
    }
  }

  /**
   * Clear session cache
   */
  private async clearSessionCache(userId?: string): Promise<void> {
    try {
      if (userId) {
        await this.db.dbRun('DELETE FROM clerk_auth_state WHERE user_id = ?', [userId]);
        await this.db.dbRun('DELETE FROM clerk_session_cache WHERE user_id = ?', [userId]);
      } else {
        await this.db.dbRun('DELETE FROM clerk_auth_state');
        await this.db.dbRun('DELETE FROM clerk_session_cache');
      }
    } catch (error) {
      logger.error('Failed to clear session cache:', error);
    }
  }

  /**
   * Load user subscription info
   */
  private async loadUserSubscription(userId: string): Promise<SubscriptionInfo> {
    try {
      const cached = await this.db.dbGet(
        'SELECT * FROM subscription_cache WHERE user_id = ? AND valid_until > datetime("now")',
        [userId]
      );

      if (cached) {
        return {
          userId: cached.user_id,
          tier: cached.tier as SubscriptionTier,
          status: cached.status as SubscriptionStatus,
          validUntil: new Date(cached.valid_until),
          features: JSON.parse(cached.features),
          usage: JSON.parse(cached.usage_data || '{}'),
          billingValid: cached.billing_valid,
          lastValidated: new Date(cached.last_synced)
        };
      }

      // Return default free subscription
      return {
        userId,
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
        features: [PremiumFeatureType.CONTACT_MANAGEMENT, PremiumFeatureType.NOTES],
        usage: {},
        billingValid: true,
        lastValidated: new Date()
      };
    } catch (error) {
      logger.error('Failed to load user subscription:', error);
      // Return default subscription on error
      return {
        userId,
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        features: [],
        usage: {},
        billingValid: true,
        lastValidated: new Date()
      };
    }
  }

  /**
   * Check basic feature access
   */
  private checkBasicFeatureAccess(
    featureType: PremiumFeatureType,
    subscription: SubscriptionInfo
  ): boolean {
    const freeFeatures = [
      PremiumFeatureType.CONTACT_MANAGEMENT,
      PremiumFeatureType.COMPANY_BASIC,
      PremiumFeatureType.NOTES,
      PremiumFeatureType.CSV_IMPORT_EXPORT,
      PremiumFeatureType.BASIC_SEARCH
    ];

    if (freeFeatures.includes(featureType)) {
      return true;
    }

    return subscription.status === SubscriptionStatus.ACTIVE &&
           subscription.tier !== SubscriptionTier.FREE &&
           subscription.validUntil > new Date();
  }

  /**
   * Encrypt session data
   */
  private async encryptSessionData(data: any): Promise<string> {
    if (this.config.encryptionEnabled && this.securityService) {
      return await this.securityService.encrypt(JSON.stringify(data));
    }
    return JSON.stringify(data);
  }

  /**
   * Decrypt session data
   */
  private async decryptSessionData(encryptedData: string): Promise<any> {
    try {
      if (this.config.encryptionEnabled && this.securityService) {
        const decrypted = await this.securityService.decrypt(encryptedData);
        return JSON.parse(decrypted);
      }
      return JSON.parse(encryptedData);
    } catch (error) {
      logger.error('Failed to decrypt session data:', error);
      throw new ClerkError('Session data corrupted', ClerkErrorCode.INTERNAL_ERROR);
    }
  }

  /**
   * Hash session token for storage using SHA-256
   */
  private hashSessionToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Refresh session online
   */
  private async refreshSessionOnline(userId: string): Promise<SessionInfo | null> {
    // Would integrate with Clerk SDK
    return null;
  }

  /**
   * Validate session online
   */
  private async validateSessionOnline(sessionToken: string): Promise<SessionValidationResult> {
    // Would integrate with Clerk SDK
    return { valid: false, reason: 'invalid' };
  }

  /**
   * Revoke session online
   */
  private async revokeSessionOnline(sessionToken: string): Promise<void> {
    // Would integrate with Clerk SDK
  }

  /**
   * Log security event
   */
  private async logSecurityEvent(event: SecurityEvent): Promise<void> {
    try {
      await this.db.dbRun(`
        INSERT INTO security_audit_log 
        (user_id, event_type, event_data, success, timestamp, severity)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [
        event.userId || null,
        event.event,
        JSON.stringify(event.metadata || {}),
        event.success,
        event.timestamp.toISOString(),
        event.severity || 'info'
      ]);
    } catch (error) {
      logger.error('Failed to log security event:', error);
    }
  }

  /**
   * Record authentication latency
   */
  private recordAuthenticationLatency(latency: number): void {
    this.performanceMetrics.authenticationLatency.push(latency);
    
    // Keep only last 100 measurements
    if (this.performanceMetrics.authenticationLatency.length > 100) {
      this.performanceMetrics.authenticationLatency.shift();
    }

    // Log slow operations
    if (latency > 500) {
      logger.warn('Slow authentication operation detected', { latency });
    }
  }

  /**
   * Record session validation latency
   */
  private recordSessionValidationLatency(latency: number): void {
    this.performanceMetrics.sessionValidationLatency.push(latency);
    
    if (this.performanceMetrics.sessionValidationLatency.length > 100) {
      this.performanceMetrics.sessionValidationLatency.shift();
    }

    if (latency > 200) {
      logger.warn('Slow session validation detected', { latency });
    }
  }

  /**
   * Normalize errors to ClerkError
   */
  private normalizeError(error: unknown): ClerkError {
    if (error instanceof ClerkError) {
      return error;
    }

    if (error instanceof Error) {
      return new ClerkError(error.message, ClerkErrorCode.INTERNAL_ERROR);
    }

    return new ClerkError('Unknown error occurred', ClerkErrorCode.UNKNOWN_ERROR);
  }

  /**
   * Get performance metrics
   */
  getPerformanceMetrics() {
    const authLatency = this.performanceMetrics.authenticationLatency;
    const sessionLatency = this.performanceMetrics.sessionValidationLatency;
    const cacheMetrics = this.performanceMetrics.cacheHitRate;

    return {
      authentication: {
        averageLatency: authLatency.length > 0 
          ? authLatency.reduce((a, b) => a + b) / authLatency.length 
          : 0,
        maxLatency: authLatency.length > 0 ? Math.max(...authLatency) : 0,
        operationsCount: authLatency.length
      },
      sessionValidation: {
        averageLatency: sessionLatency.length > 0 
          ? sessionLatency.reduce((a, b) => a + b) / sessionLatency.length 
          : 0,
        maxLatency: sessionLatency.length > 0 ? Math.max(...sessionLatency) : 0,
        operationsCount: sessionLatency.length
      },
      cache: {
        hitRate: cacheMetrics.total > 0 ? cacheMetrics.hits / cacheMetrics.total : 0,
        totalRequests: cacheMetrics.total
      },
      offlineMode: this.offlineMode,
      currentUser: this.currentUser ? {
        id: this.currentUser.id,
        subscription: this.currentUser.subscription.tier,
        sessionExpiresAt: this.currentUser.sessionExpiresAt
      } : null
    };
  }

  /**
   * Get default privacy consents
   */
  private getDefaultPrivacyConsents(): Record<PremiumFeatureType, ConsentInfo> {
    const consents: Partial<Record<PremiumFeatureType, ConsentInfo>> = {};
    const defaultConsent: ConsentInfo = {
      granted: false,
      timestamp: new Date(),
      type: 'feature',
      scope: 'application'
    };
    
    // Initialize all feature types with default consent
    Object.values(PremiumFeatureType).forEach(feature => {
      consents[feature] = { ...defaultConsent };
    });
    
    return consents as Record<PremiumFeatureType, ConsentInfo>;
  }

  /**
   * Cleanup resources on shutdown
   */
  async shutdown(): Promise<void> {
    try {
      // Clear in-memory caches
      this.sessionCache.clear();
      this.currentUser = null;
      
      // Log shutdown event
      await this.logSecurityEvent({
        event: SecurityEventType.USER_SIGNOUT,
        timestamp: new Date(),
        success: true,
        metadata: { reason: 'service_shutdown' }
      });

      logger.info('ClerkAuthenticationService shutdown completed');
      await super.shutdown();
    } catch (error) {
      logger.error('Error during ClerkAuthenticationService shutdown:', error);
    }
  }
}

/**
 * Custom error class for Clerk-related errors
 */
class ClerkAuthError extends Error {
  public code: ClerkErrorCode;
  public details?: Record<string, any>;
  
  constructor(message: string, code: ClerkErrorCode, details?: Record<string, any>) {
    super(message);
    this.name = 'ClerkError';
    this.code = code;
    this.details = details;
  }
}
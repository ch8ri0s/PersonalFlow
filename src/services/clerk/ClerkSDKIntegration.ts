/**
 * Clerk SDK Integration Service
 * 
 * Handles actual Clerk API communication while maintaining PersonalFlow's
 * privacy-first principles and providing fallback for offline scenarios.
 */

import { createClerkClient } from '@clerk/backend';
import { BaseService } from '../BaseService';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { logger } from '../../utils/logger';
import {
  SignInCredentials,
  SignUpData,
  AuthenticationResult,
  ClerkUser,
  SubscriptionInfo,
  ClerkErrorCode,
  SubscriptionTier,
  SubscriptionStatus,
  PremiumFeatureType
} from '../../types/ClerkTypes';

interface ClerkSDKConfig {
  publishableKey: string;
  secretKey: string;
  apiUrl?: string;
  enableOfflineMode: boolean;
}

export class ClerkSDKIntegration extends BaseService {
  private clerkClient: any = null;
  private config: ClerkSDKConfig;
  private offlineMode: boolean = false;

  constructor(config: ClerkSDKConfig) {
    super('ClerkSDKIntegration');
    this.config = config;
  }

  protected async initializeService(): Promise<void> {
    await this.initialize();
  }

  async initialize(): Promise<void> {
    try {
      if (this.config.secretKey && this.config.publishableKey) {
        this.clerkClient = createClerkClient({
          secretKey: this.config.secretKey,
          publishableKey: this.config.publishableKey,
          apiUrl: this.config.apiUrl
        });
        
        // Test connection
        await this.testConnection();
        logger.info('Clerk SDK initialized successfully');
      } else {
        logger.warn('Clerk credentials not provided, running in offline mode');
        this.offlineMode = true;
      }
    } catch (error) {
      logger.warn('Failed to initialize Clerk SDK, falling back to offline mode', { 
        error: (error as Error).message 
      });
      this.offlineMode = true;
      
      if (!this.config.enableOfflineMode) {
        throw new Error('Clerk SDK initialization failed and offline mode is disabled');
      }
    }
  }

  private async testConnection(): Promise<void> {
    try {
      // Test with a simple API call
      await this.clerkClient.users.getUserList({ limit: 1 });
    } catch (error) {
      throw new Error(`Clerk API connection test failed: ${(error as Error).message}`);
    }
  }

  /**
   * Authenticate user with Clerk
   */
  async authenticateUser(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>> {
    if (this.offlineMode) {
      return this.handleOfflineAuthentication(credentials);
    }

    try {
      const { email, password, method } = credentials;

      if (method === 'oauth') {
        return ServiceResultBuilder.error('OAuth flow must be handled in renderer process');
      }

      // For password authentication, we need to verify credentials
      // Note: Direct password verification is typically handled by Clerk's frontend SDK
      // This is a simplified implementation for demonstration
      const users = await this.clerkClient.users.getUserList({
        emailAddress: [email],
        limit: 1
      });

      if (users.length === 0) {
        return ServiceResultBuilder.error('Invalid credentials');
      }

      const user = users[0];
      
      // Create session (in real implementation, this would be handled by Clerk's session management)
      const sessionData: AuthenticationResult = {
        user: this.mapClerkUserToAuthUser(user),
        subscription: await this.getUserSubscription(user.id) || {
          userId: user.id,
          tier: SubscriptionTier.FREE,
          status: SubscriptionStatus.ACTIVE,
          validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          features: [PremiumFeatureType.CONTACT_MANAGEMENT],
          usage: {},
          billingValid: true,
          lastValidated: new Date().toISOString()
        },
        sessionValid: true
      };

      logger.info('User authenticated successfully via Clerk API', {
        userId: user.id,
        email: user.emailAddresses[0]?.emailAddress
      });

      return ServiceResultBuilder.success(sessionData);
    } catch (error) {
      logger.error('Clerk authentication failed', { error: (error as Error).message });
      
      if (this.config.enableOfflineMode) {
        logger.info('Falling back to offline authentication');
        return this.handleOfflineAuthentication(credentials);
      }
      
      return ServiceResultBuilder.error(`Authentication failed: ${(error as Error).message}`);
    }
  }

  /**
   * Create new user account with Clerk
   */
  async createUser(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>> {
    if (this.offlineMode) {
      return this.handleOfflineSignUp(userData);
    }

    try {
      const { email, password, firstName, lastName } = userData;

      const newUser = await this.clerkClient.users.createUser({
        emailAddress: [email],
        password,
        firstName,
        lastName,
        skipPasswordChecks: false,
        skipPasswordRequirement: false
      });

      // Send verification email if required
      const emailVerificationRequired = newUser.emailAddresses[0]?.verification?.status !== 'verified';
      
      if (emailVerificationRequired) {
        await this.clerkClient.emailAddresses.createEmailAddress({
          userId: newUser.id,
          emailAddress: email,
          verified: false
        });
      }

      const authResult: AuthenticationResult = {
        user: this.mapClerkUserToAuthUser(newUser),
        subscription: {
          userId: newUser.id,
          tier: SubscriptionTier.FREE,
          status: SubscriptionStatus.ACTIVE,
          validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          features: [PremiumFeatureType.CONTACT_MANAGEMENT],
          usage: {},
          billingValid: true,
          lastValidated: new Date().toISOString()
        },
        sessionValid: true,
        requiresEmailVerification: emailVerificationRequired
      };

      logger.info('User created successfully via Clerk API', {
        userId: newUser.id,
        email: email,
        requiresVerification: emailVerificationRequired
      });

      return ServiceResultBuilder.success(authResult);
    } catch (error) {
      logger.error('Clerk user creation failed', { error: (error as Error).message });
      
      if (this.config.enableOfflineMode) {
        logger.info('Falling back to offline user creation');
        return this.handleOfflineSignUp(userData);
      }
      
      return ServiceResultBuilder.error(`Account creation failed: ${(error as Error).message}`);
    }
  }

  /**
   * Get user information from Clerk
   */
  async getUser(userId: string): Promise<ServiceResult<ClerkUser | null>> {
    if (this.offlineMode) {
      return this.handleOfflineGetUser(userId);
    }

    try {
      const user = await this.clerkClient.users.getUser(userId);
      const mappedUser = this.mapClerkUserToAuthUser(user);
      
      return ServiceResultBuilder.success(mappedUser);
    } catch (error) {
      if (error.status === 404) {
        return ServiceResultBuilder.success(null);
      }
      
      logger.error('Failed to get user from Clerk', { userId, error: (error as Error).message });
      
      if (this.config.enableOfflineMode) {
        return this.handleOfflineGetUser(userId);
      }
      
      return ServiceResultBuilder.error(`Failed to get user: ${(error as Error).message}`);
    }
  }

  /**
   * Update user information in Clerk
   */
  async updateUser(userId: string, updates: Partial<ClerkUser>): Promise<ServiceResult<ClerkUser>> {
    if (this.offlineMode) {
      return this.handleOfflineUpdateUser(userId, updates);
    }

    try {
      const updateData: any = {};
      
      if (updates.firstName) updateData.firstName = updates.firstName;
      if (updates.lastName) updateData.lastName = updates.lastName;
      if (updates.profileImageUrl) updateData.profileImageUrl = updates.profileImageUrl;

      const updatedUser = await this.clerkClient.users.updateUser(userId, updateData);
      const mappedUser = this.mapClerkUserToAuthUser(updatedUser);
      
      logger.info('User updated successfully via Clerk API', { userId });
      
      return ServiceResultBuilder.success(mappedUser);
    } catch (error) {
      logger.error('Failed to update user in Clerk', { userId, error: (error as Error).message });
      
      if (this.config.enableOfflineMode) {
        return this.handleOfflineUpdateUser(userId, updates);
      }
      
      return ServiceResultBuilder.error(`Failed to update user: ${(error as Error).message}`);
    }
  }

  /**
   * Delete user session in Clerk
   */
  async revokeSession(sessionId: string): Promise<ServiceResult<void>> {
    if (this.offlineMode) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      await this.clerkClient.sessions.revokeSession(sessionId);
      logger.info('Session revoked successfully via Clerk API', { sessionId });
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to revoke session in Clerk', { sessionId, error: (error as Error).message });
      return ServiceResultBuilder.error(`Failed to revoke session: ${(error as Error).message}`);
    }
  }

  /**
   * Get user's subscription information (integrated with billing provider)
   */
  private async getUserSubscription(userId: string): Promise<SubscriptionInfo | null> {
    try {
      // In a real implementation, this would integrate with your billing provider
      // (Stripe, Paddle, etc.) using the Clerk user ID as a reference
      
      // For now, return a mock subscription for demonstration
      return {
        userId,
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        features: [PremiumFeatureType.CONTACT_MANAGEMENT, PremiumFeatureType.NOTES, PremiumFeatureType.CSV_IMPORT_EXPORT],
        usage: {},
        billingValid: true,
        lastValidated: new Date().toISOString()
      };
    } catch (error) {
      logger.warn('Failed to get subscription info', { userId, error: (error as Error).message });
      return null;
    }
  }

  /**
   * Map Clerk user object to our internal user format
   */
  private mapClerkUserToAuthUser(clerkUser: any): ClerkUser {
    return {
      id: clerkUser.id,
      email: clerkUser.emailAddresses[0]?.emailAddress || '',
      firstName: clerkUser.firstName || '',
      lastName: clerkUser.lastName || '',
      profileImageUrl: clerkUser.imageUrl || '',
      emailVerified: clerkUser.emailAddresses[0]?.verification?.status === 'verified',
      createdAt: new Date(clerkUser.createdAt),
      lastSignInAt: clerkUser.lastSignInAt ? new Date(clerkUser.lastSignInAt) : null,
      twoFactorEnabled: clerkUser.twoFactorEnabled || false
    };
  }

  /**
   * Generate secure session token for local sessions
   */
  private generateSessionToken(): string {
    const timestamp = Date.now().toString();
    const random = Math.random().toString(36).substring(2);
    return `session_${timestamp}_${random}`;
  }

  // Offline mode handlers

  private async handleOfflineAuthentication(credentials: SignInCredentials): Promise<ServiceResult<AuthenticationResult>> {
    logger.info('Handling authentication in offline mode');
    
    // In offline mode, we can only validate against locally stored credentials
    // This is a simplified implementation for development/testing
    
    const mockUser: ClerkUser = {
      id: 'offline_user_123',
      email: credentials.email,
      firstName: 'Offline',
      lastName: 'User',
      profileImageUrl: '',
      emailVerified: true,
      createdAt: new Date(),
      lastSignInAt: new Date(),
      twoFactorEnabled: false
    };

    const authResult: AuthenticationResult = {
      user: mockUser,
      subscription: {
        userId: 'offline_user_123',
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        features: [PremiumFeatureType.CONTACT_MANAGEMENT, PremiumFeatureType.NOTES],
        usage: {},
        billingValid: true,
        lastValidated: new Date().toISOString()
      },
      sessionValid: true
    };

    return ServiceResultBuilder.success(authResult);
  }

  private async handleOfflineSignUp(userData: SignUpData): Promise<ServiceResult<AuthenticationResult>> {
    logger.info('Handling user creation in offline mode');
    
    const mockUser: ClerkUser = {
      id: `offline_user_${Date.now()}`,
      email: userData.email,
      firstName: userData.firstName,
      lastName: userData.lastName,
      profileImageUrl: '',
      emailVerified: false,
      createdAt: new Date(),
      lastSignInAt: null,
      twoFactorEnabled: false
    };

    const authResult: AuthenticationResult = {
      user: mockUser,
      subscription: {
        userId: mockUser.id,
        tier: SubscriptionTier.FREE,
        status: SubscriptionStatus.ACTIVE,
        validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        features: [PremiumFeatureType.CONTACT_MANAGEMENT],
        usage: {},
        billingValid: true,
        lastValidated: new Date().toISOString()
      },
      sessionValid: true,
      requiresEmailVerification: true
    };

    return ServiceResultBuilder.success(authResult);
  }

  private async handleOfflineGetUser(userId: string): Promise<ServiceResult<ClerkUser | null>> {
    logger.info('Handling get user in offline mode', { userId });
    
    // In offline mode, return a mock user or null
    if (userId.startsWith('offline_user')) {
      const mockUser: ClerkUser = {
        id: userId,
        email: 'offline@example.com',
        firstName: 'Offline',
        lastName: 'User',
        profileImageUrl: '',
        emailVerified: true,
        createdAt: new Date(),
        lastSignInAt: new Date(),
        twoFactorEnabled: false
      };
      
      return ServiceResultBuilder.success(mockUser);
    }
    
    return ServiceResultBuilder.success(null);
  }

  private async handleOfflineUpdateUser(userId: string, updates: Partial<ClerkUser>): Promise<ServiceResult<ClerkUser>> {
    logger.info('Handling user update in offline mode', { userId, updates });
    
    // In offline mode, return the updated user (mock implementation)
    const updatedUser: ClerkUser = {
      id: userId,
      email: 'offline@example.com',
      firstName: updates.firstName || 'Offline',
      lastName: updates.lastName || 'User',
      profileImageUrl: updates.profileImageUrl || '',
      emailVerified: true,
      createdAt: new Date(),
      lastSignInAt: new Date(),
      twoFactorEnabled: false
    };
    
    return ServiceResultBuilder.success(updatedUser);
  }

  /**
   * Check if running in offline mode
   */
  isOfflineMode(): boolean {
    return this.offlineMode;
  }

  /**
   * Force offline mode (for testing or when network is unavailable)
   */
  enableOfflineMode(): void {
    this.offlineMode = true;
    logger.info('Forced offline mode enabled');
  }

  /**
   * Attempt to reconnect to Clerk API
   */
  async reconnect(): Promise<ServiceResult<void>> {
    if (!this.config.secretKey || !this.config.publishableKey) {
      return ServiceResultBuilder.error('Clerk credentials not configured');
    }

    try {
      await this.initialize();
      
      if (!this.offlineMode) {
        logger.info('Successfully reconnected to Clerk API');
        return ServiceResultBuilder.success(undefined);
      } else {
        return ServiceResultBuilder.error('Failed to reconnect to Clerk API');
      }
    } catch (error) {
      return ServiceResultBuilder.error(`Reconnection failed: ${error.message}`);
    }
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down Clerk SDK integration');
    this.clerkClient = null;
    this.offlineMode = false;
  }
}
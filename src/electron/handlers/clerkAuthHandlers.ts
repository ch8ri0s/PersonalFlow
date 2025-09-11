/**
 * Clerk Authentication IPC Handlers
 * 
 * Handles all IPC communication for Clerk authentication, subscription management,
 * and feature gating while maintaining PersonalFlow's privacy-first principles.
 */

import { IpcMain, BrowserWindow } from 'electron';
import { Services } from '../../types/serviceManager';
import { ClerkAuthenticationService } from '../../services/ClerkAuthenticationService';
import { SubscriptionService } from '../../services/SubscriptionService';
import { FeatureGatingService } from '../../services/FeatureGatingService';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { logger } from '../../utils/logger';
import {
  SignInCredentials,
  SignUpData,
  PremiumFeatureType,
  FeatureAccessRequest,
  FeatureGateUIRequest,
  SubscriptionTier
} from '../../types/ClerkTypes';

/**
 * Register all Clerk authentication IPC handlers
 */
export function registerClerkAuthenticationHandlers(
  ipcMain: IpcMain,
  services: Services,
  mainWindow: BrowserWindow
): string[] {
  const registeredEvents: string[] = [];
  
  const clerkAuthService = services.clerkAuthenticationService;
  const subscriptionService = services.subscriptionService;
  const featureGatingService = services.featureGatingService;

  if (!clerkAuthService) {
    logger.warn('ClerkAuthenticationService not found in service manager - handlers will not be registered');
    return registeredEvents;
  }

  // Authentication Handlers

  // Sign In Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'clerk:sign-in',
      async (event, credentials: SignInCredentials) => {
        const startTime = Date.now();
        const requestId = `signin_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        try {
          logger.info('Sign in request initiated', { 
            requestId, 
            email: credentials.email?.replace(/(.{2}).*(@.*)/, '$1***$2'), // Mask email
            method: credentials.method 
          });

          const result = await clerkAuthService.signIn(credentials);
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            logger.info('Sign in successful', { 
              requestId, 
              duration, 
              userId: result.data.user.id,
              subscriptionTier: result.data.subscription?.tier
            });

            return createSuccessResult({
              ...result.data,
              _meta: {
                requestId,
                duration,
                timestamp: new Date()
              }
            }, 'Sign in successful');
          }
          
          logger.warn('Sign in failed', { 
            requestId, 
            duration, 
            error: result.error?.message 
          });

          return createErrorResult(
            result.error,
            IpcErrorCode.VALIDATION_ERROR,
            'Sign in failed'
          );
        } catch (error) {
          const duration = Date.now() - startTime;
          logger.error('Unexpected error during sign in', { 
            requestId, 
            error: error.message, 
            duration 
          });

          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during sign in',
            { requestId, duration }
          );
        }
      },
      {
        context: 'ClerkAuthentication',
        operation: 'signIn',
        enableMetrics: true,
        enableCaching: false
      }
    )
  );

  // Sign Up Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'clerk:sign-up',
      async (event, userData: SignUpData) => {
        const startTime = Date.now();
        const requestId = `signup_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        try {
          logger.info('Sign up request initiated', { 
            requestId, 
            email: userData.email?.replace(/(.{2}).*(@.*)/, '$1***$2'),
            hasPrivacyConsent: userData.privacyConsent,
            hasTermsAcceptance: userData.termsAcceptance
          });

          const result = await clerkAuthService.signUp(userData);
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            logger.info('Sign up successful', { 
              requestId, 
              duration, 
              userId: result.data.user.id,
              requiresEmailVerification: result.data.requiresEmailVerification
            });

            return createSuccessResult({
              ...result.data,
              _meta: {
                requestId,
                duration,
                timestamp: new Date()
              }
            }, 'Account created successfully');
          }
          
          logger.warn('Sign up failed', { 
            requestId, 
            duration, 
            error: result.error?.message 
          });

          return createErrorResult(
            result.error,
            IpcErrorCode.VALIDATION_ERROR,
            'Account creation failed',
            { requestId, duration }
          );
        } catch (error) {
          const duration = Date.now() - startTime;
          logger.error('Unexpected error during sign up', { 
            requestId, 
            error: error.message, 
            duration 
          });

          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during account creation',
            { requestId, duration }
          );
        }
      },
      {
        context: 'ClerkAuthentication',
        operation: 'signUp',
        enableMetrics: true,
        enableCaching: false
      }
    )
  );

  // Current User Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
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
            }, result.data ? 'Current user retrieved' : 'No authenticated user');
          }
          
          return createErrorResult(
            result.error,
            IpcErrorCode.VALIDATION_ERROR,
            'Failed to get current user',
            { duration }
          );
        } catch (error) {
          const duration = Date.now() - startTime;
          logger.error('Unexpected error getting current user', { error: error.message, duration });

          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error getting current user',
            { duration }
          );
        }
      },
      {
        context: 'ClerkAuthentication',
        operation: 'getCurrentUser',
        enableMetrics: false,
        enableCaching: true,
        cacheTTL: 30000 // 30 seconds
      }
    )
  );

  // Sign Out Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'clerk:sign-out',
      async (event) => {
        const startTime = Date.now();
        const requestId = `signout_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        try {
          logger.info('Sign out request initiated');

          const result = await clerkAuthService.signOut();
          
          const duration = Date.now() - startTime;
          
          if (result.success) {
            logger.info('Sign out successful');

            return createSuccessResult({
              _meta: { requestId, duration, timestamp: new Date() }
            }, 'Signed out successfully');
          }
          
          logger.warn('Sign out failed', { requestId, duration, error: result.error?.message });

          return createErrorResult(
            result.error,
            IpcErrorCode.INTERNAL_ERROR,
            'Sign out failed',
            { requestId, duration }
          );
        } catch (error) {
          const duration = Date.now() - startTime;
          logger.error('Unexpected error during sign out', { requestId, error: error.message, duration });

          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error during sign out',
            { requestId, duration }
          );
        }
      },
      {
        context: 'ClerkAuthentication',
        operation: 'signOut',
        enableMetrics: true,
        enableCaching: false
      }
    )
  );

  // Feature Access Validation Handler
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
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
            IpcErrorCode.OPERATION_FAILED,
            'Feature access validation failed',
            { duration }
          );
        } catch (error) {
          const duration = Date.now() - startTime;
          logger.error('Unexpected error validating feature access', { 
            error: error.message, 
            featureType: request.featureType,
            duration 
          });

          return createErrorResult(
            error,
            IpcErrorCode.INTERNAL_ERROR,
            'Unexpected error validating feature access',
            { duration }
          );
        }
      },
      {
        context: 'ClerkAuthentication',
        operation: 'validateFeatureAccess',
        enableMetrics: true,
        enableCaching: true,
        cacheTTL: 60000 // 1 minute
      }
    )
  );

  // Feature Gate UI Handler
  if (featureGatingService) {
    registeredEvents.push(
      UnifiedHandlerFactory.createCustomHandler(
        ipcMain,
        'clerk:get-feature-gate-ui',
        async (event, request: FeatureGateUIRequest) => {
          const startTime = Date.now();
          
          try {
            const accessResult = await featureGatingService.checkFeatureAccess(request.featureType);
            if (!accessResult.success) {
              return createErrorResult(
                accessResult.error,
                IpcErrorCode.INTERNAL_ERROR,
                'Failed to check feature access'
              );
            }

            const uiResult = await featureGatingService.getFeatureGateUI(
              request.featureType,
              accessResult.data
            );

            const duration = Date.now() - startTime;

            if (uiResult.success) {
              return createSuccessResult({
                ...uiResult.data,
                _meta: { duration, timestamp: new Date() }
              }, 'Feature gate UI generated');
            }

            return createErrorResult(
              uiResult.error,
              IpcErrorCode.INTERNAL_ERROR,
              'Failed to generate feature gate UI',
              { duration }
            );
          } catch (error) {
            const duration = Date.now() - startTime;
            logger.error('Unexpected error generating feature gate UI', { 
              error: error.message, 
              featureType: request.featureType,
              duration 
            });

            return createErrorResult(
              error,
              IpcErrorCode.INTERNAL_ERROR,
              'Unexpected error generating feature gate UI',
              { duration }
            );
          }
        },
        {
          context: 'ClerkAuthentication',
          operation: 'getFeatureGateUI',
          enableMetrics: false,
          enableCaching: true,
          cacheTTL: 300000 // 5 minutes
        }
      )
    );
  }

  // Subscription Management Handlers
  if (subscriptionService) {
    
    // Get Current Subscription Handler
    registeredEvents.push(
      UnifiedHandlerFactory.createCustomHandler(
        ipcMain,
        'clerk:get-subscription',
        async (event) => {
          const startTime = Date.now();
          
          try {
            const currentUser = await clerkAuthService.getCurrentUser();
            if (!currentUser.success || !currentUser.data) {
              return createErrorResult(
                new Error('No authenticated user'),
                IpcErrorCode.VALIDATION_ERROR,
                'Authentication required to get subscription'
              );
            }

            const result = await subscriptionService.getCurrentSubscription(currentUser.data.id);
            
            const duration = Date.now() - startTime;
            
            if (result.success) {
              return createSuccessResult({
                ...result.data,
                _meta: { duration, timestamp: new Date() }
              }, 'Subscription retrieved');
            }
            
            return createErrorResult(
              result.error,
              IpcErrorCode.INTERNAL_ERROR,
              'Failed to get subscription',
              { duration }
            );
          } catch (error) {
            const duration = Date.now() - startTime;
            logger.error('Unexpected error getting subscription', { error: error.message, duration });

            return createErrorResult(
              error,
              IpcErrorCode.INTERNAL_ERROR,
              'Unexpected error getting subscription',
              { duration }
            );
          }
        },
        {
          context: 'ClerkSubscription',
          operation: 'getSubscription',
          enableMetrics: true,
          enableCaching: true,
          cacheTTL: 60000 // 1 minute
        }
      )
    );

    // Upgrade Subscription Handler
    registeredEvents.push(
      UnifiedHandlerFactory.createCustomHandler(
        ipcMain,
        'clerk:upgrade-subscription',
        async (event, { newTier }: { newTier: SubscriptionTier }) => {
          const startTime = Date.now();
          const requestId = `upgrade_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          
          try {
            const currentUser = await clerkAuthService.getCurrentUser();
            if (!currentUser.success || !currentUser.data) {
              return createErrorResult(
                new Error('No authenticated user'),
                IpcErrorCode.VALIDATION_ERROR,
                'Authentication required to upgrade subscription'
              );
            }

            logger.info('Subscription upgrade request initiated', { 
              requestId, 
              userId: currentUser.data.id, 
              newTier 
            });

            const result = await subscriptionService.upgradeSubscription(
              currentUser.data.id,
              newTier
            );
            
            const duration = Date.now() - startTime;
            
            if (result.success) {
              logger.info('Subscription upgraded successfully', { 
                requestId, 
                duration, 
                newTier,
                userId: currentUser.data.id
              });

              return createSuccessResult({
                ...result.data,
                _meta: { requestId, duration, timestamp: new Date() }
              }, `Subscription upgraded to ${newTier}`);
            }
            
            logger.warn('Subscription upgrade failed', { 
              requestId, 
              duration, 
              error: result.error?.message 
            });

            return createErrorResult(
              result.error,
              IpcErrorCode.VALIDATION_ERROR,
              'Subscription upgrade failed',
              { requestId, duration }
            );
          } catch (error) {
            const duration = Date.now() - startTime;
            logger.error('Unexpected error upgrading subscription', { 
              requestId, 
              error: error.message, 
              duration 
            });

            return createErrorResult(
              error,
              IpcErrorCode.INTERNAL_ERROR,
              'Unexpected error upgrading subscription',
              { requestId, duration }
            );
          }
        },
        {
          context: 'ClerkSubscription',
          operation: 'upgradeSubscription',
          enableMetrics: true,
          enableCaching: false
        }
      )
    );

    // Get Usage Statistics Handler
    registeredEvents.push(
      UnifiedHandlerFactory.createCustomHandler(
        ipcMain,
        'clerk:get-usage-stats',
        async (event, { featureType, timeRange }: { 
          featureType?: PremiumFeatureType; 
          timeRange?: { start: string; end: string } 
        }) => {
          const startTime = Date.now();
          
          try {
            const currentUser = await clerkAuthService.getCurrentUser();
            if (!currentUser.success || !currentUser.data) {
              return createErrorResult(
                new Error('No authenticated user'),
                IpcErrorCode.VALIDATION_ERROR,
                'Authentication required to get usage statistics'
              );
            }

            const parsedTimeRange = timeRange ? {
              start: new Date(timeRange.start),
              end: new Date(timeRange.end)
            } : undefined;

            const result = await subscriptionService.getUsageStats(
              currentUser.data.id,
              featureType,
              parsedTimeRange
            );
            
            const duration = Date.now() - startTime;
            
            if (result.success) {
              return createSuccessResult({
                ...result.data,
                _meta: { duration, timestamp: new Date() }
              }, 'Usage statistics retrieved');
            }
            
            return createErrorResult(
              result.error,
              IpcErrorCode.INTERNAL_ERROR,
              'Failed to get usage statistics',
              { duration }
            );
          } catch (error) {
            const duration = Date.now() - startTime;
            logger.error('Unexpected error getting usage statistics', { error: error.message, duration });

            return createErrorResult(
              error,
              IpcErrorCode.INTERNAL_ERROR,
              'Unexpected error getting usage statistics',
              { duration }
            );
          }
        },
        {
          context: 'ClerkSubscription',
          operation: 'getUsageStatistics',
          enableMetrics: true,
          enableCaching: true,
          cacheTTL: 300000 // 5 minutes
        }
      )
    );
  }

  logger.info(`Registered ${registeredEvents.length} Clerk authentication IPC handlers`, {
    handlers: registeredEvents
  });

  return registeredEvents;
}
/**
 * Clerk Authentication IPC Handlers
 * 
 * Handles all IPC communication for Clerk authentication, subscription management,
 * and feature gating while maintaining PersonalFlow's privacy-first principles.
 */

import { IpcMain } from 'electron';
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
  serviceManager: ServiceManager
): string[] {
  const registeredEvents: string[] = [];
  
  const clerkAuthService = serviceManager.getService<ClerkAuthenticationService>('ClerkAuthenticationService');
  const subscriptionService = serviceManager.getService<SubscriptionService>('SubscriptionService');
  const featureGatingService = serviceManager.getService<FeatureGatingService>('FeatureGatingService');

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
              },
              rememberMe: { type: 'boolean' }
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
            success: !response.error,
            subscriptionTier: response.data?.subscription?.tier
          })
        }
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
        validation: {
          schema: {
            type: 'object',
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8, maxLength: 128 },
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
            success: !response.error,
            requiresEmailVerification: response.data?.requiresEmailVerification
          })
        }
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
        rateLimiting: {
          windowMs: 60 * 1000, // 1 minute
          maxAttempts: 60 // Allow frequent user checks
        },
        auditLogging: false // Too frequent for audit logs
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
        rateLimiting: {
          windowMs: 60 * 1000,
          maxAttempts: 10
        },
        auditLogging: {
          customLogData: (event, request, response) => ({
            success: !response.error
          })
        }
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
          validation: {
            schema: {
              type: 'object',
              properties: {
                featureType: { 
                  type: 'string', 
                  enum: Object.values(PremiumFeatureType) 
                }
              },
              required: ['featureType'],
              additionalProperties: false
            }
          }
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
          rateLimiting: {
            windowMs: 60 * 1000,
            maxAttempts: 30
          }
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
          validation: {
            schema: {
              type: 'object',
              properties: {
                newTier: { 
                  type: 'string', 
                  enum: Object.values(SubscriptionTier) 
                }
              },
              required: ['newTier'],
              additionalProperties: false
            }
          },
          rateLimiting: {
            windowMs: 60 * 60 * 1000, // 1 hour
            maxAttempts: 5
          },
          auditLogging: {
            customLogData: (event, request, response) => ({
              newTier: request.newTier,
              success: !response.error
            })
          }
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
          validation: {
            schema: {
              type: 'object',
              properties: {
                featureType: { 
                  type: 'string', 
                  enum: Object.values(PremiumFeatureType) 
                },
                timeRange: {
                  type: 'object',
                  properties: {
                    start: { type: 'string', format: 'date-time' },
                    end: { type: 'string', format: 'date-time' }
                  },
                  required: ['start', 'end'],
                  additionalProperties: false
                }
              },
              additionalProperties: false
            }
          }
        }
      )
    );
  }

  logger.info(`Registered ${registeredEvents.length} Clerk authentication IPC handlers`, {
    handlers: registeredEvents
  });

  return registeredEvents;
}
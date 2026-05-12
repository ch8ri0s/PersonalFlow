// SPDX-License-Identifier: EUPL-1.2
/**
 * User IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { UserHandlerServices } from './user-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerUserHandlers(
  factory: IPCHandlerFactory,
  services: UserHandlerServices
): void {
  // ===== GET CURRENT USER =====
  factory.register({
    channel: 'kg:user:getCurrent',
    schema: schemas.user.getCurrent,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      logger.debug('User: Getting current user');

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgUserService.getCurrentUser();
    },
  });

  // ===== UPDATE USER =====
  factory.register({
    channel: 'kg:user:update',
    schema: schemas.user.update,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('User: Updating user', { hasData: !!params.data });

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const currentUser = await services.kgUserService.getCurrentUser();
      if (!currentUser.success || !currentUser.data) {
        return {
          success: false,
          error: 'No current user found',
          code: 'NOT_FOUND' as const,
        };
      }

      return await services.kgUserService.updateUser(
        currentUser.data.id,
        params.data
      );
    },
  });

  // ===== GET USER PREFERENCES =====
  factory.register({
    channel: 'kg:user:getPreferences',
    schema: schemas.user.getPreferences,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      logger.debug('User: Getting preferences');

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgUserService.getUserPreferences();
    },
  });

  // ===== SET USER PREFERENCE =====
  factory.register({
    channel: 'kg:user:setPreference',
    schema: schemas.user.setPreference,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('User: Setting preference', {
        key: params.key,
      });

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgUserService.setUserPreference(
        params.key,
        params.value
      );
    },
  });

  // ===== GET ONBOARDING STATUS =====
  factory.register({
    channel: 'kg:user:getOnboarding',
    schema: schemas.user.getOnboarding,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      logger.debug('User: Getting onboarding status');

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgUserService.getOnboardingStatus();
    },
  });

  // ===== UPDATE ONBOARDING STATUS =====
  factory.register({
    channel: 'kg:user:updateOnboarding',
    schema: schemas.user.updateOnboarding,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('User: Updating onboarding status', {
        step: params.step,
        completed: params.completed,
      });

      if (!services.kgUserService) {
        return {
          success: false,
          error: 'User service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgUserService.updateOnboardingStatus(
        params.step,
        params.completed
      );
    },
  });

  // ===== LIST USER EMAILS =====
  factory.register({
    channel: 'kg:user:getEmails',
    schema: schemas.user.getEmails,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      if (!services.kgUserEmailService) {
        return {
          success: false,
          error: 'User email service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await services.kgUserEmailService.list();
    },
  });

  // ===== ADD USER EMAIL =====
  factory.register({
    channel: 'kg:user:addEmail',
    schema: schemas.user.addEmail,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgUserEmailService) {
        return {
          success: false,
          error: 'User email service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await services.kgUserEmailService.add({
        address: params.address,
        type: params.type,
        is_primary: params.is_primary,
      });
    },
  });

  // ===== UPDATE USER EMAIL =====
  factory.register({
    channel: 'kg:user:updateEmail',
    schema: schemas.user.updateEmail,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgUserEmailService) {
        return {
          success: false,
          error: 'User email service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await services.kgUserEmailService.update({
        email_id: params.email_id,
        address: params.address,
        type: params.type,
        is_primary: params.is_primary,
      });
    },
  });

  // ===== REMOVE USER EMAIL =====
  factory.register({
    channel: 'kg:user:removeEmail',
    schema: schemas.user.removeEmail,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgUserEmailService) {
        return {
          success: false,
          error: 'User email service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await services.kgUserEmailService.remove(params.email_id);
    },
  });

  logger.info('✅ User handlers registered with factory pattern');
}

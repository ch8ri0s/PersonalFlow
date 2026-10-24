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
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (_params, _event, _context, kgUserService) => {
      logger.debug('User: Getting current user');

      return await kgUserService.getCurrentUser();
    },
  });

  // ===== UPDATE USER =====
  factory.register({
    channel: 'kg:user:update',
    schema: schemas.user.update,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (params, _event, _context, kgUserService) => {
      logger.debug('User: Updating user', { hasData: !!params.data });

      const currentUser = await kgUserService.getCurrentUser();
      if (!currentUser.success || !currentUser.data) {
        return {
          success: false,
          error: 'No current user found',
          code: 'NOT_FOUND' as const,
        };
      }

      return await kgUserService.updateUser(currentUser.data.id, params.data);
    },
  });

  // ===== GET USER PREFERENCES =====
  factory.register({
    channel: 'kg:user:getPreferences',
    schema: schemas.user.getPreferences,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (_params, _event, _context, kgUserService) => {
      logger.debug('User: Getting preferences');

      return await kgUserService.getUserPreferences();
    },
  });

  // ===== SET USER PREFERENCE =====
  factory.register({
    channel: 'kg:user:setPreference',
    schema: schemas.user.setPreference,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (params, _event, _context, kgUserService) => {
      logger.debug('User: Setting preference', {
        key: params.key,
      });

      return await kgUserService.setUserPreference(params.key, params.value);
    },
  });

  // ===== GET ONBOARDING STATUS =====
  factory.register({
    channel: 'kg:user:getOnboarding',
    schema: schemas.user.getOnboarding,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (_params, _event, _context, kgUserService) => {
      logger.debug('User: Getting onboarding status');

      return await kgUserService.getOnboardingStatus();
    },
  });

  // ===== UPDATE ONBOARDING STATUS =====
  factory.register({
    channel: 'kg:user:updateOnboarding',
    schema: schemas.user.updateOnboarding,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    requires: {
      service: () => services.kgUserService,
      error: 'User service not available',
    },
    handler: async (params, _event, _context, kgUserService) => {
      logger.debug('User: Updating onboarding status', {
        step: params.step,
        completed: params.completed,
      });

      return await kgUserService.updateOnboardingStatus(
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
    requires: {
      service: () => services.kgUserEmailService,
      error: 'User email service not available',
    },
    handler: async (_params, _event, _context, kgUserEmailService) => {
      return await kgUserEmailService.list();
    },
  });

  // ===== ADD USER EMAIL =====
  factory.register({
    channel: 'kg:user:addEmail',
    schema: schemas.user.addEmail,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    requires: {
      service: () => services.kgUserEmailService,
      error: 'User email service not available',
    },
    handler: async (params, _event, _context, kgUserEmailService) => {
      return await kgUserEmailService.add({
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
    requires: {
      service: () => services.kgUserEmailService,
      error: 'User email service not available',
    },
    handler: async (params, _event, _context, kgUserEmailService) => {
      return await kgUserEmailService.update({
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
    requires: {
      service: () => services.kgUserEmailService,
      error: 'User email service not available',
    },
    handler: async (params, _event, _context, kgUserEmailService) => {
      return await kgUserEmailService.remove(params.email_id);
    },
  });

  logger.info('✅ User handlers registered with factory pattern');
}

/**
 * Settings IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { shell } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { paths } from '../../appSetup';

export function registerSettingsHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Get Setting
  factory.register({
    channel: 'kg:settings:get',
    schema: schemas.settings.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting setting', params);
      const result = await services.kgSettingsService?.getSetting(
        params.key,
        params.user_id
      );
      if (!result) {
        throw new Error('Settings service not available');
      }
      return result;
    },
  });

  // Update Setting (supports both single key-value and bulk updates)
  factory.register({
    channel: 'kg:settings:update',
    schema: schemas.settings.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.info('[SETTINGS-UPDATE-HANDLER] Received params:', {
        params: JSON.stringify(params, null, 2),
      });

      // Check if it's a single key-value update or bulk update
      if ('key' in params && 'value' in params) {
        // Single key-value update
        logger.info(
          '[SETTINGS-UPDATE-HANDLER] Single key-value update detected'
        );
        const result = await services.kgSettingsService?.setSetting({
          key: params.key,
          value: params.value,
          userId: params.user_id,
        });
        if (!result) {
          throw new Error('Settings service not available');
        }
        logger.info('[SETTINGS-UPDATE-HANDLER] Single update result:', {
          result: JSON.stringify(result, null, 2),
        });
        return result;
      } else {
        // Bulk update - params is an object with multiple settings
        logger.info(
          '[SETTINGS-UPDATE-HANDLER] Bulk update detected with keys:',
          Object.keys(params)
        );
        const result = await services.kgSettingsService?.updateSettings(params);
        if (!result) {
          throw new Error('Settings service not available');
        }
        logger.info('[SETTINGS-UPDATE-HANDLER] Bulk update result:', {
          result: JSON.stringify(result, null, 2),
        });
        return result;
      }
    },
  });

  // Batch Update Settings
  factory.register({
    channel: 'kg:settings:batch-update',
    schema: schemas.settings.batchUpdate,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Batch updating settings', {
        count: params.settings.length,
      });
      const results = await Promise.all(
        params.settings.map((setting) =>
          services.kgSettingsService?.setSetting({
            key: setting.key,
            value: setting.value,
            userId: params.user_id,
          })
        )
      );
      return {
        success: results.every((r) => r?.success),
        data: results,
      };
    },
  });

  // Delete Setting
  factory.register({
    channel: 'kg:settings:delete',
    schema: schemas.settings.get, // Reuse get schema (key + user_id)
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Deleting setting', params);
      const result = await services.kgSettingsService?.deleteSetting(
        params.key,
        params.user_id
      );
      if (!result) {
        throw new Error('Settings service not available');
      }
      return result;
    },
  });

  // Get All Settings
  factory.register({
    channel: 'kg:settings:get-all',
    schema: schemas.settings.getAll,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting all settings', params);
      const result = await services.kgSettingsService?.getAllSettings(
        params?.user_id
      );
      if (!result) {
        throw new Error('Settings service not available');
      }
      return result;
    },
  });

  // Get Database Info (path, size, last modified)
  factory.register({
    channel: 'kg:settings:get-database-info',
    schema: schemas.settings.getAll, // No params needed, reuse empty-ish schema
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const result = await services.kgSettingsService?.getDatabaseInfo(
        paths.dbPath
      );
      if (!result) {
        throw new Error('Settings service not available');
      }
      return result;
    },
  });

  // Show Database Folder in System File Manager
  factory.register({
    channel: 'kg:settings:show-database-folder',
    schema: schemas.settings.getAll,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const dbPath = paths.dbPath;
      logger.info('Opening database folder', { dbPath });
      shell.showItemInFolder(dbPath);
      return { success: true, data: true };
    },
  });

  // Get Encryption Status
  // Note: Returns raw snake_case from service. Transformation to camelCase
  // happens in useEncryption hook (frontend) per PersonalFlow pattern:
  // - Simple data: transform in hook for flexibility
  // - Complex nested data: transform in handler for consistency
  // See: DataStoragePanel (handler transform) vs EncryptionStatusPanel (hook transform)
  factory.register({
    channel: 'kg:settings:get-encryption-status',
    schema: schemas.settings.getAll, // No params needed
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const result = await services.kgSettingsService?.getEncryptionStatus();
      if (!result) {
        throw new Error('Settings service not available');
      }
      return result;
    },
  });

  logger.info('Settings handlers registered with factory');
}

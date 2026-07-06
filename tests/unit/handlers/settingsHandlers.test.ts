/**
 * Settings IPC Handlers Unit Tests
 * Tests for settings IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Settings IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgSettingsService: {
        getSetting: vi.fn(),
        setSetting: vi.fn(),
        updateSettings: vi.fn(),
        deleteSetting: vi.fn(),
        getAllSettings: vi.fn(),
      },
    } as any;

    // Register handlers
    registerSettingsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 13 settings handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(13);
    });

    it('should register kg:settings:get handler', () => {
      expect(registeredHandlers.has('kg:settings:get')).toBe(true);
      const handler = registeredHandlers.get('kg:settings:get');
      expect(handler.rateLimit).toEqual({
        maxRequests: 500,
        windowMs: 60000,
      });
    });

    it('should register kg:settings:update handler', () => {
      expect(registeredHandlers.has('kg:settings:update')).toBe(true);
      const handler = registeredHandlers.get('kg:settings:update');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register kg:settings:batchUpdate handler', () => {
      expect(registeredHandlers.has('kg:settings:batchUpdate')).toBe(true);
      const handler = registeredHandlers.get('kg:settings:batchUpdate');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register kg:settings:delete handler', () => {
      expect(registeredHandlers.has('kg:settings:delete')).toBe(true);
      const handler = registeredHandlers.get('kg:settings:delete');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register kg:settings:getAll handler', () => {
      expect(registeredHandlers.has('kg:settings:getAll')).toBe(true);
      const handler = registeredHandlers.get('kg:settings:getAll');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });
  });

  describe('kg:settings:get Handler', () => {
    it('should get setting by key', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'theme',
          value: 'dark',
          user_id: 'user-123',
        },
      };

      mockServices.kgSettingsService!.getSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:get');
      const result = await handler.handler({
        key: 'theme',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.getSetting).toHaveBeenCalledWith(
        'theme',
        'user-123'
      );
    });

    it('should get setting without user_id', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'app_version',
          value: '1.0.0',
        },
      };

      mockServices.kgSettingsService!.getSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:get');
      const result = await handler.handler({
        key: 'app_version',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.getSetting).toHaveBeenCalledWith(
        'app_version',
        undefined
      );
    });

    it('should handle non-existent setting', async () => {
      const mockResult = {
        success: false,
        error: 'Setting not found',
      };

      mockServices.kgSettingsService!.getSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:get');
      const result = await handler.handler({
        key: 'non_existent',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      const servicesWithoutSettings = {} as Services;
      registerSettingsHandlers(factory, servicesWithoutSettings);

      const handler = registeredHandlers.get('kg:settings:get');

      const result = await handler.handler({ key: 'theme' });
      expect(result).toMatchObject({
        success: false,
        error: 'Settings service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:settings:update Handler', () => {
    it('should update single setting', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'theme',
          value: 'light',
          user_id: 'user-123',
        },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'theme',
        value: 'light',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'theme',
        value: 'light',
        user_id: 'user-123',
      });
    });

    it('should update setting without user_id', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'language',
          value: 'en',
        },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'language',
        value: 'en',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'language',
        value: 'en',
        user_id: undefined,
      });
    });

    it('should handle bulk settings update', async () => {
      const mockResult = {
        success: true,
        data: {
          theme: 'dark',
          language: 'en',
          notifications: true,
        },
      };

      mockServices.kgSettingsService!.updateSettings = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        theme: 'dark',
        language: 'en',
        notifications: true,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSettingsService!.updateSettings
      ).toHaveBeenCalledWith({
        theme: 'dark',
        language: 'en',
        notifications: true,
      });
    });

    it('should update setting with complex value', async () => {
      const complexValue = {
        enabled: true,
        frequency: 'daily',
        channels: ['email', 'push'],
      };

      const mockResult = {
        success: true,
        data: {
          key: 'notification_preferences',
          value: complexValue,
        },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'notification_preferences',
        value: complexValue,
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'notification_preferences',
        value: complexValue,
        user_id: undefined,
      });
    });

    it('should propagate user_id to setSetting for a user-scoped update (SettingOptions contract)', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'app.theme',
          value: 'dark',
          user_id: 'user-456',
        },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'app.theme',
        value: 'dark',
        user_id: 'user-456',
      });

      expect(result).toEqual(mockResult);
      // SettingOptions (src/services/kg/settings/appSettings/AppSettingsService.types.ts)
      // declares `user_id`, not `userId` — a per-user setting silently became
      // global when the handler sent the wrong field name.
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'app.theme',
        value: 'dark',
        user_id: 'user-456',
      });
      expect(
        mockServices.kgSettingsService!.setSetting
      ).not.toHaveBeenCalledWith(
        expect.objectContaining({ userId: expect.anything() })
      );
    });
  });

  describe('kg:settings:batchUpdate Handler', () => {
    it('should batch update multiple settings', async () => {
      const mockResults = [
        { success: true, data: { key: 'theme', value: 'dark' } },
        { success: true, data: { key: 'language', value: 'en' } },
        { success: true, data: { key: 'notifications', value: true } },
      ];

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValueOnce(mockResults[0])
        .mockResolvedValueOnce(mockResults[1])
        .mockResolvedValueOnce(mockResults[2]);

      const handler = registeredHandlers.get('kg:settings:batchUpdate');
      const result = await handler.handler({
        user_id: 'user-123',
        settings: [
          { key: 'theme', value: 'dark' },
          { key: 'language', value: 'en' },
          { key: 'notifications', value: true },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockResults);
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledTimes(
        3
      );
      // user_id (SettingOptions field) must propagate to every setSetting
      // call, not `userId` (which the service would silently ignore).
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenNthCalledWith(
        1,
        { key: 'theme', value: 'dark', user_id: 'user-123' }
      );
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenNthCalledWith(
        3,
        { key: 'notifications', value: true, user_id: 'user-123' }
      );
    });

    it('should handle partial batch update failure', async () => {
      const mockResults = [
        { success: true, data: { key: 'theme', value: 'dark' } },
        { success: false, error: 'Invalid value' },
        { success: true, data: { key: 'notifications', value: true } },
      ];

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValueOnce(mockResults[0])
        .mockResolvedValueOnce(mockResults[1])
        .mockResolvedValueOnce(mockResults[2]);

      const handler = registeredHandlers.get('kg:settings:batchUpdate');
      const result = await handler.handler({
        user_id: 'user-123',
        settings: [
          { key: 'theme', value: 'dark' },
          { key: 'language', value: 'invalid' },
          { key: 'notifications', value: true },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.data).toEqual(mockResults);
    });

    it('should handle empty settings array', async () => {
      const handler = registeredHandlers.get('kg:settings:batchUpdate');
      const result = await handler.handler({
        user_id: 'user-123',
        settings: [],
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockServices.kgSettingsService!.setSetting).not.toHaveBeenCalled();
    });
  });

  describe('kg:settings:set Handler', () => {
    it('should set a setting via a single SettingOptions object (not positional args)', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'app.theme',
          value: 'dark',
          user_id: 'user-123',
        },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:set');
      const result = await handler.handler({
        key: 'app.theme',
        value: 'dark',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
      // setSetting(options: SettingOptions) takes ONE options object.
      // Calling it as setSetting(key, value, user_id) would destructure
      // `{key, value}` from a string, leaving `key: undefined`.
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'app.theme',
        value: 'dark',
        user_id: 'user-123',
      });
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledTimes(
        1
      );
    });

    it('should set a setting without user_id', async () => {
      const mockResult = {
        success: true,
        data: { key: 'app.language', value: 'en' },
      };

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:set');
      const result = await handler.handler({
        key: 'app.language',
        value: 'en',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'app.language',
        value: 'en',
        user_id: undefined,
      });
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      const servicesWithoutSettings = {} as Services;
      registerSettingsHandlers(factory, servicesWithoutSettings);

      const handler = registeredHandlers.get('kg:settings:set');

      const result = await handler.handler({ key: 'app.theme', value: 'dark' });
      expect(result).toMatchObject({
        success: false,
        error: 'Settings service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:settings:delete Handler', () => {
    it('should delete setting by key', async () => {
      const mockResult = {
        success: true,
        data: true,
      };

      mockServices.kgSettingsService!.deleteSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:delete');
      const result = await handler.handler({
        key: 'old_setting',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSettingsService!.deleteSetting
      ).toHaveBeenCalledWith('old_setting', 'user-123');
    });

    it('should handle deletion of non-existent setting', async () => {
      const mockResult = {
        success: false,
        error: 'Setting not found',
      };

      mockServices.kgSettingsService!.deleteSetting = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:delete');
      const result = await handler.handler({
        key: 'non_existent',
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('kg:settings:getAll Handler', () => {
    it('should get all settings for user', async () => {
      const mockResult = {
        success: true,
        data: {
          theme: 'dark',
          language: 'en',
          notifications: true,
          sidebar_collapsed: false,
        },
      };

      mockServices.kgSettingsService!.getAllSettings = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:getAll');
      const result = await handler.handler({
        user_id: 'user-123',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSettingsService!.getAllSettings
      ).toHaveBeenCalledWith('user-123');
    });

    it('should get all global settings', async () => {
      const mockResult = {
        success: true,
        data: {
          app_version: '1.0.0',
          api_endpoint: 'https://api.example.com',
        },
      };

      mockServices.kgSettingsService!.getAllSettings = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:getAll');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgSettingsService!.getAllSettings
      ).toHaveBeenCalledWith(undefined);
    });

    it('should handle empty settings', async () => {
      const mockResult = {
        success: true,
        data: {},
      };

      mockServices.kgSettingsService!.getAllSettings = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:settings:getAll');
      const result = await handler.handler({
        user_id: 'new-user',
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in get setting', async () => {
      mockServices.kgSettingsService!.getSetting = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('kg:settings:get');

      await expect(
        handler.handler({ key: 'theme', user_id: 'user-123' })
      ).rejects.toThrow('Database error');
    });

    it('should handle service errors in update setting', async () => {
      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockRejectedValue(new Error('Update failed'));

      const handler = registeredHandlers.get('kg:settings:update');

      await expect(
        handler.handler({ key: 'theme', value: 'dark', user_id: 'user-123' })
      ).rejects.toThrow('Update failed');
    });

    it('should handle service errors in batch update', async () => {
      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockRejectedValue(new Error('Batch update failed'));

      const handler = registeredHandlers.get('kg:settings:batchUpdate');

      await expect(
        handler.handler({
          user_id: 'user-123',
          settings: [{ key: 'theme', value: 'dark' }],
        })
      ).rejects.toThrow('Batch update failed');
    });

    it('should handle service errors in delete setting', async () => {
      mockServices.kgSettingsService!.deleteSetting = vi
        .fn()
        .mockRejectedValue(new Error('Delete failed'));

      const handler = registeredHandlers.get('kg:settings:delete');

      await expect(
        handler.handler({ key: 'theme', user_id: 'user-123' })
      ).rejects.toThrow('Delete failed');
    });

    it('should handle service errors in get all settings', async () => {
      mockServices.kgSettingsService!.getAllSettings = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handler = registeredHandlers.get('kg:settings:getAll');

      await expect(handler.handler({ user_id: 'user-123' })).rejects.toThrow(
        'Query failed'
      );
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have higher rate limits for read operations', () => {
      const getHandler = registeredHandlers.get('kg:settings:get');
      expect(getHandler.rateLimit.maxRequests).toBe(500);

      const getAllHandler = registeredHandlers.get('kg:settings:getAll');
      expect(getAllHandler.rateLimit.maxRequests).toBe(100);
    });

    it('should have moderate rate limits for single updates', () => {
      const updateHandler = registeredHandlers.get('kg:settings:update');
      expect(updateHandler.rateLimit.maxRequests).toBe(100);
    });

    it('should have lower rate limits for batch operations', () => {
      const batchHandler = registeredHandlers.get('kg:settings:batchUpdate');
      const deleteHandler = registeredHandlers.get('kg:settings:delete');

      expect(batchHandler.rateLimit.maxRequests).toBe(50);
      expect(deleteHandler.rateLimit.maxRequests).toBe(50);
    });
  });
});

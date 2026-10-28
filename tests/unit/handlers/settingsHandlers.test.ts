/**
 * Settings IPC Handlers Unit Tests
 * Tests for settings IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const mockLogEvent = vi.fn();
const mockNotifyMcpEnabledChanged = vi.fn();

// Story 70.1 — writing mcp_enabled binds/unbinds the agent ledger.
vi.mock('../../../src/electron/main/agentLedger', () => ({
  notifyMcpEnabledChanged: () => mockNotifyMcpEnabledChanged(),
}));

vi.mock('../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedAuditLogService: () => () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
  }),
}));

describe('Settings IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());
    mockLogEvent.mockReset();
    mockNotifyMcpEnabledChanged.mockReset();
    mockNotifyMcpEnabledChanged.mockResolvedValue({ state: 'listening' });
    mockLogEvent.mockResolvedValue({
      success: true,
      data: { id: 'audit-mcp-1' },
    });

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
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:settings:get',
        'kg:settings:update',
        'kg:settings:batchUpdate',
        'kg:settings:delete',
        'kg:settings:getAll',
        'kg:settings:getDatabaseInfo',
        'kg:settings:showDatabaseFolder',
        'kg:settings:getEncryptionStatus',
        'kg:settings:exportDatabase',
        'kg:settings:getNotesPath',
        'kg:settings:changeNotesPath',
        'kg:settings:showNotesFolder',
        'kg:settings:set',
      ]);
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

    it('returns setting + audit_entry_id for mcp_enabled (Story 69.9)', async () => {
      mockServices.kgSettingsService!.setSetting = vi.fn().mockResolvedValue({
        success: true,
        data: { key: 'mcp_enabled', value: true },
      });

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'mcp_enabled',
        value: true,
      });

      expect(result).toEqual({
        success: true,
        data: {
          setting: { key: 'mcp_enabled', value: true },
          audit_entry_id: 'audit-mcp-1',
        },
      });
      expect(mockLogEvent).toHaveBeenCalledWith(
        'consent_change',
        expect.stringContaining('mcp_enabled'),
        expect.objectContaining({ integration: 'mcp' })
      );
    });

    it('returns audit_entry_id null when audit write fails (Story 69.9)', async () => {
      mockServices.kgSettingsService!.setSetting = vi.fn().mockResolvedValue({
        success: true,
        data: { key: 'mcp_enabled', value: false },
      });
      mockLogEvent.mockRejectedValue(new Error('audit unavailable'));

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        key: 'mcp_enabled',
        value: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        setting: { key: 'mcp_enabled', value: false },
        audit_entry_id: null,
      });
    });

    it('audits mcp_* keys on bulk update (Story 69.9)', async () => {
      mockServices.kgSettingsService!.updateSettings = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { mcp_enabled: true, theme: 'dark' },
        });

      const handler = registeredHandlers.get('kg:settings:update');
      const result = await handler.handler({
        mcp_enabled: true,
        theme: 'dark',
      });

      expect(result.success).toBe(true);
      expect(result.data.audit_entry_ids).toEqual({
        mcp_enabled: 'audit-mcp-1',
      });
      expect(mockLogEvent).toHaveBeenCalledTimes(1);
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    });

    it('binds or unbinds the agent ledger when mcp_enabled is written (Story 70.1)', async () => {
      mockServices.kgSettingsService!.setSetting = vi.fn().mockResolvedValue({
        success: true,
        data: { key: 'mcp_enabled', value: true },
      });

      const handler = registeredHandlers.get('kg:settings:update');
      await handler.handler({ key: 'mcp_enabled', value: true });

      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    });

    it('leaves the agent ledger alone for other mcp_* keys and failed writes (Story 70.1)', async () => {
      const handler = registeredHandlers.get('kg:settings:update');
      mockServices.kgSettingsService!.setSetting = vi.fn().mockResolvedValue({
        success: true,
        data: { key: 'mcp_allow_read', value: false },
      });
      await handler.handler({ key: 'mcp_allow_read', value: false });

      mockServices.kgSettingsService!.setSetting = vi.fn().mockResolvedValue({
        success: false,
        error: 'locked',
      });
      await handler.handler({ key: 'mcp_enabled', value: true });

      mockServices.kgSettingsService!.updateSettings = vi
        .fn()
        .mockResolvedValue({ success: true, data: { mcp_allow_write: true } });
      await handler.handler({ mcp_allow_write: true });

      expect(mockNotifyMcpEnabledChanged).not.toHaveBeenCalled();
    });
  });

  describe('agent ledger toggle on every mcp_enabled write path (Story 70.1)', () => {
    it('kg:settings:update bulk with mcp_enabled', async () => {
      mockServices.kgSettingsService!.updateSettings = vi
        .fn()
        .mockResolvedValue({ success: true, data: { mcp_enabled: false } });
      await registeredHandlers
        .get('kg:settings:update')
        .handler({ mcp_enabled: false, theme: 'dark' });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    });

    it('kg:settings:set', async () => {
      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: {} });
      await registeredHandlers
        .get('kg:settings:set')
        .handler({ key: 'mcp_enabled', value: true });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);

      await registeredHandlers
        .get('kg:settings:set')
        .handler({ key: 'theme', value: 'dark' });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    });

    it('kg:settings:batchUpdate, only for a successful mcp_enabled write', async () => {
      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: {} })
        .mockResolvedValueOnce({ success: true, data: {} });
      await registeredHandlers.get('kg:settings:batchUpdate').handler({
        settings: [
          { key: 'theme', value: 'dark' },
          { key: 'mcp_enabled', value: true },
        ],
      });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);

      mockServices.kgSettingsService!.setSetting = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'locked' });
      await registeredHandlers.get('kg:settings:batchUpdate').handler({
        settings: [{ key: 'mcp_enabled', value: true }],
      });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    });

    it('kg:settings:delete', async () => {
      mockServices.kgSettingsService!.deleteSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: true });
      await registeredHandlers
        .get('kg:settings:delete')
        .handler({ key: 'mcp_enabled' });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);

      mockServices.kgSettingsService!.deleteSetting = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'missing' });
      await registeredHandlers
        .get('kg:settings:delete')
        .handler({ key: 'mcp_enabled' });
      expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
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
      expect(
        mockServices.kgSettingsService!.setSetting
      ).toHaveBeenNthCalledWith(1, {
        key: 'theme',
        value: 'dark',
        user_id: 'user-123',
      });
      expect(
        mockServices.kgSettingsService!.setSetting
      ).toHaveBeenNthCalledWith(3, {
        key: 'notifications',
        value: true,
        user_id: 'user-123',
      });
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
});

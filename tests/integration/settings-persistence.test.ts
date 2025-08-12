import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { registerSystemHandlers } from '../../src/electron/handlers/systemHandlers';
import { Services } from '../../src/types/serviceManager';
import SettingsService from '../../src/services/SettingsService';
import { DatabaseService } from '../../src/services/DatabaseService';
import { logger } from '../../src/utils/logger';

// Mock logger
jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
  logError: jest.fn(),
}));

describe('Settings Persistence Integration Tests', () => {
  let ipcMain: IpcMain;
  let services: Services;
  let settingsService: SettingsService;
  let handlers: Map<string, Function>;

  beforeEach(() => {
    // Create mock IPC main
    handlers = new Map();
    ipcMain = {
      handle: jest.fn((channel: string, handler: Function) => {
        handlers.set(channel, handler);
      }),
      removeHandler: jest.fn(),
    } as any;

    // Create real settings service with mock database
    const mockDb = {
      isConnected: jest.fn().mockReturnValue(true),
      dbRun: jest.fn().mockResolvedValue(undefined),
      dbAll: jest.fn().mockResolvedValue([]),
      dbGet: jest.fn().mockResolvedValue(null),
      encrypt: jest.fn((value: string) => `encrypted_${value}`),
      decrypt: jest.fn((value: string) => value.replace('encrypted_', '')),
      resetDatabase: jest.fn().mockResolvedValue(true),
    } as any;

    settingsService = new SettingsService(mockDb);

    // Mock services
    services = {
      db: mockDb,
      settingsService,
    } as any;

    // Register handlers
    registerSystemHandlers(ipcMain, services);
  });

  describe('Settings Update Handler', () => {
    it('should save analytics settings through IPC handler', async () => {
      const handler = handlers.get('settings:update');
      expect(handler).toBeDefined();

      const event = {} as IpcMainInvokeEvent;
      const settingsData = {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
        },
        theme: 'dark',
        language: 'fr',
      };

      const result = await handler!(event, settingsData);

      expect(result.success).toBe(true);
      expect(settingsService.settings).toMatchObject(settingsData);
    });

    it('should validate settings schema before saving', async () => {
      const handler = handlers.get('settings:update');
      expect(handler).toBeDefined();

      const event = {} as IpcMainInvokeEvent;
      const invalidSettings = {
        analyticsSettings: {
          enabled: 'not-a-boolean', // Invalid type
          shareErrorData: true,
          shareUsageData: false,
        },
      };

      const result = await handler!(event, invalidSettings);

      expect(result.success).toBe(false);
      expect(result.error).toContain('required parameters');
    });

    it('should reject unknown fields with strict schema', async () => {
      const handler = handlers.get('settings:update');
      expect(handler).toBeDefined();

      const event = {} as IpcMainInvokeEvent;
      const settingsWithUnknownField = {
        theme: 'dark',
        unknownField: 'should-be-rejected',
      };

      const result = await handler!(event, settingsWithUnknownField);

      expect(result.success).toBe(false);
      expect(result.error).toContain('required parameters');
    });

    it('should handle partial analytics settings updates', async () => {
      const handler = handlers.get('settings:update');
      expect(handler).toBeDefined();

      // Set initial analytics settings
      await settingsService.saveSettings({
        analyticsSettings: {
          enabled: false,
          shareErrorData: false,
          shareUsageData: false,
        },
      });

      const event = {} as IpcMainInvokeEvent;
      const partialUpdate = {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
        },
      };

      const result = await handler!(event, partialUpdate);

      expect(result.success).toBe(true);

      const settings = await settingsService.getAll();
      expect(settings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
      });
    });
  });

  describe('Settings Get Handler', () => {
    it('should retrieve all settings through IPC handler', async () => {
      const handler = handlers.get('settings:get');
      expect(handler).toBeDefined();

      // Set some settings first
      await settingsService.saveSettings({
        theme: 'dark',
        language: 'fr',
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });

      const event = {} as IpcMainInvokeEvent;
      const result = await handler!(event);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        theme: 'dark',
        language: 'fr',
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });
    });

    it('should return default settings when none are saved', async () => {
      const handler = handlers.get('settings:get');
      expect(handler).toBeDefined();

      const event = {} as IpcMainInvokeEvent;
      const result = await handler!(event);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        language: 'en',
        theme: 'system',
        analyticsSettings: {
          enabled: false,
          shareErrorData: false,
          shareUsageData: false,
        },
      });
    });
  });

  describe('Analytics Settings Persistence', () => {
    it('should persist analytics consent correctly', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');

      // Save analytics consent
      const event = {} as IpcMainInvokeEvent;
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
        },
      });

      // Retrieve and verify
      const result = await getHandler!(event);

      expect(result.success).toBe(true);
      // Analytics settings contain only user preferences
      expect(result.data.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
      });
    });

    it('should sync debugTraces with analytics settings', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');

      // Enable debugTraces
      const event = {} as IpcMainInvokeEvent;
      await updateHandler!(event, {
        debugTraces: true,
      });

      // Verify analytics settings are updated
      const result = await getHandler!(event);

      expect(result.success).toBe(true);
      expect(result.data.analyticsSettings).toMatchObject({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });

    it('should handle analytics settings independently of debugTraces', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');

      // Set analytics settings without debugTraces
      const event = {} as IpcMainInvokeEvent;
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });

      // Verify analytics settings work independently
      const result = await getHandler!(event);

      expect(result.success).toBe(true);
      expect(result.data.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: false,
        shareUsageData: true,
      });
    });
  });

  describe('Settings Schema Validation', () => {
    it('should validate analyticsSettings object structure', async () => {
      const handler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      const validAnalyticsSettings = {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
          posthogApiKey: 'optional-key',
          posthogHost: 'https://app.posthog.com',
        },
      };

      const result = await handler!(event, validAnalyticsSettings);
      expect(result.success).toBe(true);
    });

    it('should accept analytics settings without optional fields', async () => {
      const handler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      const minimalAnalyticsSettings = {
        analyticsSettings: {
          enabled: false,
          shareErrorData: false,
          shareUsageData: false,
        },
      };

      const result = await handler!(event, minimalAnalyticsSettings);
      expect(result.success).toBe(true);
    });

    it('should validate enum values correctly', async () => {
      const handler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Valid enum values
      const validSettings = {
        theme: 'dark',
        language: 'fr',
        aiModel: 'openai',
        contactsPerPage: 50,
      };

      const result = await handler!(event, validSettings);
      expect(result.success).toBe(true);

      // Invalid enum value
      const invalidSettings = {
        theme: 'invalid-theme',
      };

      const invalidResult = await handler!(event, invalidSettings);
      expect(invalidResult.success).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      const handler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Make database throw an error
      jest.spyOn(settingsService, 'saveSettings').mockResolvedValueOnce({
        success: false,
        error: 'Database connection lost',
      });

      const result = await handler!(event, { theme: 'dark' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection lost');
    });

    it('should handle service unavailability', async () => {
      // Create handlers without settings service
      const noServiceHandlers = new Map();
      const noServiceIpc = {
        handle: jest.fn((channel: string, handler: Function) => {
          noServiceHandlers.set(channel, handler);
        }),
      } as any;

      registerSystemHandlers(noServiceIpc, {} as Services);

      const handler = noServiceHandlers.get('settings:update');

      // Handler should not be registered without service
      expect(handler).toBeUndefined();
    });
  });

  describe('Settings Migration', () => {
    it('should not save legacy analyticsEnabled field', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Try to save with analyticsEnabled (should be rejected by schema)
      const settingsWithLegacy = {
        analyticsEnabled: true, // This field should not be in the schema
        theme: 'dark',
      };

      const result = await updateHandler!(event, settingsWithLegacy);

      // Should fail validation due to unknown field
      expect(result.success).toBe(false);
      expect(result.error).toContain('required parameters');
    });

    it('should handle settings without legacy fields', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Save modern settings structure
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      const result = await getHandler!(event);

      expect(result.success).toBe(true);
      // Verify no analyticsEnabled field exists
      expect(result.data).not.toHaveProperty('analyticsEnabled');
      expect(result.data.analyticsSettings.enabled).toBe(true);
    });
  });
});

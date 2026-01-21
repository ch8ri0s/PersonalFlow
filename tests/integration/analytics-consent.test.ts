import { vi, type MockedObject } from 'vitest';
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { registerSystemHandlers } from '../../src/electron/handlers/systemHandlers';
import { Services } from '../../src/types/serviceManager';
import SettingsService from '../../src/services/SettingsService';
import { PostHogAnalyticsService } from '../../src/services/PostHogAnalyticsService';
import { DatabaseService } from '../../src/services/DatabaseService';

// Mock logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('Analytics Consent Storage and Retrieval', () => {
  let ipcMain: IpcMain;
  let services: Services;
  let settingsService: SettingsService;
  let analyticsService: PostHogAnalyticsService;
  let mockDb: MockedObject<DatabaseService>;
  let handlers: Map<string, Function>;
  let storedSettings: Map<string, any>;

  beforeEach(() => {
    // Create a mock storage to simulate database
    storedSettings = new Map();

    // Create mock IPC main
    handlers = new Map();
    ipcMain = {
      handle: vi.fn((channel: string, handler: Function) => {
        handlers.set(channel, handler);
      }),
      removeHandler: vi.fn(),
    } as any;

    // Create mock database that simulates real persistence
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      dbRun: vi.fn().mockImplementation((query: string, params: any[]) => {
        if (query.includes('INSERT OR REPLACE')) {
          const [key, value, encrypted] = params;
          storedSettings.set(key, { value, encrypted });
        } else if (query.includes('DELETE FROM settings')) {
          const [key] = params;
          storedSettings.delete(key);
        }
        return Promise.resolve();
      }),
      dbAll: vi.fn().mockImplementation(() => {
        const results = Array.from(storedSettings.entries()).map(
          ([key, data]) => ({
            key,
            value: data.value,
            encrypted: data.encrypted || 0,
          })
        );
        return Promise.resolve(results);
      }),
      dbGet: vi.fn().mockImplementation((query: string, params: any[]) => {
        const [key] = params;
        const data = storedSettings.get(key);
        return Promise.resolve(data ? { key, ...data } : null);
      }),
      encrypt: vi.fn((value: string) => `encrypted_${value}`),
      decrypt: vi.fn((value: string) => value.replace('encrypted_', '')),
      resetDatabase: vi.fn().mockResolvedValue(true),
    } as any;

    // Create real services
    settingsService = new SettingsService(mockDb);
    analyticsService = new PostHogAnalyticsService(settingsService);

    // Mock services
    services = {
      db: mockDb,
      settingsService,
      analyticsService,
    } as any;

    // Register handlers
    registerSystemHandlers(ipcMain, services);
  });

  afterEach(() => {
    vi.clearAllMocks();
    storedSettings.clear();
  });

  describe('Analytics Consent Flow', () => {
    it('should store analytics consent when user enables it', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // User enables analytics
      const enableResult = await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      expect(enableResult.success).toBe(true);

      // Verify it's stored in the database
      expect(storedSettings.has('analyticsSettings')).toBe(true);
      const stored = storedSettings.get('analyticsSettings');
      const parsedSettings = JSON.parse(stored.value);
      expect(parsedSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });

      // Verify it can be retrieved
      const getResult = await getHandler!(event);
      expect(getResult.success).toBe(true);
      expect(getResult.data.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });

    it('should store analytics consent when user disables it', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // First enable
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      // Then disable
      const disableResult = await updateHandler!(event, {
        analyticsSettings: {
          enabled: false,
          shareErrorData: false,
          shareUsageData: false,
        },
      });

      expect(disableResult.success).toBe(true);

      // Verify it's updated in the database
      const stored = storedSettings.get('analyticsSettings');
      const parsedSettings = JSON.parse(stored.value);
      expect(parsedSettings.enabled).toBe(false);

      // Verify retrieval
      const getResult = await getHandler!(event);
      expect(getResult.data.analyticsSettings.enabled).toBe(false);
    });

    it('should persist analytics consent across sessions', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Save analytics consent
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });

      // Simulate new session by creating new service instances
      const newSettingsService = new SettingsService(mockDb);
      await newSettingsService.initialize();

      // Verify settings are loaded from database
      const settings = await newSettingsService.getAll();
      expect(settings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: false,
        shareUsageData: true,
      });
    });
  });

  describe('Granular Consent Options', () => {
    it('should store granular consent options independently', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Set different values for each consent option
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });

      const result = await getHandler!(event);
      expect(result.data.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: false,
        shareUsageData: true,
      });
    });

    it('should allow partial updates to consent options', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Set initial values
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      // Update only shareErrorData
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
        },
      });

      const result = await getHandler!(event);
      expect(result.data.analyticsSettings.shareErrorData).toBe(false);
      expect(result.data.analyticsSettings.shareUsageData).toBe(true);
    });
  });

  describe('Analytics Service Integration', () => {
    it('should reflect consent changes in analytics service', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Initialize analytics service
      await settingsService.initialize();

      // Enable analytics
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      // Check if analytics service recognizes the setting
      const isEnabled = await analyticsService.isFeatureEnabled();
      expect(isEnabled.success).toBe(true);
      expect(isEnabled.data).toBe(true);
    });

    it('should disable tracking when consent is revoked', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      await settingsService.initialize();

      // First enable
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      // Then disable
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: false,
          shareErrorData: false,
          shareUsageData: false,
        },
      });

      // Verify analytics is disabled
      const isEnabled = await analyticsService.isFeatureEnabled();
      expect(isEnabled.data).toBe(false);
    });
  });

  describe('Debug Traces Integration', () => {
    it('should sync debugTraces with analytics consent', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Enable debugTraces
      await updateHandler!(event, {
        debugTraces: true,
      });

      // Initialize settings service to trigger sync
      await settingsService.initialize();

      const result = await getHandler!(event);
      expect(result.data.analyticsSettings).toMatchObject({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });

    it('should allow analytics to be enabled independently of debugTraces', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Set analytics independently
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
        },
      });

      const result = await getHandler!(event);
      expect(result.data.debugTraces).toBe(false); // default value
      expect(result.data.analyticsSettings.enabled).toBe(true);
    });
  });

  describe('Data Privacy and Security', () => {
    it('should store only user preferences in analytics settings', async () => {
      const updateHandler = handlers.get('settings:update');
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Save only user preferences
      await updateHandler!(event, {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      // Verify analytics settings contain only user preferences
      const result = await getHandler!(event);
      expect(result.data.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });

    it('should encrypt sensitive analytics data if needed', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Save with sensitive data
      await updateHandler!(event, {
        gmailEmail: 'user@example.com',
      });

      // Verify it's encrypted in storage
      const stored = storedSettings.get('gmailEmail');
      expect(stored.value).toBe('encrypted_user@example.com');
      expect(stored.encrypted).toBe(1);
    });
  });

  describe('Default Values and Initialization', () => {
    it('should provide default analytics settings on first load', async () => {
      const getHandler = handlers.get('settings:get');
      const event = {} as IpcMainInvokeEvent;

      // Get settings without any prior saves
      const result = await getHandler!(event);

      expect(result.success).toBe(true);
      expect(result.data.analyticsSettings).toEqual({
        enabled: false,
        shareErrorData: false,
        shareUsageData: false,
        consentDate: null,
      });
    });

    it('should initialize analytics settings from debugTraces if not set', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Save only debugTraces without analytics settings
      await updateHandler!(event, {
        debugTraces: true,
      });

      // Create new service and initialize
      const newSettingsService = new SettingsService(mockDb);
      await newSettingsService.initialize();

      const settings = await newSettingsService.getAll();
      expect(settings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });
  });

  describe('Schema Validation', () => {
    it('should validate analytics settings structure', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Try to save invalid analytics settings
      const invalidSettings = {
        analyticsSettings: {
          enabled: 'yes', // Should be boolean
          shareErrorData: true,
          shareUsageData: false,
        },
      };

      const result = await updateHandler!(event, invalidSettings);
      expect(result.success).toBe(false);
      expect(result.error).toContain('required parameters');
    });

    it('should accept valid analytics settings with all fields', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      const validSettings = {
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
          posthogApiKey: 'phc_valid_key',
          posthogHost: 'https://custom.posthog.com',
        },
      };

      const result = await updateHandler!(event, validSettings);
      expect(result.success).toBe(true);
    });

    it('should reject legacy analyticsEnabled field', async () => {
      const updateHandler = handlers.get('settings:update');
      const event = {} as IpcMainInvokeEvent;

      // Try to use legacy field (should be rejected by strict schema)
      const legacySettings = {
        analyticsEnabled: true,
      };

      const result = await updateHandler!(event, legacySettings);
      expect(result.success).toBe(false);
    });
  });
});

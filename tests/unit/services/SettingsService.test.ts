import { vi, MockedObject } from 'vitest';
import SettingsService from '../../../src/services/SettingsService';
import { DatabaseService } from '../../../src/services/DatabaseService';
import { logger } from '../../../src/utils/logger';

// Mock logger to prevent actual logging during tests
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('SettingsService', () => {
  let settingsService: SettingsService;
  let mockDb: MockedObject<DatabaseService>;

  beforeEach(() => {
    // Create mock database
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      dbRun: vi.fn().mockResolvedValue(undefined),
      dbAll: vi.fn().mockResolvedValue([]),
      dbGet: vi.fn().mockResolvedValue(null),
      encrypt: vi.fn((value: string) => `encrypted_${value}`),
      decrypt: vi.fn((value: string) => value.replace('encrypted_', '')),
    } as any;

    settingsService = new SettingsService(mockDb);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with default settings', async () => {
      const result = await settingsService.initialize();
      expect(result).toBe(true);
      expect(settingsService.initialized).toBe(true);
    });

    it('should create settings table if it does not exist', async () => {
      await settingsService.initialize();
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS settings')
      );
    });

    it('should load settings from database if available', async () => {
      const mockSettings = [
        { key: 'theme', value: 'dark', encrypted: 0 },
        { key: 'language', value: 'fr', encrypted: 0 },
        { key: 'debugTraces', value: 'false', encrypted: 0 },
      ];

      // Mock storage.getAll to return the settings
      const mockGetAll = vi.fn().mockResolvedValue(mockSettings);
      (settingsService as any).storage = {
        initialize: vi.fn().mockResolvedValue(true),
        getAll: mockGetAll,
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
        isConnected: () => true,
      };

      await settingsService.initialize();
      const settings = await settingsService.getAll();

      expect(settings.theme).toBe('dark');
      expect(settings.language).toBe('fr');
    });

    it('should handle initialization errors gracefully', async () => {
      mockDb.dbRun.mockRejectedValueOnce(new Error('Database error'));

      const result = await settingsService.initialize();
      expect(result).toBe(true); // Should still return true with defaults
      expect(settingsService.settings).toBeDefined();
    });
  });

  describe('analyticsSettings management', () => {
    beforeEach(async () => {
      await settingsService.initialize();
    });

    it('should save analytics settings correctly', async () => {
      const analyticsSettings = {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
      };

      const result = await settingsService.saveSettings({
        analyticsSettings,
      });

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT OR REPLACE INTO settings'),
        ['analyticsSettings', JSON.stringify(analyticsSettings), 0]
      );
    });

    it('should retrieve analytics settings correctly', async () => {
      const analyticsSettings = {
        enabled: true,
        shareErrorData: false,
        shareUsageData: true,
      };

      mockDb.dbAll.mockResolvedValueOnce([
        {
          key: 'analyticsSettings',
          value: JSON.stringify(analyticsSettings),
          encrypted: 0,
        },
      ]);

      await settingsService.loadSettings();
      const settings = await settingsService.getAll();

      expect(settings.analyticsSettings).toEqual(analyticsSettings);
    });

    it('should initialize analyticsSettings from debugTraces if not set', async () => {
      // Test that debugTraces can be set and sync to analytics
      await settingsService.initialize();

      // Set debugTraces to true via saveSettings
      await settingsService.saveSettings({ debugTraces: true });

      const settings = await settingsService.getAll();

      // Analytics manager should sync debugTraces to analytics settings
      expect(settings.debugTraces).toBe(true);
      expect(settings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: true,
      });
    });

    it('should not include legacy analyticsEnabled in saved settings', async () => {
      await settingsService.saveSettings({
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      });

      const calls = mockDb.dbRun.mock.calls;
      const analyticsEnabledCall = calls.find(
        (call) => call[1] && call[1][0] === 'analyticsEnabled'
      );

      expect(analyticsEnabledCall).toBeUndefined();
    });
  });

  describe('settings persistence', () => {
    beforeEach(async () => {
      await settingsService.initialize();
    });

    it('should save all settings to database', async () => {
      const newSettings = {
        theme: 'dark',
        language: 'fr',
        contactsPerPage: 50,
        companiesPerPage: 20,
        aiModel: 'openai',
        debugTraces: true,
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: false,
        },
      };

      const result = await settingsService.saveSettings(newSettings);

      expect(result.success).toBe(true);
      // With decomposed modules, there are more calls due to validation and storage operations
      expect(mockDb.dbRun).toHaveBeenCalled();
    });

    it('should encrypt sensitive settings', async () => {
      const settings = {
        openaiApiKey: 'sk-test-key',
        gmailEmail: 'test@example.com',
      };

      await settingsService.saveSettings(settings);

      // Check that encrypted values were saved
      const dbRunCalls = mockDb.dbRun.mock.calls;
      const openaiCall = dbRunCalls.find(
        (call) =>
          call[1] &&
          call[1][0] === 'openaiApiKey' &&
          call[1][1] === 'encrypted_sk-test-key'
      );
      const gmailCall = dbRunCalls.find(
        (call) =>
          call[1] &&
          call[1][0] === 'gmailEmail' &&
          call[1][1] === 'encrypted_test@example.com'
      );

      expect(openaiCall).toBeDefined();
      expect(gmailCall).toBeDefined();
    });

    it('should decrypt sensitive settings when loading', async () => {
      mockDb.dbAll.mockResolvedValueOnce([
        { key: 'openaiApiKey', value: 'encrypted_sk-test-key', encrypted: 1 },
        {
          key: 'gmailEmail',
          value: 'encrypted_test@example.com',
          encrypted: 1,
        },
      ]);

      await settingsService.loadSettings();
      const settings = await settingsService.getAll();

      expect(settings.openaiApiKey).toBe('sk-test-key');
      expect(settings.gmailEmail).toBe('test@example.com');
    });
  });

  describe('settings validation', () => {
    beforeEach(async () => {
      await settingsService.initialize();
    });

    it('should sanitize settings before saving', async () => {
      const invalidSettings = {
        theme: 'dark',
        unknownKey: 'should be ignored',
        analyticsSettings: {
          enabled: true,
          shareErrorData: true,
          shareUsageData: true,
        },
      };

      await settingsService.saveSettings(invalidSettings as any);

      // Check that unknownKey was not saved
      const calls = mockDb.dbRun.mock.calls;
      const unknownKeyCall = calls.find(
        (call) => call[1] && call[1][0] === 'unknownKey'
      );

      expect(unknownKeyCall).toBeUndefined();
    });

    it('should validate settings using the validator module', async () => {
      await settingsService.initialize();

      // Try to save settings with invalid key
      const result = await settingsService.saveSettings({
        validKey: 'theme',
        invalidKey: 'should not be saved',
      } as any);

      // Should succeed but filter invalid keys
      expect(result.success).toBe(true);

      const settings = await settingsService.getAll();
      expect(settings.invalidKey).toBeUndefined();
    });
  });

  describe('individual setting operations', () => {
    beforeEach(async () => {
      await settingsService.initialize();
    });

    it('should get individual setting with default value', async () => {
      const value = await settingsService.get('nonExistent', 'default');
      expect(value).toBe('default');
    });

    it('should set individual setting', async () => {
      const result = await settingsService.set('theme', 'dark'); // Use valid key

      expect(result).toBe(true);
      // Check that the setting was saved through the storage module
      const dbRunCalls = mockDb.dbRun.mock.calls;
      const themeCall = dbRunCalls.find(
        (call) => call[1] && call[1][0] === 'theme' && call[1][1] === 'dark'
      );
      expect(themeCall).toBeDefined();
    });

    it('should delete individual setting', async () => {
      // Mock storage with delete method
      const mockStorage = {
        initialize: vi.fn().mockResolvedValue(true),
        getAll: vi.fn().mockResolvedValue([]),
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn().mockResolvedValue(true),
        isConnected: () => true,
      };

      (settingsService as any).storage = mockStorage;

      // First set a setting in memory
      (settingsService as any).settings = { theme: 'dark' };

      const result = await settingsService.delete('theme');

      expect(result).toBe(true);
      expect(mockStorage.delete).toHaveBeenCalledWith('theme');
    });
  });

  describe('default settings', () => {
    it('should provide correct default settings', () => {
      const defaults = settingsService.getDefaultSettings();

      expect(defaults.language).toBe('en');
      expect(defaults.theme).toBe('system');
      expect(defaults.contactsPerPage).toBe(20);
      expect(defaults.companiesPerPage).toBe(20);
      expect(defaults.showColumnStats).toBe(true);
      expect(defaults.aiModel).toBe('embedded');
      expect(defaults.customPrompts).toEqual({});
      expect(defaults.debugTraces).toBe(false);
      expect(defaults.gmailConnected).toBe(false);
      expect(defaults.analyticsSettings).toEqual({
        enabled: false,
        shareErrorData: false,
        shareUsageData: false,
        consentDate: null,
      });
    });

    it('should reset to default settings', async () => {
      await settingsService.initialize();

      // Change some settings
      await settingsService.saveSettings({
        theme: 'dark',
        language: 'fr',
      });

      // Reset to defaults
      const result = await settingsService.resetSettings();

      expect(result.success).toBe(true);

      const settings = await settingsService.getAll();
      expect(settings.theme).toBe('system');
      expect(settings.language).toBe('en');
    });
  });

  describe('error handling', () => {
    beforeEach(async () => {
      await settingsService.initialize();
    });

    it('should handle database disconnection gracefully', async () => {
      mockDb.isConnected.mockReturnValue(false);

      const result = await settingsService.saveSettings({ theme: 'dark' });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle database errors during save', async () => {
      // Mock storage to throw error
      const mockStorage = {
        initialize: vi.fn().mockResolvedValue(true),
        getAll: vi.fn().mockResolvedValue([]),
        get: vi.fn(),
        set: vi.fn().mockRejectedValue(new Error('Database write error')),
        delete: vi.fn(),
        isConnected: () => true,
      };

      (settingsService as any).storage = mockStorage;

      const result = await settingsService.saveSettings({ theme: 'dark' });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle JSON parse errors gracefully', async () => {
      mockDb.dbAll.mockResolvedValueOnce([
        { key: 'analyticsSettings', value: 'invalid json', encrypted: 0 },
      ]);

      await settingsService.loadSettings();
      const settings = await settingsService.getAll();

      // Should use the raw value if JSON parsing fails
      expect(settings.analyticsSettings).toBe('invalid json');
    });
  });

  describe('shutdown', () => {
    it('should clean up resources on shutdown', async () => {
      await settingsService.initialize();
      await settingsService.shutdown();

      expect(settingsService.settings).toBeNull();
      expect(settingsService.initialized).toBe(false);
    });
  });
});

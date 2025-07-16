import fs from 'fs';
import path from 'path';
import { ServiceResult } from '../../../src/types/services';

// Mock fs
jest.mock('fs', () => ({
  existsSync: jest.fn(),
  writeFileSync: jest.fn(),
  readFileSync: jest.fn(),
  mkdirSync: jest.fn(),
}));

// Mock path
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn((p) => p.split('/').slice(0, -1).join('/')),
}));

// Mock electron with better implementation
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn(() => '/mock/userData'),
  },
}));

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
  logError: jest.fn(),
}));

// Create mock DatabaseService
const mockDatabaseService = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  dbExec: jest.fn(),
  isConnected: jest.fn(() => true),
  encrypt: jest.fn((data: string) => `encrypted:${data}`),
  decrypt: jest.fn((data: string) => data.replace('encrypted:', '')),
};

// Import service after mocks
import SettingsService from '../../../src/services/SettingsService';

describe('SettingsService - Comprehensive Test Suite', () => {
  let settingsService: SettingsService;
  const mockFs = fs as jest.Mocked<typeof fs>;
  
  const mockSettings = {
    theme: 'dark',
    language: 'en',
    syncEnabled: true,
    contactsPerPage: 25,
    aiEnabled: true,
    notificationsEnabled: false,
    contactTableSort: {
      field: 'first_name',
      direction: 'desc'
    },
    aiSettings: {
      model: 'gpt-4',
      useLocalModels: false
    }
  };

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Setup default mock returns
    mockFs.existsSync.mockReturnValue(false);
    mockDatabaseService.isConnected.mockReturnValue(true);
    mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
    mockDatabaseService.dbAll.mockResolvedValue([]);
    
    // Create fresh service instance
    settingsService = new SettingsService(mockDatabaseService as any);
  });

  describe('Initialization', () => {
    it('should initialize successfully with database', async () => {
      const result = await settingsService.initialize();
      
      expect(result).toBe(true);
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS settings')
      );
      expect((settingsService as any).initialized).toBe(true);
    });

    it('should not initialize twice', async () => {
      await settingsService.initialize();
      const result = await settingsService.initialize(); // Second call
      
      expect(result).toBe(true);
      expect(mockDatabaseService.dbRun).toHaveBeenCalledTimes(1);
    });

    it('should handle concurrent initialization attempts', async () => {
      // Start two initializations concurrently
      const promise1 = settingsService.initialize();
      const promise2 = settingsService.initialize();
      
      const [result1, result2] = await Promise.all([promise1, promise2]);
      
      expect(result1).toBe(true);
      expect(result2).toBe(false); // Second one should return false (was initializing)
    });

    it('should initialize with defaults on database error', async () => {
      const error = new Error('Database error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      const result = await settingsService.initialize();
      
      expect(result).toBe(true);
      expect((settingsService as any).settings).toBeDefined();
      expect((settingsService as any).settings.theme).toBe('system');
    });

    it('should clean up corrupted settings during initialization', async () => {
      const corruptedSettings = [
        { key: 'theme', value: 'dark' },
        { key: 'success', value: 'true' }, // Corrupted
        { key: 'error', value: 'some error' }, // Corrupted
        { key: 'undefined_key', value: 'value' }, // Corrupted
        { key: 'a'.repeat(200), value: 'long key' } // Too long
      ];
      
      mockDatabaseService.dbAll.mockResolvedValue(corruptedSettings);
      
      await settingsService.initialize();
      
      // Should delete corrupted settings
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'DELETE FROM settings WHERE key = ?',
        ['success']
      );
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'DELETE FROM settings WHERE key = ?',
        ['error']
      );
    });

    it('should handle database unavailable gracefully', async () => {
      mockDatabaseService.isConnected.mockReturnValue(false);
      
      const result = await settingsService.initialize();
      
      expect(result).toBe(true);
      expect((settingsService as any).settings).toBeDefined();
    });

    it('should shutdown gracefully', async () => {
      await settingsService.initialize();
      await settingsService.shutdown();
      
      expect((settingsService as any).initialized).toBe(false);
      expect((settingsService as any).settings).toBeNull();
    });
  });

  describe('Settings Loading', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      jest.clearAllMocks();
    });

    it('should load settings from database when available', async () => {
      const dbSettings = [
        { key: 'theme', value: 'dark', encrypted: 0 },
        { key: 'contactsPerPage', value: '30', encrypted: 0 },
        { key: 'aiSettings', value: JSON.stringify({ model: 'gpt-4' }), encrypted: 0 }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(dbSettings);
      
      const result = await settingsService.loadSettingsFromDb();
      
      expect(result).toEqual({
        theme: 'dark',
        contactsPerPage: '30',
        aiSettings: { model: 'gpt-4' }
      });
    });

    it('should decrypt encrypted settings', async () => {
      const dbSettings = [
        { key: 'openaiApiKey', value: 'encrypted:secret-key', encrypted: 1 },
        { key: 'theme', value: 'dark', encrypted: 0 }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(dbSettings);
      
      const result = await settingsService.loadSettingsFromDb();
      
      expect(result).toEqual({
        openaiApiKey: 'secret-key',
        theme: 'dark'
      });
      expect(mockDatabaseService.decrypt).toHaveBeenCalledWith('encrypted:secret-key');
    });

    it('should handle decryption errors gracefully', async () => {
      const dbSettings = [
        { key: 'openaiApiKey', value: 'corrupted-encrypted-data', encrypted: 1 }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(dbSettings);
      mockDatabaseService.decrypt.mockImplementation(() => {
        throw new Error('Decryption failed');
      });
      
      const result = await settingsService.loadSettingsFromDb();
      
      expect(result).toEqual({
        openaiApiKey: 'corrupted-encrypted-data' // Uses raw value
      });
    });

    it('should load from file when database is empty', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue(JSON.stringify(mockSettings));
      
      settingsService.loadSettingsFromFile();
      
      expect(mockFs.readFileSync).toHaveBeenCalledWith(
        '/mock/userData/settings.json',
        'utf8'
      );
      expect((settingsService as any).settings).toEqual(mockSettings);
    });

    it('should use defaults when no settings file exists', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(false);
      
      settingsService.loadSettingsFromFile();
      
      const settings = (settingsService as any).settings;
      expect(settings.theme).toBe('system');
      expect(settings.contactsPerPage).toBe(20);
    });

    it('should handle JSON parse errors in file loading', async () => {
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue('invalid-json{');
      
      settingsService.loadSettingsFromFile();
      
      // Should fall back to defaults
      const settings = (settingsService as any).settings;
      expect(settings.theme).toBe('system');
    });

    it('should handle missing settings table gracefully', async () => {
      const tableError = new Error('no such table: settings');
      mockDatabaseService.dbAll.mockRejectedValue(tableError);
      
      const result = await settingsService.loadSettingsFromDb();
      
      expect(result).toBeNull();
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS settings')
      );
    });
  });

  describe('Settings Saving', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      jest.clearAllMocks();
    });

    it('should save settings to database', async () => {
      const testSettings = { theme: 'dark', contactsPerPage: 25 };
      (settingsService as any).settings = testSettings;
      
      const result = await settingsService.saveSettingsToDb();
      
      expect(result).toBe(true);
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        ['theme', 'dark', 0]
      );
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        ['contactsPerPage', '25', 0]
      );
    });

    it('should encrypt sensitive settings', async () => {
      const testSettings = { 
        theme: 'dark', 
        openaiApiKey: 'secret-key' 
      };
      (settingsService as any).settings = testSettings;
      
      await settingsService.saveSettingsToDb();
      
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        ['openaiApiKey', 'encrypted:secret-key', 1]
      );
      expect(mockDatabaseService.encrypt).toHaveBeenCalledWith('secret-key');
    });

    it('should serialize complex objects', async () => {
      const testSettings = { 
        aiSettings: { model: 'gpt-4', temperature: 0.7 }
      };
      (settingsService as any).settings = testSettings;
      
      await settingsService.saveSettingsToDb();
      
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        ['aiSettings', JSON.stringify(testSettings.aiSettings), 0]
      );
    });

    it('should save to file without sensitive data', async () => {
      const testSettings = { 
        theme: 'dark',
        contactsPerPage: 25,
        openaiApiKey: 'secret-key',
        anthropicApiKey: 'another-secret'
      };
      (settingsService as any).settings = testSettings;
      mockFs.existsSync.mockReturnValue(true);
      
      settingsService.saveSettingsToFile();
      
      expect(mockFs.writeFileSync).toHaveBeenCalledWith(
        '/mock/userData/settings.json',
        expect.stringMatching(/theme.*dark/)
      );
      
      const savedData = JSON.parse(mockFs.writeFileSync.mock.calls[0][1] as string);
      expect(savedData.theme).toBe('dark');
      expect(savedData.contactsPerPage).toBe(25);
      expect(savedData.openaiApiKey).toBeUndefined();
      expect(savedData.anthropicApiKey).toBeUndefined();
    });

    it('should create directory if it does not exist', async () => {
      (settingsService as any).settings = mockSettings;
      mockFs.existsSync.mockReturnValue(false);
      
      settingsService.saveSettingsToFile();
      
      expect(mockFs.mkdirSync).toHaveBeenCalledWith(
        '/mock/userData',
        { recursive: true }
      );
    });

    it('should handle database save errors', async () => {
      const error = new Error('Database save error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(settingsService.saveSettingsToDb()).rejects.toThrow('Database save error');
    });

    it('should handle file save errors', async () => {
      (settingsService as any).settings = mockSettings;
      const error = new Error('File write error');
      mockFs.writeFileSync.mockImplementation(() => {
        throw error;
      });
      
      expect(() => settingsService.saveSettingsToFile()).toThrow('File write error');
    });
  });

  describe('Settings CRUD Operations', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      (settingsService as any).settings = { ...mockSettings };
      jest.clearAllMocks();
    });

    describe('get', () => {
      it('should return setting value when it exists', async () => {
        const result = await settingsService.get('theme');
        
        expect(result).toBe('dark');
      });

      it('should return default value when setting does not exist', async () => {
        const result = await settingsService.get('nonexistent', 'default-value');
        
        expect(result).toBe('default-value');
      });

      it('should return null when no default provided and setting not found', async () => {
        const result = await settingsService.get('nonexistent');
        
        expect(result).toBeNull();
      });

      it('should load settings if not already loaded', async () => {
        (settingsService as any).settings = null;
        mockDatabaseService.dbAll.mockResolvedValue([
          { key: 'theme', value: 'light', encrypted: 0 }
        ]);
        
        const result = await settingsService.get('theme');
        
        expect(result).toBe('light');
        expect(mockDatabaseService.dbAll).toHaveBeenCalled();
      });
    });

    describe('set', () => {
      it('should set setting value successfully', async () => {
        const result = await settingsService.set('theme', 'light');
        
        expect(result).toBe(true);
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          expect.stringContaining('INSERT OR REPLACE INTO settings'),
          expect.arrayContaining(['theme', 'light', 0])
        );
      });

      it('should handle encryption flag', async () => {
        const result = await settingsService.set('customSecret', 'secret-value', true);
        
        expect(result).toBe(true);
        // Should log encryption notice
      });

      it('should handle set errors gracefully', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await settingsService.set('theme', 'light');
        
        expect(result).toBe(false);
      });
    });

    describe('delete', () => {
      it('should delete existing setting successfully', async () => {
        const result = await settingsService.delete('theme');
        
        expect(result).toBe(true);
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          'DELETE FROM settings WHERE key = ?',
          ['theme']
        );
        expect((settingsService as any).settings.theme).toBeUndefined();
      });

      it('should return false when setting does not exist', async () => {
        const result = await settingsService.delete('nonexistent');
        
        expect(result).toBe(false);
      });

      it('should handle delete errors gracefully', async () => {
        const error = new Error('Database delete error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await settingsService.delete('theme');
        
        expect(result).toBe(false);
      });

      it('should work when database is not connected', async () => {
        mockDatabaseService.isConnected.mockReturnValue(false);
        
        const result = await settingsService.delete('theme');
        
        expect(result).toBe(true);
        expect((settingsService as any).settings.theme).toBeUndefined();
      });
    });

    describe('getAll', () => {
      it('should return all settings', async () => {
        const result = await settingsService.getAll();
        
        expect(result).toEqual(mockSettings);
      });

      it('should return empty object when no settings loaded', async () => {
        (settingsService as any).settings = null;
        mockDatabaseService.dbAll.mockResolvedValue([]);
        mockFs.existsSync.mockReturnValue(false);
        
        const result = await settingsService.getAll();
        
        expect(result).toEqual(expect.objectContaining({
          theme: 'system'
        }));
      });
    });
  });

  describe('Settings Management Interface', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      jest.clearAllMocks();
    });

    describe('saveSettings', () => {
      it('should save new settings successfully', async () => {
        const newSettings = { theme: 'light', contactsPerPage: 50 };
        
        const result = await settingsService.saveSettings(newSettings);
        
        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
        expect(mockDatabaseService.dbRun).toHaveBeenCalled();
      });

      it('should sanitize settings before saving', async () => {
        const dirtySettings = {
          theme: 'dark',
          invalidKey: 'should be filtered',
          functionValue: () => 'should be filtered',
          dateValue: new Date()
        };
        
        const result = await settingsService.saveSettings(dirtySettings as any);
        
        expect(result.success).toBe(true);
        // Should only save valid settings
        const savedSettings = (settingsService as any).settings;
        expect(savedSettings.theme).toBe('dark');
        expect(savedSettings.invalidKey).toBeUndefined();
        expect(savedSettings.functionValue).toBeUndefined();
        expect(savedSettings.dateValue).toBeUndefined();
      });

      it('should merge with existing settings', async () => {
        (settingsService as any).settings = { theme: 'dark', language: 'en' };
        const newSettings = { theme: 'light', contactsPerPage: 25 };
        
        const result = await settingsService.saveSettings(newSettings);
        
        expect(result.success).toBe(true);
        const savedSettings = (settingsService as any).settings;
        expect(savedSettings.theme).toBe('light'); // Updated
        expect(savedSettings.language).toBe('en'); // Preserved
        expect(savedSettings.contactsPerPage).toBe(25); // Added
      });

      it('should handle database save errors', async () => {
        const error = new Error('Database save error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await settingsService.saveSettings({ theme: 'light' });
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Database save error');
      });

      it('should continue with file save if database save fails', async () => {
        mockDatabaseService.isConnected.mockReturnValue(false);
        
        const result = await settingsService.saveSettings({ theme: 'light' });
        
        expect(result.success).toBe(true);
        expect(mockFs.writeFileSync).toHaveBeenCalled();
      });
    });

    describe('resetSettings', () => {
      it('should reset to default settings', async () => {
        const result = await settingsService.resetSettings();
        
        expect(result.success).toBe(true);
        const settings = (settingsService as any).settings;
        expect(settings.theme).toBe('system');
        expect(settings.contactsPerPage).toBe(20);
      });

      it('should handle reset errors', async () => {
        const error = new Error('Reset error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await settingsService.resetSettings();
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Reset error');
      });
    });

    describe('getSettings', () => {
      it('should be alias for getAll', async () => {
        (settingsService as any).settings = mockSettings;
        
        const result = await settingsService.getSettings();
        
        expect(result).toEqual(mockSettings);
      });
    });
  });

  describe('Settings Validation and Sanitization', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      jest.clearAllMocks();
    });

    describe('shouldEncryptSetting', () => {
      it('should identify sensitive settings for encryption', () => {
        expect(settingsService.shouldEncryptSetting('openaiApiKey')).toBe(true);
        expect(settingsService.shouldEncryptSetting('anthropicApiKey')).toBe(true);
        expect(settingsService.shouldEncryptSetting('syncPassword')).toBe(true);
        expect(settingsService.shouldEncryptSetting('theme')).toBe(false);
        expect(settingsService.shouldEncryptSetting('contactsPerPage')).toBe(false);
      });
    });

    describe('sanitizeSettingsForDatabase', () => {
      it('should filter out invalid setting keys', () => {
        const dirtySettings = {
          theme: 'dark',
          validSetting: 'value',
          invalidKey: 'should be removed',
          randomKey: 'also removed'
        };
        
        const sanitized = (settingsService as any).sanitizeSettingsForDatabase(dirtySettings);
        
        expect(sanitized.theme).toBe('dark');
        expect(sanitized.invalidKey).toBeUndefined();
        expect(sanitized.randomKey).toBeUndefined();
      });

      it('should validate setting values', () => {
        const invalidSettings = {
          theme: 'dark', // Valid
          contactsPerPage: 25, // Valid
          functionValue: () => 'test', // Invalid
          dateValue: new Date(), // Invalid
          circularRef: {} // Will be valid as plain object
        };
        
        const sanitized = (settingsService as any).sanitizeSettingsForDatabase(invalidSettings);
        
        expect(sanitized.theme).toBe('dark');
        expect(sanitized.contactsPerPage).toBe(25);
        expect(sanitized.functionValue).toBeUndefined();
        expect(sanitized.dateValue).toBeUndefined();
      });
    });

    describe('isValidSettingValue', () => {
      it('should validate different value types', () => {
        const service = settingsService as any;
        
        expect(service.isValidSettingValue('string')).toBe(true);
        expect(service.isValidSettingValue(123)).toBe(true);
        expect(service.isValidSettingValue(true)).toBe(true);
        expect(service.isValidSettingValue(null)).toBe(true);
        expect(service.isValidSettingValue(undefined)).toBe(true);
        expect(service.isValidSettingValue({})).toBe(true);
        expect(service.isValidSettingValue([])).toBe(true);
        
        expect(service.isValidSettingValue(() => {})).toBe(false);
        expect(service.isValidSettingValue(new Date())).toBe(false);
        expect(service.isValidSettingValue(new Map())).toBe(false);
      });
    });
  });

  describe('Default Settings', () => {
    it('should provide correct default settings', () => {
      const defaults = settingsService.getDefaultSettings();
      
      expect(defaults.theme).toBe('system');
      expect(defaults.language).toBe('en');
      expect(defaults.contactsPerPage).toBe(20);
      expect(defaults.aiEnabled).toBe(true);
      expect(defaults.notificationsEnabled).toBe(true);
      expect(defaults.contactTableSort).toEqual({
        field: 'last_name',
        direction: 'asc'
      });
    });

    it('should include development settings in dev mode', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      
      const defaults = settingsService.getDefaultSettings();
      
      expect(defaults.devMode).toBe(true);
      expect(defaults.verboseLogging).toBe(true);
      
      process.env.NODE_ENV = originalEnv;
    });

    it('should exclude development settings in production', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      
      const defaults = settingsService.getDefaultSettings();
      
      expect(defaults.devMode).toBe(false);
      expect(defaults.verboseLogging).toBe(false);
      
      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(async () => {
      await settingsService.initialize();
      jest.clearAllMocks();
    });

    it('should handle null settings gracefully', async () => {
      (settingsService as any).settings = null;
      
      const result = await settingsService.get('theme', 'default');
      
      expect(result).toBe('default');
    });

    it('should handle undefined settings gracefully', async () => {
      (settingsService as any).settings = undefined;
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(false);
      
      const result = await settingsService.getAll();
      
      expect(result).toBeDefined();
      expect(result.theme).toBe('system');
    });

    it('should handle database connection loss during operations', async () => {
      mockDatabaseService.isConnected.mockReturnValue(false);
      
      const result = await settingsService.set('theme', 'light');
      
      expect(result).toBe(true); // Should still work with file fallback
    });

    it('should handle corrupted JSON in database', async () => {
      const corruptedSettings = [
        { key: 'theme', value: 'dark', encrypted: 0 },
        { key: 'aiSettings', value: '{invalid json}', encrypted: 0 }
      ];
      mockDatabaseService.dbAll.mockResolvedValue(corruptedSettings);
      
      const result = await settingsService.loadSettingsFromDb();
      
      expect(result?.theme).toBe('dark');
      expect(result?.aiSettings).toBe('{invalid json}'); // Should use raw value
    });

    it('should handle empty string values', async () => {
      const result = await settingsService.set('emptyString', '');
      
      expect(result).toBe(true);
      const value = await settingsService.get('emptyString');
      expect(value).toBe('');
    });

    it('should handle very large setting values', async () => {
      const largeValue = 'x'.repeat(10000);
      
      const result = await settingsService.set('largeValue', largeValue);
      
      expect(result).toBe(true);
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining(['largeValue', largeValue, 0])
      );
    });
  });

  describe('Service Without Database', () => {
    let fileOnlyService: SettingsService;

    beforeEach(() => {
      fileOnlyService = new SettingsService(null);
    });

    it('should initialize without database', async () => {
      const result = await fileOnlyService.initialize();
      
      expect(result).toBe(true);
      expect((fileOnlyService as any).initialized).toBe(true);
    });

    it('should load settings from file only', async () => {
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue(JSON.stringify(mockSettings));
      
      await fileOnlyService.initialize();
      
      const settings = await fileOnlyService.getAll();
      expect(settings).toEqual(mockSettings);
    });

    it('should save settings to file only', async () => {
      await fileOnlyService.initialize();
      
      const result = await fileOnlyService.set('theme', 'light');
      
      expect(result).toBe(true);
      expect(mockFs.writeFileSync).toHaveBeenCalled();
    });
  });
});
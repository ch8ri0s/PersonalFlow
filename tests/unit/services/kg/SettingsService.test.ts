/**
 * SettingsService Unit Tests
 * Tests for Knowledge Graph-based settings persistence
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SettingsService } from '../../../../src/services/kg/SettingsService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('SettingsService', () => {
  let settingsService: SettingsService;
  let mockDb: DatabaseService;
  let mockEntityService: any;

  beforeEach(() => {
    // Mock EntityService
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'setting_1',
          type: 'Setting',
          name: 'Setting: test',
          properties: {
            key: 'test',
            value: 'value',
            category: 'general',
          },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'setting_1',
          properties: {
            key: 'test',
            value: 'updated',
          },
        },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      deleteEntity: vi.fn().mockResolvedValue({
        success: true,
      }),
    };

    // Mock DatabaseService
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
    } as any;

    settingsService = new SettingsService(mockDb, mockEntityService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getSetting', () => {
    it('should retrieve a setting by key', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'setting_1',
            type: 'Setting',
            properties: {
              key: 'language',
              value: 'en',
            },
          },
        ],
      });

      const result = await settingsService.getSetting('language');

      expect(result.success).toBe(true);
      expect(result.data).toBe('en');
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Setting',
        properties: { key: 'language' },
        limit: 1,
      });
    });

    it('should retrieve user-specific setting when userId provided', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'setting_1',
            type: 'Setting',
            properties: {
              key: 'theme',
              value: 'dark',
              user_id: 'user_123',
            },
          },
        ],
      });

      const result = await settingsService.getSetting('theme', 'user_123');

      expect(result.success).toBe(true);
      expect(result.data).toBe('dark');
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Setting',
        properties: { key: 'theme', user_id: 'user_123' },
        limit: 1,
      });
    });

    it('should fall back to global setting if user setting not found', async () => {
      // First call returns empty (user setting not found)
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
          success: true,
          data: [],
        })
        // Second call returns global setting
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'setting_global',
              properties: {
                key: 'debugTraces',
                value: false,
              },
            },
          ],
        });

      const result = await settingsService.getSetting(
        'debugTraces',
        'user_123'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
      expect(mockEntityService.queryEntities).toHaveBeenCalledTimes(2);
    });

    it('should return null if setting not found', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.getSetting('nonexistent');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('propagates a failed setting query', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: false,
        error: 'database unavailable',
      });

      const result = await settingsService.getSetting('language');

      expect(result.success).toBe(false);
      expect(result.error).toContain('database unavailable');
    });
  });

  describe('setSetting', () => {
    it('should create a new setting if it does not exist', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
        category: 'general',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Setting',
          name: 'Setting: language',
          data: expect.objectContaining({
            key: 'language',
            value: 'fr',
            category: 'general',
          }),
        })
      );
    });

    it('should update an existing setting', async () => {
      const existingSetting = {
        id: 'setting_1',
        type: 'Setting',
        properties: {
          key: 'debugTraces',
          value: false,
        },
      };

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [existingSetting],
      });

      const result = await settingsService.setSetting({
        key: 'debugTraces',
        value: true,
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'setting_1',
          data: expect.objectContaining({
            value: true,
          }),
        })
      );
    });

    it('does not create when the existing-setting query fails', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: false,
        error: 'database unavailable',
      });

      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
      });

      expect(result.success).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('propagates a failed setting update', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'setting_1',
            type: 'Setting',
            properties: { key: 'language', value: 'en' },
          },
        ],
      });
      mockEntityService.updateEntity.mockResolvedValueOnce({
        success: false,
        error: 'update failed',
      });

      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('update failed');
    });

    it('propagates a failed setting creation', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: false,
        error: 'create failed',
      });

      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('create failed');
    });

    it('should handle user-specific settings', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 50,
        user_id: 'user_123',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'user_123',
          }),
        })
      );
    });

    it('should mark sensitive settings appropriately', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'apiKey',
        value: 'secret_key',
        is_sensitive: true,
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            is_sensitive: true,
          }),
        })
      );
    });
  });

  describe('getAllSettings', () => {
    it('should retrieve all settings as key-value map', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: '1',
            properties: { key: 'language', value: 'en' },
          },
          {
            id: '2',
            properties: { key: 'theme', value: 'dark' },
          },
          {
            id: '3',
            properties: { key: 'debugTraces', value: false },
          },
        ],
      });

      const result = await settingsService.getAllSettings();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        language: 'en',
        theme: 'dark',
        debugTraces: false,
      });
    });

    it('should retrieve user-specific settings when userId provided', async () => {
      const result = await settingsService.getAllSettings('user_123');

      expect(result.success).toBe(true);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        {
          type: 'Setting',
          properties: { user_id: 'user_123' },
        },
        expect.any(Object)
      );
    });

    it('should handle empty settings', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.getAllSettings();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({});
    });
  });

  describe('updateSettings (bulk update)', () => {
    it('should update multiple settings atomically', async () => {
      // Mock each setting query
      mockEntityService.queryEntities
        .mockResolvedValueOnce({ success: true, data: [] }) // language
        .mockResolvedValueOnce({ success: true, data: [] }) // theme
        .mockResolvedValueOnce({ success: true, data: [] }); // debugTraces

      const settings = {
        language: 'fr',
        theme: 'dark',
        debugTraces: true,
      };

      const result = await settingsService.updateSettings(settings);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(settings);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(3);
    });

    it('should throw error on partial update failures', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: {} })
        .mockRejectedValueOnce(new Error('Failed to create setting'));

      const settings = {
        language: 'fr',
        theme: 'dark',
      };

      const result = await settingsService.updateSettings(settings);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should pass userId to all setting updates', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      await settingsService.updateSettings(
        { language: 'en', theme: 'light' },
        'user_123'
      );

      // Check that both creates include user_id
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'user_123',
          }),
        })
      );
    });
  });

  describe('deleteSetting', () => {
    it('should delete a setting by key', async () => {
      const existingSetting = {
        id: 'setting_1',
        properties: {
          key: 'oldSetting',
          value: 'value',
        },
      };

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [existingSetting],
      });

      const result = await settingsService.deleteSetting('oldSetting');

      expect(result.success).toBe(true);
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        'setting_1',
        undefined
      );
    });

    it('should handle user-specific setting deletion', async () => {
      const userSetting = {
        id: 'setting_user_1',
        properties: {
          key: 'customSetting',
          value: 'value',
          user_id: 'user_123',
        },
      };

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [userSetting],
      });

      const result = await settingsService.deleteSetting(
        'customSetting',
        'user_123'
      );

      expect(result.success).toBe(true);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        {
          type: 'Setting',
          properties: { key: 'customSetting', user_id: 'user_123' },
          limit: 1,
        },
        expect.any(Object)
      );
    });

    it('should succeed even if setting not found', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.deleteSetting('nonexistent');

      // deleteSetting returns success even if setting not found (idempotent)
      expect(result.success).toBe(true);
      expect(mockEntityService.deleteEntity).not.toHaveBeenCalled();
    });
  });

  describe('Privacy Settings', () => {
    it('should correctly persist debugTraces setting', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'debugTraces',
        value: true,
        category: 'privacy',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            key: 'debugTraces',
            value: true,
            category: 'privacy',
          }),
        })
      );
    });

    it('should correctly persist opikEnabled setting', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'opikEnabled',
        value: false,
        category: 'privacy',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            key: 'opikEnabled',
            value: false,
          }),
        })
      );
    });
  });

  describe('Language Settings', () => {
    it('should correctly persist language setting', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
        category: 'general',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            key: 'language',
            value: 'fr',
          }),
        })
      );
    });

    it('should support all valid language codes', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      const languages = ['en', 'fr'];

      for (const lang of languages) {
        await settingsService.setSetting({
          key: 'language',
          value: lang,
        });
      }

      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2);
    });
  });

  describe('Error Handling', () => {
    it('should handle EntityService errors gracefully', async () => {
      mockEntityService.queryEntities.mockRejectedValueOnce(
        new Error('Database error')
      );

      const result = await settingsService.getSetting('test');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });

    it('should handle malformed setting data', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'bad_setting',
            properties: {}, // Missing key and value
          },
        ],
      });

      const result = await settingsService.getSetting('test');

      expect(result.success).toBe(true);
      // Should handle gracefully with undefined value
    });
  });

  describe('Corrupted Properties Detection', () => {
    it('should detect and recreate setting with corrupted numeric key properties', async () => {
      // Simulate corrupted properties with numeric keys (from string spread bug)
      const corruptedProperties: Record<string, string> = {};
      for (let i = 0; i < 100; i++) {
        corruptedProperties[String(i)] = String.fromCharCode(65 + (i % 26));
      }

      const corruptedSetting = {
        id: 'corrupted_setting_1',
        type: 'Setting',
        properties: corruptedProperties,
      };

      // First query returns corrupted setting
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [corruptedSetting],
      });

      // Delete should be called for corrupted entity
      mockEntityService.deleteEntity.mockResolvedValueOnce({
        success: true,
      });

      // Create should be called with fresh data
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'new_setting_1',
          type: 'Setting',
          name: 'app.language',
          properties: {
            key: 'app.language',
            value: 'fr',
            category: 'general',
          },
        },
      });

      const result = await settingsService.setSetting({
        key: 'app.language',
        value: 'fr',
        category: 'general',
      });

      expect(result.success).toBe(true);
      // Should have deleted the corrupted entity
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        'corrupted_setting_1',
        undefined
      );
      // Should have created a new clean entity
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Setting',
          name: 'app.language',
          data: expect.objectContaining({
            key: 'app.language',
            value: 'fr',
          }),
        })
      );
      // Should NOT have called updateEntity (since we recreated)
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
    });

    it('should not flag valid settings with few numeric-like keys as corrupted', async () => {
      // Valid setting that happens to have a few properties
      const validSetting = {
        id: 'valid_setting_1',
        type: 'Setting',
        properties: {
          key: 'contactsPerPage',
          value: 50,
          category: 'general',
          '0': 'some_legacy_value', // Only a few numeric keys is fine
        },
      };

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [validSetting],
      });

      mockEntityService.updateEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'valid_setting_1',
          properties: {
            key: 'contactsPerPage',
            value: 100,
          },
        },
      });

      const result = await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 100,
      });

      expect(result.success).toBe(true);
      // Should update normally, not delete and recreate
      expect(mockEntityService.deleteEntity).not.toHaveBeenCalled();
      expect(mockEntityService.updateEntity).toHaveBeenCalled();
    });

    it('should handle corrupted setting with thousands of properties', async () => {
      // Simulate the actual bug: JSON string spread into object
      // This creates {"0": "{", "1": "\"", "2": "k", ...} pattern
      const jsonString = JSON.stringify({ key: 'test', value: 'corrupted' });
      const corruptedProperties: Record<string, string> = {};
      for (let i = 0; i < jsonString.length; i++) {
        corruptedProperties[String(i)] = jsonString[i];
      }

      const corruptedSetting = {
        id: 'severely_corrupted',
        type: 'Setting',
        properties: corruptedProperties,
      };

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [corruptedSetting],
      });

      mockEntityService.deleteEntity.mockResolvedValueOnce({
        success: true,
      });

      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'fresh_setting',
          type: 'Setting',
          properties: {
            key: 'test.setting',
            value: 'new_value',
          },
        },
      });

      const result = await settingsService.setSetting({
        key: 'test.setting',
        value: 'new_value',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        'severely_corrupted',
        undefined
      );
      expect(mockEntityService.createEntity).toHaveBeenCalled();
    });

    it('should preserve user_id when recreating corrupted setting', async () => {
      const corruptedProperties: Record<string, string> = {};
      for (let i = 0; i < 50; i++) {
        corruptedProperties[String(i)] = 'x';
      }

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'corrupted_user_setting',
            type: 'Setting',
            properties: corruptedProperties,
          },
        ],
      });

      mockEntityService.deleteEntity.mockResolvedValueOnce({ success: true });
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: { id: 'new_setting' },
      });

      await settingsService.setSetting({
        key: 'user.preference',
        value: 'custom',
        user_id: 'user_123',
      });

      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        'corrupted_user_setting',
        'user_123'
      );
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'user_123',
          }),
          userId: 'user_123',
        })
      );
    });
  });
});

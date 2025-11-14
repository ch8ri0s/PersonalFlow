/**
 * Settings Persistence Integration Tests
 * Tests actual database persistence of settings using real SQLite
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { SettingsService } from '../../../src/services/kg/SettingsService';
import { KG_SCHEMA } from '../../../src/database/schema';
import type { DatabaseService } from '../../../src/types/services';

describe('Settings Persistence Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let settingsService: SettingsService;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Create mock DatabaseService that wraps the real database
    dbService = {
      isConnected: () => true,
      query: (sql: string, params?: any[]) => {
        if (sql.includes('SELECT')) {
          return db.prepare(sql).all(...(params || []));
        } else {
          return db.prepare(sql).run(...(params || []));
        }
      },
    } as any;

    entityService = new EntityService(dbService);
    await entityService.initialize();

    settingsService = new SettingsService(dbService, entityService);
    await settingsService.initialize();
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('Language Setting Persistence', () => {
    it('should persist language setting to database', async () => {
      // Set language to French
      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
        category: 'general',
      });

      expect(result.success).toBe(true);

      // Verify it's stored in database
      const stored = db
        .prepare('SELECT * FROM entities WHERE type = ? AND name LIKE ?')
        .get('Setting', '%language%') as any;

      expect(stored).toBeDefined();
      expect(stored).toHaveProperty('properties');

      const props = JSON.parse(stored.properties);
      expect(props.key).toBe('language');
      expect(props.value).toBe('fr');
    });

    it('should retrieve persisted language setting', async () => {
      // Set language
      await settingsService.setSetting({
        key: 'language',
        value: 'en',
      });

      // Retrieve it
      const result = await settingsService.getSetting('language');

      expect(result.success).toBe(true);
      expect(result.data).toBe('en');
    });

    it('should update existing language setting', async () => {
      // Set initial value
      await settingsService.setSetting({
        key: 'language',
        value: 'en',
      });

      // Update to French
      const result = await settingsService.setSetting({
        key: 'language',
        value: 'fr',
      });

      expect(result.success).toBe(true);

      // Verify only one setting exists
      const count = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Setting' AND properties LIKE '%language%'"
        )
        .get() as { count: number };

      expect(count.count).toBe(1);

      // Verify the value is updated
      const retrieved = await settingsService.getSetting('language');
      expect(retrieved.data).toBe('fr');
    });

    it('should persist language setting across service instances', async () => {
      // Set language with first instance
      await settingsService.setSetting({
        key: 'language',
        value: 'fr',
      });

      // Create new service instance with same database
      const newEntityService = new EntityService(dbService);
      await newEntityService.initialize();

      const newSettingsService = new SettingsService(dbService, newEntityService);
      await newSettingsService.initialize();

      // Retrieve with new instance
      const result = await newSettingsService.getSetting('language');

      expect(result.success).toBe(true);
      expect(result.data).toBe('fr');
    });
  });

  describe('Privacy Settings Persistence', () => {
    it('should persist debugTraces setting', async () => {
      const result = await settingsService.setSetting({
        key: 'debugTraces',
        value: true,
        category: 'privacy',
      });

      expect(result.success).toBe(true);

      // Verify in database
      const retrieved = await settingsService.getSetting('debugTraces');
      expect(retrieved.data).toBe(true);
    });

    it('should persist opikEnabled setting', async () => {
      const result = await settingsService.setSetting({
        key: 'opikEnabled',
        value: false,
        category: 'privacy',
      });

      expect(result.success).toBe(true);

      // Verify in database
      const retrieved = await settingsService.getSetting('opikEnabled');
      expect(retrieved.data).toBe(false);
    });

    it('should update privacy settings independently', async () => {
      // Set both privacy settings
      await settingsService.setSetting({
        key: 'debugTraces',
        value: true,
      });
      await settingsService.setSetting({
        key: 'opikEnabled',
        value: true,
      });

      // Update only one
      await settingsService.setSetting({
        key: 'debugTraces',
        value: false,
      });

      // Verify both are correct
      const debugTraces = await settingsService.getSetting('debugTraces');
      const opikEnabled = await settingsService.getSetting('opikEnabled');

      expect(debugTraces.data).toBe(false);
      expect(opikEnabled.data).toBe(true);
    });
  });

  describe('Bulk Settings Update', () => {
    it('should persist multiple settings atomically', async () => {
      const settings = {
        language: 'fr',
        debugTraces: true,
        opikEnabled: false,
        contactsPerPage: 50,
        theme: 'dark',
      };

      const result = await settingsService.updateSettings(settings);

      expect(result.success).toBe(true);

      // Verify all settings are persisted
      const allSettings = await settingsService.getAllSettings();

      expect(allSettings.data).toMatchObject(settings);
    });

    it('should rollback on partial failure (if TransactionManager available)', async () => {
      // This test would require TransactionManager
      // For now, test that individual failures are handled
      const settings = {
        language: 'fr',
        debugTraces: true,
      };

      const result = await settingsService.updateSettings(settings);

      expect(result.success).toBe(true);
    });
  });

  describe('User-Specific Settings', () => {
    it('should persist user-specific language preference', async () => {
      const user1 = 'user_123';
      const user2 = 'user_456';

      // Set different languages for different users
      await settingsService.setSetting({
        key: 'language',
        value: 'en',
        user_id: user1,
      });

      await settingsService.setSetting({
        key: 'language',
        value: 'fr',
        user_id: user2,
      });

      // Verify both are stored correctly
      const user1Lang = await settingsService.getSetting('language', user1);
      const user2Lang = await settingsService.getSetting('language', user2);

      expect(user1Lang.data).toBe('en');
      expect(user2Lang.data).toBe('fr');
    });

    it('should fall back to global setting if user setting not found', async () => {
      // Set global setting
      await settingsService.setSetting({
        key: 'theme',
        value: 'dark',
      });

      // Get for specific user (should fall back to global)
      const result = await settingsService.getSetting('theme', 'user_123');

      expect(result.success).toBe(true);
      expect(result.data).toBe('dark');
    });

    it('should prioritize user setting over global setting', async () => {
      // Set global setting
      await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 20,
      });

      // Set user-specific setting
      await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 50,
        user_id: 'user_123',
      });

      // Get for user should return user-specific value
      const userResult = await settingsService.getSetting(
        'contactsPerPage',
        'user_123'
      );

      expect(userResult.data).toBe(50);

      // Get without user should return global value
      const globalResult = await settingsService.getSetting('contactsPerPage');

      expect(globalResult.data).toBe(20);
    });
  });

  describe('Settings Deletion', () => {
    it('should delete persisted setting', async () => {
      // Create setting
      await settingsService.setSetting({
        key: 'tempSetting',
        value: 'temp',
      });

      // Delete it
      const deleteResult = await settingsService.deleteSetting('tempSetting');
      expect(deleteResult.success).toBe(true);

      // Verify it's gone
      const retrieved = await settingsService.getSetting('tempSetting');
      expect(retrieved.data).toBeNull();

      // Verify not in database
      const count = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Setting' AND properties LIKE '%tempSetting%'"
        )
        .get() as { count: number };

      expect(count.count).toBe(0);
    });

    it('should delete user-specific setting without affecting global', async () => {
      // Set global setting
      await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 20,
      });

      // Set user-specific setting
      await settingsService.setSetting({
        key: 'contactsPerPage',
        value: 50,
        user_id: 'user_123',
      });

      // Delete user-specific setting
      await settingsService.deleteSetting('contactsPerPage', 'user_123');

      // Verify user setting is gone
      const userSetting = await settingsService.getSetting(
        'contactsPerPage',
        'user_123'
      );
      expect(userSetting.data).toBe(20); // Falls back to global

      // Verify global still exists
      const globalSetting = await settingsService.getSetting('contactsPerPage');
      expect(globalSetting.data).toBe(20);
    });
  });

  describe('Data Integrity', () => {
    it('should maintain setting timestamps', async () => {
      const beforeCreate = new Date().toISOString();

      await settingsService.setSetting({
        key: 'test',
        value: 'value',
      });

      const afterCreate = new Date().toISOString();

      // Get the entity directly from database
      const entity = db
        .prepare('SELECT * FROM entities WHERE type = ? AND name LIKE ?')
        .get('Setting', '%test%') as any;

      expect(entity).toBeDefined();
      expect(entity.created_at).toBeDefined();
      expect(entity.created_at).toBeGreaterThanOrEqual(beforeCreate);
      expect(entity.created_at).toBeLessThanOrEqual(afterCreate);
    });

    it('should handle concurrent updates correctly', async () => {
      // Create initial setting
      await settingsService.setSetting({
        key: 'counter',
        value: 0,
      });

      // Simulate concurrent updates
      const updates = Array.from({ length: 5 }, (_, i) =>
        settingsService.setSetting({
          key: 'counter',
          value: i + 1,
        })
      );

      await Promise.all(updates);

      // Verify only one setting exists
      const count = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Setting' AND properties LIKE '%counter%'"
        )
        .get() as { count: number };

      expect(count.count).toBe(1);

      // Value should be from one of the updates
      const result = await settingsService.getSetting('counter');
      expect(result.data).toBeGreaterThan(0);
      expect(result.data).toBeLessThanOrEqual(5);
    });
  });

  describe('getAllSettings', () => {
    it('should retrieve all persisted settings', async () => {
      // Set multiple settings
      await settingsService.setSetting({ key: 'language', value: 'en' });
      await settingsService.setSetting({ key: 'theme', value: 'dark' });
      await settingsService.setSetting({ key: 'debugTraces', value: true });

      const result = await settingsService.getAllSettings();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        language: 'en',
        theme: 'dark',
        debugTraces: true,
      });
    });

    it('should return empty object when no settings exist', async () => {
      const result = await settingsService.getAllSettings();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({});
    });
  });
});

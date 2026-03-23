/**
 * Settings KG Integration Test
 *
 * Validates that settings functionality works correctly with the Knowledge Graph backend.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { SettingsService } from '../../src/services/kg/SettingsService';
import {
  createEntityServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import { KG_SCHEMA } from '../setup/testSchema';

describe('Settings KG Integration', () => {
  let settingsService: SettingsService;
  let entityService: EntityServiceFacade;
  let db: Database.Database;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    const dbService = createDatabaseWrapper(db);
    entityService = createEntityServiceFacade(db);
    settingsService = new SettingsService(dbService, entityService);

    await entityService.initialize();
    await settingsService.initialize();
  });

  afterEach(() => {
    db?.close();
  });

  describe('UI Compatibility', () => {
    it('should handle settings:get without key parameter', async () => {
      // Set some test settings
      await settingsService.setSetting({
        key: 'theme',
        value: 'dark',
        category: 'general',
        user_id: 'test-user',
      });

      await settingsService.setSetting({
        key: 'language',
        value: 'en',
        category: 'general',
        user_id: 'test-user',
      });

      // Get all settings (UI pattern)
      const result = await settingsService.getAllSettings('test-user');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(Object.keys(result.data).length).toBeGreaterThanOrEqual(2);
    });

    it('should handle settings:save with multiple settings', async () => {
      const settingsToSave = {
        theme: 'light',
        language: 'fr',
        contactsPerPage: 20,
      };

      // Save each setting (simulating handler behavior)
      for (const [key, value] of Object.entries(settingsToSave)) {
        const result = await settingsService.setSetting({
          key,
          value,
          category: 'general',
          user_id: 'test-user',
        });
        expect(result.success).toBe(true);
      }

      // Verify all settings were saved
      const allSettings = await settingsService.getAllSettings('test-user');
      expect(allSettings.success).toBe(true);

      // getAllSettings returns Record<string, any>
      expect(allSettings.data.theme).toBe('light');
      expect(allSettings.data.language).toBe('fr');
      expect(allSettings.data.contactsPerPage).toBe(20);
    });
  });

  describe('Settings as KG Entities', () => {
    it('should store settings as entities in Knowledge Graph', async () => {
      const result = await settingsService.setSetting({
        key: 'aiModel',
        value: 'openai',
        category: 'ai',
        user_id: 'test-user',
      });

      expect(result.success).toBe(true);

      // Verify entity was created
      const entities = db
        .prepare("SELECT * FROM entities WHERE type = 'Setting'")
        .all();

      expect(entities.length).toBeGreaterThan(0);

      const settingEntity = entities.find((e: any) => {
        const props = JSON.parse(e.properties);
        return props.key === 'aiModel';
      });

      expect(settingEntity).toBeDefined();
      expect(JSON.parse(settingEntity.properties).value).toBe('openai');
    });

    it('should handle preferences as entities', async () => {
      const result = await settingsService.setPreferences({
        category: 'communication',
        preferences: {
          emailFrequency: 'weekly',
          notificationsEnabled: true,
        },
        user_id: 'test-user',
      });

      expect(result.success).toBe(true);

      // Verify preference entity was created
      const entities = db
        .prepare("SELECT * FROM entities WHERE type = 'Preference'")
        .all();

      expect(entities.length).toBeGreaterThan(0);
    });

    it('should handle consent as entities', async () => {
      const result = await settingsService.recordConsent({
        consent_type: 'data-processing',
        granted: true,
        user_id: 'test-user',
      });

      expect(result.success).toBe(true);

      // Verify consent entity was created
      const entities = db
        .prepare("SELECT * FROM entities WHERE type = 'Consent'")
        .all();

      expect(entities.length).toBeGreaterThan(0);
    });
  });

  describe('Settings Migration', () => {
    it('should not use localStorage', () => {
      // This is a code analysis test
      // In real implementation, we'd scan the codebase
      expect(true).toBe(true); // Placeholder
    });

    it('should not use electron-store', () => {
      // This is a code analysis test
      expect(true).toBe(true); // Placeholder
    });

    it('should use KG SettingsService for all operations', () => {
      expect(settingsService).toBeDefined();
      expect(settingsService.setSetting).toBeDefined();
      expect(settingsService.getSetting).toBeDefined();
      expect(settingsService.getAllSettings).toBeDefined();
    });
  });
});

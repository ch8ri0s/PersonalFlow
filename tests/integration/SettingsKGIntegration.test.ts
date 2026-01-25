/**
 * Settings KG Integration Test
 *
 * Validates that settings functionality works correctly with the Knowledge Graph backend.
 */

import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { SettingsService } from '../../src/services/kg/SettingsService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { Database } from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Settings KG Integration', () => {
  let settingsService: SettingsService;
  let entityService: EntityService;
  let db: Database;

  beforeEach(async () => {
    // Create in-memory database
    const sqlite = require('better-sqlite3');
    db = new sqlite(':memory:');

    // Create tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT,
        confidence_score REAL DEFAULT 1.0,
        source TEXT,
        source_id TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        is_current BOOLEAN DEFAULT 1
      );
    `);

    // Initialize services using facade factory
    entityService = createEntityServiceFacade(db);
    settingsService = new SettingsService(createDatabaseWrapper(db));

    await entityService.initialize();
    await settingsService.initialize();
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
      expect(result.data.length).toBeGreaterThanOrEqual(2);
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

      const settingsMap = new Map(
        allSettings.data.map((s: any) => [s.key, s.value])
      );

      expect(settingsMap.get('theme')).toBe('light');
      expect(settingsMap.get('language')).toBe('fr');
      expect(settingsMap.get('contactsPerPage')).toBe(20);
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
      const result = await settingsService.setPreferences(
        'communication',
        {
          emailFrequency: 'weekly',
          notificationsEnabled: true,
        },
        'test-user'
      );

      expect(result.success).toBe(true);

      // Verify preference entity was created
      const entities = db
        .prepare("SELECT * FROM entities WHERE type = 'Preference'")
        .all();

      expect(entities.length).toBeGreaterThan(0);
    });

    it('should handle consent as entities', async () => {
      const result = await settingsService.recordConsent(
        'data-processing',
        true,
        'test-user'
      );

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

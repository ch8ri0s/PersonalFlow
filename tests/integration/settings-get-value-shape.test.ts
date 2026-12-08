/**
 * Ground-truth contract test for AppSettingsService.getSetting()'s response
 * shape, exercised against a REAL SQLite database and REAL EntityService --
 * no mocks.
 *
 * This pins down the exact shape multiple renderer call sites got wrong:
 * `getSetting()` resolves `{ success: true, data: <raw stored value> }` --
 * `data` IS the value, never `{ value: <raw stored value> }`. Several
 * `settingsClient.get()` callers (useAppleSync.ts, IntegrationsPanel.tsx,
 * useIntegrationStatus.ts, useNetworkSearch.ts) read `result.data?.value`,
 * which is always `undefined` against the real shape.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { AppSettingsService } from '../../src/services/kg/settings/appSettings/AppSettingsService';
import {
  createEntityServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';
import {
  AI_MODE_DEFAULT,
  OLLAMA_DEFAULT_MODEL,
} from '../../src/services/ai/ollamaConfig';

describe('AppSettingsService.getSetting response shape (real DB, no mocks)', () => {
  let db: Database.Database;
  let settingsService: AppSettingsService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    const dbService = createDatabaseWrapper(db);
    const entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    settingsService = new AppSettingsService(dbService, { entityService });
  });

  afterEach(() => {
    db.close();
  });

  it('resolves data as the raw stored value, not { value }', async () => {
    await settingsService.setSetting({
      key: 'macContacts.autoSyncEnabled',
      value: true,
      category: 'integrations',
    });

    const result = await settingsService.getSetting(
      'macContacts.autoSyncEnabled'
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe(true);
    expect((result.data as any)?.value).toBeUndefined();
  });

  it('round-trips a false boolean as the raw value (not lost as falsy/null)', async () => {
    await settingsService.setSetting({
      key: 'macContacts.writeBackEnabled',
      value: false,
      category: 'integrations',
    });

    const result = await settingsService.getSetting(
      'macContacts.writeBackEnabled'
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe(false);
  });

  it('resolves data as null (not an object) when the key has never been set', async () => {
    const result = await settingsService.getSetting('macContacts.neverSetKey');

    expect(result.success).toBe(true);
    expect(result.data).toBeNull();
  });

  it('round-trips a string value as the raw string', async () => {
    await settingsService.setSetting({
      key: 'macContacts.conflictResolutionPolicy',
      value: 'prefer_apple',
      category: 'integrations',
    });

    const result = await settingsService.getSetting(
      'macContacts.conflictResolutionPolicy'
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe('prefer_apple');
  });

  it('seeds a fresh install with ai.mode=ollama and the pinned default model (Story 91.1)', async () => {
    await settingsService.initialize();

    const mode = await settingsService.getSetting('ai.mode');
    const model = await settingsService.getSetting('ai.model');

    expect(AI_MODE_DEFAULT).toBe('ollama');
    expect(OLLAMA_DEFAULT_MODEL).toBe('qwen3.5:4b-q4_K_M');
    expect(mode.data).toBe('ollama');
    expect(model.data).toBe('qwen3.5:4b-q4_K_M');
  });
});

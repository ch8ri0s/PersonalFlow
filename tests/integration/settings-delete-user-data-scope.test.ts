// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-180 / #788 — GDPR erasure scope, end to end on real SQLite.
 *
 * `SettingsService.deleteUserData` used to filter on `properties.user_id`.
 * EntityQueryBuilder drops that key (it is not in ALLOWED_JSON_PATHS), so the
 * erasure of ONE user soft-deleted EVERY user's Setting, Preference and
 * Consent rows. This test runs the real facade → real EntityQueryBuilder →
 * real SQLite path, which is where the defect lived.
 *
 * Rows are seeded through `entityService.createEntity` rather than
 * `setSetting` / `setPreferences` / `recordConsent`: those upsert paths also
 * look rows up by the (dropped) `user_id` key, so seeding user B through them
 * would overwrite user A's row and the fixture would not hold three owners.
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
import type { EntityType } from '../../src/types/kg';
import { KG_SCHEMA } from '../setup/testSchema';

const USER_DATA_TYPES = ['Setting', 'Preference', 'Consent'] as const;

describe('SettingsService.deleteUserData — erasure is scoped to the user (DW-180)', () => {
  let db: Database.Database;
  let entityService: EntityServiceFacade;
  let settingsService: SettingsService;

  const seed = async (
    type: EntityType,
    name: string,
    data: Record<string, unknown>
  ): Promise<string> => {
    const result = await entityService.createEntity({ type, name, data });
    expect(result.success).toBe(true);
    return result.data!.id;
  };

  const currentRows = async (
    type: EntityType
  ): Promise<Array<{ id: string; properties: Record<string, any> }>> => {
    const result = await entityService.queryEntities({ type });
    expect(result.success).toBe(true);
    return result.data!.entities as Array<{
      id: string;
      properties: Record<string, any>;
    }>;
  };

  const ownersOf = async (type: EntityType): Promise<Array<string | null>> =>
    (await currentRows(type))
      .map((row) => (row.properties?.user_id as string | undefined) ?? null)
      .sort((a, b) => String(a).localeCompare(String(b)));

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    const dbService = createDatabaseWrapper(db);
    entityService = createEntityServiceFacade(db);
    settingsService = new SettingsService(dbService, entityService);

    await entityService.initialize();
    await settingsService.initialize();

    // Setting rows: user A, user B, and an unattributed (global) one.
    await seed('Setting', 'Setting: theme (a)', {
      key: 'theme',
      value: 'dark',
      category: 'ui',
      user_id: 'user-a',
    });
    await seed('Setting', 'Setting: theme (b)', {
      key: 'theme',
      value: 'light',
      category: 'ui',
      user_id: 'user-b',
    });
    await seed('Setting', 'Setting: dw180_global', {
      key: 'dw180_global',
      value: 'on',
      category: 'general',
    });

    // Preference rows.
    await seed('Preference', 'user-a preferences: communication', {
      category: 'communication',
      preferences: { emailFrequency: 'weekly' },
      user_id: 'user-a',
    });
    await seed('Preference', 'user-b preferences: communication', {
      category: 'communication',
      preferences: { emailFrequency: 'daily' },
      user_id: 'user-b',
    });
    await seed('Preference', 'unattributed preferences: display', {
      category: 'display',
      preferences: { density: 'compact' },
    });

    // Consent rows: two GDPR consents (UserService path) and an integration
    // consent (ConsentService path) that carries no user_id.
    await seed('Consent', 'user-a consent: data-processing', {
      consent_type: 'data-processing',
      granted: true,
      user_id: 'user-a',
    });
    await seed('Consent', 'user-b consent: data-processing', {
      consent_type: 'data-processing',
      granted: true,
      user_id: 'user-b',
    });
    await seed('Consent', 'Gmail consent', {
      integration_type: 'gmail',
      granted: true,
      scopes: ['read_emails'],
    });
  });

  afterEach(() => {
    db?.close();
  });

  it('removes only user-a Consent rows; the user-b and unattributed rows survive', async () => {
    expect(await ownersOf('Consent')).toEqual([null, 'user-a', 'user-b']);

    const result = await settingsService.deleteUserData('user-a');
    expect(result.success).toBe(true);

    const consents = await currentRows('Consent');
    expect(consents.some((c) => c.properties.user_id === 'user-a')).toBe(false);
    expect(consents.some((c) => c.properties.user_id === 'user-b')).toBe(true);
    expect(
      consents.some((c) => c.properties.integration_type === 'gmail')
    ).toBe(true);
    expect(consents).toHaveLength(2);
  });

  it('removes only user-a Setting and Preference rows', async () => {
    const settingsBefore = await currentRows('Setting');
    const preferencesBefore = await currentRows('Preference');

    const result = await settingsService.deleteUserData('user-a');
    expect(result.success).toBe(true);

    const settingsAfter = await currentRows('Setting');
    const preferencesAfter = await currentRows('Preference');

    // Exactly one row of each type gone — user-a's.
    expect(settingsAfter).toHaveLength(settingsBefore.length - 1);
    expect(preferencesAfter).toHaveLength(preferencesBefore.length - 1);
    expect(settingsAfter.some((s) => s.properties.user_id === 'user-a')).toBe(
      false
    );
    expect(
      preferencesAfter.some((p) => p.properties.user_id === 'user-a')
    ).toBe(false);

    // user-b's rows and every unattributed row (incl. the seeded app defaults
    // from settingsService.initialize()) are untouched.
    expect(settingsAfter.map((s) => s.id).sort()).toEqual(
      settingsBefore
        .filter((s) => s.properties.user_id !== 'user-a')
        .map((s) => s.id)
        .sort()
    );
    expect(preferencesAfter.map((p) => p.id).sort()).toEqual(
      preferencesBefore
        .filter((p) => p.properties.user_id !== 'user-a')
        .map((p) => p.id)
        .sort()
    );
  });

  it('soft-deletes (is_current = 0) rather than hard-deleting the erased rows', async () => {
    await settingsService.deleteUserData('user-a');

    const rows = db
      .prepare(
        `SELECT type, is_current FROM entities
         WHERE type IN ('Setting', 'Preference', 'Consent')
           AND json_extract(properties, '$.user_id') = 'user-a'`
      )
      .all() as Array<{ type: string; is_current: number }>;

    expect(rows.map((r) => r.type).sort()).toEqual([...USER_DATA_TYPES].sort());
    expect(rows.every((r) => r.is_current === 0)).toBe(true);
  });

  it('fails closed on an empty user id and erases nothing', async () => {
    const before = await Promise.all(
      USER_DATA_TYPES.map((t) => currentRows(t))
    );

    const result = await settingsService.deleteUserData('');
    expect(result.success).toBe(false);

    const after = await Promise.all(USER_DATA_TYPES.map((t) => currentRows(t)));
    expect(after.map((rows) => rows.length)).toEqual(
      before.map((rows) => rows.length)
    );
  });
});

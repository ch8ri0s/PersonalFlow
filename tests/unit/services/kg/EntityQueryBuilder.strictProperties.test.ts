// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';
import { logger } from '../../../../src/utils/logger';

/**
 * DW-180 / #788 — `strict_properties` turns the builder's warn-and-drop of an
 * unallowlisted `properties` key into a refusal. A dropped key WIDENS the
 * match, which for a destructive caller (`deleteUserData` filtered on the
 * unallowlisted `user_id`) erased every user's rows. Reads without the flag
 * keep the old behavior.
 *
 * Real SQLite through the real builder: the defect is in the WHERE clause, so
 * a fake store cannot reproduce it.
 */
describe('EntityQueryBuilder — strict_properties (DW-180)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  const insertConsent = (
    id: string,
    properties: Record<string, unknown>
  ): void => {
    realDb
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Consent', ?, ?, 1)`
      )
      .run(id, id, JSON.stringify(properties));
  };

  const ids = (entities: Array<{ id: string }>): string[] =>
    entities.map((e) => e.id).sort((a, b) => (a < b ? -1 : 1));

  beforeEach(() => {
    realDb = new Database(':memory:');
    realDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        is_current INTEGER DEFAULT 1,
        created_by TEXT,
        updated_by TEXT
      )
    `);
    insertConsent('consent-a', { user_id: 'user-a', consent_type: 'x' });
    insertConsent('consent-b', { user_id: 'user-b', consent_type: 'y' });

    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
    // The logger is globally mocked (tests/setup/vitest.setup.base.ts).
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    realDb.close();
  });

  it('buildEntityQuery refuses an unallowlisted key and names it in the error', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Consent',
      properties: { user_id: 'user-a' },
      strict_properties: true,
    });

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).toContain("'user_id'");
    expect(result.error).toContain('strict_properties');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('countEntities refuses an unallowlisted key', async () => {
    const result = await builder.countEntities({
      type: 'Consent',
      properties: { user_id: 'user-a' },
      strict_properties: true,
    });

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).toContain("'user_id'");
  });

  it('refuses an unallowlisted key that follows an allowlisted one', async () => {
    const filters = {
      type: 'Consent' as const,
      properties: { consent_type: 'x', user_id: 'user-a' },
      strict_properties: true,
    };

    const query = await builder.buildEntityQuery(filters);
    expect(query.success).toBe(false);
    expect(query.error).toContain("'user_id'");

    const count = await builder.countEntities(filters);
    expect(count.success).toBe(false);
    expect(count.error).toContain("'user_id'");
  });

  it('filters an allowlisted key exactly like a non-strict call', async () => {
    const strict = await builder.buildEntityQuery({
      type: 'Consent',
      properties: { consent_type: 'x' },
      strict_properties: true,
    });
    const lax = await builder.buildEntityQuery({
      type: 'Consent',
      properties: { consent_type: 'x' },
    });

    expect(strict.success).toBe(true);
    expect(ids(strict.data!.entities)).toEqual(['consent-a']);
    expect(strict.data!.total).toBe(1);
    expect(ids(strict.data!.entities)).toEqual(ids(lax.data!.entities));
    expect(strict.data!.total).toBe(lax.data!.total);

    const strictCount = await builder.countEntities({
      type: 'Consent',
      properties: { consent_type: 'x' },
      strict_properties: true,
    });
    expect(strictCount).toMatchObject({ success: true, data: 1 });
  });

  it('without the flag, an unallowlisted key is still dropped with a warning (wider result)', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Consent',
      properties: { user_id: 'user-a' },
    });

    expect(result.success).toBe(true);
    expect(ids(result.data!.entities)).toEqual(['consent-a', 'consent-b']);
    expect(result.data!.total).toBe(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "property filter 'user_id' not in ALLOWED_JSON_PATHS — ignored"
      )
    );
  });

  it('strict_properties: false behaves like an absent flag', async () => {
    const result = await builder.countEntities({
      type: 'Consent',
      properties: { user_id: 'user-a' },
      strict_properties: false,
    });

    expect(result).toMatchObject({ success: true, data: 2 });
  });
});

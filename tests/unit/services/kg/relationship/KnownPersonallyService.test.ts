// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — KnownPersonallyService failure paths: a throwing marker read
 * comes back as a failed result (never a throw), and a reopen of a row that
 * is gone fails with a message instead of writing.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import Database from 'better-sqlite3';
import {
  KnownPersonallyService,
  type KnownPersonallyStore,
} from '../../../../../src/services/kg/relationship/KnownPersonallyService';
import { RelationshipCRUDService } from '../../../../../src/services/kg/relationship/RelationshipCRUDService';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';
import { createKgCoreSchema } from '../../../../helpers/kg-core-schema';

function throwingStore(error: unknown): KnownPersonallyStore {
  return {
    findUserEntityId: vi.fn(() => 'me'),
    findKnownPersonallyMarker: vi.fn(() => {
      throw error;
    }),
    createRelation: vi.fn(),
    endRelation: vi.fn(),
    reopenRelation: vi.fn(),
  };
}

describe('KnownPersonallyService failure paths (Story 95.3)', () => {
  it('get reports a failed marker read as a failed result', () => {
    const service = new KnownPersonallyService(
      throwingStore(new Error('database is locked'))
    );
    expect(service.get('a')).toEqual({
      success: false,
      error: 'database is locked',
    });
  });

  it('get keeps a non-Error throw as its string', () => {
    const service = new KnownPersonallyService(throwingStore('busy'));
    expect(service.get('a')).toEqual({ success: false, error: 'busy' });
  });

  it('set reports a failed marker read and writes nothing', async () => {
    const store = throwingStore(new Error('database is locked'));
    const service = new KnownPersonallyService(store);

    expect(await service.set('a', true, '2026-12-28')).toEqual({
      success: false,
      error: 'database is locked',
    });
    expect(
      await new KnownPersonallyService(throwingStore(7)).set(
        'a',
        false,
        '2026-12-28'
      )
    ).toEqual({ success: false, error: '7' });
    expect(store.createRelation).not.toHaveBeenCalled();
    expect(store.reopenRelation).not.toHaveBeenCalled();
    expect(store.endRelation).not.toHaveBeenCalled();
  });
});

describe('RelationshipCRUDService.reopenRelation (Story 95.3)', () => {
  it('fails, without a write, when the row is missing or deleted', async () => {
    const raw = new Database(':memory:');
    try {
      createKgCoreSchema(raw);
      const crud = new RelationshipCRUDService(
        createTransactionEnabledDatabaseWrapper(raw)
      );
      await crud.initialize();

      const missing = await crud.reopenRelation('no-such-row');
      expect(missing.success).toBe(false);
      expect(missing.error).toContain(
        'Relation no-such-row could not be reopened'
      );

      raw
        .prepare(
          `INSERT INTO entities (id, type, name, properties, is_current)
           VALUES ('me', 'User', 'Me', '{}', 1), ('a', 'Contact', 'Ana', '{}', 1)`
        )
        .run();
      raw
        .prepare(
          `INSERT INTO relations
             (id, from_entity_id, to_entity_id, relation_type, is_current, deleted_at)
           VALUES ('gone', 'me', 'a', 'knows', 0, '2026-12-01T00:00:00Z')`
        )
        .run();
      const deleted = await crud.reopenRelation('gone');
      expect(deleted.success).toBe(false);
      const row = raw
        .prepare('SELECT is_current FROM relations WHERE id = ?')
        .get('gone') as { is_current: number };
      expect(row.is_current).toBe(0);
    } finally {
      raw.close();
    }
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-282 — the production BlockingKeyService wiring reads every stored-state
 * source: a contact whose email lives only in a source record (Apple engine
 * shape) or only in an Email entity still gets `email_norm`. Real SQLite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { createStoredStateBlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';
import { ContactSourceRecordRepository } from '../../../../../../../src/repositories/ContactSourceRecordRepository';
import type { IDatabaseAccess } from '../../../../../../../src/types/IDatabaseAccess';
import { KG_SCHEMA } from '../../../../../../setup/testSchema';
import { up as upContactBlockingKeys } from '../../../../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { up as upContactSourceRecords } from '../../../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

describe('createStoredStateBlockingKeyService (DW-282)', () => {
  let db: Database.Database;
  let access: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upContactBlockingKeys(db as never);
    upContactBlockingKeyValues(db as never);
    await upContactSourceRecords(db as never);
    await upSourceOnContactSourceRecords(db as never);
    access = {
      db,
      all: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...params),
      get: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).get(...params),
      prepare: (sql: string) => db.prepare(sql),
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as unknown as IDatabaseAccess;
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  function seedEntity(id: string, type: string, props: object): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, ?, ?, ?, 1)`
    ).run(id, type, id, JSON.stringify(props));
  }

  const emailKeyOf = (id: string) =>
    new BlockingKeyRepository(access).getByEntity(id)?.emailNorm;

  it('keys an email that exists only in a source record', () => {
    seedEntity('apple-1', 'Contact', { first_name: 'Ada' });
    new ContactSourceRecordRepository(access).upsert(
      {
        entityId: 'apple-1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'ABC:ABPerson',
        payload: {
          first_name: 'Ada',
          methods: [{ method_type: 'email', value: 'ada@apple.ch' }],
        },
        provenance: {},
        observedAt: Date.now(),
      },
      'apple'
    );

    expect(
      createStoredStateBlockingKeyService(access).recomputeForEntity('apple-1')
    ).toBe(true);
    expect(emailKeyOf('apple-1')).toBe('ada@apple.ch');
  });

  it('ignores a tombstoned source record (DW-339)', () => {
    seedEntity('apple-2', 'Contact', { first_name: 'Ada' });
    new ContactSourceRecordRepository(access).upsert(
      {
        entityId: 'apple-2',
        connector: 'apple',
        source: 'apple',
        remoteId: 'DEF:ABPerson',
        payload: {
          methods: [{ method_type: 'email', value: 'deleted@apple.ch' }],
        },
        provenance: { deleted: true },
        observedAt: Date.now(),
      },
      'apple'
    );

    createStoredStateBlockingKeyService(access).recomputeForEntity('apple-2');

    expect(emailKeyOf('apple-2')).toBeNull();
  });

  it('keys the primary Email entity over a stale properties email (DW-298)', () => {
    seedEntity('c2', 'Contact', { email: 'old@navy.ch' });
    seedEntity('e2', 'Email', { address: 'new@navy.ch' });
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r2', 'c2', 'e2', 'has_email', '{"is_primary":true}')`
    ).run();

    createStoredStateBlockingKeyService(access).recomputeForEntity('c2');

    expect(emailKeyOf('c2')).toBe('new@navy.ch');
  });

  it('keys an email that exists only as an Email entity', () => {
    seedEntity('c1', 'Contact', { first_name: 'Grace' });
    seedEntity('e1', 'Email', { address: 'grace@navy.ch' });
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r1', 'c1', 'e1', 'has_email', '{"is_primary":true}')`
    ).run();

    createStoredStateBlockingKeyService(access).recomputeForEntity('c1');

    expect(emailKeyOf('c1')).toBe('grace@navy.ch');
  });
});

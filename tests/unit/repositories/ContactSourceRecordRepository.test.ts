import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  ContactSourceRecordRepository,
  CrossConnectorWriteError,
  SourceRecordEntityConflictError,
  type ContactSourceRecordInput,
} from '../../../src/repositories/ContactSourceRecordRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../../src/database/migrations/20260712000000-sync-status';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function makeInput(
  overrides: Partial<ContactSourceRecordInput> = {}
): ContactSourceRecordInput {
  return {
    entityId: 'e1',
    connector: 'linkedin',
    source: 'linkedin',
    remoteId: 'li-remote-1',
    payload: { firstName: 'Jane' },
    provenance: { fetchedAt: '2026-07-07T00:00:00Z' },
    observedAt: Date.now(),
    ...overrides,
  };
}

describe('ContactSourceRecordRepository', () => {
  let rawDb: Database.Database;
  let repo: ContactSourceRecordRepository;

  // The DDL for `contact_source_records` is run from the REAL migrations
  // (not hand-written) so this fixture can never drift from the live schema
  // the way it did before Story 54.0 — the table gained `source` and its
  // UNIQUE constraint moved to `(source, remote_id)` underneath a
  // hand-written DDL that kept passing against the old shape.
  beforeEach(async () => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
    `);
    await upContactSourceRecords(rawDb);
    await upSourceOnContactSourceRecords(rawDb);
    rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
    rawDb.prepare("INSERT INTO entities VALUES ('e2', 'Contact', 1)").run();
    repo = new ContactSourceRecordRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('upsert', () => {
    it('inserts a new row for a new (connector, remote_id)', () => {
      repo.upsert(makeInput(), 'linkedin');

      const rows = rawDb
        .prepare('SELECT * FROM contact_source_records')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity_id: 'e1',
        connector: 'linkedin',
        remote_id: 'li-remote-1',
      });
      expect(JSON.parse(rows[0].payload)).toEqual({ firstName: 'Jane' });
    });

    it('re-upserting the same (connector, remote_id) updates in place, not a duplicate', () => {
      const t1 = Date.now();
      const t2 = t1 + 1000;

      repo.upsert(
        makeInput({ payload: { firstName: 'Jane' }, observedAt: t1 }),
        'linkedin'
      );
      repo.upsert(
        makeInput({ payload: { firstName: 'Janet' }, observedAt: t2 }),
        'linkedin'
      );

      const rows = rawDb
        .prepare('SELECT * FROM contact_source_records')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(JSON.parse(rows[0].payload)).toEqual({ firstName: 'Janet' });
      expect(rows[0].observed_at).toBe(t2);
    });

    it('keeps the original id across re-upsert', () => {
      repo.upsert(makeInput(), 'linkedin');
      const first = rawDb
        .prepare('SELECT id FROM contact_source_records')
        .get() as { id: string };

      repo.upsert(makeInput({ payload: { firstName: 'Janet' } }), 'linkedin');
      const second = rawDb
        .prepare('SELECT id FROM contact_source_records')
        .get() as { id: string };

      expect(second.id).toBe(first.id);
    });
  });

  describe('getByEntity / getByConnectorRemoteId / deleteByEntity', () => {
    it('getByEntity returns parsed payload/provenance for the requested entity only', () => {
      repo.upsert(makeInput({ entityId: 'e1' }), 'linkedin');
      repo.upsert(
        makeInput({
          entityId: 'e2',
          remoteId: 'li-remote-2',
          payload: { firstName: 'Bob' },
        }),
        'linkedin'
      );

      const rows = repo.getByEntity('e1');
      expect(rows).toHaveLength(1);
      expect(rows[0].entityId).toBe('e1');
      expect(rows[0].payload).toEqual({ firstName: 'Jane' });
      expect(rows[0].provenance).toEqual({
        fetchedAt: '2026-07-07T00:00:00Z',
      });
    });

    it('getByConnectorRemoteId returns the matching record', () => {
      repo.upsert(makeInput(), 'linkedin');
      const record = repo.getByConnectorRemoteId('linkedin', 'li-remote-1');
      expect(record).not.toBeNull();
      expect(record?.entityId).toBe('e1');
    });

    it('getByConnectorRemoteId returns null on miss', () => {
      expect(repo.getByConnectorRemoteId('linkedin', 'nonexistent')).toBeNull();
    });

    it('deleteByEntity removes all rows for the given entity', () => {
      repo.upsert(makeInput({ entityId: 'e1' }), 'linkedin');
      repo.deleteByEntity('e1');
      expect(repo.getByEntity('e1')).toHaveLength(0);
    });

    it('reassignEntityId moves every row onto the survivor and is a no-op for the same id', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'apple', remoteId: 'a1' }),
        'apple'
      );
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'linkedin', remoteId: 'l1' }),
        'linkedin'
      );
      repo.upsert(
        makeInput({ entityId: 'e2', connector: 'gmail', remoteId: 'g1' }),
        'gmail'
      );

      expect(repo.reassignEntityId('e1', 'e1')).toBe(0);
      expect(repo.reassignEntityId('e1', 'e2')).toBe(2);

      expect(repo.getByEntity('e1')).toHaveLength(0);
      const survivor = repo.getByEntity('e2');
      expect(survivor).toHaveLength(3);
      expect(survivor.map((r) => r.connector).sort()).toEqual([
        'apple',
        'gmail',
        'linkedin',
      ]);
      expect(
        survivor
          .filter((r) => r.connector !== 'gmail')
          .map(
            (r) =>
              (r.provenance as { reassigned_from?: string[] }).reassigned_from
          )
      ).toEqual([['e1'], ['e1']]);
      expect(
        (
          survivor.find((r) => r.connector === 'gmail')?.provenance as {
            reassigned_from?: string[];
          }
        ).reassigned_from
      ).toBeUndefined();
    });

    it('restoreReassignedEntityId moves only stamped rows back to the loser', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'apple', remoteId: 'a1' }),
        'apple'
      );
      repo.upsert(
        makeInput({ entityId: 'e2', connector: 'gmail', remoteId: 'g1' }),
        'gmail'
      );

      expect(repo.reassignEntityId('e1', 'e2')).toBe(1);
      expect(repo.getByEntity('e2')).toHaveLength(2);

      expect(repo.restoreReassignedEntityId('e2', 'e1')).toBe(1);
      expect(repo.restoreReassignedEntityId('e2', 'e2')).toBe(0);

      const restored = repo.getByEntity('e1');
      expect(restored).toHaveLength(1);
      expect(restored[0].connector).toBe('apple');
      expect(
        (restored[0].provenance as { reassigned_from?: string }).reassigned_from
      ).toBeUndefined();
      expect(repo.getByEntity('e2').map((r) => r.connector)).toEqual(['gmail']);
    });

    it('reassignEntityId does not abort the merge on a malformed provenance row', () => {
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             VALUES ('bad', 'e1', 'apple', 'apple', 'a-bad', '{}', 'not json', 1, 1, 1)`
        )
        .run();

      expect(() => repo.reassignEntityId('e1', 'e2')).not.toThrow();
      expect(repo.getByEntity('e2')).toHaveLength(1);
    });

    it('restoreReassignedEntityId does not abort the undo on a malformed sibling row', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'apple', remoteId: 'a1' }),
        'apple'
      );
      expect(repo.reassignEntityId('e1', 'e2')).toBe(1);
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             VALUES ('bad', 'e2', 'gmail', 'gmail', 'g-bad', '{}', '', 1, 1, 1)`
        )
        .run();

      expect(() => repo.restoreReassignedEntityId('e2', 'e1')).not.toThrow();
      expect(repo.getByEntity('e1').map((r) => r.connector)).toEqual(['apple']);
    });

    it('stamps a row whose provenance is not a JSON object so undo can still restore it', () => {
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             VALUES ('scalar', 'e1', 'apple', 'apple', 'a-scalar', '{}', 'null', 1, 1, 1)`
        )
        .run();

      expect(repo.reassignEntityId('e1', 'e2')).toBe(1);
      expect(repo.restoreReassignedEntityId('e2', 'e1')).toBe(1);
      expect(repo.getByEntity('e1')).toHaveLength(1);
    });

    it('returns a chained-merge row to its original owner when undos run LIFO', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e3', 'Contact', 1)").run();
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'apple', remoteId: 'a1' }),
        'apple'
      );

      // e1 merged into e2, then e2 merged into e3.
      expect(repo.reassignEntityId('e1', 'e2')).toBe(1);
      expect(repo.reassignEntityId('e2', 'e3')).toBe(1);

      // Undo the merges newest-first.
      expect(repo.restoreReassignedEntityId('e3', 'e2')).toBe(1);
      expect(repo.restoreReassignedEntityId('e2', 'e1')).toBe(1);

      expect(repo.getByEntity('e1').map((r) => r.connector)).toEqual(['apple']);
      expect(repo.getByEntity('e2')).toHaveLength(0);
      expect(repo.getByEntity('e3')).toHaveLength(0);
    });
  });

  describe('getLiveByEntity / getLiveByEntities (DW-339)', () => {
    it('skips records a sync engine tombstoned and keeps the rest', () => {
      repo.upsert(
        makeInput({ remoteId: 'live', provenance: { deleted: false } }),
        'linkedin'
      );
      repo.upsert(
        makeInput({ remoteId: 'gone', provenance: { deleted: true } }),
        'linkedin'
      );
      repo.upsert(makeInput({ remoteId: 'plain', provenance: {} }), 'linkedin');

      const live = repo.getLiveByEntity('e1').map((r) => r.remoteId);

      expect(live.sort()).toEqual(['live', 'plain']);
      // getByEntity stays unfiltered (same-source checks read every record).
      expect(repo.getByEntity('e1')).toHaveLength(3);
    });

    it('keeps a record whose provenance is not valid JSON', () => {
      repo.upsert(makeInput({ remoteId: 'bad' }), 'linkedin');
      rawDb
        .prepare(`UPDATE contact_source_records SET provenance = 'not json'`)
        .run();

      expect(repo.getLiveByEntity('e1')).toHaveLength(1);
    });

    it('reads many entities at once, past one IN-list chunk', () => {
      repo.upsert(makeInput({ entityId: 'e1', remoteId: 'a' }), 'linkedin');
      repo.upsert(makeInput({ entityId: 'e2', remoteId: 'b' }), 'linkedin');
      const filler = Array.from({ length: 600 }, (_, i) => `none-${i}`);

      const records = repo.getLiveByEntities([...filler, 'e1', 'e2']);

      expect(records.map((r) => r.entityId).sort()).toEqual(['e1', 'e2']);
      expect(repo.getLiveByEntities([])).toEqual([]);
    });

    it('orders records by entity, then creation time, the same for one id or many (DW-345)', () => {
      repo.upsert(makeInput({ entityId: 'e2', remoteId: 'b' }), 'linkedin');
      repo.upsert(makeInput({ entityId: 'e1', remoteId: 'late' }), 'linkedin');
      repo.upsert(makeInput({ entityId: 'e1', remoteId: 'early' }), 'linkedin');
      rawDb
        .prepare(
          `UPDATE contact_source_records SET created_at = CASE remote_id
             WHEN 'early' THEN 100 WHEN 'late' THEN 200 ELSE 50 END`
        )
        .run();

      const many = repo.getLiveByEntities(['e2', 'e1']).map((r) => r.remoteId);
      const single = repo.getLiveByEntity('e1').map((r) => r.remoteId);

      expect(many).toEqual(['early', 'late', 'b']);
      expect(single).toEqual(['early', 'late']);
    });
  });

  describe('getBySourceConnector (Story 53.5 Task 2)', () => {
    it('returns every row for the connector, across entities', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'apple', remoteId: 'a1' }),
        'apple'
      );
      repo.upsert(
        makeInput({ entityId: 'e2', connector: 'apple', remoteId: 'a2' }),
        'apple'
      );
      repo.upsert(
        makeInput({ entityId: 'e1', connector: 'linkedin', remoteId: 'l1' }),
        'linkedin'
      );

      const appleRows = repo.getBySourceConnector('apple');
      expect(appleRows.map((r) => r.remoteId).sort()).toEqual(['a1', 'a2']);
      expect(appleRows.every((r) => r.connector === 'apple')).toBe(true);
    });

    it('returns an empty array when the connector has no rows', () => {
      expect(repo.getBySourceConnector('apple')).toEqual([]);
    });
  });

  describe('cross-connector write guard (AC5)', () => {
    it('throws CrossConnectorWriteError when connector does not match expectedConnector', () => {
      expect(() =>
        repo.upsert(makeInput({ connector: 'linkedin' }), 'gmail')
      ).toThrow(CrossConnectorWriteError);
    });

    it('throws CrossConnectorWriteError for an unrecognized connector value', () => {
      expect(() =>
        repo.upsert(
          makeInput({ connector: 'not-a-connector' as any }),
          'linkedin'
        )
      ).toThrow(CrossConnectorWriteError);
    });

    it('succeeds when connector matches expectedConnector', () => {
      expect(() =>
        repo.upsert(makeInput({ connector: 'gmail' }), 'gmail')
      ).not.toThrow();
    });
  });

  describe('cross-entity key guard (52.1 review)', () => {
    it('refuses to repoint an existing (connector, remote_id) row to a different entity', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', remoteId: 'shared-url' }),
        'linkedin'
      );
      expect(() =>
        repo.upsert(
          makeInput({ entityId: 'e2', remoteId: 'shared-url' }),
          'linkedin'
        )
      ).toThrow(SourceRecordEntityConflictError);
      // e1 keeps its record; e2 never stole the key.
      expect(repo.getByEntity('e1')).toHaveLength(1);
      expect(repo.getByEntity('e2')).toHaveLength(0);
    });

    it('still allows a same-entity re-capture to update the row in place', () => {
      repo.upsert(
        makeInput({ entityId: 'e1', remoteId: 'u', payload: { a: 1 } }),
        'linkedin'
      );
      expect(() =>
        repo.upsert(
          makeInput({ entityId: 'e1', remoteId: 'u', payload: { a: 2 } }),
          'linkedin'
        )
      ).not.toThrow();
      const rows = repo.getByEntity('e1');
      expect(rows).toHaveLength(1);
      expect((rows[0].payload as { a: number }).a).toBe(2);
    });
  });

  describe('non-mutation across connectors (AC3)', () => {
    it('upserting connector A does not alter an existing row for connector B on the same entity', () => {
      repo.upsert(
        makeInput({
          entityId: 'e1',
          connector: 'gmail',
          remoteId: 'gmail-remote-1',
          payload: { email: 'jane@example.com' },
        }),
        'gmail'
      );
      const before = repo.getByConnectorRemoteId('gmail', 'gmail-remote-1');

      repo.upsert(
        makeInput({
          entityId: 'e1',
          connector: 'linkedin',
          remoteId: 'li-remote-1',
          payload: { firstName: 'Jane' },
        }),
        'linkedin'
      );

      const after = repo.getByConnectorRemoteId('gmail', 'gmail-remote-1');
      expect(after).toEqual(before);
    });
  });

  describe('source scoping (Story 54.0 AC7)', () => {
    it('getBySource returns only that source, across entities', () => {
      repo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: 'a1',
          payload: { n: 1 },
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );
      repo.upsert(
        {
          entityId: 'e2',
          connector: 'apple',
          source: 'apple',
          remoteId: 'a2',
          payload: { n: 2 },
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );

      const rows = repo.getBySource('apple');
      expect(rows.map((r) => r.remoteId).sort()).toEqual(['a1', 'a2']);
      expect(repo.getBySource('outlook:acct-a')).toEqual([]);
    });

    it('does not collide when two sources share a remote id', () => {
      repo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: 'shared',
          payload: { side: 'apple' },
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );
      repo.upsert(
        {
          entityId: 'e2',
          connector: 'apple',
          source: 'apple-secondary',
          remoteId: 'shared',
          payload: { side: 'secondary' },
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );

      expect(repo.getBySourceRemoteId('apple', 'shared')?.payload).toEqual({
        side: 'apple',
      });
      expect(
        repo.getBySourceRemoteId('apple-secondary', 'shared')?.payload
      ).toEqual({ side: 'secondary' });
    });

    it('getBySourceRemoteId returns null for an unknown source', () => {
      expect(repo.getBySourceRemoteId('never-synced', 'x')).toBeNull();
    });

    it('getBySourceConnector still answers by provenance, spanning sources', () => {
      repo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: 'a1',
          payload: {},
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );
      repo.upsert(
        {
          entityId: 'e2',
          connector: 'apple',
          source: 'apple-secondary',
          remoteId: 'a2',
          payload: {},
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );

      // Provenance view spans both sources; the sync view does not.
      expect(repo.getBySourceConnector('apple')).toHaveLength(2);
      expect(repo.getBySource('apple')).toHaveLength(1);
    });
  });

  describe('Story 54.3 — live count, payload fields, photo pending', () => {
    const SRC = 'outlook:u1';

    function put(remoteId: string, payload: unknown, provenance: unknown = {}) {
      repo.upsert(
        makeInput({
          entityId: remoteId === 'r2' ? 'e2' : 'e1',
          connector: 'outlook',
          source: SRC,
          remoteId,
          payload,
          provenance,
        }),
        'outlook'
      );
    }

    function status(ident: string, remoteVersion: string | null, tomb = false) {
      rawDb
        .prepare(
          `INSERT INTO sync_status (source, ident, remote_version, tombstoned_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(SRC, ident, remoteVersion, tomb ? '2026-10-14' : null);
    }

    beforeEach(async () => {
      await upSyncStatus(rawDb);
    });

    it('countLiveBySource skips tombstoned rows and other sources', () => {
      put('r1', { a: 1 });
      put('r2', { a: 2 }, { deleted: true });
      repo.upsert(makeInput(), 'linkedin');

      expect(repo.countLiveBySource(SRC)).toBe(1);
      expect(repo.countLiveBySource('nothing')).toBe(0);
    });

    it('setPayloadFields sets and removes keys, leaving the rest; false for a missing row', () => {
      put('r1', { first_name: 'Ada', avatar_url: 'old' });

      expect(
        repo.setPayloadFields(SRC, 'r1', {
          photo_change_key: 'ck',
          avatar_url: undefined,
        })
      ).toBe(true);
      expect(repo.getBySourceRemoteId(SRC, 'r1')!.payload).toEqual({
        first_name: 'Ada',
        photo_change_key: 'ck',
      });
      expect(repo.setPayloadFields(SRC, 'missing', { x: 1 })).toBe(false);
    });

    it('setPayloadFields recovers a non-object payload to an object', () => {
      put('r1', ['not', 'an', 'object']);
      repo.setPayloadFields(SRC, 'r1', { photo_change_key: 'ck' });
      expect(repo.getBySourceRemoteId(SRC, 'r1')!.payload).toEqual({
        photo_change_key: 'ck',
      });
    });

    it('a live record is photo-pending while its photo_change_key differs from remote_version', () => {
      put('r1', { first_name: 'Ada' }); // never fetched
      put('r2', { first_name: 'Bob', photo_change_key: 'ck2' }); // up to date
      status('r1', 'ck1');
      status('r2', 'ck2');

      expect(repo.listPhotoPending(SRC, 10)).toEqual([
        { ident: 'r1', change_key: 'ck1' },
      ]);
      expect(repo.countPhotoPending(SRC)).toBe(1);

      rawDb
        .prepare('UPDATE sync_status SET remote_version = ? WHERE ident = ?')
        .run('ck2-new', 'r2');
      expect(
        repo
          .listPhotoPending(SRC, 10)
          .map((r) => r.ident)
          .sort((x, y) => x.localeCompare(y))
      ).toEqual(['r1', 'r2']);
      const one = repo.listPhotoPending(SRC, 1);
      expect(one).toHaveLength(1);
      expect(['r1', 'r2']).toContain(one[0].ident);
      expect(repo.listPhotoPending(SRC, -3)).toEqual([]);
    });

    it('a capped batch is not always the lowest idents: failing head rows cannot starve the backlog', () => {
      for (let i = 0; i < 30; i += 1) {
        const id = `p${String(i).padStart(2, '0')}`;
        repo.upsert(
          makeInput({
            entityId: 'e1',
            connector: 'outlook',
            source: SRC,
            remoteId: id,
          }),
          'outlook'
        );
        status(id, `ck-${id}`);
      }
      const lowest = ['p00', 'p01', 'p02', 'p03', 'p04'];
      const seen = new Set<string>();
      for (let run = 0; run < 20; run += 1) {
        for (const row of repo.listPhotoPending(SRC, 5)) seen.add(row.ident);
      }
      // Twenty batches of 5 out of 30: always the same lowest five would leave
      // 25 idents never offered (chance of that with random order: ~1e-100).
      expect([...seen].some((id) => !lowest.includes(id))).toBe(true);
      expect(seen.size).toBeGreaterThan(5);
    });

    it('never lists a tombstoned record, a tombstoned status row, a row without remote_version, or one without a status row', () => {
      put('r1', { first_name: 'Ada' }, { deleted: true });
      status('r1', 'ck1');
      put('r2', { first_name: 'Bob' });
      status('r2', 'ck2', true);
      repo.upsert(
        makeInput({
          entityId: 'e1',
          connector: 'outlook',
          source: SRC,
          remoteId: 'r3',
        }),
        'outlook'
      );
      status('r3', null);
      repo.upsert(
        makeInput({
          entityId: 'e1',
          connector: 'outlook',
          source: SRC,
          remoteId: 'r4',
        }),
        'outlook'
      );

      expect(repo.listPhotoPending(SRC, 10)).toEqual([]);
      expect(repo.countPhotoPending(SRC)).toBe(0);
    });
  });
});

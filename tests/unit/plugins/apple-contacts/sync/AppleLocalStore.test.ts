/**
 * Story 53.5 Task 5.5 -- AppleLocalStore over the real 52.1 raw layer
 * (in-memory sqlite, same pattern as
 * tests/unit/repositories/ContactSourceRecordRepository.test.ts).
 *
 * Proves AC4: per-container write (container_id + container_identifier),
 * no cross-connector mutation, no spread-merge, and tombstone-not-delete.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactSourceRecordRepository } from '../../../../../src/repositories/ContactSourceRecordRepository';
import { up as upContactSourceRecords } from '../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import {
  AppleLocalStore,
  isAppleSourceRecordTombstoned,
  type AppleEntityResolver,
} from '../../../../../src/plugins/apple-contacts/sync/AppleLocalStore';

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

/** A resolver that mints a fresh, deterministic entity row per never-seen ident. */
function makeFakeEntityResolver(rawDb: Database.Database): AppleEntityResolver {
  let counter = 0;
  return {
    async resolveEntityId(ident) {
      counter += 1;
      const entityId = `entity-${counter}-${ident}`;
      rawDb
        .prepare("INSERT INTO entities VALUES (?, 'Contact', 1)")
        .run(entityId);
      return entityId;
    },
  };
}

describe('AppleLocalStore (Story 53.5 Task 2, AC4)', () => {
  let rawDb: Database.Database;
  let repo: ContactSourceRecordRepository;
  let store: AppleLocalStore;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    // `entities` is a minimal FK-target stub (the real table lives in the
    // monolithic KG core migration); `contact_source_records` runs the REAL
    // 52.1 migration's up() so schema drift fails here instead of silently
    // diverging from production (test-debt review STRENGTHEN #3).
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
    `);
    await upContactSourceRecords(rawDb);
    await upSourceOnContactSourceRecords(rawDb);
    repo = new ContactSourceRecordRepository(makeDbAccess(rawDb));
    store = new AppleLocalStore(repo, makeFakeEntityResolver(rawDb));
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  it('write() stores container_id + container_identifier on the apple raw record', async () => {
    const written = await store.write({
      ident: 'c1',
      payload: {
        ident: 'c1',
        container_id: 'container-A',
        container_identifier: 'c1',
        first_name: 'Ann',
      },
    });

    expect(written.ident).toBe('c1');
    const row = repo.getByConnectorRemoteId('apple', 'c1');
    expect(row).not.toBeNull();
    expect(row?.connector).toBe('apple');
    expect(row?.payload).toMatchObject({
      container_id: 'container-A',
      container_identifier: 'c1',
    });
  });

  it('list() returns every non-tombstoned apple record, keyed by ident', async () => {
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });
    await store.write({
      ident: 'c2',
      payload: { ident: 'c2', first_name: 'Bob' },
    });

    const records = store.list().sort((a, b) => (a.ident < b.ident ? -1 : 1));
    expect(records.map((r) => r.ident)).toEqual(['c1', 'c2']);
  });

  it('a second write() for the same ident replaces the payload in place (no duplicate row)', async () => {
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Annie' },
    });

    const rows = rawDb
      .prepare("SELECT * FROM contact_source_records WHERE connector = 'apple'")
      .all() as any[];
    expect(rows).toHaveLength(1);
    expect(store.read('c1')?.payload).toMatchObject({ first_name: 'Annie' });
  });

  it('never spread-merges an update onto the existing payload -- a write fully replaces it', async () => {
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann', last_name: 'Lee' },
    });
    // The incoming payload omits last_name -- a correct connector translation
    // (Apple's per-container record IS the full current state) must not
    // resurrect the old last_name via `{...incoming, ...existing}`.
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });

    expect(store.read('c1')?.payload).toEqual({
      ident: 'c1',
      first_name: 'Ann',
    });
  });

  it('tombstone() marks the row deleted without removing it (no silent row removal)', async () => {
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });
    await store.tombstone('c1');

    expect(store.read('c1')).toBeUndefined();
    expect(store.list()).toEqual([]);

    const row = repo.getByConnectorRemoteId('apple', 'c1');
    expect(row).not.toBeNull(); // still physically present
    expect(isAppleSourceRecordTombstoned(row!)).toBe(true);
    expect(row?.payload).toMatchObject({ first_name: 'Ann' }); // last-known payload kept
  });

  it('write() after tombstone() clears the delete marker so list()/read() see the ident again', async () => {
    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });
    await store.tombstone('c1');
    expect(store.read('c1')).toBeUndefined();

    await store.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });

    expect(
      isAppleSourceRecordTombstoned(repo.getByConnectorRemoteId('apple', 'c1')!)
    ).toBe(false);
    expect(store.read('c1')?.payload).toMatchObject({ first_name: 'Ann' });
    expect(store.list().map((r) => r.ident)).toEqual(['c1']);
  });

  it('tombstone() on a never-written ident is a no-op (never fabricates a row)', async () => {
    await store.tombstone('never-existed');
    expect(repo.getByConnectorRemoteId('apple', 'never-existed')).toBeNull();
  });

  it("writing the apple connector never mutates another connector's row for the same entity (AC4 non-mutation)", async () => {
    const entityId = 'shared-entity';
    rawDb
      .prepare("INSERT INTO entities VALUES (?, 'Contact', 1)")
      .run(entityId);
    repo.upsert(
      {
        entityId,
        connector: 'linkedin',
        source: 'linkedin',
        remoteId: 'li-1',
        payload: { linkedin_url: 'https://linkedin.com/in/x' },
        provenance: { source: 'linkedin' },
        observedAt: Date.now(),
      },
      'linkedin'
    );

    // Route the apple write to the SAME entity by pre-seeding its resolver
    // -- simulate a prior sighting.
    const sharedResolver: AppleEntityResolver = {
      async resolveEntityId() {
        return entityId;
      },
    };
    const sharedStore = new AppleLocalStore(repo, sharedResolver);
    await sharedStore.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });

    const linkedinRow = repo.getByConnectorRemoteId('linkedin', 'li-1');
    expect(linkedinRow?.payload).toEqual({
      linkedin_url: 'https://linkedin.com/in/x',
    });
  });

  it('records every entity it writes or newly tombstones in the touched set (DW-302)', async () => {
    const touched = new Set<string>();
    const tracking = new AppleLocalStore(
      repo,
      makeFakeEntityResolver(rawDb),
      'apple',
      touched
    );

    await tracking.write({ ident: 'c1', payload: { ident: 'c1' } });
    const [entityId] = [...touched];
    expect(entityId).toBeDefined();

    touched.clear();
    await tracking.write({
      ident: 'c1',
      payload: { ident: 'c1', first_name: 'Ann' },
    });
    expect([...touched]).toEqual([entityId]);

    touched.clear();
    await tracking.tombstone('c1');
    expect([...touched]).toEqual([entityId]);

    // Re-tombstoning an already-tombstoned row changes nothing.
    touched.clear();
    await tracking.tombstone('c1');
    await tracking.tombstone('never-written');
    expect(touched.size).toBe(0);
  });

  describe('source binding (Story 54.0 AC6)', () => {
    it('exposes the source it was constructed with', () => {
      const scoped = new AppleLocalStore(
        repo,
        makeFakeEntityResolver(rawDb),
        'apple'
      );
      expect(scoped.source).toBe('apple');
    });

    it('defaults to the apple source when none is supplied', () => {
      const scoped = new AppleLocalStore(repo, makeFakeEntityResolver(rawDb));
      expect(scoped.source).toBe('apple');
    });

    it('does not see records belonging to another source', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      repo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple-secondary',
          remoteId: 'other',
          payload: { first_name: 'Hidden' },
          provenance: {},
          observedAt: 1,
        },
        'apple'
      );

      expect(store.list()).toEqual([]);
      expect(store.read('other')).toBeUndefined();
    });

    it('writes carry its own source', async () => {
      const scoped = new AppleLocalStore(
        repo,
        makeFakeEntityResolver(rawDb),
        'apple'
      );
      await scoped.write({ ident: 'a1', payload: { first_name: 'Ada' } });

      expect(repo.getBySourceRemoteId('apple', 'a1')).not.toBeNull();
      expect(repo.getBySourceRemoteId('apple-secondary', 'a1')).toBeNull();
    });
  });
});

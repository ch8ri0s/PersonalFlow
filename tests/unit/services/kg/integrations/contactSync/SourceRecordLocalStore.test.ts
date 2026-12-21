// SPDX-License-Identifier: EUPL-1.2
/**
 * SourceRecordLocalStore — Story 54.2: the engine's LocalStore over the raw
 * source-record layer, scoped to ONE source and stamped with its provenance
 * connector. Real in-memory SQLite (real migrations).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import {
  SourceRecordLocalStore,
  isSourceRecordTombstoned,
  stripPhotoKeys,
  type ContactSyncEntityResolver,
} from '../../../../../../src/services/kg/integrations/contactSync/SourceRecordLocalStore';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { contentHash } from '../../../../../../src/services/kg/sync/contentHash';
import {
  createContactSyncTestDb,
  type ContactSyncTestDb,
} from './contactSyncTestDb';

const SOURCE = 'outlook:user-1';

describe('SourceRecordLocalStore', () => {
  let fixture: ContactSyncTestDb;
  let repo: ContactSourceRecordRepository;
  let resolver: ContactSyncEntityResolver & {
    resolveEntityId: ReturnType<typeof vi.fn>;
  };
  let store: SourceRecordLocalStore;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
    fixture.rawDb.exec(
      "INSERT INTO entities (id, type) VALUES ('e1', 'Contact'), ('e2', 'Contact')"
    );
    repo = new ContactSourceRecordRepository(fixture.db);
    resolver = { resolveEntityId: vi.fn(async () => 'e1') };
    store = new SourceRecordLocalStore({
      sourceRecordRepo: repo,
      entityResolver: resolver,
      connector: 'outlook',
      source: SOURCE,
      now: () => 1_700_000_000_000,
    });
  });

  afterEach(() => {
    fixture.rawDb.close();
    vi.restoreAllMocks();
  });

  it('exposes its source for the engine’s scope assertion', () => {
    expect(store.source).toBe(SOURCE);
  });

  it('write provisions the entity once, stores connector + source + provenance, versions by content hash', async () => {
    const payload = { ident: 'g1', first_name: 'Ada' };

    const written = await store.write({ ident: 'g1', payload });

    expect(written).toEqual({
      ident: 'g1',
      version: contentHash(payload),
      payload,
    });
    const row = repo.getBySourceRemoteId(SOURCE, 'g1')!;
    expect(row).toMatchObject({
      entityId: 'e1',
      connector: 'outlook',
      source: SOURCE,
      payload,
      provenance: {
        source: 'outlook',
        method: 'sync-engine',
        observed_at: 1_700_000_000_000,
      },
    });

    // A rewrite reuses the row's entity — the resolver is not asked again.
    await store.write({
      ident: 'g1',
      payload: { ident: 'g1', first_name: 'A.' },
    });
    expect(resolver.resolveEntityId).toHaveBeenCalledTimes(1);
    expect(repo.getBySourceRemoteId(SOURCE, 'g1')!.payload).toEqual({
      ident: 'g1',
      first_name: 'A.',
    });
  });

  it('list/read see only this source, and never tombstoned rows', async () => {
    await store.write({
      ident: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });
    await store.write({
      ident: 'g2',
      payload: { ident: 'g2', first_name: 'Bob' },
    });
    // Another account of the same connector: a different delta stream.
    repo.upsert(
      {
        entityId: 'e2',
        connector: 'outlook',
        source: 'outlook:user-2',
        remoteId: 'g1',
        payload: { ident: 'g1', first_name: 'Other' },
        provenance: {},
        observedAt: 1,
      },
      'outlook'
    );

    await store.tombstone('g2');

    expect(store.list().map((r) => r.ident)).toEqual(['g1']);
    expect(store.read('g1')?.payload).toMatchObject({ first_name: 'Ada' });
    expect(store.read('g2')).toBeUndefined();
    expect(store.read('missing')).toBeUndefined();
  });

  it('tombstone keeps the row and its last payload, marking provenance deleted', async () => {
    await store.write({
      ident: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });

    await store.tombstone('g1');

    const row = repo.getBySourceRemoteId(SOURCE, 'g1')!;
    expect(row.payload).toEqual({ ident: 'g1', first_name: 'Ada' });
    expect(row.provenance).toMatchObject({
      method: 'sync-engine-tombstone',
      deleted: true,
    });
    expect(isSourceRecordTombstoned(row)).toBe(true);
  });

  it('tombstone of an unknown ident never fabricates a row', async () => {
    await store.tombstone('ghost');
    expect(repo.getBySource(SOURCE)).toEqual([]);
  });

  it('a write after a tombstone revives the same row on the same entity', async () => {
    await store.write({
      ident: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });
    await store.tombstone('g1');

    await store.write({
      ident: 'g1',
      payload: { ident: 'g1', first_name: 'Ada' },
    });

    expect(store.read('g1')).toBeDefined();
    expect(repo.getBySource(SOURCE)).toHaveLength(1);
    expect(resolver.resolveEntityId).toHaveBeenCalledTimes(1);
  });

  describe('photo keys never reach change detection (Story 54.3)', () => {
    const content = { ident: 'g1', first_name: 'Ada' };

    async function withPhoto() {
      await store.write({ ident: 'g1', payload: content });
      repo.setPayloadFields(SOURCE, 'g1', {
        avatar_url: 'data:image/jpeg;base64,AAA',
        photo_change_key: 'ck-1',
      });
    }

    it('list and read hand the engine the payload without avatar_url / photo_change_key, versioned on content only', async () => {
      await withPhoto();

      const expected = {
        ident: 'g1',
        version: contentHash(content),
        payload: content,
      };
      expect(store.list()).toEqual([expected]);
      expect(store.read('g1')).toEqual(expected);
    });

    it('write carries the stored photo keys over into the persisted payload, but returns them stripped', async () => {
      await withPhoto();
      const updated = { ident: 'g1', first_name: 'Adele' };

      const written = await store.write({ ident: 'g1', payload: updated });

      expect(written).toEqual({
        ident: 'g1',
        version: contentHash(updated),
        payload: updated,
      });
      expect(repo.getBySourceRemoteId(SOURCE, 'g1')!.payload).toEqual({
        ...updated,
        avatar_url: 'data:image/jpeg;base64,AAA',
        photo_change_key: 'ck-1',
      });
    });

    it('write ignores photo keys a connector payload might carry', async () => {
      const written = await store.write({
        ident: 'g2',
        payload: { ident: 'g2', first_name: 'Bob', avatar_url: 'http://x' },
      });

      expect(written.payload).toEqual({ ident: 'g2', first_name: 'Bob' });
      expect(repo.getBySourceRemoteId(SOURCE, 'g2')!.payload).toEqual({
        ident: 'g2',
        first_name: 'Bob',
      });
    });

    it('a tombstone keeps the stored photo with the last-known payload', async () => {
      await withPhoto();
      await store.tombstone('g1');
      expect(repo.getBySourceRemoteId(SOURCE, 'g1')!.payload).toMatchObject({
        avatar_url: 'data:image/jpeg;base64,AAA',
      });
    });

    it('stripPhotoKeys returns the same object when there is nothing to strip', () => {
      expect(stripPhotoKeys(content)).toBe(content);
      expect(stripPhotoKeys({ ...content, photo_change_key: 'k' })).toEqual(
        content
      );
    });
  });
});

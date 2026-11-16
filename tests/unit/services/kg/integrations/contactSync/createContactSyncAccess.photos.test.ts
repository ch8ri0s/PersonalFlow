// SPDX-License-Identifier: EUPL-1.2
/**
 * createContactSyncAccess — Story 54.3 host helpers over real in-memory
 * SQLite (real migrations): the live-record count, the photo-pending rule
 * (`photo_change_key` vs `sync_status.remote_version`), the fill-only photo
 * store (downscaled through the injected port, carried over on later
 * writes), the one-shot `kg:change` after a photo pass, the read-only
 * health counters, and — the hash-exclusion proof — that an engine run after
 * `setPhoto` sees no change: nothing applied, nothing uploaded.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import {
  createContactSyncAccess,
  type ContactSyncAccess,
} from '../../../../../../src/services/kg/integrations/contactSync/createContactSyncAccess';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { SyncConflictRepository } from '../../../../../../src/repositories/SyncConflictRepository';
import { SyncStatusRepository } from '../../../../../../src/repositories/SyncStatusRepository';
import type { ConnectorEvent } from '../../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from '../../sync/fakes/FakeConnector';
import {
  createContactSyncTestDb,
  makeRecordingContactCreator,
  type ContactSyncTestDb,
} from './contactSyncTestDb';

const SOURCE = 'outlook:user-1';
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff]);
const DATA_URI = 'data:image/jpeg;base64,small';

function contact(
  ident: string,
  first_name: string,
  version = `ck-${ident}`
): ConnectorEvent {
  return {
    kind: 'updated',
    ident,
    remoteRef: 'default',
    remoteVersion: version,
    payload: { ident, first_name },
  };
}

describe('createContactSyncAccess — photos and health (Story 54.3)', () => {
  let fixture: ContactSyncTestDb;
  let emit: ReturnType<typeof vi.fn>;
  let toJpegDataUri: ReturnType<typeof vi.fn>;
  let access: ContactSyncAccess;
  let lastConnector: FakeConnector | null;

  async function runWith(events: ConnectorEvent[], newToken = 'cursor') {
    return access.runSync({
      source: SOURCE,
      makeConnector: () => {
        lastConnector = new FakeConnector(SOURCE, { events, newToken });
        return lastConnector;
      },
    });
  }

  function payloadOf(ident: string): Record<string, unknown> {
    return new ContactSourceRecordRepository(fixture.db).getBySourceRemoteId(
      SOURCE,
      ident
    )!.payload as Record<string, unknown>;
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
    emit = vi.fn();
    toJpegDataUri = vi.fn(() => DATA_URI);
    lastConnector = null;
    access = createContactSyncAccess({
      db: fixture.db,
      contactCreator: makeRecordingContactCreator(fixture.rawDb).contactCreator,
      connector: 'outlook',
      entitySource: 'outlook',
      graphChangePort: { emit },
      toJpegDataUri,
    });
  });

  afterEach(() => {
    fixture.rawDb.close();
    vi.restoreAllMocks();
  });

  it('counts live records only (a tombstone is not live)', async () => {
    await runWith([contact('a', 'Ada'), contact('b', 'Bob')]);
    expect(access.liveRecordCount(SOURCE)).toBe(2);

    await runWith([{ kind: 'deleted', ident: 'b' }]);
    expect(access.liveRecordCount(SOURCE)).toBe(1);
  });

  it('a created contact is photo-pending under its engine remote_version, capped by `limit`', async () => {
    await runWith([contact('b', 'Bob'), contact('a', 'Ada')]);

    expect(access.listPhotoPending(SOURCE, 50)).toHaveLength(2);
    expect(access.listPhotoPending(SOURCE, 50)).toEqual(
      expect.arrayContaining([
        { ident: 'a', change_key: 'ck-a' },
        { ident: 'b', change_key: 'ck-b' },
      ])
    );
    expect(access.listPhotoPending(SOURCE, 1)).toHaveLength(1);
    expect(access.getHealth(SOURCE).photos_pending).toBe(2);
  });

  it('setPhoto stores the downscaled data URI and the change key; the record is no longer pending', async () => {
    await runWith([contact('a', 'Ada')]);

    expect(access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO)).toBe(true);

    expect(toJpegDataUri).toHaveBeenCalledWith(PHOTO);
    expect(payloadOf('a')).toMatchObject({
      first_name: 'Ada',
      avatar_url: DATA_URI,
      photo_change_key: 'ck-a',
    });
    expect(access.listPhotoPending(SOURCE, 50)).toEqual([]);
  });

  it('a 404 (null bytes) records the change key without an avatar, and is not refetched until the changeKey changes', async () => {
    await runWith([contact('a', 'Ada')]);

    expect(access.setPhoto(SOURCE, 'a', 'ck-a', null)).toBe(false);
    expect(payloadOf('a')).not.toHaveProperty('avatar_url');
    expect(payloadOf('a').photo_change_key).toBe('ck-a');
    expect(access.listPhotoPending(SOURCE, 50)).toEqual([]);

    // The contact changes in Outlook: a new changeKey makes it pending again.
    await runWith([contact('a', 'Adele', 'ck-a-2')]);
    expect(access.listPhotoPending(SOURCE, 50)).toEqual([
      { ident: 'a', change_key: 'ck-a-2' },
    ]);
  });

  it('a photo removed in Outlook (404 after a stored photo) clears the avatar and reports a change', async () => {
    await runWith([contact('a', 'Ada')]);
    access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO);

    expect(access.setPhoto(SOURCE, 'a', 'ck-a-2', null)).toBe(true);
    expect(payloadOf('a')).not.toHaveProperty('avatar_url');
  });

  it('undecodable bytes are recorded as "no photo"; a throwing encoder is logged, never the bytes', async () => {
    await runWith([contact('a', 'Ada'), contact('b', 'Bob')]);
    toJpegDataUri.mockReturnValueOnce(null).mockImplementationOnce(() => {
      throw new Error('decode failed');
    });

    expect(access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO)).toBe(false);
    expect(access.setPhoto(SOURCE, 'b', 'ck-b', PHOTO)).toBe(false);
    expect(payloadOf('a')).not.toHaveProperty('avatar_url');
    expect(payloadOf('b').photo_change_key).toBe('ck-b');
  });

  it('without an encoder every photo is recorded as absent', async () => {
    const bare = createContactSyncAccess({
      db: fixture.db,
      contactCreator: makeRecordingContactCreator(fixture.rawDb).contactCreator,
      connector: 'outlook',
      entitySource: 'outlook',
    });
    await runWith([contact('a', 'Ada')]);
    expect(bare.setPhoto(SOURCE, 'a', 'ck-a', PHOTO)).toBe(false);
    expect(payloadOf('a')).not.toHaveProperty('avatar_url');
  });

  it('never stores a photo on a missing or tombstoned record, and a tombstone is never pending', async () => {
    await runWith([contact('a', 'Ada'), contact('b', 'Bob')]);
    access.setPhoto(SOURCE, 'b', 'ck-b', null);
    await runWith([{ kind: 'deleted', ident: 'a' }]);

    expect(access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO)).toBe(false);
    expect(access.setPhoto(SOURCE, 'nobody', 'ck', PHOTO)).toBe(false);
    expect(access.listPhotoPending(SOURCE, 50)).toEqual([]);
  });

  it('a failed import is never photo-pending (no record, no remote_version)', async () => {
    const refusing = createContactSyncAccess({
      db: fixture.db,
      contactCreator: makeRecordingContactCreator(fixture.rawDb, {
        refuse: ['Zed'],
      }).contactCreator,
      connector: 'outlook',
      entitySource: 'outlook',
    });
    const summary = await refusing.runSync({
      source: SOURCE,
      makeConnector: () =>
        new FakeConnector(SOURCE, { events: [contact('z', 'Zed')] }),
    });

    expect(summary.failed).toBe(1);
    expect(refusing.listPhotoPending(SOURCE, 50)).toEqual([]);
  });

  it('hash exclusion: after setPhoto, an engine run with the same contact applies nothing and never uploads', async () => {
    await runWith([contact('a', 'Ada')]);
    access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO);
    emit.mockClear();

    // A replay of the same contact (and an empty incremental run).
    const replay = await runWith([contact('a', 'Ada')]);
    const quiet = await runWith([]);

    for (const summary of [replay, quiet]) {
      expect(summary).toMatchObject({ applied: 0, conflicts: 0, failed: 0 });
    }
    expect(lastConnector!.uploads).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
    expect(payloadOf('a').avatar_url).toBe(DATA_URI);
  });

  it('a remote update replaces the content but carries the stored photo over; the engine never sees avatar_url', async () => {
    await runWith([contact('a', 'Ada')]);
    access.setPhoto(SOURCE, 'a', 'ck-a', PHOTO);

    const summary = await runWith([contact('a', 'Adele', 'ck-a-2')]);

    expect(summary.applied).toBe(1);
    expect(payloadOf('a')).toMatchObject({
      first_name: 'Adele',
      avatar_url: DATA_URI,
      photo_change_key: 'ck-a',
    });
    // Pending again under the new changeKey (the photo may have changed).
    expect(access.listPhotoPending(SOURCE, 50)).toEqual([
      { ident: 'a', change_key: 'ck-a-2' },
    ]);
  });

  it('notifyPhotosStored announces once when something was stored, never for zero', () => {
    access.notifyPhotosStored(SOURCE, 0);
    expect(emit).not.toHaveBeenCalled();

    access.notifyPhotosStored(SOURCE, 3);
    // One announcement per type the run can touch, synthetic connector id.
    expect(emit.mock.calls).toEqual([
      [
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['outlook-sync'],
        },
      ],
      [
        {
          entity_type: 'Company',
          operation: 'updated',
          entity_ids: ['outlook-sync'],
        },
      ],
    ]);
  });

  it('getHealth reads the cursor, completion time, open conflicts, quarantine and photo backlog of this source', async () => {
    expect(access.getHealth(SOURCE)).toEqual({
      last_completed_at: null,
      cursor: null,
      open_conflicts: 0,
      quarantined: 0,
      photos_pending: 0,
    });

    await runWith([contact('a', 'Ada')], 'cursor-7');
    new SyncConflictRepository(fixture.db).upsertOpen({
      source: SOURCE,
      ident: 'a',
      base: null,
      local: { first_name: 'Ada' },
      remote: { first_name: 'Adele' },
      localVersion: 'lv',
      remoteVersion: 'rv',
    });
    const status = new SyncStatusRepository(fixture.db);
    status.markQuarantined(SOURCE, 'a');

    const health = access.getHealth(SOURCE);
    expect(health).toMatchObject({
      cursor: 'cursor-7',
      open_conflicts: 1,
      quarantined: 1,
      photos_pending: 1,
    });
    expect(Number.isNaN(Date.parse(health.last_completed_at!))).toBe(false);
  });

  it('refuses a source outside the bound connector', () => {
    for (const call of [
      () => access.liveRecordCount('apple'),
      () => access.listPhotoPending('gmail:x', 5),
      () => access.setPhoto('outlook:', 'a', 'k', null),
      () => access.notifyPhotosStored('linkedin:x', 1),
      () => access.getHealth('apple:x'),
    ]) {
      expect(call).toThrow(/outside the "outlook:" scope/);
    }
  });
});

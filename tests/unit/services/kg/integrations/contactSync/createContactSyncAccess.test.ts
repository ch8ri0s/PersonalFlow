// SPDX-License-Identifier: EUPL-1.2
/**
 * createContactSyncAccess — Story 54.2 host composition of the frozen
 * SyncEngine: scope guard, records land in the raw layer under the bound
 * connector, the cursor is handed to the connector factory and saved only
 * when the engine returns one, the kg:change rule, and `onFirstSync` firing
 * exactly once. Real in-memory SQLite (real migrations).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import { createContactSyncAccess } from '../../../../../../src/services/kg/integrations/contactSync/createContactSyncAccess';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { SyncCursorStore } from '../../../../../../src/repositories/SyncCursorStore';
import type { ConnectorEvent } from '../../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from '../../sync/fakes/FakeConnector';
import {
  createContactSyncTestDb,
  makeRecordingContactCreator,
  type ContactSyncTestDb,
} from './contactSyncTestDb';

const SOURCE = 'outlook:user-1';

function created(ident: string, first_name: string): ConnectorEvent {
  return {
    kind: 'updated',
    ident,
    remoteRef: 'default',
    remoteVersion: `ck-${ident}-${first_name}`,
    payload: { ident, first_name },
  };
}

describe('createContactSyncAccess', () => {
  let fixture: ContactSyncTestDb;
  let recorder: ReturnType<typeof makeRecordingContactCreator>;
  let emit: ReturnType<typeof vi.fn>;
  let onFirstSync: ReturnType<typeof vi.fn>;

  function access() {
    return createContactSyncAccess({
      db: fixture.db,
      // `Zed` can never be provisioned: its item fails, holding the cursor.
      contactCreator: recorder.contactCreator,
      connector: 'outlook',
      entitySource: 'outlook',
      graphChangePort: { emit },
      onFirstSync,
    });
  }

  /** Runs once with a FakeConnector scripted with `events` + `newToken`. */
  async function runWith(
    events: ConnectorEvent[],
    newToken: string | undefined,
    seen: Array<string | null> = []
  ) {
    return access().runSync({
      source: SOURCE,
      makeConnector: (cursor) => {
        seen.push(cursor);
        return new FakeConnector(SOURCE, { events, newToken });
      },
    });
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
    recorder = makeRecordingContactCreator(fixture.rawDb, { refuse: ['Zed'] });
    emit = vi.fn();
    onFirstSync = vi.fn(async () => {});
  });

  afterEach(() => {
    fixture.rawDb.close();
    vi.restoreAllMocks();
  });

  it('writes the run into the raw layer under the bound connector and this source', async () => {
    const summary = await runWith(
      [created('g1', 'Ada'), created('g2', 'Bob')],
      'cursor-1'
    );

    expect(summary.applied).toBe(2);
    const rows = new ContactSourceRecordRepository(fixture.db).getBySource(
      SOURCE
    );
    expect(rows.map((r) => [r.remoteId, r.connector, r.source]).sort()).toEqual(
      [
        ['g1', 'outlook', SOURCE],
        ['g2', 'outlook', SOURCE],
      ]
    );
    expect(recorder.created.map((c) => c.data.source)).toEqual([
      'outlook',
      'outlook',
    ]);
    // Each raw record hangs off the contact the workflow created for it.
    expect(rows.map((r) => r.entityId).sort()).toEqual([
      'entity-1',
      'entity-2',
    ]);
  });

  it('hands the stored cursor to the factory and saves the new one only when the engine returns it', async () => {
    const seen: Array<string | null> = [];
    await runWith([created('g1', 'Ada')], 'cursor-1', seen);
    await runWith([], 'cursor-2', seen);
    // A failing item makes the engine withhold the cursor.
    const failed = await runWith([created('g9', 'Zed')], 'cursor-3', seen);
    await runWith([], 'cursor-4', seen);

    expect(failed.failed).toBe(1);
    expect(failed.newToken).toBeUndefined();
    expect(seen).toEqual([null, 'cursor-1', 'cursor-2', 'cursor-2']);
    expect(new SyncCursorStore(fixture.db).load(SOURCE)).toBe('cursor-4');
    const completedAt = access().lastCompletedAt(SOURCE)!;
    expect(new Date(completedAt).toISOString()).toBe(completedAt);
  });

  it('lastCompletedAt is the ISO time of the last cursor-saving run, and advances with it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-09T08:00:00.000Z'));
      await runWith([created('g1', 'Ada')], 'cursor-1');
      expect(access().lastCompletedAt(SOURCE)).toBe('2026-10-09T08:00:00.000Z');

      vi.setSystemTime(new Date('2026-10-09T09:30:00.000Z'));
      await runWith([], 'cursor-2');
      expect(access().lastCompletedAt(SOURCE)).toBe('2026-10-09T09:30:00.000Z');

      // A run whose item fails saves no cursor, so the time stays put.
      vi.setSystemTime(new Date('2026-10-09T10:00:00.000Z'));
      await runWith([created('g9', 'Zed')], 'cursor-3');
      expect(access().lastCompletedAt(SOURCE)).toBe('2026-10-09T09:30:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('announces contacts and companies only when the run applied something', async () => {
    await runWith([created('g1', 'Ada')], 'cursor-1');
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

    await runWith([created('g1', 'Ada')], 'cursor-2'); // unchanged → REFRESH
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('a failing graph-change listener never fails the run', async () => {
    emit.mockImplementation(() => {
      throw new Error('no window');
    });
    await expect(runWith([created('g1', 'Ada')], 'c1')).resolves.toMatchObject({
      applied: 1,
    });
  });

  it('onFirstSync fires once: no cursor before, a cursor saved, changes applied', async () => {
    await runWith([created('g1', 'Ada')], 'cursor-1');
    await runWith([created('g2', 'Bob')], 'cursor-2');

    await vi.waitFor(() => expect(onFirstSync).toHaveBeenCalledTimes(1));
    expect(onFirstSync).toHaveBeenCalledWith(SOURCE);
  });

  it('onFirstSync waits for a first run that both saves a cursor and applies changes', async () => {
    await runWith([], 'cursor-empty-account'); // saved, applied 0
    await runWith([created('g1', 'Ada')], undefined); // applied, no cursor
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onFirstSync).not.toHaveBeenCalled();
  });

  it('a first run that applies changes but saves no cursor does not start onFirstSync', async () => {
    // `Zed` fails, so the engine withholds the cursor although `g1` applied.
    const summary = await runWith(
      [created('g1', 'Ada'), created('g9', 'Zed')],
      'cursor-1'
    );
    expect(summary.applied).toBe(1);
    expect(summary.newToken).toBeUndefined();
    // The connector itself had no cursor to hand over either.
    await runWith([created('g2', 'Bob')], undefined);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(new SyncCursorStore(fixture.db).load(SOURCE)).toBeNull();
    expect(onFirstSync).not.toHaveBeenCalled();
  });

  it('onFirstSync is fire-and-forget: the run resolves before it settles, and its failure is swallowed', async () => {
    let release!: () => void;
    onFirstSync.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          release = () => reject(new Error('sweep crashed'));
        })
    );

    const summary = await runWith([created('g1', 'Ada')], 'cursor-1');

    expect(summary.applied).toBe(1);
    await vi.waitFor(() => expect(onFirstSync).toHaveBeenCalledTimes(1));
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('only a run with no cursor yet skips the per-contact duplicate scan; contacts created on a later run get it', async () => {
    // First sync, but `Zed` fails: no cursor is saved …
    await runWith([created('g1', 'Ada'), created('g9', 'Zed')], 'cursor-1');
    // … so the retry is still a first-sync run, and it saves the cursor.
    await runWith([created('g2', 'Bob')], 'cursor-2');
    // Any run after that is a later run.
    await runWith([created('g3', 'Cy')], 'cursor-3');

    const scanFlags = recorder.requests.map((request) => [
      request.contact_data.first_name,
      request.skip_deduplication,
      request.background_duplicate_check,
    ]);
    expect(scanFlags).toEqual([
      ['Ada', true, false],
      ['Zed', true, false],
      ['Bob', true, false],
      ['Cy', true, true],
    ]);
  });

  it('refuses a source outside the bound connector scope', async () => {
    const sync = access();
    for (const source of [
      'apple',
      'gmail:x',
      'outlook',
      'outlook:',
      'outlookx:1',
    ]) {
      await expect(
        sync.runSync({
          source,
          makeConnector: () => new FakeConnector(source),
        })
      ).rejects.toThrow(/outside the "outlook:" scope/);
      expect(() => sync.lastCompletedAt(source)).toThrow();
    }
  });

  it('the engine refuses a connector whose source differs from the request', async () => {
    await expect(
      access().runSync({
        source: SOURCE,
        makeConnector: () => new FakeConnector('outlook:someone-else'),
      })
    ).rejects.toThrow(/Sync source mismatch/);
    expect(new SyncCursorStore(fixture.db).load(SOURCE)).toBeNull();
  });

  it('a removal tombstones the raw record (kept, provenance.deleted)', async () => {
    await runWith([created('g1', 'Ada'), created('anchor', 'Ann')], 'cursor-1');

    await runWith([{ kind: 'deleted', ident: 'g1' }], 'cursor-2');

    const row = new ContactSourceRecordRepository(
      fixture.db
    ).getBySourceRemoteId(SOURCE, 'g1')!;
    expect(row.payload).toMatchObject({ first_name: 'Ada' });
    expect(row.provenance).toMatchObject({ deleted: true });
  });
});

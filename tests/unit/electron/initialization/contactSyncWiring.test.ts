// SPDX-License-Identifier: EUPL-1.2
/**
 * contactSyncWiring — Story 54.2 composition root: only plugins that own a
 * contact delta stream get `contactSync`; a changing run announces itself
 * through the composition root's `GraphChangePort` (Story 80.3); a source's first sync runs the historical dedup sweep once
 * under the shared dedup job slot, and steps aside — never aborting — when a
 * sweep is already active.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mockEncode = vi.fn((_bytes: Uint8Array) => 'data:image/jpeg;base64,X');
vi.mock('../../../../src/electron/initialization/contactPhotoEncoder', () => ({
  toJpegDataUri: (bytes: Uint8Array) => mockEncode(bytes),
}));

import {
  buildContactSyncAccess,
  runFirstSyncDedupSweep,
  setContactSyncSweepRunner,
  type HistoricalSweepRunner,
} from '../../../../src/electron/initialization/contactSyncWiring';
import {
  beginDedupJob,
  cancelDedupJobs,
  endDedupJob,
  isDedupJobActive,
} from '../../../../src/electron/handlers/migrated/dedupJobControllers';
import { logger } from '../../../../src/utils/logger';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import { FakeConnector } from '../../services/kg/sync/fakes/FakeConnector';
import {
  createContactSyncTestDb,
  makeRecordingContactCreator,
  type ContactSyncTestDb,
} from '../../services/kg/integrations/contactSync/contactSyncTestDb';
import { dedupCheckChangeId } from '../../../../src/shared/duplicateQueueChange';

function makeRunner(): HistoricalSweepRunner & {
  runHistoricalSweep: ReturnType<typeof vi.fn>;
} {
  return {
    runHistoricalSweep: vi.fn(async () => ({
      success: true,
      data: {
        scanned: 2,
        queued: 0,
        autoMerged: 1,
        skippedKeepSeparate: 0,
        truncatedCandidates: 0,
        cancelled: false,
      },
    })),
  };
}

let port: RecordingGraphChangePort;

beforeEach(async () => {
  vi.clearAllMocks();
  port = createRecordingGraphChangePort();
  // The job registry is module-level: drain anything a test left behind.
  cancelDedupJobs();
  for (const kind of ['find_all', 'historical_sweep'] as const) {
    endDedupJob(kind, await beginDedupJob(kind));
  }
  setContactSyncSweepRunner(null);
});

afterEach(() => {
  setContactSyncSweepRunner(null);
});

describe('runFirstSyncDedupSweep', () => {
  it('runs the historical sweep once under the shared job slot, then releases it', async () => {
    const runner = makeRunner();

    await runFirstSyncDedupSweep('outlook:u-1', runner);

    expect(runner.runHistoricalSweep).toHaveBeenCalledTimes(1);
    const options = runner.runHistoricalSweep.mock.calls[0][0];
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.signal.aborted).toBe(false);
    expect(isDedupJobActive('historical_sweep')).toBe(false);
  });

  it('steps aside when a historical sweep is already active — never aborting it', async () => {
    const userSweep = await beginDedupJob('historical_sweep');
    const runner = makeRunner();

    await runFirstSyncDedupSweep('outlook:u-1', runner);

    expect(runner.runHistoricalSweep).not.toHaveBeenCalled();
    expect(userSweep.signal.aborted).toBe(false);
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('already active'),
      { connector: 'outlook' }
    );
    endDedupJob('historical_sweep', userSweep);
  });

  it('skips (logged) before duplicate detection is initialized', async () => {
    await runFirstSyncDedupSweep('outlook:u-1');
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('not initialized'),
      { connector: 'outlook' }
    );
  });

  it.each([
    ['auto-merged', { autoMerged: 1, queued: 0 }],
    ['queued', { autoMerged: 0, queued: 2 }],
  ])(
    'announces contacts when the sweep %s anything',
    async (_label, counts) => {
      const runner = makeRunner();
      runner.runHistoricalSweep.mockResolvedValueOnce({
        success: true,
        data: {
          scanned: 2,
          skippedKeepSeparate: 0,
          truncatedCandidates: 0,
          cancelled: false,
          ...counts,
        },
      });

      await runFirstSyncDedupSweep('outlook:u-1', runner, port);

      expect(port.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: [dedupCheckChangeId('outlook-sync')],
        },
      ]);
    }
  );

  it('stays quiet when the sweep changed nothing', async () => {
    const runner = makeRunner();
    runner.runHistoricalSweep.mockResolvedValueOnce({
      success: true,
      data: {
        scanned: 2,
        queued: 0,
        autoMerged: 0,
        skippedKeepSeparate: 0,
        truncatedCandidates: 0,
        cancelled: false,
      },
    });

    await runFirstSyncDedupSweep('outlook:u-1', runner, port);

    expect(port.changes).toEqual([]);
  });

  it('releases the job slot even when the sweep throws', async () => {
    const runner = makeRunner();
    runner.runHistoricalSweep.mockRejectedValueOnce(new Error('boom'));

    await expect(runFirstSyncDedupSweep('outlook:u-1', runner)).rejects.toThrow(
      'boom'
    );
    expect(isDedupJobActive('historical_sweep')).toBe(false);
  });
});

describe('buildContactSyncAccess', () => {
  let fixture: ContactSyncTestDb;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fixture = await createContactSyncTestDb();
  });

  afterEach(() => {
    fixture.rawDb.close();
  });

  it('is null for plugins that own no contact delta stream, or without a database', () => {
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    for (const plugin of ['gmail', 'linkedin', 'apple-contacts', 'calendar']) {
      expect(
        buildContactSyncAccess(plugin, {
          db: fixture.db,
          getContactWorkflow: () => contactCreator,
        })
      ).toBeNull();
    }
    expect(
      buildContactSyncAccess('outlook', {
        db: null,
        getContactWorkflow: () => contactCreator,
      })
    ).toBeNull();
  });

  it('binds outlook to its own connector scope', async () => {
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => contactCreator,
    })!;

    await expect(
      access.runSync({
        source: 'apple',
        makeConnector: () => new FakeConnector('apple'),
      })
    ).rejects.toThrow(/outside the "outlook:" scope/);
  });

  it('a first sync announces contacts and starts the dedup sweep exactly once', async () => {
    const runner = makeRunner();
    setContactSyncSweepRunner(runner);
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => contactCreator,
      graphChangePort: port,
    })!;
    const run = (ident: string, token: string) =>
      access.runSync({
        source: 'outlook:u-1',
        makeConnector: () =>
          new FakeConnector('outlook:u-1', {
            newToken: token,
            events: [
              {
                kind: 'updated',
                ident,
                remoteVersion: `v-${ident}`,
                payload: { ident, first_name: ident },
              },
            ],
          }),
      });

    await run('g1', 'cursor-1');
    await run('g2', 'cursor-2');

    expect(port.changes).toContainEqual({
      entity_type: 'Contact',
      operation: 'updated',
      entity_ids: ['outlook-sync'],
    });
    await vi.waitFor(() =>
      expect(runner.runHistoricalSweep).toHaveBeenCalledTimes(1)
    );
    // The sweep (one auto-merge) announces through the same port.
    await vi.waitFor(() =>
      expect(port.changes).toContainEqual({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [dedupCheckChangeId('outlook-sync')],
      })
    );
  });

  it('a changing run announces once per type it can create — contacts and their works_at companies', async () => {
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => contactCreator,
      graphChangePort: port,
    })!;

    await runOne(access, 'g1');

    expect(port.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['outlook-sync'],
      },
      {
        entity_type: 'Company',
        operation: 'updated',
        entity_ids: ['outlook-sync'],
      },
    ]);
  });

  function runOne(
    access: NonNullable<ReturnType<typeof buildContactSyncAccess>>,
    ident: string
  ) {
    return access.runSync({
      source: 'outlook:u-1',
      makeConnector: () =>
        new FakeConnector('outlook:u-1', {
          newToken: `cursor-${ident}`,
          events: [
            {
              kind: 'updated',
              ident,
              remoteVersion: `v-${ident}`,
              payload: { ident, first_name: 'Ada', last_name: ident },
            },
          ],
        }),
    });
  }

  it('creates new contacts through the workflow stamped source outlook', async () => {
    const recorder = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => recorder.contactCreator,
    })!;

    await runOne(access, 'g1');

    expect(recorder.requests).toHaveLength(1);
    expect(recorder.requests[0].contact_data.source).toBe('outlook');
    expect(recorder.requests[0]).toMatchObject({
      skip_deduplication: true,
      create_relations: true,
      background_duplicate_check: false,
      allow_partial_name: true,
    });
  });

  it('looks the contact workflow up on every creation — it is initialized after the plugins load', async () => {
    const recorder = makeRecordingContactCreator(fixture.rawDb);
    let workflow: typeof recorder.contactCreator | null = null;
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => workflow,
    })!;

    // Before init: the item fails (retried later) and no cursor is saved.
    const early = await runOne(access, 'g1');
    expect(early.failed).toBe(1);
    expect(early.failures[0].error).toMatch(/not initialized/);
    expect(early.newToken).toBeUndefined();

    workflow = recorder.contactCreator;
    const later = await runOne(access, 'g1');
    expect(later).toMatchObject({ applied: 1, failed: 0 });
    expect(recorder.requests).toHaveLength(1);
  });

  it('downscales photos through the nativeImage encoder and announces once after a photo pass that stored any (Story 54.3)', async () => {
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => contactCreator,
      graphChangePort: port,
    })!;
    await runOne(access, 'g1');
    port.clear();
    const bytes = new Uint8Array([1, 2, 3]);

    expect(access.setPhoto('outlook:u-1', 'g1', 'v-g1', bytes)).toBe(true);
    expect(mockEncode).toHaveBeenCalledWith(bytes);
    expect(port.changes).toEqual([]);

    access.notifyPhotosStored('outlook:u-1', 0);
    expect(port.changes).toEqual([]);
    access.notifyPhotosStored('outlook:u-1', 1);
    expect(port.changes.map((c) => c.entity_type)).toEqual([
      'Contact',
      'Company',
    ]);
  });

  it('announces nothing without a port (MCP / CLI compositions)', async () => {
    const { contactCreator } = makeRecordingContactCreator(fixture.rawDb);
    const access = buildContactSyncAccess('outlook', {
      db: fixture.db,
      getContactWorkflow: () => contactCreator,
    })!;

    await expect(runOne(access, 'g1')).resolves.toMatchObject({ applied: 1 });
    // Without a port the emission sites (sync apply, photo pass) must be safe
    // no-ops; there is nothing to record, so assert they do not throw.
    expect(() => access.notifyPhotosStored('outlook:u-1', 1)).not.toThrow();
  });
});

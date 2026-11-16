// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Story 54.3: Outlook resync-first hardening on REAL
 * storage.
 *
 * Everything below the Graph wire is real: the full migration chain, the
 * composition root (`buildContactSyncAccess` → host-composed `SyncEngine` →
 * `SourceRecordLocalStore`), the real `ContactWorkflowService`, and the real
 * `OutlookSyncConnector` + `OutlookGraphClient` driven by `FakeGraphMailbox`
 * at the HTTP level. Only the Electron `nativeImage` downscaler is replaced.
 *
 * Pinned (FR-AR23 — initial sync == resync == post-410 recovery):
 *  - a token that expires mid-stream re-walks in the same run through the
 *    SAME engine path as an initial sync (shared spy on `SyncEngine.run`
 *    and `SourceRecordLocalStore.write`): zero duplicates, zero loss, and a
 *    KG-only contact with no Outlook record survives;
 *  - a long offline gap converges both ways: a still-valid link (many pages,
 *    one cursor) and an expired one (full re-walk);
 *  - an empty full listing never tombstones a populated source;
 *  - photos: two consecutive syncs with no Outlook change make zero photo
 *    requests and apply zero changes the second time.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Real SQLite and real migration files on disk — the global setup mocks both.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

vi.mock('../../src/electron/initialization/contactPhotoEncoder', () => ({
  toJpegDataUri: (bytes: Uint8Array) =>
    `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`,
}));

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import {
  createContactWorkflowService,
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../helpers/facade-factory';
import type { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import {
  buildContactSyncAccess,
  setContactSyncSweepRunner,
} from '../../src/electron/initialization/contactSyncWiring';
import type { PluginContactSyncAccess } from '../../src/plugins/core/types';
import { SyncEngine } from '../../src/services/kg/sync/SyncEngine';
import { SourceRecordLocalStore } from '../../src/services/kg/integrations/contactSync/SourceRecordLocalStore';
import {
  OutlookEmptyListingError,
  OutlookSyncConnector,
} from '../../src/plugins/outlook/sync/OutlookSyncConnector';
import { OutlookPhotoFetcher } from '../../src/plugins/outlook/services/graph/OutlookPhotoFetcher';
import {
  FAKE_DEFAULT_FOLDER_ID,
  FakeGraphMailbox,
} from '../unit/plugins/outlook/sync/fakes/FakeGraphMailbox';

const SOURCE = 'outlook:graph-user-1';
const DEFAULT = FAKE_DEFAULT_FOLDER_ID;
const GONE = { status: 410, code: 'SyncStateNotFound' } as const;

interface EnginePathTrace {
  runs: number;
  fullResync: boolean[];
  written: string[];
}

describe('Outlook resync-first hardening on real storage (Story 54.3)', () => {
  let db: BetterSqlite3.Database;
  let workflow: ContactWorkflowService;
  let access: PluginContactSyncAccess;
  let mailbox: FakeGraphMailbox;
  let trace: EnginePathTrace;

  async function sync() {
    return access.runSync({
      source: SOURCE,
      makeConnector: (cursor) =>
        new OutlookSyncConnector({
          source: SOURCE,
          graph: mailbox.client(),
          cursor,
          liveRecordCount: access.liveRecordCount(SOURCE),
        }),
    });
  }

  function name(i: number): string {
    return `c${String(i).padStart(4, '0')}`;
  }

  function seed(count: number, folder = DEFAULT): void {
    for (let i = 0; i < count; i += 1) {
      mailbox.upsert(folder, name(i), {
        givenName: `Given${i}`,
        surname: `Family${i}`,
      });
    }
  }

  function scalar(sql: string, ...params: unknown[]): number {
    return (db.prepare(sql).get(...params) as { n: number }).n;
  }

  const liveContacts = () =>
    scalar(
      "SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact' AND is_current = 1"
    );
  const sourceRecords = () =>
    scalar(
      'SELECT COUNT(*) AS n FROM contact_source_records WHERE source = ?',
      SOURCE
    );
  const tombstonedRecords = () =>
    scalar(
      `SELECT COUNT(*) AS n FROM contact_source_records
        WHERE source = ? AND json_extract(provenance, '$.deleted') = 1`,
      SOURCE
    );
  const distinctEntitiesOfRecords = () =>
    scalar(
      'SELECT COUNT(DISTINCT entity_id) AS n FROM contact_source_records WHERE source = ?',
      SOURCE
    );
  const cursorOf = () =>
    (
      db
        .prepare('SELECT token FROM sync_cursors WHERE source = ?')
        .get(SOURCE) as { token: string | null } | undefined
    )?.token ?? null;

  /** Shared spy: what went through the engine's reconciliation branch. */
  function installEngineSpy(): void {
    const realRun = SyncEngine.prototype.run;
    vi.spyOn(SyncEngine.prototype, 'run').mockImplementation(async function (
      this: SyncEngine,
      connector
    ) {
      const summary = await realRun.call(this, connector);
      trace.runs += 1;
      trace.fullResync.push(connector.isFullResync?.() ?? false);
      return summary;
    });
    const realWrite = SourceRecordLocalStore.prototype.write;
    vi.spyOn(SourceRecordLocalStore.prototype, 'write').mockImplementation(
      async function (this: SourceRecordLocalStore, input) {
        trace.written.push(input.ident);
        return realWrite.call(this, input);
      }
    );
  }

  function resetTrace(): void {
    trace = { runs: 0, fullResync: [], written: [] };
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    await createMigrator(db).up();

    const entityService = createEntityServiceFacade(db);
    workflow = createContactWorkflowService(
      db,
      entityService,
      createRelationshipServiceFacade(db),
      createSearchServiceFacade(db)
    );
    setContactSyncSweepRunner(null);
    access = buildContactSyncAccess('outlook', {
      db: createDatabaseWrapper(db),
      getContactWorkflow: () => workflow,
    })!;
    mailbox = new FakeGraphMailbox().addFolder('F1');
    resetTrace();
    installEngineSpy();
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it('mid-stream 410: the same run re-walks through the initial-sync engine path — zero duplicates, zero loss, the KG-only contact survives', async () => {
    // A contact that exists only in the KG (never in Outlook).
    const kgOnly = await workflow.createContact({
      contact_data: { first_name: 'Kim', last_name: 'Local' },
      source: 'manual',
      skip_deduplication: true,
    } as never);
    expect(kgOnly.success).toBe(true);
    const kgOnlyId = kgOnly.data!.contact.id;

    seed(7);
    mailbox.upsert('F1', 'f1-a', { givenName: 'Fiona', surname: 'Folder' });
    mailbox.pageSize = 2;

    const initial = await sync();
    expect(initial).toMatchObject({ applied: 8, failed: 0, aborted: null });
    const initialTrace = trace;
    resetTrace();
    const contactsBefore = liveContacts();
    expect(contactsBefore).toBe(9);

    // Changes over several pages; the resumed walk's 2nd page expires.
    for (const i of [0, 1, 2, 3, 4]) {
      mailbox.upsert(DEFAULT, name(i), { surname: `Renamed${i}` });
    }
    mailbox.failOn(/\/fake\/page\//, GONE);

    const recovery = await sync();

    expect(recovery).toMatchObject({ failed: 0, aborted: null });
    expect(recovery.newToken).toBeDefined();
    // Same engine path as the initial sync: one engine run, a full resync.
    expect(initialTrace).toMatchObject({ runs: 1, fullResync: [true] });
    expect(trace).toMatchObject({ runs: 1, fullResync: [true] });
    expect([...new Set(trace.written)].sort()).toEqual(
      [0, 1, 2, 3, 4].map(name).sort()
    );
    // Zero duplicates, zero loss.
    expect(liveContacts()).toBe(contactsBefore);
    expect(sourceRecords()).toBe(8);
    expect(distinctEntitiesOfRecords()).toBe(8);
    expect(tombstonedRecords()).toBe(0);
    // The KG-only contact is untouched.
    expect(
      db.prepare('SELECT is_current FROM entities WHERE id = ?').get(kgOnlyId)
    ).toEqual({ is_current: 1 });
  });

  it('long offline gap, link still valid: a backlog over many pages converges and saves one cursor', async () => {
    seed(150);
    mailbox.pageSize = 20;
    await sync();
    const cursorBefore = cursorOf();
    for (let i = 0; i < 150; i += 1) {
      mailbox.upsert(DEFAULT, name(i), { surname: `Later${i}` });
    }
    mailbox.upsert('F1', 'new-1', { givenName: 'New', surname: 'Person' });
    resetTrace();

    const summary = await sync();

    expect(trace.fullResync).toEqual([false]);
    expect(summary).toMatchObject({ applied: 151, failed: 0 });
    expect(cursorOf()).not.toBe(cursorBefore);
    expect(liveContacts()).toBe(151);
    expect(sourceRecords()).toBe(151);
    expect(distinctEntitiesOfRecords()).toBe(151);
  });

  it('long offline gap, link expired: every folder answers 410 and the full re-walk converges with no duplicates and no loss', async () => {
    seed(60);
    mailbox.upsert('F1', 'f1-a', { givenName: 'Fiona', surname: 'Folder' });
    mailbox.pageSize = 15;
    await sync();
    mailbox.upsert(DEFAULT, name(3), { surname: 'Changed' });
    mailbox.remove(DEFAULT, name(4));
    mailbox.expire('folders').expire(DEFAULT).expire('F1');
    resetTrace();

    const summary = await sync();

    expect(trace.fullResync).toEqual([true]);
    expect(summary).toMatchObject({ failed: 0, aborted: null });
    expect(sourceRecords()).toBe(61);
    expect(distinctEntitiesOfRecords()).toBe(61);
    expect(tombstonedRecords()).toBe(1);
    expect(liveContacts()).toBe(61);
  });

  it('an empty full listing over a populated source fails before writing: nothing tombstoned, the old cursor kept', async () => {
    seed(3);
    await sync();
    const cursorBefore = cursorOf();
    for (const i of [0, 1, 2]) mailbox.remove(DEFAULT, name(i));
    mailbox.expire(DEFAULT);

    await expect(sync()).rejects.toBeInstanceOf(OutlookEmptyListingError);

    expect(tombstonedRecords()).toBe(0);
    expect(access.liveRecordCount(SOURCE)).toBe(3);
    expect(cursorOf()).toBe(cursorBefore);
  });

  it('photos: two consecutive syncs with no Outlook change — the second makes zero photo requests and applies zero changes', async () => {
    seed(3);
    mailbox.setPhoto(name(0), new Uint8Array([1, 2, 3]));
    const photoPass = () =>
      new OutlookPhotoFetcher({
        source: SOURCE,
        reader: mailbox.client(),
        contactSync: access,
      }).run();

    const first = await sync();
    expect(first.applied).toBe(3);
    expect(await photoPass()).toMatchObject({ fetched: 3, stored: 1 });
    expect(mailbox.photoRequests()).toHaveLength(3);
    const avatar = (
      db
        .prepare(
          `SELECT json_extract(payload, '$.avatar_url') AS a
             FROM contact_source_records WHERE source = ? AND remote_id = ?`
        )
        .get(SOURCE, name(0)) as { a: string }
    ).a;
    expect(avatar).toBe(
      `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}`
    );

    mailbox.requests.length = 0;
    const second = await sync();
    await photoPass();

    expect(second).toMatchObject({ applied: 0, conflicts: 0, failed: 0 });
    expect(mailbox.photoRequests()).toEqual([]);

    // A resync re-lists the same changeKeys: still no photo refetch.
    mailbox.expire(DEFAULT);
    const resync = await sync();
    await photoPass();
    expect(resync).toMatchObject({ applied: 0, failed: 0 });
    expect(mailbox.photoRequests()).toEqual([]);
  });
});

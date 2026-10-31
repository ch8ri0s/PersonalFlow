// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncConnector — Story 54.3 hardening, driven through the REAL
 * `OutlookGraphClient` against `FakeGraphMailbox` and the REAL unmodified
 * `SyncEngine`:
 *
 *  - mid-stream token expiry re-walks in the same run (zero duplicates,
 *    zero loss) and reports `resyncReason() === 'token-expired'`;
 *  - long offline gap: a valid link converges over many pages with one
 *    cursor; an expired one re-walks and converges;
 *  - the empty-full-listing guard (owner decision 2) vs. the engine's own
 *    StorageEmpty rail on an incremental run;
 *  - nested folders (owner decision 6): discovered every run, a move into
 *    one keeps the record, a removed one re-walks and tombstones.
 */
import { describe, it, expect } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import type { ConnectorEvent } from '../../../../../src/plugins/core/types';
import { FakeLocalStore } from '../../../services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../services/kg/sync/fakes/FakeStatusStore';
import {
  OUTLOOK_EMPTY_LISTING_CODE,
  OutlookEmptyListingError,
  OutlookSyncConnector,
  contactsDeltaPath,
  parseOutlookCursor,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
import { childFoldersPath } from '../../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import {
  FAKE_DEFAULT_FOLDER_ID,
  FakeGraphMailbox,
} from './fakes/FakeGraphMailbox';

const SOURCE = 'outlook:user-1';
const DEFAULT = FAKE_DEFAULT_FOLDER_ID;
const GONE = { status: 410, code: 'SyncStateNotFound' } as const;

class Harness {
  readonly status = new FakeStatusStore();
  readonly local = new FakeLocalStore(SOURCE);
  readonly engine = new SyncEngine({
    statusRepo: this.status,
    localStore: this.local,
  });
  cursor: string | null = null;
  lastConnector: OutlookSyncConnector | null = null;
  cursorSaves = 0;

  constructor(readonly mailbox: FakeGraphMailbox) {}

  /** Live records, as the host's `liveRecordCount` would count them. */
  liveCount(): number {
    return this.local.list().length;
  }

  async run() {
    const connector = new OutlookSyncConnector({
      source: SOURCE,
      graph: this.mailbox.client(),
      cursor: this.cursor,
      liveRecordCount: this.liveCount(),
    });
    this.lastConnector = connector;
    const summary = await this.engine.run(connector);
    if (summary.newToken !== undefined) {
      this.cursor = summary.newToken;
      this.cursorSaves += 1;
    }
    return summary;
  }

  liveIdents(): string[] {
    return this.local
      .list()
      .map((record) => record.ident)
      .sort((a, b) => a.localeCompare(b));
  }
}

async function drain(
  connector: OutlookSyncConnector
): Promise<ConnectorEvent[]> {
  const events: ConnectorEvent[] = [];
  for await (const event of connector.listChanges()) events.push(event);
  return events;
}

function seedMailbox(count: number, folder = DEFAULT): FakeGraphMailbox {
  const mailbox = new FakeGraphMailbox();
  for (let i = 0; i < count; i += 1) {
    mailbox.upsert(folder, `c${String(i).padStart(4, '0')}`, {
      givenName: `Contact ${i}`,
    });
  }
  return mailbox;
}

describe('mid-stream token expiry', () => {
  it('a 410 after N items of an incremental page walk re-walks every folder in the same run: zero duplicates, zero loss', async () => {
    const mailbox = seedMailbox(6).addFolder('F1');
    mailbox.upsert('F1', 'f1-a', { givenName: 'Fiona' });
    mailbox.pageSize = 2;
    const harness = new Harness(mailbox);
    await harness.run();
    const before = harness.liveIdents();

    // Changes span several pages; the 2nd page of the resumed walk expires.
    for (const id of ['c0000', 'c0001', 'c0002', 'c0003', 'c0004']) {
      mailbox.upsert(DEFAULT, id, { surname: 'Updated' });
    }
    mailbox.failOn(/\/fake\/page\//, GONE);

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(harness.lastConnector!.resyncReason()).toBe('token-expired');
    expect(summary).toMatchObject({ failed: 0, aborted: null });
    expect(harness.liveIdents()).toEqual(before);
    expect(harness.local.tombstones).toEqual([]);
    expect(harness.local.read('c0004')?.payload).toMatchObject({
      last_name: 'Updated',
    });
    expect(summary.newToken).toBeDefined();
  });

  it('an incremental run with no expiry reports no resync reason', async () => {
    const harness = new Harness(seedMailbox(2));
    await harness.run();
    expect(harness.lastConnector!.resyncReason()).toBeNull(); // initial sync

    await harness.run();
    expect(harness.lastConnector!.isFullResync()).toBe(false);
    expect(harness.lastConnector!.resyncReason()).toBeNull();
  });

  it('a removed folder reports folder-removed', async () => {
    const mailbox = seedMailbox(1).addFolder('F1');
    mailbox.upsert('F1', 'gone', { givenName: 'Gone' });
    const harness = new Harness(mailbox);
    await harness.run();

    mailbox.removeFolder('F1');
    await harness.run();

    expect(harness.lastConnector!.resyncReason()).toBe('folder-removed');
    expect(harness.local.tombstones).toEqual(['gone']);
  });
});

describe('long offline gap', () => {
  it('a still-valid link: 2,000 changes over many pages converge with one cursor save', async () => {
    const mailbox = seedMailbox(2_000);
    mailbox.pageSize = 50;
    // First sync, then a backlog accumulates while the app is closed.
    const fresh = new Harness(mailbox);
    await fresh.run();
    expect(fresh.liveIdents()).toHaveLength(2_000);
    for (let i = 0; i < 2_000; i += 1) {
      mailbox.upsert(DEFAULT, `c${String(i).padStart(4, '0')}`, {
        surname: 'Weeks later',
      });
    }
    const savesBefore = fresh.cursorSaves;

    const summary = await fresh.run();

    expect(fresh.lastConnector!.isFullResync()).toBe(false);
    expect(summary).toMatchObject({ applied: 2_000, failed: 0 });
    expect(fresh.cursorSaves - savesBefore).toBe(1);
    expect(fresh.liveIdents()).toHaveLength(2_000);
    expect(fresh.local.read('c1999')?.payload).toMatchObject({
      last_name: 'Weeks later',
    });
  });

  it('an expired link (every folder answers 410): the full re-walk converges, no duplicates, no loss', async () => {
    const mailbox = seedMailbox(120).addFolder('F1');
    mailbox.upsert('F1', 'f1-a', { givenName: 'Fiona' });
    mailbox.pageSize = 25;
    const harness = new Harness(mailbox);
    await harness.run();

    mailbox.upsert(DEFAULT, 'c0007', { surname: 'Changed offline' });
    mailbox.remove(DEFAULT, 'c0008');
    mailbox.upsert('F1', 'f1-new', { givenName: 'New offline' });
    mailbox.expire('folders').expire(DEFAULT).expire('F1');

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(harness.lastConnector!.resyncReason()).toBe('token-expired');
    expect(summary).toMatchObject({ failed: 0, aborted: null });
    const live = harness.liveIdents();
    expect(live).toHaveLength(121);
    expect(new Set(live).size).toBe(live.length);
    expect(live).toContain('f1-new');
    expect(live).not.toContain('c0008');
    expect(harness.local.tombstones).toEqual(['c0008']);
    expect(harness.local.read('c0007')?.payload).toMatchObject({
      last_name: 'Changed offline',
    });
  });
});

describe('empty full listing (owner decision 2)', () => {
  it('a full re-walk listing zero contacts while live records exist fails before writing: no tombstone, old cursor kept', async () => {
    const mailbox = seedMailbox(3);
    const harness = new Harness(mailbox);
    await harness.run();
    const cursor = harness.cursor;
    // A de-auth glitch: the mailbox reads empty AND the link expired.
    for (const id of ['c0000', 'c0001', 'c0002']) mailbox.remove(DEFAULT, id);
    mailbox.expire(DEFAULT);

    const error = await harness.run().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(OutlookEmptyListingError);
    expect((error as OutlookEmptyListingError).code).toBe(
      OUTLOOK_EMPTY_LISTING_CODE
    );
    expect(harness.local.tombstones).toEqual([]);
    expect(harness.liveIdents()).toHaveLength(3);
    expect(harness.cursor).toBe(cursor);
  });

  it('a first sync of an empty mailbox (no live records) is not blocked', async () => {
    const harness = new Harness(new FakeGraphMailbox());
    const summary = await harness.run();
    expect(summary).toMatchObject({ applied: 0, failed: 0 });
    expect(harness.cursor).not.toBeNull();
  });

  it('the guard reads the count it was given: zero live records, zero listing → a normal empty pass', async () => {
    const connector = new OutlookSyncConnector({
      source: SOURCE,
      graph: new FakeGraphMailbox().client(),
      cursor: null,
      liveRecordCount: 0,
    });
    expect(await drain(connector)).toEqual([]);
  });

  it('genuine StorageEmpty: an incremental run whose remote suddenly reads empty is held by the engine rail (no resync)', async () => {
    const mailbox = seedMailbox(2);
    const harness = new Harness(mailbox);
    await harness.run();
    mailbox.remove(DEFAULT, 'c0000').remove(DEFAULT, 'c0001');

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(false);
    expect(summary.aborted).toMatchObject({ reason: 'storage-empty' });
    expect(harness.local.tombstones).toEqual([]);
  });
});

describe('nested folders (owner decision 6)', () => {
  it('a contact in a nested folder is synced; its folder joins the cursor', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .addFolder('Sub', 'F1');
    mailbox.upsert('Sub', 'deep', { givenName: 'Deep' });
    const harness = new Harness(mailbox);

    await harness.run();

    expect(mailbox.requests).toContain(childFoldersPath('F1'));
    expect(mailbox.requests).toContain(childFoldersPath('Sub'));
    expect(mailbox.requests).toContain(contactsDeltaPath('Sub'));
    expect(harness.liveIdents()).toEqual(['deep']);
    expect(
      Object.keys(parseOutlookCursor(harness.cursor)!.folders).sort()
    ).toEqual([DEFAULT, 'F1', 'Sub'].sort());
  });

  it('a nested folder created later is found on the next run and walked from empty, without a full resync', async () => {
    const mailbox = new FakeGraphMailbox().addFolder('F1');
    mailbox.upsert('F1', 'a', { givenName: 'Ada' });
    const harness = new Harness(mailbox);
    await harness.run();

    mailbox.addFolder('Sub', 'F1').upsert('Sub', 'b', { givenName: 'Bob' });
    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(false);
    expect(summary.applied).toBe(1);
    expect(harness.liveIdents()).toEqual(['a', 'b']);
  });

  it('moving F1 → F1/Sub keeps one live record and never tombstones it', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .addFolder('Sub', 'F1');
    mailbox.upsert('F1', 'mover', { givenName: 'Mover' });
    const harness = new Harness(mailbox);
    await harness.run();

    mailbox.move('mover', 'F1', 'Sub');
    const summary = await harness.run();

    expect(summary.failed).toBe(0);
    expect(harness.local.tombstones).toEqual([]);
    expect(harness.liveIdents()).toEqual(['mover']);
  });

  it('a removed nested folder re-walks the whole account and tombstones its contacts', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .addFolder('Sub', 'F1');
    mailbox.upsert('F1', 'keep', { givenName: 'Keep' });
    mailbox.upsert('Sub', 'lost', { givenName: 'Lost' });
    const harness = new Harness(mailbox);
    await harness.run();

    mailbox.removeFolder('Sub');
    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(harness.lastConnector!.resyncReason()).toBe('folder-removed');
    expect(summary.failed).toBe(0);
    expect(harness.local.tombstones).toEqual(['lost']);
    expect(harness.liveIdents()).toEqual(['keep']);
    expect(parseOutlookCursor(harness.cursor)!.folders).not.toHaveProperty(
      'Sub'
    );
  });

  it('a known folder the folder delta still lists live is never treated as removed, even if childFolders(default) omits it', async () => {
    const mailbox = new FakeGraphMailbox().addFolder('F1');
    mailbox.upsert('F1', 'a', { givenName: 'Ada' });
    const harness = new Harness(mailbox);
    await harness.run();

    // F1 changes (so the folder delta lists it live), while the default
    // folder's childFolders listing comes back without it.
    mailbox.touchFolder('F1');
    mailbox.upsert('F1', 'a', { surname: 'Changed' });
    const fetch = mailbox.fetch;
    const graph = mailbox.client({
      fetchImpl: async (input, init) =>
        String(input).includes(`/contactFolders/${DEFAULT}/childFolders`)
          ? new Response(JSON.stringify({ value: [] }), { status: 200 })
          : fetch(input, init),
    });
    const connector = new OutlookSyncConnector({
      source: SOURCE,
      graph,
      cursor: harness.cursor,
      liveRecordCount: harness.liveCount(),
    });

    const summary = await harness.engine.run(connector);

    expect(connector.isFullResync()).toBe(false);
    expect(connector.resyncReason()).toBeNull();
    expect(summary).toMatchObject({ applied: 1, failed: 0 });
  });

  it('a childFolders listing that fails with a server error fails the run (no cursor saved)', async () => {
    const mailbox = new FakeGraphMailbox().addFolder('F1');
    const harness = new Harness(mailbox);
    await harness.run();
    const cursor = harness.cursor;
    mailbox.failOn('/childFolders', { status: 400, code: 'BadRequest' });

    await expect(harness.run()).rejects.toThrow();
    expect(harness.cursor).toBe(cursor);
  });

  it('during a full pass, a nested folder deleted mid-discovery is skipped once Graph confirms it is gone', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .addFolder('Sub', 'F1');
    mailbox.upsert('F1', 'a', { givenName: 'Ada' });
    // The listing of Sub's children 404s and Sub itself is confirmed gone.
    mailbox.onRequest = (path) => {
      if (path === childFoldersPath('Sub')) mailbox.removeFolder('Sub');
    };
    const harness = new Harness(mailbox);

    const summary = await harness.run();

    expect(summary.failed).toBe(0);
    expect(harness.liveIdents()).toEqual(['a']);
    expect(parseOutlookCursor(harness.cursor)!.folders).not.toHaveProperty(
      'Sub'
    );
  });
});

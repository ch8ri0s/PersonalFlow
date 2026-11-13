// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncConnector — Story 54.2 I/O matrix, one test per row the
 * connector owns (first sync, incremental, replay, removal, folder move,
 * partial update, expired token, throttled, removed folder, mid-walk
 * failure, read-only writes), plus the loop-1 Graph semantics: documented
 * per-folder routes only (the default folder resolved by id), immutable ids
 * on every request, and `changeKey`-less entries.
 *
 * Driven through the REAL `OutlookGraphClient` against `FakeGraphMailbox`
 * (HTTP level) and, where the row is about an outcome, the REAL unmodified
 * `SyncEngine`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import type { ConnectorEvent } from '../../../../../src/plugins/core/types';
import { FakeLocalStore } from '../../../services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../services/kg/sync/fakes/FakeStatusStore';
import {
  NotSupportedInReadOnlyMode,
  OUTLOOK_FOLDERS_DELTA_PATH,
  OutlookSyncConnector,
  contactsDeltaPath,
  parseOutlookCursor,
  serializeOutlookCursor,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
import {
  GRAPH_BASE_URL,
  GRAPH_IMMUTABLE_ID_PREFER,
  GraphGoneError,
  GraphRequestError,
  OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
  childFoldersPath,
  contactFolderPath,
  type OutlookGraphReader,
} from '../../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import { OUTLOOK_CONTACT_SELECT } from '../../../../../src/plugins/outlook/sync/outlookContactMapper';
import {
  FAKE_DEFAULT_FOLDER_ID,
  FakeGraphMailbox,
} from './fakes/FakeGraphMailbox';

const SOURCE = 'outlook:user-1';
const DEFAULT = FAKE_DEFAULT_FOLDER_ID;

async function drain(
  connector: OutlookSyncConnector
): Promise<ConnectorEvent[]> {
  const events: ConnectorEvent[] = [];
  for await (const event of connector.listChanges()) events.push(event);
  return events;
}

function connectorFor(
  mailbox: FakeGraphMailbox,
  cursor: string | null,
  graph: OutlookGraphReader = mailbox.client()
): OutlookSyncConnector {
  return new OutlookSyncConnector({ source: SOURCE, graph, cursor });
}

/** A Graph link as the mailbox logs it (relative to the v1.0 root). */
function relative(link: string): string {
  return link.slice(GRAPH_BASE_URL.length);
}

/** Run the real engine once, carrying the cursor the way the host does. */
class Harness {
  readonly status = new FakeStatusStore();
  readonly local = new FakeLocalStore(SOURCE);
  readonly engine = new SyncEngine({
    statusRepo: this.status,
    localStore: this.local,
  });
  cursor: string | null = null;
  lastConnector: OutlookSyncConnector | null = null;

  constructor(readonly mailbox: FakeGraphMailbox) {}

  async run() {
    const connector = connectorFor(this.mailbox, this.cursor);
    this.lastConnector = connector;
    const summary = await this.engine.run(connector);
    if (summary.newToken !== undefined) this.cursor = summary.newToken;
    return summary;
  }
}

describe('OutlookSyncConnector — first sync', () => {
  it('walks contactFolders/delta, then every folder (default included) through its documented contacts/delta, into one flat ident space', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada', surname: 'Lovelace' })
      .upsert('F1', 'b', { givenName: 'Bob' });
    const connector = connectorFor(mailbox, null);

    const events = await drain(connector);

    expect(mailbox.requests).toEqual([
      OUTLOOK_FOLDERS_DELTA_PATH,
      OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
      childFoldersPath(DEFAULT),
      childFoldersPath('F1'),
      `/me/contactFolders/${DEFAULT}/contacts/delta?$select=${OUTLOOK_CONTACT_SELECT}`,
      `/me/contactFolders/F1/contacts/delta?$select=${OUTLOOK_CONTACT_SELECT}`,
    ]);
    expect(events).toEqual([
      expect.objectContaining({
        kind: 'updated',
        ident: 'a',
        remoteRef: DEFAULT,
        remoteVersion: mailbox.contact('a')!.changeKey,
        payload: expect.objectContaining({ ident: 'a', first_name: 'Ada' }),
      }),
      expect.objectContaining({ ident: 'b', remoteRef: 'F1' }),
    ]);
    expect(connector.isFullResync()).toBe(true);

    expect(parseOutlookCursor(connector.getNewToken())).toEqual({
      v: 1,
      default_folder_id: DEFAULT,
      folders_delta: expect.stringContaining('/fake/folders'),
      folders: {
        [DEFAULT]: expect.stringContaining(`/fake/contacts/${DEFAULT}`),
        F1: expect.stringContaining('/fake/contacts/F1'),
      },
    });
  });

  it('follows @odata.nextLink pages', async () => {
    const mailbox = new FakeGraphMailbox();
    mailbox.pageSize = 2;
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      mailbox.upsert(DEFAULT, id, { givenName: id });
    }
    const connector = connectorFor(mailbox, null);

    const events = await drain(connector);

    expect(events.map((e) => e.ident)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(
      mailbox.requests.filter((r) => r.includes('/fake/page/'))
    ).toHaveLength(2);
    expect(connector.getNewToken()).toBeDefined();
  });

  it.each([
    ['an unknown version', '{"v":2,"folders":{}}'],
    [
      'a cursor without default_folder_id',
      '{"v":1,"folders_delta":"x","folders":{"default":"y"}}',
    ],
  ])('%s walks from empty like a first sync', async (_label, stored) => {
    const mailbox = new FakeGraphMailbox().upsert(DEFAULT, 'a', {
      givenName: 'Ada',
    });
    const connector = connectorFor(mailbox, stored);

    expect(await drain(connector)).toHaveLength(1);
    expect(connector.isFullResync()).toBe(true);
    expect(mailbox.requests[0]).toBe(OUTLOOK_FOLDERS_DELTA_PATH);
  });
});

describe('OutlookSyncConnector — documented endpoints and the default folder', () => {
  it('never calls the undocumented /me/contacts/delta (the fake rejects it)', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada' });
    const harness = new Harness(mailbox);

    await harness.run();
    mailbox.upsert(DEFAULT, 'a', { givenName: 'Ada v2' });
    await harness.run();
    mailbox.expire(DEFAULT);
    await harness.run();

    expect(
      mailbox.requests.some((r) => r.startsWith('/me/contacts/delta'))
    ).toBe(false);
    // Pin the fake's guard: the route really is refused.
    const drainPages = async () => {
      for await (const _page of mailbox
        .client()
        .getPaged('/me/contacts/delta')) {
        // drain
      }
    };
    await expect(drainPages()).rejects.toMatchObject({
      status: 400,
      code: 'UndocumentedRoute',
    });
  });

  it('an empty default folder: its id comes from a top-level folder’s parent', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert('F1', 'b', { givenName: 'Bob' });
    const connector = connectorFor(mailbox, null);

    const events = await drain(connector);

    expect(events.map((e) => e.ident)).toEqual(['b']);
    expect(mailbox.requests).toContain(contactsDeltaPath(DEFAULT));
    const cursor = parseOutlookCursor(connector.getNewToken())!;
    expect(cursor.default_folder_id).toBe(DEFAULT);
    expect(Object.keys(cursor.folders).sort()).toEqual([DEFAULT, 'F1'].sort());
  });

  it('an empty default folder with no child folders syncs nothing and resolves the default again next run', async () => {
    const mailbox = new FakeGraphMailbox();
    const harness = new Harness(mailbox);

    const first = await harness.run();

    expect(first.applied).toBe(0);
    expect(mailbox.requests).toEqual([
      OUTLOOK_FOLDERS_DELTA_PATH,
      OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
    ]);
    expect(parseOutlookCursor(harness.cursor)).toEqual({
      v: 1,
      default_folder_id: null,
      folders_delta: expect.any(String),
      folders: {},
    });

    mailbox.upsert(DEFAULT, 'a', { givenName: 'Ada' });
    mailbox.requests.length = 0;
    const second = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(false);
    expect(second.applied).toBe(1);
    expect(mailbox.requests).toEqual([
      expect.stringContaining('/fake/folders'),
      OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
      childFoldersPath(DEFAULT),
      contactsDeltaPath(DEFAULT),
    ]);
    expect(parseOutlookCursor(harness.cursor)!.default_folder_id).toBe(DEFAULT);
  });

  it('once resolved, the default folder id is kept — a re-walk never probes again', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada' });
    const harness = new Harness(mailbox);
    await harness.run();
    mailbox.requests.length = 0;

    mailbox.expire('folders');
    await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(mailbox.requests).not.toContain(OUTLOOK_DEFAULT_FOLDER_PROBE_PATH);
    expect(mailbox.requests).toContain(contactsDeltaPath(DEFAULT));
  });

  it('every request — delta, nextLink follow-up, resumed link, probe, refetch — asks for immutable ids', async () => {
    const mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada' })
      .upsert(DEFAULT, 'z', { givenName: 'Zoe' });
    mailbox.pageSize = 1;
    const harness = new Harness(mailbox);
    await harness.run();
    mailbox.upsert(DEFAULT, 'a', { givenName: 'Ada v2' }).partialNext('a');
    await harness.run();

    expect(mailbox.requests).toEqual(
      expect.arrayContaining([
        OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
        expect.stringContaining('/fake/page/'),
        expect.stringContaining('/fake/contacts/'),
        `/me/contacts/a?$select=${OUTLOOK_CONTACT_SELECT}`,
      ])
    );
    expect(mailbox.preferHeaders).toHaveLength(mailbox.requests.length);
    expect(
      mailbox.preferHeaders.every((h) => h === GRAPH_IMMUTABLE_ID_PREFER)
    ).toBe(true);
  });
});

describe('OutlookSyncConnector — incremental', () => {
  let mailbox: FakeGraphMailbox;
  let harness: Harness;

  beforeEach(async () => {
    mailbox = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada' })
      .upsert(DEFAULT, 'anchor', { givenName: 'Ann' })
      .upsert('F1', 'b', { givenName: 'Bob' });
    harness = new Harness(mailbox);
    await harness.run();
    mailbox.requests.length = 0;
    mailbox.preferHeaders.length = 0;
  });

  it('resumes every folder from its stored link and yields only the changes', async () => {
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' });

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(false);
    // Resumed links only — plus the per-run nested-folder discovery.
    expect(
      mailbox.requests
        .filter((r) => !r.endsWith('/childFolders?$select=id,parentFolderId'))
        .every((r) => r.startsWith('/fake/'))
    ).toBe(true);
    expect(summary.applied).toBe(1);
    expect(harness.local.read('b')?.payload).toMatchObject({
      first_name: 'Bobby',
    });
    expect(harness.local.writes).toHaveLength(4);
  });

  it('replay: an entity repeated across pages and folders converges with zero extra writes', async () => {
    mailbox.replayNext(DEFAULT).replayNext('F1');

    const summary = await harness.run();

    expect(summary.applied).toBe(0);
    expect(harness.local.writes).toHaveLength(3);
  });

  it('removal: @removed tombstones the record (kept, marked deleted)', async () => {
    mailbox.remove(DEFAULT, 'a');

    const summary = await harness.run();

    expect(summary.applied).toBe(1);
    expect(harness.local.tombstones).toEqual(['a']);
  });

  it.each([
    ['into a later folder', DEFAULT, 'F1'],
    ['into an earlier folder', 'F1', DEFAULT],
  ])(
    'folder move %s in one run: Graph re-ids the contact, yet the immutable id keeps one live record, no tombstone',
    async (_label, from, to) => {
      const id = from === DEFAULT ? 'a' : 'b';
      mailbox.move(id, from, to);
      expect(mailbox.restIdOf(id)).not.toBe(id); // Graph's default id moved

      const events = await drain(connectorFor(mailbox, harness.cursor));

      expect(events).toEqual([
        expect.objectContaining({ kind: 'updated', ident: id, remoteRef: to }),
      ]);
      const summary = await harness.run();
      expect(summary.failed).toBe(0);
      expect(harness.local.tombstones).toEqual([]);
      expect(harness.local.read(id)?.payload).toMatchObject({ ident: id });
    }
  );

  it('fake fidelity: without the ImmutableId header a folder move reads as delete + create under a new id', async () => {
    mailbox.move('a', DEFAULT, 'F1');
    const withoutPrefer: typeof fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.delete('Prefer');
      return mailbox.fetch(input, { ...init, headers });
    };

    const events = await drain(
      connectorFor(
        mailbox,
        harness.cursor,
        mailbox.client({ fetchImpl: withoutPrefer })
      )
    );

    expect(events).toEqual([
      expect.objectContaining({
        kind: 'updated',
        ident: mailbox.restIdOf('a'),
        remoteRef: 'F1',
      }),
      { kind: 'deleted', ident: 'a' },
    ]);
  });

  it('a new folder is walked from empty without a full resync', async () => {
    mailbox.addFolder('F2').upsert('F2', 'c', { givenName: 'Cara' });

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(false);
    expect(summary.applied).toBe(1);
    expect(
      Object.keys(parseOutlookCursor(harness.cursor)!.folders).sort()
    ).toEqual([DEFAULT, 'F1', 'F2'].sort());
  });

  it('partial update: refetches /me/contacts/{id} with the full $select', async () => {
    mailbox.upsert('F1', 'b', { givenName: 'Robert' }).partialNext('b');

    const summary = await harness.run();

    expect(mailbox.requests).toContain(
      `/me/contacts/b?$select=${OUTLOOK_CONTACT_SELECT}`
    );
    expect(summary.applied).toBe(1);
    expect(harness.local.read('b')?.payload).toMatchObject({
      first_name: 'Robert',
    });
  });

  it('partial update whose refetch answers 404 is treated as removed', async () => {
    mailbox.upsert('F1', 'b', { givenName: 'Robert' }).partialNext('b');
    // Gone by the time the refetch lands.
    mailbox.onRequest = (path) => {
      if (path.startsWith('/me/contacts/b?')) {
        mailbox.onRequest = null;
        mailbox.remove('F1', 'b');
      }
    };

    const events = await drain(connectorFor(mailbox, harness.cursor));

    expect(events).toEqual([{ kind: 'deleted', ident: 'b' }]);
  });

  it('a refetch whose 2xx body cannot be read fails the run and never tombstones the live contact', async () => {
    const before = harness.cursor;
    mailbox
      .upsert('F1', 'b', { givenName: 'Robert' })
      .partialNext('b')
      .garbleRefetch('b');

    await expect(harness.run()).rejects.toBeInstanceOf(GraphRequestError);

    expect(harness.local.tombstones).toEqual([]);
    expect(harness.local.read('b')).toBeDefined();
    expect(harness.cursor).toBe(before);
  });

  it('an entry without a changeKey counts as partial: refetched, then applied with its changeKey as remote_version', async () => {
    mailbox.upsert('F1', 'b', { givenName: 'Robert' }).noChangeKeyNext('b');

    const summary = await harness.run();

    expect(mailbox.requests).toContain(
      `/me/contacts/b?$select=${OUTLOOK_CONTACT_SELECT}`
    );
    expect(summary.applied).toBe(1);
    expect(harness.status.getOne(SOURCE, 'b')?.remote_version).toBe(
      mailbox.contact('b')!.changeKey
    );
  });

  it('a refetch still without a changeKey fails that item only: no write, no upload, cursor held, then it recovers', async () => {
    const before = harness.cursor;
    const storedVersion = harness.status.getOne(SOURCE, 'b')?.remote_version;
    mailbox
      .upsert('F1', 'b', { givenName: 'Robert' })
      .upsert(DEFAULT, 'a', { givenName: 'Ada v2' })
      .noChangeKeyNext('b')
      .refetchWithoutChangeKey('b');

    const failed = await harness.run();

    expect(failed.applied).toBe(1); // `a` still lands
    expect(failed.failed).toBe(1);
    expect(failed.failures).toEqual([
      { ident: 'b', error: expect.stringContaining('no payload') },
    ]);
    expect(failed.newToken).toBeUndefined();
    expect(harness.cursor).toBe(before);
    expect(harness.local.read('b')?.payload).toMatchObject({
      first_name: 'Bob',
    });
    expect(harness.status.getOne(SOURCE, 'b')?.remote_version).toBe(
      storedVersion
    );

    mailbox.refetchWithoutChangeKey('b', false);
    const recovered = await harness.run();
    expect(recovered.failed).toBe(0);
    expect(harness.local.read('b')?.payload).toMatchObject({
      first_name: 'Robert',
    });
    expect(harness.cursor).not.toBe(before);
  });

  it.each([DEFAULT, 'F1', 'folders'])(
    'token expired (%s): the whole run re-walks every folder from empty and reports a full resync',
    async (expired) => {
      // A contact deleted while the link was dead never gets an @removed.
      mailbox.remove('F1', 'b');
      mailbox.expire(expired);

      const summary = await harness.run();

      expect(harness.lastConnector!.isFullResync()).toBe(true);
      expect(summary.aborted).toBeNull();
      // Guarded mark-and-sweep: b is gone, a/anchor converge (no rewrite).
      expect(harness.local.tombstones).toEqual(['b']);
      expect(harness.local.writes).toHaveLength(3);
      const restarted = mailbox.requests.filter(
        (r) => r === OUTLOOK_FOLDERS_DELTA_PATH
      );
      expect(restarted).toHaveLength(1);
    }
  );

  it('re-walk after an abandoned pass reports ids it yielded live but the full listing lost', async () => {
    // The first (incremental) pass yields `a` from the default folder, then
    // F1's link is dead; meanwhile `a` was deleted while F1 was walked.
    mailbox.upsert(DEFAULT, 'a', { givenName: 'Ada v2' });
    mailbox.expire('F1');
    const connector = connectorFor(mailbox, harness.cursor);
    mailbox.onRequest = (path) => {
      if (path === OUTLOOK_FOLDERS_DELTA_PATH) {
        mailbox.onRequest = null;
        mailbox.remove(DEFAULT, 'a');
      }
    };

    const events = await drain(connector);

    expect(connector.isFullResync()).toBe(true);
    expect(events.filter((e) => e.ident === 'a').at(-1)).toEqual({
      kind: 'deleted',
      ident: 'a',
    });
  });

  it('removed folder: the run re-walks everything and its contacts are swept', async () => {
    mailbox.removeFolder('F1');

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(summary.aborted).toBeNull();
    expect(harness.local.tombstones).toEqual(['b']);
    expect(parseOutlookCursor(harness.cursor)!.folders).not.toHaveProperty(
      'F1'
    );
  });

  it('a known folder whose stored link 404s on an incremental run (its removal not yet in the folder delta): full re-walk, its contacts tombstoned', async () => {
    // F1 disappears after the folder delta was read, so the incremental
    // pass still walks it — and its stored link answers 404.
    mailbox.onRequest = (path) => {
      if (path.startsWith('/fake/contacts/F1')) {
        mailbox.onRequest = null;
        mailbox.removeFolder('F1');
      }
    };

    const summary = await harness.run();

    expect(harness.lastConnector!.isFullResync()).toBe(true);
    expect(summary.aborted).toBeNull();
    expect(summary.failed).toBe(0);
    expect(harness.local.tombstones).toEqual(['b']);
    expect(harness.local.read('a')).toBeDefined();
    expect(
      mailbox.requests.filter((r) => r === OUTLOOK_FOLDERS_DELTA_PATH)
    ).toHaveLength(1);
    expect(parseOutlookCursor(harness.cursor)!.folders).not.toHaveProperty(
      'F1'
    );
  });

  it('mid-walk failure: no cursor; the next run resumes the old one', async () => {
    const before = harness.cursor;
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' });
    mailbox.onRequest = (path) => {
      if (path.startsWith('/fake/contacts/F1')) mailbox.goOffline();
    };

    await expect(harness.run()).rejects.toThrow(GraphRequestError);
    expect(harness.cursor).toBe(before);

    mailbox.onRequest = null;
    mailbox.goOnline();
    mailbox.requests.length = 0;
    const summary = await harness.run();
    expect(summary.applied).toBe(1);
    expect(mailbox.requests[0]).toBe(
      relative(parseOutlookCursor(before)!.folders_delta)
    );
  });

  it('a contacts delta that ends without a deltaLink fails the run; the folder is never dropped from the cursor', async () => {
    const before = harness.cursor;
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' }).dropDeltaLinkNext('F1');

    await expect(harness.run()).rejects.toThrow(
      /contacts delta ended without a deltaLink/
    );
    expect(harness.cursor).toBe(before);
  });

  it('a folder delta that ends without a deltaLink fails the run; the next run resumes the old folder link', async () => {
    const before = harness.cursor;
    mailbox.dropDeltaLinkNext('folders');

    await expect(harness.run()).rejects.toThrow(
      /folder delta ended without a deltaLink/
    );
    expect(harness.cursor).toBe(before);

    mailbox.requests.length = 0;
    await harness.run();
    expect(mailbox.requests[0]).toBe(
      relative(parseOutlookCursor(before)!.folders_delta)
    );
  });

  it.each<
    [string, { folders_delta?: string; folders?: Record<string, string> }]
  >([
    ['an empty folder-delta link', { folders_delta: '' }],
    ['an empty contacts link', { folders: { [DEFAULT]: '' } }],
  ])(
    'a stored cursor holding %s heals with a walk from empty instead of wedging every run',
    async (_label, corruption) => {
      const stored = parseOutlookCursor(harness.cursor)!;
      harness.cursor = serializeOutlookCursor({
        ...stored,
        ...corruption,
        folders: { ...stored.folders, ...corruption.folders },
      });
      mailbox.addFolder('F2').upsert('F2', 'c', { givenName: 'Cara' });
      mailbox.requests.length = 0;

      const summary = await harness.run();

      expect(mailbox.requests[0]).toBe(OUTLOOK_FOLDERS_DELTA_PATH);
      expect(summary.applied).toBe(1);
      expect(harness.local.tombstones).toEqual([]);
      const healed = parseOutlookCursor(harness.cursor)!;
      expect(healed.folders_delta).not.toBe('');
      expect(Object.keys(healed.folders).sort()).toEqual(
        [DEFAULT, 'F1', 'F2'].sort()
      );
      expect(Object.values(healed.folders)).not.toContain('');
    }
  );

  it('throttled: a 429 with Retry-After: 2 waits 2 s and the run completes', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' });
    mailbox.failOn('/fake/contacts/F1', { status: 429, retryAfter: '2' });

    const summary = await new SyncEngine({
      statusRepo: harness.status,
      localStore: harness.local,
    }).run(connectorFor(mailbox, harness.cursor, mailbox.client({ sleep })));

    expect(sleep).toHaveBeenCalledWith(2000);
    expect(summary.applied).toBe(1);
    expect(summary.newToken).toBeDefined();
  });

  it('throttled until retries run out: the run fails and saves no cursor', async () => {
    const before = harness.cursor;
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' });
    mailbox.failOn('/fake/contacts/F1', { status: 503, retryAfter: '1' }, 99);

    await expect(harness.run()).rejects.toMatchObject({ status: 503 });
    expect(harness.cursor).toBe(before);
  });

  it('a non-default folder deleted during a FULL walk is skipped, not fatal', async () => {
    mailbox.addFolder('F9');
    mailbox.onRequest = (path) => {
      if (path.includes('/contactFolders/F9/')) {
        mailbox.onRequest = null;
        mailbox.removeFolder('F9');
      }
    };

    const connector = connectorFor(mailbox, null);
    await drain(connector);

    // Skipped only once the folder lookup confirms it is gone.
    expect(mailbox.requests).toContain(contactFolderPath('F9'));
    expect(
      Object.keys(parseOutlookCursor(connector.getNewToken())!.folders).sort()
    ).toEqual([DEFAULT, 'F1'].sort());
  });

  it('a non-default folder answering 404 during a full re-walk while it still exists fails the run; the next run walks it again', async () => {
    mailbox.addFolder('F9').upsert('F9', 'c', { givenName: 'Cy' });
    await harness.run();
    const before = harness.cursor;
    expect(Object.keys(parseOutlookCursor(before)!.folders)).toContain('F9');

    // F1's link expires (forcing a re-walk) and F9's from-empty walk answers
    // a 404 although F9 still exists (eventual consistency).
    mailbox.expire('F1');
    mailbox.failOn(contactsDeltaPath('F9'), {
      status: 404,
      code: 'ErrorItemNotFound',
    });
    await expect(harness.run()).rejects.toBeInstanceOf(GraphRequestError);
    expect(harness.cursor).toBe(before);
    expect(harness.local.tombstones).toEqual([]);

    mailbox.requests.length = 0;
    await harness.run();
    expect(mailbox.requests).toContain(contactsDeltaPath('F9'));
    expect(Object.keys(parseOutlookCursor(harness.cursor)!.folders)).toContain(
      'F9'
    );
    expect(harness.local.tombstones).toEqual([]);
    expect(harness.local.read('c')?.payload).toMatchObject({
      first_name: 'Cy',
    });
  });

  it('the DEFAULT folder answering 404 during a full re-walk fails the run: no cursor, no sweep', async () => {
    const before = harness.cursor;
    mailbox.expire('F1'); // forces the re-walk …
    // … whose from-empty walk of the default folder answers 404 (the
    // incremental pass resumed it through its stored /fake/contacts link).
    // Even a folder lookup answering 404 never makes it skippable.
    mailbox
      .failOn(contactsDeltaPath(DEFAULT), {
        status: 404,
        code: 'ErrorItemNotFound',
      })
      .failOn(contactFolderPath(DEFAULT), {
        status: 404,
        code: 'ErrorItemNotFound',
      });

    await expect(harness.run()).rejects.toBeInstanceOf(GraphRequestError);

    expect(harness.cursor).toBe(before);
    expect(harness.local.tombstones).toEqual([]);
  });

  it('the DEFAULT folder answering 404 on a first sync fails the run with no cursor', async () => {
    const fresh = new FakeGraphMailbox()
      .addFolder('F1')
      .upsert(DEFAULT, 'a', { givenName: 'Ada' })
      .upsert('F1', 'b', { givenName: 'Bob' });
    fresh
      .failOn(contactsDeltaPath(DEFAULT), {
        status: 404,
        code: 'ErrorItemNotFound',
      })
      .failOn(contactFolderPath(DEFAULT), {
        status: 404,
        code: 'ErrorItemNotFound',
      });
    const connector = connectorFor(fresh, null);

    await expect(drain(connector)).rejects.toBeInstanceOf(GraphRequestError);
    expect(connector.getNewToken()).toBeUndefined();
  });

  it('a non-default folder’s 410 during a full re-walk fails the run with no cursor saved', async () => {
    const before = harness.cursor;
    mailbox.upsert('F1', 'b', { givenName: 'Bobby' });
    mailbox.expire(DEFAULT); // forces the re-walk …
    mailbox.failOn(contactsDeltaPath('F1'), {
      status: 410,
      code: 'SyncStateNotFound',
    }); // … whose F1 walk expires too

    await expect(harness.run()).rejects.toBeInstanceOf(GraphGoneError);

    expect(harness.cursor).toBe(before);
    expect(harness.local.writes).toHaveLength(3);
    expect(harness.local.tombstones).toEqual([]);
  });
});

describe('OutlookSyncConnector — read-only and cursor format', () => {
  it('upload and deleteRemote refuse with NotSupportedInReadOnlyMode', async () => {
    const connector = connectorFor(new FakeGraphMailbox(), null);
    await expect(connector.upload('a', { ident: 'a' })).rejects.toBeInstanceOf(
      NotSupportedInReadOnlyMode
    );
    await expect(connector.deleteRemote('a')).rejects.toBeInstanceOf(
      NotSupportedInReadOnlyMode
    );
  });

  it('round-trips the versioned cursor and rejects malformed ones', () => {
    const cursor = {
      v: 1 as const,
      default_folder_id: 'AAMkDef',
      folders_delta: 'https://graph.microsoft.com/v1.0/x',
      folders: { AAMkDef: 'https://graph.microsoft.com/v1.0/y' },
    };
    expect(parseOutlookCursor(serializeOutlookCursor(cursor))).toEqual(cursor);
    const unresolved = { ...cursor, default_folder_id: null, folders: {} };
    expect(parseOutlookCursor(serializeOutlookCursor(unresolved))).toEqual(
      unresolved
    );
    expect(parseOutlookCursor(null)).toBeNull();
    expect(parseOutlookCursor('not json')).toBeNull();
    expect(
      parseOutlookCursor('{"v":1,"default_folder_id":null,"folders":{}}')
    ).toBeNull();
    expect(
      parseOutlookCursor(
        '{"v":1,"default_folder_id":"","folders_delta":"x","folders":{}}'
      )
    ).toBeNull();
    expect(
      parseOutlookCursor(
        '{"v":1,"default_folder_id":null,"folders_delta":"x","folders":{"a":1}}'
      )
    ).toBeNull();
    // An empty link can never be resumed: the cursor is malformed.
    expect(
      parseOutlookCursor(
        '{"v":1,"default_folder_id":null,"folders_delta":"","folders":{}}'
      )
    ).toBeNull();
    expect(
      parseOutlookCursor(
        '{"v":1,"default_folder_id":null,"folders_delta":"x","folders":{"a":""}}'
      )
    ).toBeNull();
  });

  it('getNewToken is undefined until a walk completes', async () => {
    const mailbox = new FakeGraphMailbox().goOffline();
    const connector = connectorFor(mailbox, null);
    await expect(drain(connector)).rejects.toBeInstanceOf(GraphRequestError);
    expect(connector.getNewToken()).toBeUndefined();
  });
});

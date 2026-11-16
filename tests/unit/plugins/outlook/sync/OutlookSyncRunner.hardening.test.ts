// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncRunner — Story 54.3: the connector receives the host's
 * live-record count; an empty full listing fails the run with
 * `code: OUTLOOK_EMPTY_LISTING`; a re-walk records its time and reason under
 * the `lastResync*` plugin settings; the background photo pass starts after
 * the result (single-flight, never delaying or failing it); and the
 * read-only health readout.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { OutlookSyncRunner } from '../../../../../src/plugins/outlook/sync/OutlookSyncRunner';
import {
  OUTLOOK_EMPTY_LISTING_CODE,
  type OutlookSyncConnector,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
import {
  OUTLOOK_LAST_RESYNC_AT_KEY,
  OUTLOOK_LAST_RESYNC_REASON_KEY,
  OUTLOOK_LAST_RESYNC_SOURCE_KEY,
  recordOutlookResync,
} from '../../../../../src/plugins/outlook/sync/outlookSyncHealth';
import type {
  PluginContactSyncAccess,
  PluginContactSyncRequest,
  PluginSettingsAccessor,
  SyncRunSummary,
} from '../../../../../src/plugins/core/types';
import {
  FakeGraphMailbox,
  FAKE_DEFAULT_FOLDER_ID,
} from './fakes/FakeGraphMailbox';

const SOURCE = 'outlook:u-1';

function summary(over: Partial<SyncRunSummary> = {}): SyncRunSummary {
  return {
    source: SOURCE,
    applied: 1,
    conflicts: 0,
    skipped: 0,
    failed: 0,
    aborted: null,
    conflictOutcomes: [],
    failures: [],
    quarantinedNew: 0,
    quarantinedSkipped: 0,
    newToken: 'cursor',
    ...over,
  };
}

function memorySettings(): PluginSettingsAccessor & {
  values: Map<string, string>;
} {
  const values = new Map<string, string>();
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

function setup(mailbox: FakeGraphMailbox = new FakeGraphMailbox()) {
  let cursor: string | null = null;
  let liveRecords = 0;
  const pending: Array<{ ident: string; change_key: string }> = [];
  const contactSync = {
    runSync: vi.fn(async (request: PluginContactSyncRequest) => {
      const connector = request.makeConnector(cursor);
      for await (const _event of connector.listChanges()) {
        // drained, as the engine does before writing
      }
      const token = connector.getNewToken();
      if (token) cursor = token;
      return summary({ newToken: token });
    }),
    lastCompletedAt: vi.fn(() => null),
    liveRecordCount: vi.fn(() => liveRecords),
    listPhotoPending: vi.fn((_s: string, limit: number) =>
      pending.slice(0, limit)
    ),
    setPhoto: vi.fn(() => true),
    notifyPhotosStored: vi.fn(),
    getHealth: vi.fn(() => ({
      last_completed_at: '2026-10-14T08:00:00.000Z',
      cursor,
      open_conflicts: 2,
      quarantined: 1,
      photos_pending: pending.length,
    })),
  } satisfies PluginContactSyncAccess;
  const settings = memorySettings();
  const runner = new OutlookSyncRunner({
    oauth: {
      isConfigured: vi.fn(async () => true),
      getIntegration: vi.fn(
        async () =>
          ({
            id: 'int-1',
            properties: { status: 'connected', user_id: 'u-1' },
          }) as never
      ),
      getValidAccessToken: vi.fn(async () => ({ success: true, data: 'at' })),
    },
    entityService: { updateEntity: vi.fn() } as never,
    contactSync,
    settings,
    graphOptions: {
      fetchImpl: mailbox.fetch,
      sleep: async () => {},
      random: () => 0.5,
    },
  });
  return {
    runner,
    contactSync,
    settings,
    mailbox,
    pending,
    setLiveRecords: (n: number) => {
      liveRecords = n;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('empty full listing (owner decision 2)', () => {
  it('hands the connector the live-record count and fails the run with OUTLOOK_EMPTY_LISTING', async () => {
    const m = setup();
    m.setLiveRecords(4);

    const result = await m.runner.runNow();

    expect(m.contactSync.liveRecordCount).toHaveBeenCalledWith(SOURCE);
    expect(result).toMatchObject({
      success: false,
      code: OUTLOOK_EMPTY_LISTING_CODE,
    });
    expect(m.contactSync.listPhotoPending).not.toHaveBeenCalled();
  });

  it('an ordinary failure carries no code', async () => {
    const m = setup();
    m.contactSync.runSync.mockRejectedValueOnce(new Error('disk full'));
    const result = await m.runner.runNow();
    expect(result).toEqual({ success: false, error: 'disk full' });
  });
});

describe('resync record', () => {
  it('a run that re-walked after a 410 records time, reason and source', async () => {
    const mailbox = new FakeGraphMailbox().upsert(FAKE_DEFAULT_FOLDER_ID, 'a', {
      givenName: 'Ada',
    });
    const m = setup(mailbox);
    await m.runner.runNow();
    expect(m.settings.set).not.toHaveBeenCalled(); // an initial sync is no resync

    mailbox.expire(FAKE_DEFAULT_FOLDER_ID);
    await m.runner.runNow();

    expect(m.settings.values.get(OUTLOOK_LAST_RESYNC_REASON_KEY)).toBe(
      'token-expired'
    );
    expect(m.settings.values.get(OUTLOOK_LAST_RESYNC_SOURCE_KEY)).toBe(SOURCE);
    expect(
      Number.isNaN(
        Date.parse(m.settings.values.get(OUTLOOK_LAST_RESYNC_AT_KEY)!)
      )
    ).toBe(false);

    const health = await m.runner.getHealth();
    expect(health.data).toMatchObject({
      has_cursor: true,
      folders_with_delta_link: 1,
      open_conflicts: 2,
      quarantined: 1,
      last_resync_reason: 'token-expired',
    });
  });

  it('a settings failure never fails the run', async () => {
    const mailbox = new FakeGraphMailbox().upsert(FAKE_DEFAULT_FOLDER_ID, 'a', {
      givenName: 'Ada',
    });
    const m = setup(mailbox);
    await m.runner.runNow();
    mailbox.expire('folders');
    vi.mocked(m.settings.set).mockRejectedValue(new Error('locked'));

    expect((await m.runner.runNow()).success).toBe(true);
  });
});

describe('background photo pass (owner decisions 4 and 5)', () => {
  it('starts after the result, stores pending photos and broadcasts once', async () => {
    const mailbox = new FakeGraphMailbox()
      .upsert(FAKE_DEFAULT_FOLDER_ID, 'a', { givenName: 'Ada' })
      .setPhoto('a', new Uint8Array([1, 2]));
    const m = setup(mailbox);
    m.pending.push({ ident: 'a', change_key: 'ck-1' });

    expect((await m.runner.runNow()).success).toBe(true);
    const pass = m.runner.photoPassInFlight();
    expect(pass).not.toBeNull();

    expect(await pass).toMatchObject({ fetched: 1, stored: 1 });
    expect(m.contactSync.setPhoto).toHaveBeenCalledWith(
      SOURCE,
      'a',
      'ck-1',
      new Uint8Array([1, 2])
    );
    expect(m.contactSync.notifyPhotosStored).toHaveBeenCalledWith(SOURCE, 1);
    expect(m.runner.photoPassInFlight()).toBeNull();
    expect(mailbox.photoRequests()).toEqual(['/me/contacts/a/photo/$value']);
  });

  it('is single-flight: a run finishing while a photo pass is in flight starts no second pass', async () => {
    const mailbox = new FakeGraphMailbox().upsert(FAKE_DEFAULT_FOLDER_ID, 'a', {
      givenName: 'Ada',
    });
    let release!: () => void;
    const hang = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = setup(mailbox);
    m.pending.push({ ident: 'a', change_key: 'ck-1' });
    const fetch = mailbox.fetch;
    (
      m.runner as unknown as {
        deps: { graphOptions: { fetchImpl: typeof fetch } };
      }
    ).deps.graphOptions.fetchImpl = async (input, init) => {
      if (String(input).endsWith('/photo/$value')) await hang;
      return fetch(input, init);
    };

    await m.runner.runNow();
    const pass = m.runner.photoPassInFlight();
    await m.runner.runNow();

    expect(m.runner.photoPassInFlight()).toBe(pass);
    expect(m.contactSync.listPhotoPending).toHaveBeenCalledTimes(1);
    release();
    await pass;
  });

  it('a photo pass that blows up is only logged; the sync result is already delivered', async () => {
    const m = setup();
    m.contactSync.listPhotoPending.mockImplementation(() => {
      throw new Error('db gone');
    });

    expect((await m.runner.runNow()).success).toBe(true);
    expect(await m.runner.photoPassInFlight()).toBeNull();
  });

  it('the result never waits for photos: the run resolves while a photo request hangs', async () => {
    const mailbox = new FakeGraphMailbox().upsert(FAKE_DEFAULT_FOLDER_ID, 'a', {
      givenName: 'Ada',
    });
    let release!: () => void;
    const hang = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = setup(mailbox);
    m.pending.push({ ident: 'a', change_key: 'ck-1' });
    const fetch = mailbox.fetch;
    (
      m.runner as unknown as {
        deps: { graphOptions: { fetchImpl: typeof fetch } };
      }
    ).deps.graphOptions.fetchImpl = async (input, init) => {
      if (String(input).endsWith('/photo/$value')) await hang;
      return fetch(input, init);
    };

    expect((await m.runner.runNow()).success).toBe(true);
    expect(m.contactSync.setPhoto).not.toHaveBeenCalled();
    release();
    await m.runner.photoPassInFlight();
    expect(m.contactSync.setPhoto).toHaveBeenCalledWith(
      SOURCE,
      'a',
      'ck-1',
      null
    );
  });
});

describe('getHealth', () => {
  it('is null when no account is connected, or without a host contactSync', async () => {
    const m = setup();
    (
      m.runner as unknown as {
        deps: { oauth: { getIntegration: () => Promise<null> } };
      }
    ).deps.oauth.getIntegration = async () => null;
    expect(await m.runner.getHealth()).toEqual({ success: true, data: null });
  });

  it('ignores a resync recorded for another account', async () => {
    const m = setup();
    await recordOutlookResync(m.settings, 'outlook:other', 'folder-removed');

    const health = await m.runner.getHealth();
    expect(health.data).toMatchObject({
      has_cursor: false,
      folders_with_delta_link: 0,
      last_resync_at: null,
      last_resync_reason: null,
    });
  });

  it('a host failure is an error result', async () => {
    const m = setup();
    m.contactSync.getHealth.mockImplementation(() => {
      throw new Error('no db');
    });
    expect(await m.runner.getHealth()).toEqual({
      success: false,
      error: 'no db',
    });
  });

  it('works without settings (no resync readout)', async () => {
    const m = setup();
    const bare = new OutlookSyncRunner({
      oauth: (m.runner as unknown as { deps: { oauth: never } }).deps.oauth,
      entityService: {} as never,
      contactSync: m.contactSync,
    });
    expect((await bare.getHealth()).data).toMatchObject({
      last_resync_at: null,
    });
  });
});

// Keep the connector type import used (documents what makeConnector builds).
export type _Connector = OutlookSyncConnector;

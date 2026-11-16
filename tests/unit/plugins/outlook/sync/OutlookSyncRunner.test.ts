// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncRunner — Story 54.2: the gate chain (configured → connected →
 * token → user_id), skip reasons (`not_connected`, `consent`, `reauth`),
 * single-flight coalescing, per-account sources, and the status readout.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  OutlookSyncRunner,
  type OutlookSyncRunnerDeps,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncRunner';
import {
  OutlookSyncConnector,
  serializeOutlookCursor,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
import { GRAPH_BASE_URL } from '../../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import { logger } from '../../../../../src/utils/logger';
import type {
  PluginContactSyncRequest,
  SyncRunSummary,
} from '../../../../../src/plugins/core/types';

function summary(over: Partial<SyncRunSummary> = {}): SyncRunSummary {
  return {
    source: 'outlook:u-1',
    applied: 3,
    conflicts: 0,
    skipped: 1,
    failed: 0,
    aborted: null,
    conflictOutcomes: [],
    failures: [],
    quarantinedNew: 0,
    quarantinedSkipped: 0,
    newToken: '{"v":1}',
    ...over,
  };
}

function setup(
  options: {
    configured?: boolean;
    integration?: { id: string; properties?: Record<string, unknown> } | null;
    token?: { success: boolean; data?: string; error?: string; code?: string };
    contactSync?: OutlookSyncRunnerDeps['contactSync'] | 'none';
    graphOptions?: OutlookSyncRunnerDeps['graphOptions'];
  } = {}
) {
  let integration =
    options.integration === undefined
      ? {
          id: 'int-1',
          properties: { status: 'connected', user_id: 'u-1' },
        }
      : options.integration;
  const oauth = {
    isConfigured: vi.fn(async () => options.configured ?? true),
    getIntegration: vi.fn(async () => integration as never),
    getValidAccessToken: vi.fn(
      async () => options.token ?? { success: true, data: 'at' }
    ),
  };
  const entityService = {
    updateEntity: vi.fn(async () => ({ success: true })),
  };
  const runSync = vi.fn(async (_request: PluginContactSyncRequest) =>
    summary()
  );
  const lastCompletedAt = vi.fn(() => '2026-10-09T08:00:00.000Z');
  const contactSync =
    options.contactSync === 'none'
      ? null
      : (options.contactSync ?? {
          runSync,
          lastCompletedAt,
          liveRecordCount: vi.fn(() => 0),
          listPhotoPending: vi.fn(() => []),
          setPhoto: vi.fn(() => false),
          notifyPhotosStored: vi.fn(),
          getHealth: vi.fn(() => ({
            last_completed_at: null,
            cursor: null,
            open_conflicts: 0,
            quarantined: 0,
            photos_pending: 0,
          })),
        });
  const runner = new OutlookSyncRunner({
    oauth,
    entityService: entityService as never,
    contactSync,
    graphOptions: options.graphOptions,
  });
  return {
    runner,
    oauth,
    entityService,
    runSync,
    lastCompletedAt,
    setIntegration: (next: typeof integration) => {
      integration = next;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('gate chain', () => {
  it('not configured → skip not_connected before any token or engine call', async () => {
    const m = setup({ configured: false });
    expect(await m.runner.runNow()).toEqual({
      success: true,
      data: { status: 'skipped', reason: 'not_connected' },
    });
    expect(m.oauth.getValidAccessToken).not.toHaveBeenCalled();
    expect(m.runSync).not.toHaveBeenCalled();
  });

  it('no host contactSync → skip not_connected', async () => {
    const m = setup({ contactSync: 'none' });
    expect((await m.runner.runNow()).data).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
  });

  it.each([
    ['no integration', null],
    ['pending', { id: 'int-1', properties: { status: 'pending' } }],
    ['disconnected', { id: 'int-1', properties: { status: 'disconnected' } }],
  ])('%s → skip not_connected', async (_label, integration) => {
    const m = setup({ integration });
    expect((await m.runner.runNow()).data).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
    expect(m.oauth.getValidAccessToken).not.toHaveBeenCalled();
  });

  it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'])(
    'a %s refusal → skip consent (not an error), no Graph call, no engine run',
    async (code) => {
      const m = setup({ token: { success: false, code, error: 'refused' } });
      expect(await m.runner.runNow()).toEqual({
        success: true,
        data: { status: 'skipped', reason: 'consent' },
      });
      expect(m.runSync).not.toHaveBeenCalled();
      expect(m.entityService.updateEntity).not.toHaveBeenCalled();
    }
  );

  it('OAUTH_REAUTH_REQUIRED → entity status error, skip reauth', async () => {
    const m = setup({
      token: { success: false, error: 'OAUTH_REAUTH_REQUIRED' },
    });
    expect((await m.runner.runNow()).data).toEqual({
      status: 'skipped',
      reason: 'reauth',
    });
    expect(m.entityService.updateEntity).toHaveBeenCalledWith('int-1', {
      status: 'error',
    });
    expect(m.runSync).not.toHaveBeenCalled();
  });

  it('any other token failure is a sync error', async () => {
    const m = setup({
      token: { success: false, error: 'No OAuth credentials found.' },
    });
    expect(await m.runner.runNow()).toEqual({
      success: false,
      error: 'No OAuth credentials found.',
    });
  });

  it('a connected entity without a Graph user_id → skip not_connected', async () => {
    const m = setup({
      integration: { id: 'int-1', properties: { status: 'connected' } },
    });
    expect((await m.runner.runNow()).data).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
    expect(m.runSync).not.toHaveBeenCalled();
  });
});

describe('runs', () => {
  it('runs the host engine over outlook:<user_id> with a connector built from the stored cursor', async () => {
    const m = setup();

    const result = await m.runner.runNow();

    expect(result).toEqual({
      success: true,
      data: {
        status: 'completed',
        applied: 3,
        conflicts: 0,
        skipped: 1,
        failed: 0,
        aborted: false,
        quarantined_new: 0,
      },
    });
    // The card reads the last sync through getStatus; the run result
    // carries no last-completion field (and pays no read for one).
    expect(m.lastCompletedAt).not.toHaveBeenCalled();
    const request = m.runSync.mock.calls[0][0];
    expect(request.source).toBe('outlook:u-1');
    const connector = request.makeConnector(null);
    expect(connector).toBeInstanceOf(OutlookSyncConnector);
    expect(connector.source).toBe('outlook:u-1');
  });

  it('resumes the connector from the persisted cursor (incremental, not a full re-walk)', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      urls.push(String(url));
      return Response.json({ value: [], '@odata.deltaLink': String(url) });
    });
    const m = setup({ graphOptions: { fetchImpl: fetchImpl as never } });
    let fullResync: boolean | null = null;
    m.runSync.mockImplementationOnce(async (request) => {
      const connector = request.makeConnector(
        serializeOutlookCursor({
          v: 1,
          default_folder_id: 'D',
          folders_delta: `${GRAPH_BASE_URL}/fd`,
          folders: {},
        })
      );
      for await (const _event of connector.listChanges()) {
        // drain
      }
      fullResync = connector.isFullResync?.() ?? false;
      return summary();
    });

    expect((await m.runner.runNow()).success).toBe(true);
    // The walk starts from the stored folder deltaLink, not from empty.
    expect(urls[0]).toBe(`${GRAPH_BASE_URL}/fd`);
    expect(fullResync).toBe(false);
  });

  it('reports the items this run set aside (quarantined: never retried automatically)', async () => {
    const m = setup();
    m.runSync.mockResolvedValueOnce(
      summary({ failed: 1, quarantinedNew: 1, newToken: undefined })
    );
    expect((await m.runner.runNow()).data).toMatchObject({
      status: 'completed',
      failed: 1,
      quarantined_new: 1,
    });
  });

  it.each(['storage-empty', 'full-resync-empty'] as const)(
    'reports a %s abort as aborted and logs its reason',
    async (reason) => {
      const m = setup();
      m.runSync.mockResolvedValueOnce(
        summary({
          applied: 0,
          newToken: undefined,
          aborted: { reason, source: 'outlook:u-1', side: 'remote' },
        })
      );
      expect((await m.runner.runNow()).data).toMatchObject({
        status: 'completed',
        aborted: true,
      });
      expect(logger.info).toHaveBeenCalledWith(
        'Outlook contact sync finished',
        expect.objectContaining({ aborted: reason, aborted_side: 'remote' })
      );
    }
  );

  it('double click: a second Sync now joins the run in flight and gets its summary', async () => {
    const m = setup();
    let finish!: (value: SyncRunSummary) => void;
    m.runSync.mockImplementationOnce(
      () =>
        new Promise<SyncRunSummary>((resolve) => {
          finish = resolve;
        })
    );

    const first = m.runner.runNow();
    const second = m.runner.runNow();
    expect(second).toBe(first);
    expect(m.runner.isRunning()).toBe(true);
    await vi.waitFor(() => expect(m.runSync).toHaveBeenCalledTimes(1));
    finish(summary());

    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
    expect(m.runSync).toHaveBeenCalledTimes(1);
    expect(m.runner.isRunning()).toBe(false);

    // Once settled, the next click starts a fresh run.
    await m.runner.runNow();
    expect(m.runSync).toHaveBeenCalledTimes(2);
  });

  it('account changed: a new user_id syncs a new source; the old one is untouched', async () => {
    const m = setup();
    await m.runner.runNow();
    m.setIntegration({
      id: 'int-1',
      properties: { status: 'connected', user_id: 'u-2' },
    });

    await m.runner.runNow();

    expect(m.runSync.mock.calls.map(([request]) => request.source)).toEqual([
      'outlook:u-1',
      'outlook:u-2',
    ]);
  });

  it('a sign-in that expires mid-walk ends the run as a reauth skip', async () => {
    const m = setup();
    m.oauth.getValidAccessToken
      .mockResolvedValueOnce({ success: true, data: 'at' })
      .mockResolvedValue({ success: false, error: 'OAUTH_REAUTH_REQUIRED' });
    m.runSync.mockImplementationOnce(async (request) => {
      const connector = request.makeConnector(null);
      for await (const _event of connector.listChanges()) {
        // drain
      }
      return summary();
    });

    expect((await m.runner.runNow()).data).toEqual({
      status: 'skipped',
      reason: 'reauth',
    });
    expect(m.entityService.updateEntity).toHaveBeenCalledWith('int-1', {
      status: 'error',
    });
  });

  it('a failed run is an error result; the runner keeps serving', async () => {
    const m = setup();
    m.runSync.mockRejectedValueOnce(
      new Error('Graph request failed (network)')
    );

    expect(await m.runner.runNow()).toEqual({
      success: false,
      error: 'Graph request failed (network)',
    });
    expect((await m.runner.runNow()).success).toBe(true);
  });
});

describe('account binding (a run serves only the account it started for)', () => {
  type Mailbox = 'A' | 'B';

  function graphContact(mailbox: Mailbox, n: number) {
    return {
      id: `${mailbox}-contact-${n}`,
      changeKey: `ck-${n}`,
      parentFolderId: `DEF-${mailbox}`,
      givenName: `${mailbox}Given${n}`,
      surname: 'Person',
      displayName: `${mailbox}Given${n} Person`,
      emailAddresses: [],
      businessPhones: [],
      homePhones: [],
      mobilePhone: null,
      companyName: null,
      jobTitle: null,
    };
  }

  /**
   * Graph serving the mailbox of whichever token it is called with; the
   * first call is throttled (429, Retry-After 120 s), so the client sleeps
   * without reading a token — the window a Disconnect/Connect can land in.
   */
  function mailboxGraph() {
    let calls = 0;
    return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      const auth = (init?.headers as Record<string, string>).Authorization;
      const mailbox: Mailbox = auth === 'Bearer tok-B' ? 'B' : 'A';
      if (calls === 1) {
        return new Response('{"error":{"code":"TooManyRequests"}}', {
          status: 429,
          headers: { 'Retry-After': '120' },
        });
      }
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/me/contactFolders/delta')) {
        return Response.json({
          value: [],
          '@odata.deltaLink': `${GRAPH_BASE_URL}/me/contactFolders/delta?$deltatoken=${mailbox}`,
        });
      }
      if (path.endsWith('/me/contacts')) {
        return Response.json({ value: [{ parentFolderId: `DEF-${mailbox}` }] });
      }
      if (path.endsWith('/childFolders')) return Response.json({ value: [] });
      if (path.includes(`/contactFolders/DEF-${mailbox}/contacts/delta`)) {
        return Response.json({
          value: [graphContact(mailbox, 1), graphContact(mailbox, 2)],
          '@odata.deltaLink': `${GRAPH_BASE_URL}/me/contactFolders/DEF-${mailbox}/contacts/delta?$deltatoken=${mailbox}`,
        });
      }
      return new Response('{"error":{"code":"ErrorItemNotFound"}}', {
        status: 404,
      });
    });
  }

  /** A first sync of account A whose throttle sleep runs `during`. */
  function throttledRun(
    during: (
      m: ReturnType<typeof setup>,
      setToken: (t: string | null) => void
    ) => void
  ) {
    let token: string | null = 'tok-A';
    const sleep = vi.fn(async () => {
      during(m, (next) => {
        token = next;
      });
    });
    const graph = mailboxGraph();
    const m = setup({
      integration: {
        id: 'int-1',
        properties: { status: 'connected', user_id: 'A' },
      },
      graphOptions: { fetchImpl: graph as never, sleep },
    });
    m.oauth.getValidAccessToken.mockImplementation(async () =>
      token
        ? { success: true, data: token }
        : { success: false, error: 'No OAuth credentials found.' }
    );
    const listed: string[] = [];
    let savedToken: string | undefined;
    m.runSync.mockImplementation(async (request) => {
      const connector = request.makeConnector(null);
      for await (const event of connector.listChanges()) {
        listed.push(event.ident);
      }
      savedToken = connector.getNewToken();
      return summary({ source: request.source, newToken: savedToken });
    });
    /** The bearer token of every request that reached Graph. */
    const sentTokens = () =>
      graph.mock.calls.map(
        ([, init]) => (init?.headers as Record<string, string>).Authorization
      );
    return { m, sleep, listed, saved: () => savedToken, sentTokens };
  }

  it.each([
    [
      'Disconnect, then Connect as another account (same entity, same key)',
      { id: 'int-1', properties: { status: 'connected', user_id: 'B' } },
      'tok-B',
    ],
    [
      'Disconnect while the token is still served',
      { id: 'int-1', properties: { status: 'disconnected', user_id: 'A' } },
      'tok-A',
    ],
    [
      'the integration entity replaced',
      { id: 'int-2', properties: { status: 'connected', user_id: 'A' } },
      'tok-A',
    ],
    ['the integration entity gone', null, 'tok-A'],
  ])(
    '%s during the run fails it: nothing listed, no cursor',
    async (_label, integration, nextToken) => {
      const run = throttledRun((m, setToken) => {
        m.setIntegration(integration);
        setToken(nextToken);
      });

      expect(await run.m.runner.runNow()).toEqual({
        success: false,
        error: 'The Outlook account changed during the sync',
      });
      expect(run.sleep).toHaveBeenCalledWith(120_000);
      expect(run.listed).toEqual([]);
      expect(run.saved()).toBeUndefined();
      expect(run.sentTokens()).toEqual(['Bearer tok-A']);
    }
  );

  it('a switch landing during the token read itself is caught (token first, account second)', async () => {
    const run = throttledRun(() => {});
    let reads = 0;
    run.m.oauth.getValidAccessToken.mockImplementation(async () => {
      reads += 1;
      // 1: the fail-fast gate, 2: the throttled attempt, 3: after the sleep.
      if (reads < 3) return { success: true, data: 'tok-A' };
      run.m.setIntegration({
        id: 'int-1',
        properties: { status: 'connected', user_id: 'B' },
      });
      return { success: true, data: 'tok-B' };
    });

    expect(await run.m.runner.runNow()).toEqual({
      success: false,
      error: 'The Outlook account changed during the sync',
    });
    expect(run.listed).toEqual([]);
    // B's token never reaches Graph: not even one request reads mailbox B.
    expect(run.sentTokens()).toEqual(['Bearer tok-A']);
  });

  it('a plain Disconnect during the run fails it on the missing token', async () => {
    const run = throttledRun((m, setToken) => {
      m.setIntegration({ id: 'int-1', properties: { status: 'disconnected' } });
      setToken(null);
    });

    expect(await run.m.runner.runNow()).toEqual({
      success: false,
      error: 'No OAuth credentials found.',
    });
    expect(run.listed).toEqual([]);
  });

  it('an undisturbed run walks its own mailbox to the end', async () => {
    const run = throttledRun(() => {});

    expect((await run.m.runner.runNow()).success).toBe(true);
    expect(run.m.runSync.mock.calls[0][0].source).toBe('outlook:A');
    expect(run.listed).toEqual(['A-contact-1', 'A-contact-2']);
    expect(run.saved()).toContain('DEF-A');
  });
});

describe('getStatus', () => {
  it('reports the last completion of the connected source — and nothing else a reader would not use', async () => {
    const m = setup();
    expect((await m.runner.getStatus()).data).toEqual({
      last_completed_at: '2026-10-09T08:00:00.000Z',
      in_progress: false,
    });

    await m.runner.runNow();
    expect((await m.runner.getStatus()).data).toEqual({
      last_completed_at: '2026-10-09T08:00:00.000Z',
      in_progress: false,
    });
    expect(m.lastCompletedAt).toHaveBeenCalledWith('outlook:u-1');
  });

  it('reports in_progress while a run is held open, and not once it settles', async () => {
    const m = setup();
    let finish!: (value: SyncRunSummary) => void;
    m.runSync.mockImplementationOnce(
      () =>
        new Promise<SyncRunSummary>((resolve) => {
          finish = resolve;
        })
    );

    const run = m.runner.runNow();
    await vi.waitFor(() => expect(m.runSync).toHaveBeenCalledTimes(1));

    expect((await m.runner.getStatus()).data).toMatchObject({
      in_progress: true,
    });

    finish(summary());
    await run;
    expect((await m.runner.getStatus()).data).toMatchObject({
      in_progress: false,
    });
  });

  it('reports no completion when not connected', async () => {
    const m = setup({ integration: null });
    expect((await m.runner.getStatus()).data).toEqual({
      last_completed_at: null,
      in_progress: false,
    });
    expect(m.lastCompletedAt).not.toHaveBeenCalled();
  });
});

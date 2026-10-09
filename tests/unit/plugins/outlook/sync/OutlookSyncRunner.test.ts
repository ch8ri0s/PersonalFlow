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
import { OutlookSyncConnector } from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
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
      : (options.contactSync ?? { runSync, lastCompletedAt });
  const runner = new OutlookSyncRunner({
    oauth,
    entityService: entityService as never,
    contactSync,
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
        last_completed_at: '2026-10-09T08:00:00.000Z',
      },
    });
    const request = m.runSync.mock.calls[0][0];
    expect(request.source).toBe('outlook:u-1');
    const connector = request.makeConnector(null);
    expect(connector).toBeInstanceOf(OutlookSyncConnector);
    expect(connector.source).toBe('outlook:u-1');
  });

  it('reports a StorageEmpty abort as aborted', async () => {
    const m = setup();
    m.runSync.mockResolvedValueOnce(
      summary({
        applied: 0,
        newToken: undefined,
        aborted: {
          reason: 'storage-empty',
          source: 'outlook:u-1',
          side: 'remote',
        },
      })
    );
    expect((await m.runner.runNow()).data).toMatchObject({
      status: 'completed',
      aborted: true,
    });
  });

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

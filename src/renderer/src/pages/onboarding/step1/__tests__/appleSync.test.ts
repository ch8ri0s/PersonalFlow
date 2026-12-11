// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The Apple Contacts sync runner (Story 93.4): one case per I/O matrix row,
 * the busy guard, and the outlives-step-1 acceptance criterion.
 */
import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mac = vi.hoisted(() => ({
  getPermissionStatus: vi.fn(),
  requestPermission: vi.fn(),
  import: vi.fn(),
}));
const mockReadCount = vi.hoisted(() => vi.fn());

vi.mock('../../../../ipc/clients', () => ({ appleSyncClient: mac }));
vi.mock('../useStoredContactCount', () => ({
  readStoredContactCount: () => mockReadCount(),
}));
vi.mock('../../../../utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  getAppleSyncSnapshot,
  isAppleSyncBusy,
  resetAppleSync,
  startAppleSync,
  useAppleSync,
} from '../appleSync';

const permission = (value: string) => ({
  success: true,
  data: { status: value, canRequest: value === 'notDetermined' },
});
const imported = (created: number) => ({
  success: true,
  data: { created, updated: 0, conflicts: 0, errors: 0 },
});

describe('appleSync runner', () => {
  beforeEach(() => {
    resetAppleSync();
    mac.getPermissionStatus.mockReset();
    mac.requestPermission
      .mockReset()
      .mockResolvedValue({ success: true, data: { granted: true } });
    mac.import.mockReset();
    mockReadCount.mockReset().mockResolvedValue(10);
  });

  it('starts idle', () => {
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'idle',
      outcomeId: 0,
      promptReturnId: 0,
    });
  });

  it('first sync: authorized → syncing with the baseline → Done with created', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    let resolveImport!: (value: unknown) => void;
    mac.import.mockReturnValue(
      new Promise((resolve) => {
        resolveImport = resolve;
      })
    );

    const run = startAppleSync();
    await vi.waitFor(() =>
      expect(getAppleSyncSnapshot().phase).toBe('syncing')
    );
    expect(getAppleSyncSnapshot().baseline).toBe(10);
    expect(isAppleSyncBusy()).toBe(true);
    expect(mac.import).toHaveBeenCalledWith({
      direction: 'from_apple',
      auto_deduplicate: true,
    });

    resolveImport(imported(512));
    await run;
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 512,
      failure: null,
      outcomeId: 1,
      // Already authorized: no system prompt, so focus is not taken back.
      promptReturnId: 0,
    });
    // Asked anyway (no prompt shows) so the backend saves its connection flag.
    expect(mac.requestPermission).toHaveBeenCalledTimes(1);
  });

  it('zero: authorized + created 0 → Done with 0', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValue(imported(0));
    await startAppleSync();
    expect(getAppleSyncSnapshot()).toMatchObject({ phase: 'done', added: 0 });
  });

  it('re-run after Done reports only the new contacts', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValueOnce(imported(512));
    await startAppleSync();
    mac.import.mockResolvedValueOnce(imported(3));
    await startAppleSync();
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 3,
      outcomeId: 2,
    });
  });

  it('denied → refused, no import', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('denied'));
    await startAppleSync();
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'failed',
      failure: { kind: 'refused' },
      outcomeId: 1,
    });
    expect(mac.import).not.toHaveBeenCalled();
  });

  it('restricted → restricted, no import', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('restricted'));
    await startAppleSync();
    expect(getAppleSyncSnapshot().failure).toEqual({ kind: 'restricted' });
    expect(mac.import).not.toHaveBeenCalled();
  });

  it('notDetermined: asks, re-reads, imports when allowed, and marks the prompt return', async () => {
    mac.getPermissionStatus
      .mockResolvedValueOnce(permission('notDetermined'))
      .mockResolvedValueOnce(permission('authorized'));
    mac.requestPermission.mockResolvedValue({
      success: true,
      data: { granted: true },
    });
    mac.import.mockResolvedValue(imported(4));
    await startAppleSync();
    expect(mac.requestPermission).toHaveBeenCalledTimes(1);
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 4,
      promptReturnId: 1,
    });
  });

  it.each(['denied', 'notDetermined'])(
    'prompt refused (re-read %s) → refused',
    async (after) => {
      mac.getPermissionStatus
        .mockResolvedValueOnce(permission('notDetermined'))
        .mockResolvedValueOnce(permission(after));
      mac.requestPermission.mockResolvedValue({
        success: true,
        data: { granted: false },
      });
      await startAppleSync();
      expect(getAppleSyncSnapshot()).toMatchObject({
        phase: 'failed',
        failure: { kind: 'refused' },
        promptReturnId: 1,
      });
      expect(mac.import).not.toHaveBeenCalled();
    }
  );

  it('an import refused as not authorized → refused', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValue({
      success: false,
      error: 'Contacts access not authorized. Please grant permission.',
    });
    await startAppleSync();
    expect(getAppleSyncSnapshot().failure).toEqual({ kind: 'refused' });
  });

  it.each([
    [
      'success:false',
      () => mac.import.mockResolvedValue({ success: false, error: 'boom' }),
    ],
    ['a throw', () => mac.import.mockRejectedValue(new Error('IPC gone'))],
    [
      'a rate limit',
      () =>
        mac.import.mockResolvedValue({
          success: false,
          error: 'Too many requests',
          code: 'RATE_LIMIT_EXCEEDED',
        }),
    ],
    [
      'a missing created',
      () => mac.import.mockResolvedValue({ success: true, data: {} }),
    ],
  ])(
    'sync failed (%s) → generic failure, no backend text kept',
    async (_label, arrange) => {
      mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
      arrange();
      await startAppleSync();
      expect(getAppleSyncSnapshot()).toMatchObject({
        phase: 'failed',
        failure: { kind: 'failed' },
        added: null,
      });
    }
  );

  it('a failed permission read → generic failure', async () => {
    mac.getPermissionStatus.mockResolvedValue({ success: false, error: 'x' });
    await startAppleSync();
    expect(getAppleSyncSnapshot().failure).toEqual({ kind: 'failed' });
  });

  it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'])(
    'consent refused at IPC (%s) → consent failure with its code',
    async (code) => {
      mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
      mac.import.mockResolvedValue({
        success: false,
        error: 'mac_contacts',
        code,
      });
      await startAppleSync();
      expect(getAppleSyncSnapshot().failure).toEqual({ kind: 'consent', code });
    }
  );

  it('a consent refusal on the permission read stops before any import', async () => {
    mac.getPermissionStatus.mockResolvedValue({
      success: false,
      code: 'CONSENT_REQUIRED',
    });
    await startAppleSync();
    expect(getAppleSyncSnapshot().failure).toEqual({
      kind: 'consent',
      code: 'CONSENT_REQUIRED',
    });
    expect(mac.import).not.toHaveBeenCalled();
  });

  it('a failed baseline read keeps the baseline null and still imports', async () => {
    mockReadCount.mockResolvedValue(null);
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValue(imported(2));
    await startAppleSync();
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 2,
      baseline: null,
    });
  });

  it('busy: a second start while running is ignored', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    let resolveImport!: (value: unknown) => void;
    mac.import.mockReturnValue(
      new Promise((resolve) => {
        resolveImport = resolve;
      })
    );
    const first = startAppleSync();
    const second = startAppleSync();
    expect(second).toBe(first);
    await vi.waitFor(() => expect(mac.import).toHaveBeenCalledTimes(1));
    void startAppleSync();
    resolveImport(imported(1));
    await first;
    // One run: read, ask (authorized, no prompt), re-read.
    expect(mac.getPermissionStatus).toHaveBeenCalledTimes(2);
    expect(mac.requestPermission).toHaveBeenCalledTimes(1);
    expect(mac.import).toHaveBeenCalledTimes(1);
    expect(getAppleSyncSnapshot().outcomeId).toBe(1);
  });

  it('a retry after a failure clears the failure and runs again', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValueOnce({ success: false });
    await startAppleSync();
    mac.import.mockResolvedValueOnce(imported(7));
    await startAppleSync();
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 7,
      failure: null,
    });
  });

  it('AC: the sync outlives its view: the result lands after the reader unmounts', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    let resolveImport!: (value: unknown) => void;
    mac.import.mockReturnValue(
      new Promise((resolve) => {
        resolveImport = resolve;
      })
    );
    const view = renderHook(() => useAppleSync());
    const run = startAppleSync();
    await vi.waitFor(() => expect(view.result.current.phase).toBe('syncing'));
    view.unmount(); // Continue navigated to step 2.

    resolveImport(imported(512));
    await run;
    expect(getAppleSyncSnapshot()).toMatchObject({ phase: 'done', added: 512 });

    // Back to step 1 in the same renderer session: still Done.
    const again = renderHook(() => useAppleSync());
    expect(again.result.current).toMatchObject({ phase: 'done', added: 512 });
  });

  it.each([
    [
      'success:false',
      () =>
        mac.requestPermission.mockResolvedValue({
          success: false,
          error: 'helper did not start',
        }),
    ],
    [
      'a throw',
      () => mac.requestPermission.mockRejectedValue(new Error('IPC gone')),
    ],
  ])(
    'notDetermined: a permission request that fails (%s) → generic failure, not refused',
    async (_label, arrange) => {
      mac.getPermissionStatus.mockResolvedValue(permission('notDetermined'));
      arrange();
      await startAppleSync();
      expect(getAppleSyncSnapshot()).toMatchObject({
        phase: 'failed',
        failure: { kind: 'failed' },
        promptReturnId: 1,
      });
      expect(mac.getPermissionStatus).toHaveBeenCalledTimes(1);
      expect(mac.import).not.toHaveBeenCalled();
    }
  );

  it('notDetermined: a consent refusal on the request keeps its code', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('notDetermined'));
    mac.requestPermission.mockResolvedValue({
      success: false,
      code: 'CONSENT_REQUIRED',
    });
    await startAppleSync();
    expect(getAppleSyncSnapshot().failure).toEqual({
      kind: 'consent',
      code: 'CONSENT_REQUIRED',
    });
  });

  it.each([
    [
      'success:false',
      () =>
        mac.requestPermission.mockResolvedValue({ success: false, error: 'x' }),
    ],
    [
      'a throw',
      () => mac.requestPermission.mockRejectedValue(new Error('IPC gone')),
    ],
  ])(
    'authorized: the extra permission call failing (%s) is best-effort; the sync still runs',
    async (_label, arrange) => {
      mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
      mac.import.mockResolvedValue(imported(5));
      arrange();
      await startAppleSync();
      expect(getAppleSyncSnapshot()).toMatchObject({
        phase: 'done',
        added: 5,
        promptReturnId: 0,
      });
      expect(mac.getPermissionStatus).toHaveBeenCalledTimes(2);
    }
  );

  it('a reset stops an in-flight run from writing, and its end does not free a newer run', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    let resolveStale!: (value: unknown) => void;
    mac.import.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveStale = resolve;
      })
    );
    const stale = startAppleSync();
    await vi.waitFor(() => expect(mac.import).toHaveBeenCalledTimes(1));

    resetAppleSync();
    expect(getAppleSyncSnapshot().phase).toBe('idle');

    let resolveFresh!: (value: unknown) => void;
    mac.import.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFresh = resolve;
      })
    );
    const fresh = startAppleSync();
    await vi.waitFor(() => expect(mac.import).toHaveBeenCalledTimes(2));

    resolveStale(imported(99));
    await stale;
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'syncing',
      outcomeId: 0,
    });
    // The fresh run still owns the slot: a start is still ignored.
    expect(startAppleSync()).toBe(fresh);

    resolveFresh(imported(2));
    await fresh;
    expect(getAppleSyncSnapshot()).toMatchObject({
      phase: 'done',
      added: 2,
      outcomeId: 1,
    });
  });

  it('useAppleSync re-renders on each write', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('restricted'));
    const view = renderHook(() => useAppleSync());
    expect(view.result.current.phase).toBe('idle');
    await act(async () => {
      await startAppleSync();
    });
    expect(view.result.current.phase).toBe('failed');
  });
});

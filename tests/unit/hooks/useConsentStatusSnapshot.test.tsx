// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsentStatusSnapshot — Epic 62 retro finding 7b.
 *
 * The Integrations cards read consent rows and the backfill seal together,
 * so both must come from one request and commit at once. Every case here
 * holds a read on a deferred promise to pin an interleaving the old
 * independent states got wrong; awaiting everything pins none of them.
 */
import React, { Activity } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../src/services/kg/privacy/consentInterlock';
import { deferred, flushAsync, type Deferred } from '../../helpers/deferred';

const { mockGetConsents, mockSettingsGet } = vi.hoisted(() => ({
  mockGetConsents: vi.fn(),
  mockSettingsGet: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  privacyClient: {
    getConsents: (...args: unknown[]) => mockGetConsents(...args),
  },
  settingsClient: {
    get: (...args: unknown[]) => mockSettingsGet(...args),
  },
}));

import { useConsentStatusSnapshot } from '../../../src/renderer/src/hooks/app/useConsentStatusSnapshot';

const GRANTED_GMAIL = {
  integrationType: 'gmail',
  granted: true,
  scopes: [],
  grantedAt: '2026-10-01T00:00:00Z',
  revokedAt: null,
  source: 'user_granted',
};
const REVOKED_GMAIL = {
  integrationType: 'gmail',
  granted: false,
  scopes: [],
  grantedAt: '2026-10-01T00:00:00Z',
  revokedAt: '2026-10-02T00:00:00Z',
  source: 'user_granted',
};

const rows = (data: unknown[]) => ({ success: true, data });
const seal = (data: unknown) => ({ success: true, data });

/** One refresh's two reads, each held until the test settles it. */
interface HeldRefresh {
  consents: Deferred<unknown>;
  seal: Deferred<unknown>;
}

/** Hold the next `count` refreshes; index 0 is the first refresh. */
function holdRefreshes(count: number): HeldRefresh[] {
  const held = Array.from({ length: count }, () => ({
    consents: deferred<unknown>(),
    seal: deferred<unknown>(),
  }));
  for (const { consents, seal: sealRead } of held) {
    mockGetConsents.mockImplementationOnce(() => consents.promise);
    mockSettingsGet.mockImplementationOnce(() => sealRead.promise);
  }
  return held;
}

async function settle(read: Deferred<unknown>, response: unknown) {
  await act(async () => {
    read.resolve(response);
    await flushAsync();
  });
}

async function refreshWith(
  result: { current: ReturnType<typeof useConsentStatusSnapshot> },
  consentResponse: unknown,
  sealResponse: unknown
) {
  mockGetConsents.mockResolvedValueOnce(consentResponse);
  mockSettingsGet.mockResolvedValueOnce(sealResponse);
  await act(async () => {
    await result.current.refresh();
  });
}

/**
 * Render the hook and let its mount read (DW-251) commit. The default mocks
 * answer it with a clean, empty, unsealed read, so later held reads start
 * from a loaded snapshot and never race the mount read for a mock.
 */
async function mountSnapshot() {
  const rendered = renderHook(() => useConsentStatusSnapshot());
  await act(async () => {
    await flushAsync();
  });
  return rendered;
}

beforeEach(() => {
  vi.resetAllMocks();
  mockGetConsents.mockResolvedValue(rows([]));
  mockSettingsGet.mockResolvedValue(seal(null));
});

describe('useConsentStatusSnapshot', () => {
  it('starts not loaded, reads on mount, and reads the seal under the interlock key', async () => {
    const { result } = renderHook(() => useConsentStatusSnapshot());
    // Not read yet is not a clean read (DW-251).
    expect(result.current.snapshot).toEqual({
      consents: [],
      sealPresent: false,
      readFailed: false,
      loaded: false,
    });
    await act(async () => {
      await flushAsync();
    });
    expect(result.current.snapshot).toEqual({
      consents: [],
      sealPresent: false,
      readFailed: false,
      loaded: true,
    });

    await refreshWith(result, rows([GRANTED_GMAIL]), seal(true));

    expect(mockSettingsGet).toHaveBeenCalledWith({
      key: CONSENT_BACKFILL_SEAL_KEY,
    });
    expect(result.current.snapshot).toEqual({
      consents: [GRANTED_GMAIL],
      sealPresent: true,
      readFailed: false,
      loaded: true,
    });
  });

  it('marks a failed mount read loaded AND failed, never a clean read', async () => {
    mockGetConsents.mockRejectedValue(new Error('privacy IPC down'));
    const { result } = await mountSnapshot();

    expect(result.current.snapshot).toEqual({
      consents: [],
      sealPresent: false,
      readFailed: true,
      loaded: true,
    });
  });

  it('never shows a new seal beside old rows while the rows are still loading', async () => {
    const { result } = await mountSnapshot();
    await refreshWith(result, rows([]), seal(null));
    const firstSnapshot = result.current.snapshot;

    const [second] = holdRefreshes(1);
    let refreshDone: Promise<void> | undefined;
    act(() => {
      refreshDone = result.current.refresh();
    });
    await settle(second.seal, seal(true));

    // The first refresh's pair, untouched — not (old rows, new seal).
    expect(result.current.snapshot).toBe(firstSnapshot);
    expect(result.current.snapshot.sealPresent).toBe(false);

    await settle(second.consents, rows([GRANTED_GMAIL]));
    await act(async () => {
      await refreshDone;
    });

    expect(result.current.snapshot).toEqual({
      consents: [GRANTED_GMAIL],
      sealPresent: true,
      readFailed: false,
      loaded: true,
    });
  });

  it('keeps the newer refresh when an older one lands last', async () => {
    const { result } = await mountSnapshot();
    const [older, newer] = holdRefreshes(2);

    act(() => {
      void result.current.refresh();
      void result.current.refresh();
    });
    // Each refresh reads its consent rows only once its seal read settles,
    // so the older seal settles first to claim the older consent read.
    await settle(older.seal, { success: false, error: 'stale seal failure' });
    await settle(newer.seal, seal(true));
    await settle(newer.consents, rows([GRANTED_GMAIL]));
    await settle(older.consents, rows([REVOKED_GMAIL]));

    expect(result.current.snapshot).toEqual({
      consents: [GRANTED_GMAIL],
      sealPresent: true,
      readFailed: false,
      loaded: true,
    });
  });

  it('reads the seal before the consent rows', async () => {
    // The startup backfill writes grandfathered grants first and the seal
    // last. Parallel reads could pair a pre-grant (absent) row with the
    // post-seal seal and stamp a grandfathered card CONSENT_REQUIRED; reading
    // the seal first means a sealed read is always followed by the grants.
    const { result } = await mountSnapshot();
    mockSettingsGet.mockClear();
    mockGetConsents.mockClear();
    const [held] = holdRefreshes(1);
    let refreshDone: Promise<void> | undefined;
    await act(async () => {
      refreshDone = result.current.refresh();
      await flushAsync();
    });

    expect(mockSettingsGet).toHaveBeenCalledTimes(1);
    expect(mockGetConsents).not.toHaveBeenCalled();

    await settle(held.seal, seal(true));
    expect(mockGetConsents).toHaveBeenCalledTimes(1);

    await settle(held.consents, rows([GRANTED_GMAIL]));
    await act(async () => {
      await refreshDone;
    });
    expect(result.current.snapshot).toEqual({
      consents: [GRANTED_GMAIL],
      sealPresent: true,
      readFailed: false,
      loaded: true,
    });
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('settings IPC down'))],
    ['resolves a failure', () => Promise.resolve({ success: false })],
    ['resolves a malformed payload', () => Promise.resolve(seal('true'))],
  ])(
    'reports a seal read that %s after a sealed read as failed AND unsealed',
    async (_label, failingSealRead) => {
      const { result } = await mountSnapshot();
      await refreshWith(result, rows([GRANTED_GMAIL]), seal(true));

      mockGetConsents.mockResolvedValueOnce(rows([REVOKED_GMAIL]));
      mockSettingsGet.mockImplementationOnce(failingSealRead);
      await act(async () => {
        await result.current.refresh();
      });

      // Nothing from the older request survives: not its seal, not its rows.
      expect(result.current.snapshot).toEqual({
        consents: [REVOKED_GMAIL],
        sealPresent: false,
        readFailed: true,
        loaded: true,
      });
    }
  );

  it.each([
    ['rejects', () => Promise.reject(new Error('privacy IPC down'))],
    ['resolves a failure', () => Promise.resolve({ success: false })],
    [
      'resolves a non-list payload',
      () => Promise.resolve({ success: true, data: { gmail: true } }),
    ],
  ])(
    'reports a consent read that %s as failed with no rows from an older read',
    async (_label, failingConsentRead) => {
      const { result } = await mountSnapshot();
      await refreshWith(result, rows([GRANTED_GMAIL]), seal(true));

      mockGetConsents.mockImplementationOnce(failingConsentRead);
      mockSettingsGet.mockResolvedValueOnce(seal(true));
      await act(async () => {
        await result.current.refresh();
      });

      expect(result.current.snapshot).toEqual({
        consents: [],
        sealPresent: true,
        readFailed: true,
        loaded: true,
      });
    }
  );

  it('defaults a missing consent source to user_granted', async () => {
    const { result } = await mountSnapshot();
    const { source: _omitted, ...withoutSource } = GRANTED_GMAIL;

    await refreshWith(result, rows([withoutSource]), seal(null));

    expect(result.current.snapshot.consents[0]?.source).toBe('user_granted');
  });

  it('commits nothing once its effects are unmounted', async () => {
    // A hidden <Activity> runs every effect cleanup (an unmount for the
    // hook) but keeps state, so a refresh committed after the cleanup shows
    // up again when the boundary is revealed. A real unmount discards the
    // state and could not tell the two apart.
    let mode: 'visible' | 'hidden' = 'visible';
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Activity mode={mode}>{children}</Activity>
    );
    const { result, rerender } = renderHook(() => useConsentStatusSnapshot(), {
      wrapper,
    });
    await act(async () => {
      await flushAsync();
    });
    const mounted = result.current.snapshot;
    const [held] = holdRefreshes(1);
    act(() => {
      void result.current.refresh();
    });

    mode = 'hidden';
    rerender();
    await settle(held.consents, rows([REVOKED_GMAIL]));
    await settle(held.seal, seal(true));
    mode = 'visible';
    rerender();

    // Still the mount read's snapshot, not the held read's revoked rows.
    expect(result.current.snapshot).toBe(mounted);
  });
});

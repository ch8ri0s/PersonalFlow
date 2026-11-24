// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsent — Story 62.5 AC1: snake_case IPC through the real privacyClient.
 *
 * Must NOT mock privacyClient: the camelCase transform is part of the system
 * under test. Mocking it would reintroduce the blind spot that hid the
 * double-transform defect.
 */
import React, { Activity } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  CONSENT_LOAD_FAILED,
  readConsentRows,
  useConsent,
} from '../../../src/renderer/src/hooks/useConsent';
import { logger } from '../../../src/renderer/src/utils/logger';
import { deferred, flushAsync, type Deferred } from '../../helpers/deferred';

const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).kg = { invoke: mockInvoke };
  (window as any).kg = { invoke: mockInvoke };
});

describe('useConsent', () => {
  it('maps snake_case IPC getConsents through privacyClient to camelCase', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'kg:privacy:getConsents') {
        return {
          success: true,
          data: [
            {
              integration_type: 'gmail',
              granted: false,
              scopes: [],
              granted_at: '2025-01-01T00:00:00Z',
              revoked_at: '2026-01-01T00:00:00Z',
              source: 'user_granted',
            },
          ],
        };
      }
      throw new Error(`unexpected channel ${channel}`);
    });

    const { result } = renderHook(() => useConsent());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.consents[0].integrationType).toBe('gmail');
    expect(result.current.consents[0].revokedAt).toBe('2026-01-01T00:00:00Z');
    expect(result.current.consents[0].grantedAt).toBe('2025-01-01T00:00:00Z');
    expect(result.current.consents[0].granted).toBe(false);
  });
});

const GRANTED_GMAIL = {
  integration_type: 'gmail',
  granted: true,
  scopes: [],
  granted_at: '2026-10-01T00:00:00Z',
  revoked_at: null,
  source: 'user_granted',
};
const REVOKED_GMAIL = {
  integration_type: 'gmail',
  granted: false,
  scopes: [],
  granted_at: '2026-10-01T00:00:00Z',
  revoked_at: '2026-10-02T00:00:00Z',
  source: 'user_granted',
};

/**
 * Hold every `kg:privacy:getConsents` call on its own deferred response, in
 * call order: index 0 is the mount effect's read.
 */
function holdConsentReads(count: number): Deferred<unknown>[] {
  const reads = Array.from({ length: count }, () => deferred<unknown>());
  let next = 0;
  mockInvoke.mockImplementation((channel: string) => {
    if (channel !== 'kg:privacy:getConsents') {
      throw new Error(`unexpected channel ${channel}`);
    }
    const read = reads[next];
    next += 1;
    if (!read) throw new Error('more consent reads than held');
    return read.promise;
  });
  return reads;
}

/** Settle one held read and let its response reach the hook. */
async function settle(read: Deferred<unknown>, response: unknown) {
  await act(async () => {
    read.resolve(response);
    await flushAsync();
  });
}

// Epic 62 retro finding 7a: the mount read can overlap the re-read that
// grantConsent/revokeConsent (or a refresh) start after a write, so only the
// latest read may commit rows, `error` or `isLoading`.
describe('useConsent — latest-request sequencing', () => {
  it.each([
    ['revoked rows of its own', { success: true, data: [REVOKED_GMAIL] }],
    ['a failure', { success: false, error: 'stale consent read failed' }],
  ])(
    'keeps the newer response when an older one lands last with %s',
    async (_label, staleResponse) => {
      const [mountRead, refreshRead] = holdConsentReads(2);
      const { result } = renderHook(() => useConsent());

      let refreshDone: Promise<void> | undefined;
      act(() => {
        refreshDone = result.current.refresh();
      });
      await settle(refreshRead, { success: true, data: [GRANTED_GMAIL] });
      await act(async () => {
        await refreshDone;
      });
      await settle(mountRead, staleResponse);

      expect(result.current.consents).toHaveLength(1);
      expect(result.current.consents[0]).toMatchObject({
        integrationType: 'gmail',
        granted: true,
        revokedAt: null,
      });
      expect(result.current.error).toBeNull();
      expect(result.current.loadError).toBeNull();
      expect(result.current.isLoading).toBe(false);
    }
  );

  it.each([
    ['resolves a failure', { success: false, error: 'consent store down' }],
    ['rejects', new Error('consent store down')],
  ])(
    'commits the latest read when it %s, clearing rows an older read committed',
    async (_label, latestOutcome) => {
      const [mountRead, refreshRead] = holdConsentReads(2);
      const { result } = renderHook(() => useConsent());

      // The older (mount) read lands and commits its rows first.
      await settle(mountRead, { success: true, data: [GRANTED_GMAIL] });
      expect(result.current.consents).toHaveLength(1);

      let refreshDone: Promise<void> | undefined;
      act(() => {
        refreshDone = result.current.refresh();
      });
      await act(async () => {
        if (latestOutcome instanceof Error) {
          refreshRead.reject(latestOutcome);
        } else {
          refreshRead.resolve(latestOutcome);
        }
        await refreshDone;
        await flushAsync();
      });

      expect(result.current.error).toBe(CONSENT_LOAD_FAILED);
      expect(result.current.loadError).toBe(CONSENT_LOAD_FAILED);
      expect(result.current.consents).toEqual([]);
      expect(result.current.isLoading).toBe(false);
    }
  );

  it('stays loading while a newer request is pending after an older one lands', async () => {
    const [mountRead, refreshRead] = holdConsentReads(2);
    const { result } = renderHook(() => useConsent());

    act(() => {
      void result.current.refresh();
    });
    await settle(mountRead, { success: true, data: [REVOKED_GMAIL] });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.consents).toEqual([]);

    await settle(refreshRead, { success: true, data: [GRANTED_GMAIL] });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.consents[0]?.granted).toBe(true);
  });

  it('commits nothing once its effects are unmounted', async () => {
    // A hidden <Activity> runs every effect cleanup (an unmount for the
    // hook) but keeps state, so a response committed after the cleanup shows
    // up again when the boundary is revealed. A real unmount discards the
    // state and could not tell the two apart.
    let mode: 'visible' | 'hidden' = 'visible';
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Activity mode={mode}>{children}</Activity>
    );
    const [mountRead] = holdConsentReads(2);
    const { result, rerender } = renderHook(() => useConsent(), { wrapper });

    mode = 'hidden';
    rerender();
    await settle(mountRead, { success: true, data: [GRANTED_GMAIL] });
    mode = 'visible';
    rerender();

    // The reveal re-runs the mount fetch, which is still held.
    expect(result.current.consents).toEqual([]);
    expect(result.current.isLoading).toBe(true);
  });
});

// DW-225 — `loadError` reports only a failed list read, so a failed write is
// never mistaken for an unreadable list.
describe('useConsent — loadError', () => {
  it('sets loadError (and error) when the list read fails', async () => {
    mockInvoke.mockResolvedValue({ success: false, error: 'store down' });
    const { result } = renderHook(() => useConsent());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.loadError).toBe(CONSENT_LOAD_FAILED);
    expect(result.current.error).toBe(CONSENT_LOAD_FAILED);
  });

  it.each([
    ['grantConsent', 'kg:privacy:grantConsent'],
    ['revokeConsent', 'kg:privacy:revokeConsent'],
  ] as const)(
    'a failed %s sets error but not loadError',
    async (method, writeChannel) => {
      mockInvoke.mockImplementation(async (channel: string) => {
        if (channel === 'kg:privacy:getConsents') {
          return { success: true, data: [GRANTED_GMAIL] };
        }
        if (channel === writeChannel) {
          return { success: false, error: 'write refused' };
        }
        throw new Error(`unexpected channel ${channel}`);
      });
      const { result } = renderHook(() => useConsent());
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await expect(result.current[method]('gmail')).rejects.toThrow(
          'write refused'
        );
      });

      expect(result.current.error).toBe('write refused');
      expect(result.current.loadError).toBeNull();
      expect(result.current.consents[0]?.granted).toBe(true);
    }
  );

  it('clears loadError once a later read succeeds', async () => {
    mockInvoke.mockResolvedValueOnce({ success: false, error: 'store down' });
    const { result } = renderHook(() => useConsent());
    await waitFor(() => {
      expect(result.current.loadError).toBe(CONSENT_LOAD_FAILED);
    });

    mockInvoke.mockResolvedValueOnce({ success: true, data: [GRANTED_GMAIL] });
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.loadError).toBeNull();
    expect(result.current.consents).toHaveLength(1);
  });
});

// DW-253 — a failed list read returns the stable code, never the backend or
// exception text, and logs the raw cause.
describe('readConsentRows — CONSENT_LOAD_FAILED', () => {
  it('returns the code and logs the backend error when getConsents fails', async () => {
    mockInvoke.mockResolvedValue({
      success: false,
      error: 'Consent store unreadable: SQLITE_BUSY',
    });

    const read = await readConsentRows();

    expect(read).toEqual({ consents: [], error: CONSENT_LOAD_FAILED });
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to load consent states',
      expect.objectContaining({
        error: 'Consent store unreadable: SQLITE_BUSY',
      })
    );
  });

  it('returns the code and logs the exception message when getConsents throws', async () => {
    mockInvoke.mockRejectedValue(new Error('ipc channel closed'));

    const read = await readConsentRows();

    expect(read.error).toBe(CONSENT_LOAD_FAILED);
    expect(read.consents).toEqual([]);
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).toContain(
      'ipc channel closed'
    );
  });

  it('returns the code for a malformed (non-array) payload', async () => {
    mockInvoke.mockResolvedValue({ success: true, data: { rows: [] } });

    const read = await readConsentRows();

    expect(read.error).toBe(CONSENT_LOAD_FAILED);
    expect(logger.warn).toHaveBeenCalled();
  });
});

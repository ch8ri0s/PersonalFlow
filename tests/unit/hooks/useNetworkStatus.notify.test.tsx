// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * `useNetworkStatus({ notifyOnReconnect })` — a second consumer (the LinkedIn
 * column, Story 87.5) opts out of the reconnect toast so it shows once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  listener: null as null | ((data: { is_online: boolean }) => void),
}));

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: mocks.success }),
}));
vi.mock('../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({ tOffline: (key: string) => key }),
}));
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  appClient: {
    getNetworkStatus: vi
      .fn()
      .mockResolvedValue({ success: true, data: { isOnline: true } }),
  },
  appEvents: {},
}));
vi.mock('../../../src/renderer/src/ipc/hooks/useIPCEvent', () => ({
  useIPCEvent: (
    _events: unknown,
    _name: string,
    cb: (data: { is_online: boolean }) => void
  ) => {
    mocks.listener = cb;
  },
}));

import { useNetworkStatus } from '../../../src/renderer/src/hooks/useNetworkStatus';

async function goOfflineThenOnline() {
  act(() => mocks.listener?.({ is_online: false }));
  act(() => mocks.listener?.({ is_online: true }));
}

describe('useNetworkStatus notifyOnReconnect', () => {
  beforeEach(() => {
    mocks.success.mockClear();
    mocks.listener = null;
  });

  it('toasts on reconnect by default', async () => {
    const { result } = renderHook(() => useNetworkStatus());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await goOfflineThenOnline();
    expect(result.current.isOnline).toBe(true);
    expect(mocks.success).toHaveBeenCalledTimes(1);
  });

  it('stays silent with notifyOnReconnect: false but still tracks status', async () => {
    const { result } = renderHook(() =>
      useNetworkStatus({ notifyOnReconnect: false })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => mocks.listener?.({ is_online: false }));
    expect(result.current.isOnline).toBe(false);
    act(() => mocks.listener?.({ is_online: true }));
    expect(result.current.isOnline).toBe(true);
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

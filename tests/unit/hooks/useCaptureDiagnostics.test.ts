// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 89.2 (AD-31): a disabled capture-diagnostics hook (LinkedIn hidden)
 * makes no read and does not report loading.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const { mockGetCaptureDiagnostics } = vi.hoisted(() => ({
  mockGetCaptureDiagnostics: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  linkedinClient: {
    getCaptureDiagnostics: (...args: unknown[]) =>
      mockGetCaptureDiagnostics(...args),
  },
}));

import { useCaptureDiagnostics } from '../../../src/renderer/src/hooks/app/useCaptureDiagnostics';

describe('useCaptureDiagnostics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaptureDiagnostics.mockResolvedValue({ success: true, data: null });
  });

  it('reads the snapshot on mount when enabled (default)', async () => {
    const { result } = renderHook(() => useCaptureDiagnostics());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockGetCaptureDiagnostics).toHaveBeenCalledTimes(1);
  });

  it('makes no read, even on refresh, when disabled', async () => {
    const { result } = renderHook(() =>
      useCaptureDiagnostics({ enabled: false })
    );

    expect(result.current.loading).toBe(false);
    await act(async () => {
      await result.current.refresh();
    });
    expect(mockGetCaptureDiagnostics).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ data: null, error: null });
  });
});

/**
 * @vitest-environment happy-dom
 *
 * useIntegrationStatus — regression coverage for the calendar refresh path.
 *
 * `calendar:refresh` (like every calendar channel) is validated by a
 * `.strict()` empty-object Zod schema in the main process, so invoking it
 * with NO payload fails validation and the Refresh button always errors.
 * These tests pin the payload of every calendar invocation to `{}`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mockToastApi = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
};

// Mock react-i18next - must return stable t reference
const mockT = vi.fn((key: string) => key);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToastApi,
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  appleSyncClient: { disconnect: vi.fn() },
  settingsClient: {
    // `data` is the raw stored value itself (or `null` when unset) --
    // never `{ value }` -- see settings-get-value-shape.test.ts.
    get: vi.fn(async () => ({ success: true, data: null })),
  },
}));

import { useIntegrationStatus } from '../../../src/renderer/src/hooks/app/useIntegrationStatus';

describe('useIntegrationStatus — calendar channels', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke = vi.fn(async (channel: string) => {
      if (channel === 'calendar:getStatus') {
        return {
          success: true,
          data: { connected: true, lastSyncAt: '2026-05-01T10:00:00Z' },
        };
      }
      return { success: true, data: {} };
    });
    Object.defineProperty(globalThis, 'kg', {
      value: { invoke: mockInvoke, on: vi.fn(() => () => {}) },
      writable: true,
      configurable: true,
    });
  });

  it('refreshIntegration("calendar") invokes calendar:refresh WITH an empty payload', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.refreshIntegration('calendar');
    });

    // The `{}` is load-bearing: the strict Zod schema rejects `undefined`.
    expect(mockInvoke).toHaveBeenCalledWith('calendar:refresh', {});
    expect(mockToastApi.error).not.toHaveBeenCalled();
  });

  it('reloads calendar status (with payload) after a successful refresh', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.refreshIntegration('calendar');
    });

    expect(mockInvoke).toHaveBeenCalledWith('calendar:getStatus', {});
    expect(result.current.calendarStatus).toMatchObject({ connected: true });
  });

  it('connectIntegration("calendar") invokes calendar:connect with an empty payload', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.connectIntegration('calendar');
    });

    expect(mockInvoke).toHaveBeenCalledWith('calendar:connect', {});
  });

  it('disconnectIntegration("calendar") invokes calendar:disconnect with an empty payload', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.disconnectIntegration('calendar');
    });

    expect(mockInvoke).toHaveBeenCalledWith('calendar:disconnect', {});
  });
});

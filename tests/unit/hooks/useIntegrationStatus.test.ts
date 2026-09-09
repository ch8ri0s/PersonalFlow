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
import {
  markPendingConsentGrant,
  resetPendingConsentGrants,
} from '../../../src/renderer/src/hooks/privacy/pendingConsentGrant';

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

/**
 * Story 62.2 AC8/AC9 — "your consent was recorded" must describe a write that
 * actually happened. The marker set by the consent gate is the only evidence
 * of that, so every path here asserts on the marker, not on the connect.
 */
describe('useIntegrationStatus — guarded consent confirmation', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;
  let oauthCompletedHandlers: ((data?: unknown) => void)[];
  let unsubscribe: ReturnType<typeof vi.fn>;

  const consentToast = () =>
    mockToastApi.success.mock.calls.filter(
      ([title]) => title === 'settings.consentDialog.consentRecordedTitle'
    );

  beforeEach(() => {
    vi.clearAllMocks();
    resetPendingConsentGrants();
    oauthCompletedHandlers = [];
    unsubscribe = vi.fn();
    mockInvoke = vi.fn(async (channel: string) => {
      if (channel === 'macContacts:getStatus') {
        return { success: true, data: { connected: true, contactCount: 3 } };
      }
      return { success: true, data: {} };
    });
    Object.defineProperty(globalThis, 'kg', {
      value: {
        invoke: mockInvoke,
        on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
          if (channel === 'gmail:oauth:completed') {
            oauthCompletedHandlers.push(handler);
          }
          return unsubscribe;
        }),
      },
      writable: true,
      configurable: true,
    });
  });

  it('confirms the audit entry after a macContacts connect that granted consent', async () => {
    markPendingConsentGrant('mac_contacts');
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.connectIntegration('macContacts');
    });

    expect(consentToast()).toHaveLength(1);
    expect(consentToast()[0][1]).toMatchObject({
      description: 'settings.consentDialog.consentRecordedDescription',
    });
  });

  it('stays silent for a macContacts connect with no grant behind it', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.connectIntegration('macContacts');
    });

    expect(consentToast()).toHaveLength(0);
    // The ordinary "connected" toast still fires — only the consent claim is
    // withheld.
    expect(mockToastApi.success).toHaveBeenCalledWith(
      'companies.integrationConnected',
      expect.anything()
    );
  });

  it('confirms on gmail:oauth:completed when this flow wrote the grant', async () => {
    markPendingConsentGrant('gmail');
    renderHook(() => useIntegrationStatus());

    await act(async () => {
      oauthCompletedHandlers[0]?.({ email: 'user@example.com' });
      await Promise.resolve();
    });

    expect(consentToast()).toHaveLength(1);
  });

  it('AC9: says nothing on a reauth completion that wrote no grant', async () => {
    renderHook(() => useIntegrationStatus());

    await act(async () => {
      oauthCompletedHandlers[0]?.({ email: 'user@example.com' });
      await Promise.resolve();
    });

    expect(consentToast()).toHaveLength(0);
    expect(mockToastApi.success).toHaveBeenCalledWith(
      'companies.integrationConnected',
      expect.anything()
    );
  });

  it('confirms once per grant, not on every later completion', async () => {
    markPendingConsentGrant('gmail');
    renderHook(() => useIntegrationStatus());

    await act(async () => {
      oauthCompletedHandlers[0]?.({});
      await Promise.resolve();
    });
    await act(async () => {
      oauthCompletedHandlers[0]?.({});
      await Promise.resolve();
    });

    expect(consentToast()).toHaveLength(1);
  });

  it('unsubscribes from the completion bridge on unmount', () => {
    const { unmount } = renderHook(() => useIntegrationStatus());

    unmount();

    expect(unsubscribe).toHaveBeenCalled();
  });
});

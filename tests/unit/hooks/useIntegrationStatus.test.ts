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
import {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';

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

const { mockGetConsents, mockSettingsGet } = vi.hoisted(() => ({
  mockGetConsents: vi.fn(),
  mockSettingsGet: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  appleSyncClient: { disconnect: vi.fn() },
  privacyClient: {
    getConsents: (...args: unknown[]) => mockGetConsents(...args),
  },
  settingsClient: {
    // `data` is the raw stored value itself (or `null` when unset) --
    // never `{ value }` -- see settings-get-value-shape.test.ts.
    get: (...args: unknown[]) => mockSettingsGet(...args),
  },
}));

import { useIntegrationStatus } from '../../../src/renderer/src/hooks/app/useIntegrationStatus';
import {
  publishGmailOAuthCompletion,
  resetGmailOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';

describe('useIntegrationStatus — calendar channels', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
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

  it('returns the Gmail OAuth attempt identity after a successful start', async () => {
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'gmail:startOAuth') {
        return { success: true, data: { state: 'oauth-state-1' } };
      }
      if (channel === 'gmail:getStatus') {
        return {
          success: true,
          data: { connected: false, authenticated: false },
        };
      }
      return { success: true, data: {} };
    });
    const { result } = renderHook(() => useIntegrationStatus());
    let outcome: void | { oauthAttemptId: string };

    await act(async () => {
      outcome = await result.current.connectIntegration('gmail');
    });

    expect(outcome!).toEqual({ oauthAttemptId: 'oauth-state-1' });
  });

  it('disconnectIntegration("calendar") invokes calendar:disconnect with an empty payload', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.disconnectIntegration('calendar');
    });

    expect(mockInvoke).toHaveBeenCalledWith('calendar:disconnect', {});
  });
});

describe('useIntegrationStatus — persisted consent block reason', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsGet.mockImplementation(async ({ key }: { key: string }) => ({
      success: true,
      data: key === CONSENT_BACKFILL_SEAL_KEY ? true : null,
    }));
    Object.defineProperty(globalThis, 'kg', {
      value: {
        invoke: vi.fn(async (channel: string) => {
          if (channel === 'gmail:getStatus') {
            return {
              success: true,
              data: { connected: true, authenticated: true },
            };
          }
          return { success: true, data: {} };
        }),
        on: vi.fn(() => () => {}),
      },
      writable: true,
      configurable: true,
    });
  });

  it('clears the blocked reason after a consent grant refresh without remounting', async () => {
    mockGetConsents.mockResolvedValueOnce({
      success: true,
      data: [
        {
          integrationType: 'gmail',
          granted: false,
          scopes: [],
          grantedAt: null,
          revokedAt: '2026-09-10T12:00:00.000Z',
          source: 'user_granted',
        },
      ],
    });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });
    expect(result.current.gmailStatus?.consentBlockReason).toBe(
      CONSENT_REQUIRED_CODE
    );

    mockGetConsents.mockResolvedValueOnce({
      success: true,
      data: [
        {
          integrationType: 'gmail',
          granted: true,
          scopes: [],
          grantedAt: '2026-09-10T12:01:00.000Z',
          revokedAt: null,
          source: 'user_granted',
        },
      ],
    });
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus?.consentBlockReason).toBeUndefined();
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);
  });

  it('marks sealed absent consent as required', async () => {
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus?.consentBlockReason).toBe(
      CONSENT_REQUIRED_CODE
    );
  });

  it('marks a failed consent read as unavailable and ignores stale rows', async () => {
    mockGetConsents.mockResolvedValue({
      success: true,
      data: [
        {
          integrationType: 'gmail',
          granted: true,
          scopes: [],
          grantedAt: '2026-09-10T12:01:00.000Z',
          revokedAt: null,
          source: 'user_granted',
        },
      ],
    });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });
    mockGetConsents.mockResolvedValue({
      success: false,
      error: 'Consent database unavailable',
    });
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus?.consentBlockReason).toBe(
      CONSENT_UNAVAILABLE_CODE
    );
  });
});

describe('useIntegrationStatus — app-level Gmail completion', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    resetGmailOAuthCompletionStore();
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
    mockInvoke = vi.fn(async (channel: string) => {
      if (channel === 'gmail:getStatus') {
        return {
          success: true,
          data: { connected: true, authenticated: true },
        };
      }
      return { success: true, data: {} };
    });
    Object.defineProperty(globalThis, 'kg', {
      value: {
        invoke: mockInvoke,
        on: vi.fn(() => () => {}),
      },
      writable: true,
      configurable: true,
    });
  });

  it('refreshes Gmail status from the application completion store', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      publishGmailOAuthCompletion({
        integrationId: 'gmail-1',
        email: 'user@example.com',
        oauthAttemptId: 'state-1',
      });
      await Promise.resolve();
    });

    expect(mockInvoke).toHaveBeenCalledWith('gmail:getStatus', {});
    expect(result.current.gmailStatus).toMatchObject({ connected: true });
  });

  it('unsubscribes from the application completion store on unmount', async () => {
    const { unmount } = renderHook(() => useIntegrationStatus());
    unmount();

    await act(async () => {
      publishGmailOAuthCompletion({
        integrationId: 'gmail-1',
        email: 'user@example.com',
        oauthAttemptId: 'state-1',
      });
      await Promise.resolve();
    });

    expect(mockInvoke).not.toHaveBeenCalledWith('gmail:getStatus', {});
  });
});

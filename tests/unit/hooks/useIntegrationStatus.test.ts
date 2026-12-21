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
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';
import { deferred, flushAsync } from '../../helpers/deferred';

const mockToastApi = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
};

// Mock react-i18next - must return stable t reference. The language-change
// suite swaps `mockCurrentT` to give `t` a new identity, as i18next does.
const mockT = vi.fn((key: string) => key);
let mockCurrentT: (key: string) => string = mockT;
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockCurrentT }),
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

const { mockGetConsents, mockSettingsGet, mockOutlookSyncStatus } = vi.hoisted(
  () => ({
    mockGetConsents: vi.fn(),
    mockSettingsGet: vi.fn(),
    mockOutlookSyncStatus: vi.fn(),
  })
);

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
  outlookClient: {
    getSyncStatus: (...args: unknown[]) => mockOutlookSyncStatus(...args),
  },
}));

import { useIntegrationStatus } from '../../../src/renderer/src/hooks/app/useIntegrationStatus';
import {
  publishGmailOAuthCompletion,
  resetGmailOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';
import {
  publishOutlookOAuthCompletion,
  resetOutlookOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/outlookOAuthCompletionStore';
import {
  publishOutlookSyncCompletion,
  resetOutlookSyncCompletionStore,
} from '../../../src/renderer/src/hooks/app/outlookSyncCompletionStore';

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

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

  it('surfaces a macOS Contacts denial (granted: false) as an error, not a success', async () => {
    // requestPermission resolves success:true even when TCC refuses; a host
    // app without NSContactsUsageDescription is denied without any prompt.
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'macContacts:requestPermission'
        ? { success: true, data: { granted: false } }
        : { success: true, data: {} }
    );
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await expect(
        result.current.connectIntegration('macContacts')
      ).rejects.toThrow(
        'settings.integrations.macContacts.permissionDeniedInstructions'
      );
    });

    expect(mockToastApi.success).not.toHaveBeenCalled();
    expect(mockToastApi.error).toHaveBeenCalledWith(
      'companies.failedToConnect',
      {
        description:
          'settings.integrations.macContacts.permissionDeniedInstructions',
      }
    );
  });

  it('connects Apple Contacts when macOS grants access', async () => {
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'macContacts:requestPermission'
        ? { success: true, data: { granted: true } }
        : { success: true, data: {} }
    );
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.connectIntegration('macContacts');
    });

    expect(mockToastApi.error).not.toHaveBeenCalled();
    expect(mockToastApi.success).toHaveBeenCalledWith(
      'companies.integrationConnected',
      { description: 'companies.integrationSetupSuccess' }
    );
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

  // Epic 62 retro item 23 — a malformed seal payload is unreadable, not
  // "unsealed": with a granted row it would otherwise render unblocked.
  it.each(['true', 1, undefined, {}])(
    'marks a malformed seal payload %j as unavailable, not unsealed',
    async (sealData) => {
      mockSettingsGet.mockImplementation(async ({ key }: { key: string }) => ({
        success: true,
        data: key === CONSENT_BACKFILL_SEAL_KEY ? sealData : null,
      }));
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

      expect(result.current.gmailStatus).toMatchObject({
        consentBlocked: true,
        consentBlockReason: CONSENT_UNAVAILABLE_CODE,
      });
    }
  );

  it('marks a consent row whose granted is not a boolean as unavailable, not declined', async () => {
    mockGetConsents.mockResolvedValue({
      success: true,
      data: [
        {
          integrationType: 'gmail',
          granted: 'true',
          scopes: [],
          grantedAt: null,
          revokedAt: null,
          source: 'user_granted',
        },
      ],
    });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus?.consentBlockReason).toBe(
      CONSENT_UNAVAILABLE_CODE
    );
  });

  // Epic 62 retro item 23 — the main process lists an integration it cannot
  // read flagged `unreadable`. Only that card is unavailable; a healthy
  // granted sibling renders exactly as before and matches its own gate.
  it.each([true, false])(
    'marks only the unreadable card unavailable and leaves a healthy granted card unblocked (sealed: %s)',
    async (sealed) => {
      mockSettingsGet.mockImplementation(async ({ key }: { key: string }) => ({
        success: true,
        data: key === CONSENT_BACKFILL_SEAL_KEY ? sealed : null,
      }));
      mockGetConsents.mockResolvedValue({
        success: true,
        data: [
          {
            integrationType: 'gmail',
            granted: false,
            scopes: [],
            grantedAt: null,
            revokedAt: null,
            source: 'user_granted',
            unreadable: true,
          },
          {
            integrationType: 'mac_contacts',
            granted: true,
            scopes: ['read_contacts'],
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

      expect(result.current.gmailStatus).toMatchObject({
        consentBlocked: true,
        consentBlockReason: CONSENT_UNAVAILABLE_CODE,
      });
      expect(result.current.macContactsStatus).not.toBeNull();
      expect(result.current.macContactsStatus).toMatchObject({
        consentBlocked: false,
        consentBlockReason: undefined,
      });
    }
  );
});

// Epic 62 retro finding 7b: consent rows and the seal commit as ONE snapshot.
describe('useIntegrationStatus — sequenced consent snapshot', () => {
  const GRANTED_GMAIL = {
    integrationType: 'gmail',
    granted: true,
    scopes: [],
    grantedAt: '2026-10-01T00:00:00.000Z',
    revokedAt: null,
    source: 'user_granted',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations an earlier suite installed. Reset
    // them so every read here must be queued by its own test: an unqueued
    // read rejects, which readFailed turns into a blocked card and a failure.
    mockGetConsents
      .mockReset()
      .mockRejectedValue(new Error('unexpected consent read'));
    mockSettingsGet
      .mockReset()
      .mockRejectedValue(new Error('unexpected seal read'));
    Object.defineProperty(globalThis, 'kg', {
      value: {
        invoke: vi.fn(async (channel: string) =>
          channel === 'gmail:getStatus'
            ? { success: true, data: { connected: true, authenticated: true } }
            : { success: true, data: {} }
        ),
        on: vi.fn(() => () => {}),
      },
      writable: true,
      configurable: true,
    });
  });

  /**
   * Render and let the snapshot's mount read (DW-251) commit from its own
   * queued clean read, so the reads each test queues next belong to it.
   */
  async function renderMounted() {
    mockGetConsents.mockResolvedValueOnce({ success: true, data: [] });
    mockSettingsGet.mockResolvedValueOnce({ success: true, data: null });
    const rendered = renderHook(() => useIntegrationStatus());
    await act(async () => {
      await flushAsync();
    });
    return rendered;
  }

  it('never renders the new seal beside the old rows while the rows are held', async () => {
    const { result } = await renderMounted();
    // load 1: rows [], seal null → not blocked.
    mockGetConsents.mockResolvedValueOnce({ success: true, data: [] });
    mockSettingsGet.mockResolvedValueOnce({ success: true, data: null });
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);

    // load 2: the seal (true) lands, the rows are held. (rows [], sealed)
    // would read CONSENT_REQUIRED although both real endpoints allow.
    const heldRows = deferred<unknown>();
    mockGetConsents.mockImplementationOnce(() => heldRows.promise);
    mockSettingsGet.mockResolvedValueOnce({ success: true, data: true });
    let loadDone: Promise<void> | undefined;
    await act(async () => {
      loadDone = result.current.loadAllStatuses();
      await flushAsync();
    });
    expect(result.current.gmailStatus?.consentBlockReason).toBeUndefined();
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);

    // Release the rows: (granted gmail, sealed) → still not blocked.
    await act(async () => {
      heldRows.resolve({ success: true, data: [GRANTED_GMAIL] });
      await loadDone;
    });
    expect(result.current.gmailStatus?.consentBlockReason).toBeUndefined();
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);
  });

  // Card-level guard of the snapshot's readFailed wiring. readFailed alone
  // yields CONSENT_UNAVAILABLE in deriveConsentBlockReason, so this also passed
  // on the pre-snapshot code; that a failed seal read reports
  // sealPresent: false is pinned only in useConsentStatusSnapshot.test.tsx.
  it('shows CONSENT_UNAVAILABLE when the seal read fails after a sealed read', async () => {
    const { result } = await renderMounted();
    mockGetConsents.mockResolvedValue({ success: true, data: [GRANTED_GMAIL] });
    mockSettingsGet.mockResolvedValueOnce({ success: true, data: true });
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);

    mockSettingsGet.mockRejectedValueOnce(new Error('settings IPC down'));
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus).toMatchObject({
      consentBlocked: true,
      consentBlockReason: CONSENT_UNAVAILABLE_CODE,
    });
  });
});

// Source: the deferred-work.md entry from
// spec-62-retro-19-24-consent-disclosure-lifecycle.md (its review row B3/D2).
// `t` changes identity on every languageChanged. Reading it through a ref
// keeps loadAllStatuses stable, so useSettingsLogic's mount effect does not
// re-run every status load (and the expired-session toast).
describe('useIntegrationStatus — language change', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentT = mockT;
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
    mockInvoke = vi.fn(async (channel: string) =>
      channel === 'gmail:getStatus'
        ? { success: true, data: { connected: true, authenticated: false } }
        : { success: true, data: {} }
    );
    Object.defineProperty(globalThis, 'kg', {
      value: { invoke: mockInvoke, on: vi.fn(() => () => {}) },
      writable: true,
      configurable: true,
    });
  });

  it('keeps loadAllStatuses stable when t changes identity', () => {
    const { result, rerender } = renderHook(() => useIntegrationStatus());
    const loadAllStatuses = result.current.loadAllStatuses;

    try {
      mockCurrentT = vi.fn((key: string) => `de:${key}`);
      rerender();

      expect(result.current.loadAllStatuses).toBe(loadAllStatuses);
    } finally {
      mockCurrentT = mockT;
    }
  });

  it('still translates the expired-session toast with the current language', async () => {
    const { result, rerender } = renderHook(() => useIntegrationStatus());

    try {
      mockCurrentT = vi.fn((key: string) => `de:${key}`);
      rerender();
      await act(async () => {
        await result.current.loadAllStatuses();
      });
    } finally {
      mockCurrentT = mockT;
    }

    expect(mockToastApi.error).toHaveBeenCalledWith(
      'de:companies.gmailSessionExpired',
      { description: 'de:companies.gmailSessionExpiredDescription' }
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

describe('useIntegrationStatus — Outlook (Story 54.1)', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;
  let outlookConnected: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    resetOutlookOAuthCompletionStore();
    resetOutlookSyncCompletionStore();
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
    mockOutlookSyncStatus.mockResolvedValue({
      success: true,
      data: { lastCompletedAt: null, inProgress: false },
    });
    outlookConnected = false;
    mockInvoke = vi.fn(async (channel: string) => {
      if (channel === 'outlook:getStatus') {
        return {
          success: true,
          data: outlookConnected
            ? {
                configured: true,
                connected: true,
                authenticated: true,
                email: 'ada@contoso.com',
                integration_id: 'int-1',
              }
            : {
                configured: true,
                connected: false,
                authenticated: false,
                reason: 'OAuth pending',
              },
        };
      }
      if (channel === 'outlook:startOAuth') {
        return {
          success: true,
          data: {
            auth_url: 'https://x',
            state: 's-1',
            integration_id: 'int-1',
          },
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

  it('loadAllStatuses fetches outlook:getStatus and maps configured', async () => {
    outlookConnected = true;
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(mockInvoke).toHaveBeenCalledWith('outlook:getStatus', {});
    expect(result.current.outlookStatus).toMatchObject({
      configured: true,
      connected: true,
      authenticated: true,
      email: 'ada@contoso.com',
      consentBlocked: false,
    });
  });

  it('connect starts outlook:startOAuth, returns the attempt id, no premature toast', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.connectIntegration('outlook');
    });

    expect(outcome).toEqual({ oauthAttemptId: 's-1' });
    expect(mockInvoke).toHaveBeenCalledWith('outlook:startOAuth', {});
    expect(mockInvoke).toHaveBeenCalledWith('outlook:getStatus', {});
    expect(result.current.outlookStatus).toMatchObject({ connected: false });
    expect(mockToastApi.success).not.toHaveBeenCalled();
  });

  it('rejects a start that returned no attempt identity', async () => {
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'outlook:startOAuth'
        ? { success: true, data: { auth_url: 'https://x' } }
        : { success: true, data: {} }
    );
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await expect(
        result.current.connectIntegration('outlook')
      ).rejects.toThrow('outlook OAuth start returned no attempt identity');
    });
  });

  it('surfaces a consent refusal (CONSENT_REQUIRED) as an error toast', async () => {
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'outlook:startOAuth'
        ? {
            success: false,
            code: 'CONSENT_REQUIRED',
            error: 'Consent for Outlook is missing or has been withdrawn',
          }
        : { success: true, data: {} }
    );
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await expect(
        result.current.connectIntegration('outlook')
      ).rejects.toThrow('Consent for Outlook is missing or has been withdrawn');
    });

    expect(mockToastApi.error).toHaveBeenCalledWith(
      'companies.failedToConnect',
      { description: 'Consent for Outlook is missing or has been withdrawn' }
    );
  });

  it('reloads the status when the app-root bridge publishes a completion', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    outlookConnected = true;
    await act(async () => {
      publishOutlookOAuthCompletion({
        integrationId: 'int-1',
        email: 'ada@contoso.com',
        oauthAttemptId: 's-1',
      });
      await Promise.resolve();
    });

    expect(result.current.outlookStatus).toMatchObject({
      connected: true,
      email: 'ada@contoso.com',
    });
    // The success toast belongs to the app-root bridge, not this hook.
    expect(mockToastApi.success).not.toHaveBeenCalled();
  });

  it('Story 54.2: a completed Sync now reloads the card with its last-sync time', async () => {
    outlookConnected = true;
    const { result } = renderHook(() => useIntegrationStatus());
    mockOutlookSyncStatus.mockResolvedValue({
      success: true,
      data: {
        lastCompletedAt: '2026-10-09T08:00:00.000Z',
        inProgress: false,
      },
    });

    await act(async () => {
      publishOutlookSyncCompletion();
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(result.current.outlookStatus?.lastSync).toEqual(
        new Date('2026-10-09T08:00:00.000Z')
      )
    );
  });

  it('stops listening to completions on unmount', async () => {
    const { unmount } = renderHook(() => useIntegrationStatus());
    unmount();
    mockInvoke.mockClear();

    publishOutlookOAuthCompletion({
      integrationId: 'int-1',
      email: 'ada@contoso.com',
      oauthAttemptId: 's-2',
    });
    await Promise.resolve();

    expect(mockInvoke).not.toHaveBeenCalledWith('outlook:getStatus', {});
  });

  it('refresh re-reads outlook:getStatus (no outlook:refresh) without a failure toast', async () => {
    outlookConnected = true;
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.refreshIntegration('outlook');
    });

    expect(mockInvoke).toHaveBeenCalledWith('outlook:getStatus', {});
    expect(mockInvoke).not.toHaveBeenCalledWith('outlook:refresh', {});
    expect(mockToastApi.error).not.toHaveBeenCalled();
    expect(result.current.outlookStatus).toMatchObject({ connected: true });
  });

  it('a revoked outlook consent renders the card consentBlocked', async () => {
    outlookConnected = true;
    mockGetConsents.mockResolvedValue({
      success: true,
      data: [
        {
          integrationType: 'outlook',
          granted: false,
          scopes: [],
          grantedAt: null,
          revokedAt: '2026-10-06T12:00:00.000Z',
          source: 'user_granted',
        },
      ],
    });
    mockSettingsGet.mockResolvedValue({ success: true, data: true });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.outlookStatus).toMatchObject({
      connected: true,
      consentBlocked: true,
      consentBlockReason: CONSENT_REQUIRED_CODE,
    });
  });

  it('a revoked mac_contacts consent renders the Mac Contacts card consentBlocked', async () => {
    mockInvoke.mockImplementation(async (channel: string) =>
      channel === 'macContacts:getStatus'
        ? { success: true, data: { connected: true } }
        : { success: true, data: {} }
    );
    mockGetConsents.mockResolvedValue({
      success: true,
      data: [
        {
          integrationType: 'mac_contacts',
          granted: false,
          scopes: [],
          grantedAt: null,
          revokedAt: '2026-10-06T12:00:00.000Z',
          source: 'user_granted',
        },
      ],
    });
    mockSettingsGet.mockResolvedValue({ success: true, data: true });
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.macContactsStatus).toMatchObject({
      connected: true,
      consentBlocked: true,
      consentBlockReason: CONSENT_REQUIRED_CODE,
    });
  });

  it('disconnect invokes outlook:disconnect and clears the card but keeps it configured', async () => {
    outlookConnected = true;
    const { result } = renderHook(() => useIntegrationStatus());
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    await act(async () => {
      await result.current.disconnectIntegration('outlook');
    });

    expect(mockInvoke).toHaveBeenCalledWith('outlook:disconnect', {});
    expect(result.current.outlookStatus).toMatchObject({
      connected: false,
      configured: true,
    });
  });
});

// DW-251 / DW-252 / DW-258 — the cards never stamp from an unread snapshot,
// every in-app consent re-check refreshes it, and withdrawn is told apart
// from never granted.
describe('useIntegrationStatus — consent state fidelity', () => {
  const REVOKED_GMAIL = {
    integrationType: 'gmail',
    granted: false,
    scopes: [],
    grantedAt: '2026-10-01T00:00:00.000Z',
    revokedAt: '2026-10-02T00:00:00.000Z',
    source: 'user_granted',
  };
  const GRANTED_GMAIL = {
    ...REVOKED_GMAIL,
    granted: true,
    revokedAt: null,
  };
  const REVOKED_OUTLOOK = { ...REVOKED_GMAIL, integrationType: 'outlook' };
  let mockInvoke: ReturnType<typeof vi.fn>;

  const consentRows = (data: unknown[]) => ({ success: true, data });

  beforeEach(() => {
    vi.clearAllMocks();
    resetGmailOAuthCompletionStore();
    resetOutlookOAuthCompletionStore();
    resetOutlookSyncCompletionStore();
    mockGetConsents.mockReset().mockResolvedValue(consentRows([]));
    mockSettingsGet
      .mockReset()
      .mockResolvedValue({ success: true, data: true });
    mockOutlookSyncStatus.mockResolvedValue({
      success: true,
      data: { lastCompletedAt: null, inProgress: false },
    });
    mockInvoke = vi.fn(async (channel: string) => {
      if (
        channel === 'gmail:getStatus' ||
        channel === 'macContacts:getStatus'
      ) {
        return {
          success: true,
          data: { connected: true, authenticated: true },
        };
      }
      if (channel === 'outlook:getStatus') {
        return {
          success: true,
          data: { configured: true, connected: true, authenticated: true },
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

  async function renderMounted() {
    const rendered = renderHook(() => useIntegrationStatus());
    await act(async () => {
      await flushAsync();
    });
    return rendered;
  }

  /** Call order of the latest consent read and the latest `channel` invoke. */
  function lastReadThenLoad(channel: string) {
    const consentOrders = mockGetConsents.mock.invocationCallOrder;
    const loadOrders = mockInvoke.mock.calls
      .map((call, index) => [
        call[0],
        mockInvoke.mock.invocationCallOrder[index],
      ])
      .filter(([name]) => name === channel)
      .map(([, order]) => order as number);
    return {
      read: consentOrders[consentOrders.length - 1],
      load: loadOrders[loadOrders.length - 1],
    };
  }

  const STATUS_CHANNEL: Record<string, string> = {
    gmail: 'gmail:getStatus',
    macContacts: 'macContacts:getStatus',
    outlook: 'outlook:getStatus',
  };

  it('stamps nothing before the first snapshot read commits', async () => {
    const heldSeal = deferred<unknown>();
    mockSettingsGet.mockImplementation(() => heldSeal.promise);
    mockGetConsents.mockResolvedValue(consentRows([REVOKED_GMAIL]));
    const { result } = await renderMounted();

    // loadAllStatuses loads Gmail in parallel with its own (held) snapshot
    // read, so the status lands before any snapshot read commits.
    let loadDone: Promise<void> | undefined;
    await act(async () => {
      loadDone = result.current.loadAllStatuses();
      await flushAsync();
    });

    expect(result.current.gmailStatus).toMatchObject({ connected: true });
    expect(result.current.gmailStatus?.consentBlocked).toBeUndefined();
    expect(result.current.gmailStatus?.consentBlockReason).toBeUndefined();
    expect(result.current.gmailStatus?.consentWithdrawn).toBeUndefined();

    await act(async () => {
      heldSeal.resolve({ success: true, data: true });
      await loadDone;
      await flushAsync();
    });
    expect(result.current.gmailStatus).toMatchObject({
      consentBlocked: true,
      consentBlockReason: CONSENT_REQUIRED_CODE,
      consentWithdrawn: true,
    });
  });

  it('marks a sealed present-but-never-granted record as required but not withdrawn', async () => {
    mockGetConsents.mockResolvedValue(
      consentRows([{ ...GRANTED_GMAIL, granted: false, grantedAt: null }])
    );
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus).toMatchObject({
      consentBlocked: true,
      consentBlockReason: CONSENT_REQUIRED_CODE,
      consentWithdrawn: false,
    });
  });

  it('marks a sealed absent consent as required but not withdrawn', async () => {
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(result.current.gmailStatus).toMatchObject({
      consentBlocked: true,
      consentBlockReason: CONSENT_REQUIRED_CODE,
      consentWithdrawn: false,
    });
  });

  it.each(['gmail', 'macContacts', 'outlook'])(
    'a %s card refresh re-reads the consent snapshot before re-stamping',
    async (serviceId) => {
      mockGetConsents.mockResolvedValue(
        consentRows([
          GRANTED_GMAIL,
          { ...GRANTED_GMAIL, integrationType: 'mac_contacts' },
          { ...GRANTED_GMAIL, integrationType: 'outlook' },
        ])
      );
      const { result } = await renderMounted();
      await act(async () => {
        await result.current.loadAllStatuses();
      });
      const key = `${serviceId}Status` as
        'gmailStatus' | 'macContactsStatus' | 'outlookStatus';
      expect(result.current[key]?.consentBlocked).toBe(false);

      mockGetConsents.mockResolvedValue(
        consentRows([
          REVOKED_GMAIL,
          { ...REVOKED_GMAIL, integrationType: 'mac_contacts' },
          REVOKED_OUTLOOK,
        ])
      );
      const readsBefore = mockGetConsents.mock.calls.length;
      await act(async () => {
        await result.current.refreshIntegration(serviceId);
      });

      expect(mockGetConsents.mock.calls).toHaveLength(readsBefore + 1);
      const { read, load } = lastReadThenLoad(STATUS_CHANNEL[serviceId]);
      expect(read).toBeLessThan(load);
      expect(result.current[key]).toMatchObject({
        consentBlocked: true,
        consentBlockReason: CONSENT_REQUIRED_CODE,
        consentWithdrawn: true,
      });
    }
  );

  it('a calendar card refresh does not re-read the consent snapshot', async () => {
    const { result } = await renderMounted();
    const readsBefore = mockGetConsents.mock.calls.length;

    await act(async () => {
      await result.current.refreshIntegration('calendar');
    });

    expect(mockGetConsents.mock.calls).toHaveLength(readsBefore);
  });

  it('a failed snapshot read on a card refresh marks the card unavailable', async () => {
    mockGetConsents.mockResolvedValue(consentRows([GRANTED_GMAIL]));
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });

    mockGetConsents.mockResolvedValue({ success: false, error: 'down' });
    await act(async () => {
      await result.current.refreshIntegration('gmail');
    });

    expect(result.current.gmailStatus).toMatchObject({
      consentBlocked: true,
      consentBlockReason: CONSENT_UNAVAILABLE_CODE,
    });
  });

  it('a Gmail OAuth completion re-reads the consent snapshot before the status', async () => {
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    mockGetConsents.mockResolvedValue(consentRows([GRANTED_GMAIL]));
    const readsBefore = mockGetConsents.mock.calls.length;

    await act(async () => {
      publishGmailOAuthCompletion({
        integrationId: 'gmail-1',
        email: 'user@example.com',
        oauthAttemptId: 'state-1',
      });
      await flushAsync();
    });

    expect(mockGetConsents.mock.calls).toHaveLength(readsBefore + 1);
    const { read, load } = lastReadThenLoad('gmail:getStatus');
    expect(read).toBeLessThan(load);
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);
  });

  it('an Outlook OAuth completion re-reads the consent snapshot before the status', async () => {
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    expect(result.current.outlookStatus?.consentBlocked).toBe(true);
    mockGetConsents.mockResolvedValue(
      consentRows([{ ...GRANTED_GMAIL, integrationType: 'outlook' }])
    );
    const readsBefore = mockGetConsents.mock.calls.length;

    await act(async () => {
      publishOutlookOAuthCompletion({
        integrationId: 'int-1',
        email: 'ada@contoso.com',
        oauthAttemptId: 's-1',
      });
      await flushAsync();
    });

    expect(mockGetConsents.mock.calls).toHaveLength(readsBefore + 1);
    const { read, load } = lastReadThenLoad('outlook:getStatus');
    expect(read).toBeLessThan(load);
    expect(result.current.outlookStatus?.consentBlocked).toBe(false);
  });

  it('the Gmail reauth refresh path re-reads the consent snapshot before the status', async () => {
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    mockInvoke.mockImplementation(async (channel: string) => {
      if (channel === 'gmail:forceReloadCredentials') {
        return { success: false, error: 'OAUTH_REAUTH_REQUIRED' };
      }
      if (channel === 'gmail:getStatus') {
        return {
          success: true,
          data: { connected: true, authenticated: true },
        };
      }
      return { success: true, data: {} };
    });
    mockGetConsents.mockResolvedValue(consentRows([GRANTED_GMAIL]));
    const readsBefore = mockGetConsents.mock.calls.length;

    await act(async () => {
      await result.current.refreshIntegration('gmail');
    });

    expect(mockInvoke).toHaveBeenCalledWith('gmail:startOAuth', {});
    expect(mockGetConsents.mock.calls).toHaveLength(readsBefore + 1);
    const { read, load } = lastReadThenLoad('gmail:getStatus');
    expect(read).toBeLessThan(load);
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);
  });

  it('refreshConsentStatus re-reads only the consent snapshot', async () => {
    const { result } = await renderMounted();
    await act(async () => {
      await result.current.loadAllStatuses();
    });
    mockGetConsents.mockResolvedValue(consentRows([GRANTED_GMAIL]));
    mockInvoke.mockClear();

    await act(async () => {
      await result.current.refreshConsentStatus();
    });

    expect(mockInvoke).not.toHaveBeenCalled();
    expect(result.current.gmailStatus?.consentBlocked).toBe(false);
  });
});

// Story 89.2 (AD-31): a hidden card's status is never asked for, so no call
// reaches a channel main does not register.
describe('useIntegrationStatus — hidden sources (Story 89.2)', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetConsents.mockResolvedValue({ success: true, data: [] });
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
    mockOutlookSyncStatus.mockResolvedValue({ success: true, data: null });
    mockInvoke = vi.fn(async () => ({ success: true, data: {} }));
    Object.defineProperty(globalThis, 'kg', {
      value: { invoke: mockInvoke, on: vi.fn(() => () => {}) },
      writable: true,
      configurable: true,
    });
  });

  const invokedChannels = (): string[] =>
    mockInvoke.mock.calls.map((call) => String(call[0]));

  it('loads only the Apple Contacts status while the list is active', async () => {
    setHiddenSourcesForListTests(['gmail', 'linkedin', 'calendar', 'outlook']);
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(invokedChannels()).toContain('macContacts:getStatus');
    expect(
      invokedChannels().filter((c) => /gmail|linkedin|calendar|outlook/.test(c))
    ).toEqual([]);
    expect(mockOutlookSyncStatus).not.toHaveBeenCalled();
    expect(mockGetConsents).toHaveBeenCalled();
  });

  it('loads every status while the list is inactive', async () => {
    const { result } = renderHook(() => useIntegrationStatus());

    await act(async () => {
      await result.current.loadAllStatuses();
    });

    expect(invokedChannels()).toEqual(
      expect.arrayContaining([
        'gmail:getStatus',
        'linkedin:getStatus',
        'macContacts:getStatus',
        'calendar:getStatus',
        'outlook:getStatus',
      ])
    );
  });
});

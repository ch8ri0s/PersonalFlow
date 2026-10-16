/**
 * @vitest-environment happy-dom
 *
 * Regression test: settingsClient.get() resolves `{ success, data }` where
 * `data` IS the raw stored value (see
 * tests/integration/settings-get-value-shape.test.ts for the real-DB proof)
 * -- never `{ value: <raw value> }`. useAppleSync's setting loaders used to
 * read `result.data?.value`, which is always `undefined` against the real
 * shape, so the auto-sync/write-back toggles never reflected the actually
 * persisted value after a remount (app restart, or navigating back to
 * Settings) -- reported as "not persistent when toggled on".
 */
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { useAppleSync } from '../../../../../../src/renderer/src/components/settings/panels/hooks/useAppleSync';

const mockAppleSyncClient = vi.hoisted(() => ({
  getStatus: vi.fn().mockResolvedValue({ success: true, data: null }),
  getSyncStates: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getWriteBackStatus: vi.fn().mockResolvedValue({ success: true, data: null }),
  getSyncHealth: vi.fn().mockResolvedValue({ success: true, data: null }),
  requestPermission: vi.fn(),
  import: vi.fn(),
  sync: vi.fn(),
  setAutoSync: vi.fn().mockResolvedValue({ success: true }),
  setSyncInterval: vi.fn().mockResolvedValue({ success: true }),
  processWriteBackQueue: vi.fn(),
  retryFailedWriteBacks: vi.fn(),
  retryQuarantined: vi.fn(),
}));

const mockSettingsClient = vi.hoisted(() => ({
  get: vi.fn(),
  update: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('../../../../../../src/renderer/src/ipc/clients', () => ({
  appleSyncClient: mockAppleSyncClient,
  duplicateDirectClient: { findAll: vi.fn() },
  settingsClient: mockSettingsClient,
  systemClient: { openExternal: vi.fn() },
}));

vi.mock('../../../../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mockToast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

const t = (key: string) => key;

/** Real backend shape (see settings-get-value-shape.test.ts): `data` is the
 * raw stored value directly, never `{ value }`. */
function respondWithRawValue(
  responses: Record<string, unknown>
): typeof mockSettingsClient.get {
  return vi.fn(async ({ key }: { key: string }) => {
    if (!(key in responses)) {
      return { success: true, data: null };
    }
    return { success: true, data: responses[key] };
  });
}

describe('useAppleSync setting loaders (real settingsClient.get shape)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAppleSyncClient.getStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncStates.mockResolvedValue({
      success: true,
      data: [],
    });
    mockAppleSyncClient.getWriteBackStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncHealth.mockResolvedValue({
      success: true,
      data: null,
    });
  });

  it('reflects a persisted autoSyncEnabled=true after mount (simulating an app restart)', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.autoSyncEnabled': true,
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.autoSyncEnabled).toBe(true);
    });
  });

  it('reflects a persisted autoSyncEnabled=false after mount, not the hardcoded default', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.autoSyncEnabled': false,
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.autoSyncEnabled).toBe(false);
    });
  });

  it('reflects a persisted writeBackEnabled=true after mount, not stuck at false', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.writeBackEnabled': true,
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.writeBackEnabled).toBe(true);
    });
  });

  it('reflects a persisted conflictResolutionPolicy after mount', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.conflictResolutionPolicy': 'prefer_apple',
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.conflictPolicy).toBe('prefer_apple');
    });
  });

  it('maps the backend snake_case sync-health payload to camelCase without dropping fields', async () => {
    // The backend (AppleContactsSyncService.getSyncHealth) returns snake_case
    // per project convention; the hook hand-maps to camelCase. A silently
    // dropped field in that mapping (e.g. pending_conflicts falling back to
    // its 0 default) must fail here.
    mockSettingsClient.get = respondWithRawValue({});
    mockAppleSyncClient.getSyncHealth.mockResolvedValue({
      success: true,
      data: {
        last_sync: '2026-07-13T00:00:00.000Z',
        token_state: 'resync-pending',
        pending_conflicts: 2,
        quarantined_count: 1, // added by Story 53.7
      },
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.syncHealth).toEqual({
        lastSync: '2026-07-13T00:00:00.000Z',
        tokenState: 'resync-pending',
        pendingConflicts: 2,
        quarantinedCount: 1, // added by Story 53.7
      });
    });
  });

  it('reflects a persisted syncIntervalMinutes after mount, not the hardcoded default', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.syncIntervalMinutes': 60,
    });

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.syncIntervalMinutes).toBe(60);
    });
  });

  it('keeps the default syncIntervalMinutes when the setting was never set', async () => {
    mockSettingsClient.get = respondWithRawValue({});

    const { result } = renderHook(() => useAppleSync(t));

    await waitFor(() => {
      expect(result.current.autoSyncEnabled).toBeDefined();
    });
    expect(result.current.syncIntervalMinutes).toBe(30);
  });

  it('handleSyncIntervalChange persists the new interval and updates state', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.syncIntervalMinutes': 30,
    });
    const { result } = renderHook(() => useAppleSync(t));
    await waitFor(() => {
      expect(result.current.syncIntervalMinutes).toBe(30);
    });

    await act(async () => {
      await result.current.handleSyncIntervalChange(60);
    });

    expect(mockAppleSyncClient.setSyncInterval).toHaveBeenCalledWith({
      minutes: 60,
    });
    expect(result.current.syncIntervalMinutes).toBe(60);
  });

  it('handleSyncIntervalChange rolls back optimistic state when the IPC call fails', async () => {
    mockSettingsClient.get = respondWithRawValue({
      'macContacts.syncIntervalMinutes': 30,
    });
    mockAppleSyncClient.setSyncInterval.mockResolvedValueOnce({
      success: false,
      error: 'db locked',
    });
    const { result } = renderHook(() => useAppleSync(t));
    await waitFor(() => {
      expect(result.current.syncIntervalMinutes).toBe(30);
    });

    await act(async () => {
      await result.current.handleSyncIntervalChange(60);
    });

    expect(result.current.syncIntervalMinutes).toBe(30);
    expect(result.current.error).toBe('db locked');
  });
});

// DW-204: a consent refusal from any macContacts:* call shows the translated
// consent copy, never the backend's English `error` (which names the internal
// `mac_contacts` id). Every other failure keeps `result.error || t(fallback)`.
describe('useAppleSync consent refusals (DW-204)', () => {
  type Hook = ReturnType<typeof useAppleSync>;
  type FailureResult = { success: false; error?: string; code?: string };

  const BACKEND_REFUSAL = 'Privacy consent for mac_contacts is required';
  const KEY = 'settings.integrations.macContacts.';

  const SITES: Array<{
    name: string;
    respond: (result: FailureResult) => void;
    run: (hook: Hook) => Promise<void>;
    fallback: string;
    toastTitle?: string;
  }> = [
    {
      name: 'loadStatus',
      respond: (r) => mockAppleSyncClient.getStatus.mockResolvedValue(r),
      run: async () => undefined,
      fallback: `${KEY}statusError`,
    },
    {
      name: 'requestPermission',
      respond: (r) =>
        mockAppleSyncClient.requestPermission.mockResolvedValue(r),
      run: (hook) => hook.requestPermission(),
      fallback: `${KEY}permissionFailed`,
    },
    {
      name: 'importContacts',
      respond: (r) => mockAppleSyncClient.import.mockResolvedValue(r),
      run: (hook) => hook.importContacts(),
      fallback: `${KEY}importFailed`,
    },
    {
      name: 'syncAll',
      respond: (r) => mockAppleSyncClient.sync.mockResolvedValue(r),
      run: (hook) => hook.syncAll(),
      fallback: `${KEY}importFailed`,
    },
    {
      name: 'processQueue',
      respond: (r) =>
        mockAppleSyncClient.processWriteBackQueue.mockResolvedValue(r),
      run: (hook) => hook.processQueue(),
      fallback: `${KEY}writeBack.syncError`,
      toastTitle: `${KEY}writeBack.syncError`,
    },
    // PR #966: a refused or failed retry is surfaced, never a success toast.
    {
      name: 'retryFailed',
      respond: (r) =>
        mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue(r),
      run: (hook) => hook.retryFailed(),
      fallback: `${KEY}writeBack.retryError`,
      toastTitle: `${KEY}writeBack.retryError`,
    },
    {
      name: 'retryQuarantined',
      respond: (r) => mockAppleSyncClient.retryQuarantined.mockResolvedValue(r),
      run: (hook) => hook.retryQuarantined(),
      fallback: `${KEY}syncHealth.retryQuarantinedError`,
      toastTitle: `${KEY}syncHealth.retryQuarantinedError`,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsClient.get = respondWithRawValue({});
    mockAppleSyncClient.getStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncStates.mockResolvedValue({
      success: true,
      data: [],
    });
    mockAppleSyncClient.getWriteBackStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncHealth.mockResolvedValue({
      success: true,
      data: null,
    });
  });

  async function failWith(
    site: (typeof SITES)[number],
    failure: FailureResult
  ): Promise<string | null> {
    site.respond(failure);
    const { result } = renderHook(() => useAppleSync(t));
    await waitFor(() => {
      expect(mockAppleSyncClient.getStatus).toHaveBeenCalled();
    });
    await act(async () => {
      await site.run(result.current);
    });
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    return result.current.error;
  }

  describe.each(SITES)('$name', (site) => {
    it.each([
      ['CONSENT_REQUIRED', 'settings.integrations.consentRequiredMessage'],
      [
        'CONSENT_UNAVAILABLE',
        'settings.integrations.consentUnavailableMessage',
      ],
    ])('shows translated copy for %s', async (code, message) => {
      const error = await failWith(site, {
        success: false,
        error: BACKEND_REFUSAL,
        code,
      });

      expect(error).toBe(message);
      if (site.toastTitle) {
        expect(mockToast.error).toHaveBeenCalledWith(site.toastTitle, {
          description: message,
        });
      } else {
        expect(mockToast.error).not.toHaveBeenCalled();
      }
    });

    it('keeps the backend error for a non-consent failure', async () => {
      const error = await failWith(site, {
        success: false,
        error: 'Bridge crashed',
        code: 'INTERNAL_ERROR',
      });

      expect(error).toBe('Bridge crashed');
      if (site.toastTitle) {
        expect(mockToast.error).toHaveBeenCalledWith(site.toastTitle, {
          description: 'Bridge crashed',
        });
      }
    });

    it('falls back to its translated key when the failure has no error', async () => {
      const error = await failWith(site, { success: false });

      expect(error).toBe(site.fallback);
    });
  });
});

describe('useAppleSync retryFailed success (PR #966)', () => {
  it('toasts success only for a successful ServiceResult', async () => {
    vi.clearAllMocks();
    mockSettingsClient.get = respondWithRawValue({});
    mockAppleSyncClient.getStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncStates.mockResolvedValue({
      success: true,
      data: [],
    });
    mockAppleSyncClient.getWriteBackStatus.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.getSyncHealth.mockResolvedValue({
      success: true,
      data: null,
    });
    mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue({
      success: true,
      data: { retried: 2 },
    });
    const { result } = renderHook(() => useAppleSync(t));

    await act(async () => {
      await result.current.retryFailed();
    });

    expect(mockToast.success).toHaveBeenCalledWith(
      'settings.integrations.macContacts.writeBack.retrySuccess'
    );
    expect(mockToast.error).not.toHaveBeenCalled();
  });
});

describe('useAppleSync processQueue / retryFailed results (PR #966)', () => {
  const tc = (key: string, opts?: Record<string, unknown>) =>
    opts ? `${key}:${JSON.stringify(opts)}` : key;
  const KEY = 'settings.integrations.macContacts.writeBack.';

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsClient.get = respondWithRawValue({});
    for (const fn of [
      mockAppleSyncClient.getStatus,
      mockAppleSyncClient.getWriteBackStatus,
      mockAppleSyncClient.getSyncHealth,
    ]) {
      fn.mockResolvedValue({ success: true, data: null });
    }
    mockAppleSyncClient.getSyncStates.mockResolvedValue({
      success: true,
      data: [],
    });
  });

  it('the success toast counts succeeded entries, not a nonexistent field', async () => {
    mockAppleSyncClient.processWriteBackQueue.mockResolvedValue({
      success: true,
      data: { processed: 3, succeeded: 3, failed: 0, deferred: 0 },
    });
    const { result } = renderHook(() => useAppleSync(tc));

    await act(async () => {
      await result.current.processQueue();
    });

    expect(mockToast.success).toHaveBeenCalledWith(
      `${KEY}syncSuccess:{"count":3}`,
      undefined
    );
  });

  it('mentions deferred changes when some were requeued', async () => {
    mockAppleSyncClient.processWriteBackQueue.mockResolvedValue({
      success: true,
      data: { processed: 3, succeeded: 1, failed: 0, deferred: 2 },
    });
    const { result } = renderHook(() => useAppleSync(tc));

    await act(async () => {
      await result.current.processQueue();
    });

    expect(mockToast.success).toHaveBeenCalledWith(
      `${KEY}syncSuccess:{"count":1}`,
      { description: `${KEY}syncDeferred:{"count":2}` }
    );
  });

  it('an undefined retry result shows the retry failure copy instead of throwing', async () => {
    mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue(undefined);
    const { result } = renderHook(() => useAppleSync(tc));

    await act(async () => {
      await result.current.retryFailed();
    });

    expect(result.current.error).toBe(`${KEY}retryError`);
    expect(mockToast.error).toHaveBeenCalledWith(`${KEY}retryError`, {
      description: `${KEY}retryError`,
    });
    expect(mockToast.success).not.toHaveBeenCalled();
  });
});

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
    {
      // DW-261: the retry used to ignore its result entirely.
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

// DW-257 / DW-261: "Process queue" and "Retry failed" read the real drain
// result `{ processed, succeeded, failed, halt_code? }` (the macContacts
// client applies no key transform). Only a clean drain shows a success toast.
describe('useAppleSync write-back drain results (DW-257/DW-261)', () => {
  const KEY = 'settings.integrations.macContacts.';
  /** Echoes the key plus its interpolation values, so counts are visible. */
  const tWithValues = (key: string, opts?: Record<string, unknown>) =>
    opts ? `${key} ${JSON.stringify(opts)}` : key;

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

  async function mountHook() {
    const { result } = renderHook(() => useAppleSync(tWithValues));
    await waitFor(() => {
      expect(mockAppleSyncClient.getWriteBackStatus).toHaveBeenCalled();
    });
    mockAppleSyncClient.getWriteBackStatus.mockClear();
    return result;
  }

  it('processQueue reports the succeeded count from the real drain shape', async () => {
    mockAppleSyncClient.processWriteBackQueue.mockResolvedValue({
      success: true,
      data: { processed: 3, succeeded: 3, failed: 0 },
    });
    const hook = await mountHook();

    await act(async () => {
      await hook.current.processQueue();
    });

    expect(mockToast.success).toHaveBeenCalledWith(
      `${KEY}writeBack.syncSuccess {"count":3}`
    );
    expect(mockToast.error).not.toHaveBeenCalled();
    expect(mockAppleSyncClient.getWriteBackStatus).toHaveBeenCalledTimes(1);
    expect(hook.current.processingQueue).toBe(false);
  });

  it('processQueue reports a batch with failed entries as a failure, with both counts', async () => {
    mockAppleSyncClient.processWriteBackQueue.mockResolvedValue({
      success: true,
      data: { processed: 3, succeeded: 1, failed: 2 },
    });
    const hook = await mountHook();

    await act(async () => {
      await hook.current.processQueue();
    });

    const message = `${KEY}writeBack.partialFailure {"succeeded":1,"failed":2}`;
    expect(mockToast.success).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(`${KEY}writeBack.syncError`, {
      description: message,
    });
    expect(hook.current.error).toBe(message);
    // The queue changed, so its stats are refreshed.
    expect(mockAppleSyncClient.getWriteBackStatus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['CONSENT_REQUIRED', 'settings.integrations.consentRequiredMessage'],
    ['CONSENT_UNAVAILABLE', 'settings.integrations.consentUnavailableMessage'],
  ])(
    'processQueue halted mid-batch by %s shows the consent copy',
    async (code, message) => {
      mockAppleSyncClient.processWriteBackQueue.mockResolvedValue({
        success: true,
        data: { processed: 4, succeeded: 2, failed: 2, halt_code: code },
      });
      const hook = await mountHook();

      await act(async () => {
        await hook.current.processQueue();
      });

      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockToast.error).toHaveBeenCalledWith(
        `${KEY}writeBack.syncError`,
        { description: message }
      );
      expect(hook.current.error).toBe(message);
    }
  );

  it('retryFailed shows the retry-success toast only for a clean drain', async () => {
    mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue({
      success: true,
      data: { processed: 2, succeeded: 2, failed: 0 },
    });
    const hook = await mountHook();

    await act(async () => {
      await hook.current.retryFailed();
    });

    expect(mockToast.success).toHaveBeenCalledWith(
      `${KEY}writeBack.retrySuccess`
    );
    expect(mockToast.error).not.toHaveBeenCalled();
    expect(mockAppleSyncClient.getWriteBackStatus).toHaveBeenCalledTimes(1);
  });

  it('retryFailed reports entries that failed again', async () => {
    mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue({
      success: true,
      data: { processed: 2, succeeded: 0, failed: 2 },
    });
    const hook = await mountHook();

    await act(async () => {
      await hook.current.retryFailed();
    });

    expect(mockToast.success).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(`${KEY}writeBack.retryError`, {
      description: `${KEY}writeBack.partialFailure {"succeeded":0,"failed":2}`,
    });
  });

  it('a refused retry (write-back disabled) shows the refusal, never success, and still refreshes the queue stats', async () => {
    mockAppleSyncClient.retryFailedWriteBacks.mockResolvedValue({
      success: false,
      error: 'Write-back is not enabled',
    });
    const hook = await mountHook();

    await act(async () => {
      await hook.current.retryFailed();
    });

    expect(mockToast.success).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(`${KEY}writeBack.retryError`, {
      description: 'Write-back is not enabled',
    });
    expect(hook.current.error).toBe('Write-back is not enabled');
    // The retry re-pends failed rows before its drain refuses.
    expect(mockAppleSyncClient.getWriteBackStatus).toHaveBeenCalledTimes(1);
  });

  it('a thrown retry is reported with the retry error title', async () => {
    mockAppleSyncClient.retryFailedWriteBacks.mockRejectedValue(
      new Error('IPC down')
    );
    const hook = await mountHook();

    await act(async () => {
      await hook.current.retryFailed();
    });

    expect(mockToast.success).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(`${KEY}writeBack.retryError`, {
      description: 'IPC down',
    });
    expect(hook.current.error).toBe('IPC down');
  });
});

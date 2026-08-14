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

vi.mock('../../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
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

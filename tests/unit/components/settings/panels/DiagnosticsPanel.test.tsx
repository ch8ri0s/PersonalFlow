// SPDX-License-Identifier: EUPL-1.2
/**
 * DiagnosticsPanel renderer tests (Story 57.2).
 *
 * The diagnostics hook and the Apple sync IPC client are mocked at the
 * module boundary (same pattern as AIProvidersPanel.test.tsx). i18n is the
 * REAL i18next instance from tests/setup/i18n-setup.ts, so assertions use
 * the English copy or stable testids.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import DiagnosticsPanel from '../../../../../src/renderer/src/components/settings/panels/DiagnosticsPanel';
import type { CaptureDiagnostics } from '../../../../../src/renderer/src/ipc/operations/linkedinOperations';

// ── Mocks ──

const mockRefresh = vi.fn();
let hookState: {
  data: CaptureDiagnostics | null;
  loading: boolean;
  error: string | null;
};

const {
  mockGetSyncHealth,
  mockSettingsGet,
  mockOutlookHealth,
  mockUseCaptureDiagnostics,
} = vi.hoisted(() => ({
  mockGetSyncHealth: vi.fn(),
  mockSettingsGet: vi.fn(),
  mockOutlookHealth: vi.fn(),
  mockUseCaptureDiagnostics: vi.fn(),
}));

vi.mock(
  '../../../../../src/renderer/src/hooks/app/useCaptureDiagnostics',
  () => ({
    useCaptureDiagnostics: (options: unknown) => {
      mockUseCaptureDiagnostics(options);
      return { ...hookState, refresh: mockRefresh };
    },
  })
);

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  appleSyncClient: {
    getSyncHealth: (...args: unknown[]) => mockGetSyncHealth(...args),
  },
  settingsClient: {
    get: (...args: unknown[]) => mockSettingsGet(...args),
  },
  outlookClient: {
    getSyncHealth: (...args: unknown[]) => mockOutlookHealth(...args),
  },
}));

// ── Fixtures ──

function snapshot(
  overrides: Partial<CaptureDiagnostics> = {}
): CaptureDiagnostics {
  return {
    schemaVersion: 1,
    window: 50,
    counts: { voyager: 41, dom: 7, manualEdit: 2 },
    selectorFailures: 0,
    selectorFailureRate: 0,
    queueDepth: 0,
    overflow: { totalDropped: 0, lastDroppedCount: 0, lastOverflowAt: null },
    receivedAt: Date.UTC(2026, 6, 23, 10, 0, 0),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  hookState = { data: snapshot(), loading: false, error: null };
  // No Outlook account connected unless a test says otherwise.
  mockOutlookHealth.mockResolvedValue({ success: true, data: null });
  mockGetSyncHealth.mockResolvedValue({
    success: true,
    data: {
      lastSync: '2026-07-23T09:00:00.000Z',
      tokenState: 'present',
      pendingConflicts: 2,
      quarantinedCount: 1,
    },
  });
  mockSettingsGet.mockResolvedValue({ success: true, data: 0 });
});

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('DiagnosticsPanel — capture health', () => {
  it('renders per-source share, counts and the window the numbers cover', async () => {
    render(<DiagnosticsPanel />);

    // 41/50 = 82%, 7/50 = 14%, 2/50 = 4%
    expect(
      await screen.findByTestId('diagnostics-share-voyager')
    ).toHaveTextContent('82% (41)');
    expect(screen.getByTestId('diagnostics-share-dom')).toHaveTextContent(
      '14% (7)'
    );
    expect(
      screen.getByTestId('diagnostics-share-manualEdit')
    ).toHaveTextContent('4% (2)');
    // AC2: the window the numbers are based on is displayed.
    expect(screen.getByTestId('diagnostics-window-size')).toHaveTextContent(
      'Based on the last 50 of up to 50 captures'
    );
  });

  it('renders the selector-failure rate over DOM captures', async () => {
    hookState.data = snapshot({
      counts: { voyager: 20, dom: 20, manualEdit: 0 },
      selectorFailures: 5,
    });
    render(<DiagnosticsPanel />);

    // 5 failures / 20 DOM captures = 25%
    expect(
      await screen.findByTestId('diagnostics-selector-failure-rate')
    ).toHaveTextContent('25% (5)');
  });

  it('shows a "last reported" qualifier so the numbers do not read as live', async () => {
    render(<DiagnosticsPanel />);
    expect(
      await screen.findByTestId('diagnostics-last-reported')
    ).toHaveTextContent('Last reported');
  });
});

describe('DiagnosticsPanel — DOM drift warning', () => {
  it('shows the drift warning above the threshold, with icon AND text (not color alone)', async () => {
    hookState.data = snapshot({
      counts: { voyager: 4, dom: 8, manualEdit: 0 },
    });
    render(<DiagnosticsPanel />);

    const warning = await screen.findByTestId('diagnostics-drift-warning');
    expect(warning).toHaveTextContent('LinkedIn may have changed');
    expect(warning).toHaveTextContent('captures may degrade');
    // Status is not conveyed by color alone: an SVG icon accompanies the text.
    expect(warning.querySelector('svg')).not.toBeNull();
    // The warning is announced, not merely styled.
    expect(warning).toHaveAttribute('role', 'alert');
  });

  it('hides the drift warning below the capture minimum even at a high DOM share', async () => {
    hookState.data = snapshot({
      counts: { voyager: 1, dom: 3, manualEdit: 0 },
    });
    render(<DiagnosticsPanel />);

    await screen.findByTestId('diagnostics-capture-health');
    expect(screen.queryByTestId('diagnostics-drift-warning')).toBeNull();
  });

  it('hides the drift warning for a voyager-dominant window', async () => {
    render(<DiagnosticsPanel />);
    await screen.findByTestId('diagnostics-capture-health');
    expect(screen.queryByTestId('diagnostics-drift-warning')).toBeNull();
  });
});

describe('DiagnosticsPanel — offline queue', () => {
  it('renders the queue depth', async () => {
    hookState.data = snapshot({ queueDepth: 4 });
    render(<DiagnosticsPanel />);
    expect(
      await screen.findByTestId('diagnostics-queue-depth')
    ).toHaveTextContent('4');
  });

  it('calls out overflow history when captures were dropped', async () => {
    hookState.data = snapshot({
      overflow: {
        totalDropped: 12,
        lastDroppedCount: 3,
        lastOverflowAt: Date.UTC(2026, 6, 22, 8, 30, 0),
      },
    });
    render(<DiagnosticsPanel />);

    const callout = await screen.findByTestId('diagnostics-overflow-callout');
    expect(callout).toHaveTextContent('Some captures were dropped');
    expect(callout).toHaveTextContent('12 queued captures were dropped');
    expect(callout.querySelector('svg')).not.toBeNull();
  });

  it('does not call out overflow when nothing was dropped', async () => {
    render(<DiagnosticsPanel />);
    await screen.findByTestId('diagnostics-offline-queue');
    expect(screen.queryByTestId('diagnostics-overflow-callout')).toBeNull();
    expect(screen.getByText('No captures have been dropped.')).toBeTruthy();
  });
});

describe('DiagnosticsPanel — absence and failure states', () => {
  it('renders the empty state when a snapshot exists but no captures were recorded', async () => {
    hookState.data = snapshot({
      counts: { voyager: 0, dom: 0, manualEdit: 0 },
    });
    render(<DiagnosticsPanel />);

    expect(await screen.findByTestId('diagnostics-empty')).toHaveTextContent(
      'No captures recorded yet'
    );
    // Zero-capture math must not render share rows at all — no NaN can leak.
    expect(screen.queryByTestId('diagnostics-share-dom')).toBeNull();
    // Queue state is still meaningful with zero captures.
    expect(screen.getByTestId('diagnostics-offline-queue')).toBeTruthy();
  });

  it('renders the not-yet-reported state when nothing was ever pushed', async () => {
    hookState.data = null;
    render(<DiagnosticsPanel />);

    expect(
      await screen.findByTestId('diagnostics-not-reported')
    ).toHaveTextContent('Not reported yet');
    expect(screen.queryByTestId('diagnostics-error')).toBeNull();
  });

  it('renders an inline error state (keeping the panel frame) when the read fails', async () => {
    hookState.data = null;
    hookState.error = 'ipc exploded';
    render(<DiagnosticsPanel />);

    const error = await screen.findByTestId('diagnostics-error');
    expect(error).toHaveTextContent('Diagnostics unavailable');
    // The frame still renders: header + sync-health list survive the error.
    expect(screen.getByTestId('diagnostics-refresh-button')).toBeTruthy();
    expect(
      screen.getByTestId('diagnostics-connector-sync-health')
    ).toBeTruthy();
    // An error is NOT "no captures reported".
    expect(screen.queryByTestId('diagnostics-not-reported')).toBeNull();
  });

  it('renders a loading state before the first snapshot arrives', () => {
    hookState = { data: null, loading: true, error: null };
    render(<DiagnosticsPanel />);
    expect(screen.getByTestId('diagnostics-loading')).toBeTruthy();
  });
});

describe('DiagnosticsPanel — connector sync health', () => {
  it('renders the Apple Contacts readout from macContacts:getSyncHealth', async () => {
    render(<DiagnosticsPanel />);

    const readout = await screen.findByTestId(
      'connector-sync-health-appleContacts-readout'
    );
    expect(readout).toHaveTextContent('Present');
    expect(readout).toHaveTextContent('Pending conflicts');
    expect(readout).toHaveTextContent('2');
    expect(readout).toHaveTextContent('1');
    expect(mockGetSyncHealth).toHaveBeenCalled();
  });

  it('renders "not available" for every other known connector', async () => {
    render(<DiagnosticsPanel />);
    await screen.findByTestId('connector-sync-health-appleContacts-readout');

    for (const id of ['gmail', 'linkedin', 'calendar']) {
      const row = screen.getByTestId(`connector-sync-health-${id}`);
      expect(row).toHaveTextContent(
        'Sync health not available for this connector'
      );
    }
  });

  it('renders the Outlook readout from outlook:getSyncHealth as labelled text (Story 54.3)', async () => {
    mockOutlookHealth.mockResolvedValue({
      success: true,
      data: {
        lastCompletedAt: '2026-10-14T08:00:00.000Z',
        hasCursor: false,
        foldersWithDeltaLink: 3,
        openConflicts: 0,
        quarantined: 2,
        photosPending: 7,
        lastResyncAt: '2026-10-13T08:00:00.000Z',
        lastResyncReason: 'token-expired',
      },
    });
    render(<DiagnosticsPanel />);

    const readout = await screen.findByTestId(
      'connector-sync-health-outlook-readout'
    );
    expect(readout).toHaveTextContent('Full re-sync pending');
    expect(readout).toHaveTextContent('Folders tracked');
    expect(readout).toHaveTextContent('3');
    expect(readout).toHaveTextContent('Photos pending');
    expect(readout).toHaveTextContent('7');
    expect(readout).toHaveTextContent('sync position expired');
  });

  it('labels an Outlook resync with no recorded reason as "reason unknown", never as an expired position', async () => {
    mockOutlookHealth.mockResolvedValue({
      success: true,
      data: {
        lastCompletedAt: null,
        hasCursor: true,
        foldersWithDeltaLink: 1,
        openConflicts: 0,
        quarantined: 0,
        photosPending: 0,
        lastResyncAt: '2026-10-13T08:00:00.000Z',
        lastResyncReason: null,
      },
    });
    render(<DiagnosticsPanel />);

    const readout = await screen.findByTestId(
      'connector-sync-health-outlook-readout'
    );
    expect(readout).toHaveTextContent('reason unknown');
    expect(readout).not.toHaveTextContent('sync position expired');
    expect(readout).not.toHaveTextContent('folder removed');
  });

  it('shows "not available" for Outlook when no account is connected or the read fails', async () => {
    mockOutlookHealth.mockRejectedValue(new Error('handler missing'));
    render(<DiagnosticsPanel />);

    expect(
      await screen.findByTestId('connector-sync-health-outlook-unavailable')
    ).toHaveTextContent('Sync health not available for this connector');
    // The Apple row is unaffected.
    expect(
      await screen.findByTestId('connector-sync-health-appleContacts-readout')
    ).toBeTruthy();
  });

  it('isolates an Apple failure to its own row', async () => {
    mockGetSyncHealth.mockRejectedValue(new Error('handler missing'));
    render(<DiagnosticsPanel />);

    expect(
      await screen.findByTestId(
        'connector-sync-health-appleContacts-unavailable'
      )
    ).toHaveTextContent('Sync health not available for this connector');
    // Other rows are untouched, and the capture sections still render.
    expect(screen.getByTestId('connector-sync-health-gmail')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-capture-health')).toBeTruthy();
  });
});

describe('DiagnosticsPanel — accessibility & read-only', () => {
  it('gives the refresh control an accessible name and re-reads on click', async () => {
    render(<DiagnosticsPanel />);

    const button = await screen.findByRole('button', {
      name: 'Refresh diagnostics',
    });
    fireEvent.click(button);
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  });

  it('exposes each section with a heading and an accessible section label', async () => {
    render(<DiagnosticsPanel />);

    await screen.findByTestId('diagnostics-capture-health');
    expect(
      screen.getByRole('heading', { name: 'Capture health' })
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Offline queue' })).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Connector sync health' })
    ).toBeTruthy();
  });
});

describe('DiagnosticsPanel — consent backfill failures (Story 62.6 AC11)', () => {
  it('shows an entry when the persisted failure count is ≥ 3', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: 3 });
    render(<DiagnosticsPanel />);

    const entry = await screen.findByTestId(
      'diagnostics-consent-backfill-warning'
    );
    expect(entry.textContent).toMatch(/Consent backfill failing/i);
    expect(entry.textContent).toMatch(/3/);
    expect(entry).not.toHaveTextContent(/fail open/i);
  });

  it('hides the entry when the persisted failure count is 0', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: 0 });
    render(<DiagnosticsPanel />);

    await screen.findByTestId('diagnostics-capture-health');
    expect(
      screen.queryByTestId('diagnostics-consent-backfill-warning')
    ).toBeNull();
  });

  it('refreshes the backfill count even when capture diagnostics are unchanged', async () => {
    mockSettingsGet
      .mockResolvedValueOnce({ success: true, data: 3 })
      .mockResolvedValue({ success: true, data: 0 });
    render(<DiagnosticsPanel />);
    await screen.findByTestId('diagnostics-consent-backfill-warning');

    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh diagnostics' })
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId('diagnostics-consent-backfill-warning')
      ).toBeNull()
    );
    expect(mockSettingsGet).toHaveBeenCalledTimes(2);
  });

  it('shows an unavailable entry when the failure count cannot be read', async () => {
    mockSettingsGet.mockResolvedValue({
      success: false,
      error: 'settings unavailable',
    });
    render(<DiagnosticsPanel />);

    expect(
      await screen.findByTestId('diagnostics-consent-backfill-unavailable')
    ).toHaveTextContent('Consent backfill status unavailable');
  });

  it('preserves a known warning when a refresh fails', async () => {
    mockSettingsGet
      .mockResolvedValueOnce({ success: true, data: 3 })
      .mockResolvedValueOnce({
        success: false,
        error: 'settings unavailable',
      });
    render(<DiagnosticsPanel />);
    await screen.findByTestId('diagnostics-consent-backfill-warning');

    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh diagnostics' })
    );

    await screen.findByTestId('diagnostics-consent-backfill-unavailable');
    expect(
      screen.getByTestId('diagnostics-consent-backfill-warning')
    ).toBeTruthy();
  });

  it('ignores an older failure-count response that resolves last', async () => {
    let resolveFirst!: (value: { success: true; data: number }) => void;
    const firstResponse = new Promise<{ success: true; data: number }>(
      (resolve) => {
        resolveFirst = resolve;
      }
    );
    mockSettingsGet
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce({ success: true, data: 0 });
    render(<DiagnosticsPanel />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh diagnostics' })
    );
    await waitFor(() => expect(mockSettingsGet).toHaveBeenCalledTimes(2));

    await act(async () => {
      resolveFirst({ success: true, data: 3 });
      await firstResponse;
    });

    expect(
      screen.queryByTestId('diagnostics-consent-backfill-warning')
    ).toBeNull();
  });

  // Epic 62 retro item 22 — the panel decodes through the backfill's own
  // decoder, so a digit string the backfill would refuse is unreadable here too.
  it.each(['3broken', '3', -1, 1.5, {}])(
    'shows "unavailable" for a malformed failure count %j',
    async (data) => {
      mockSettingsGet.mockResolvedValue({ success: true, data });
      render(<DiagnosticsPanel />);

      await screen.findByTestId('diagnostics-consent-backfill-unavailable');
      expect(
        screen.queryByTestId('diagnostics-consent-backfill-warning')
      ).toBeNull();
    }
  );

  // An absent counter is the normal state before the first backfill outcome
  // (and permanent on installs sealed before the counter reset existed).
  it.each([
    ['null data', { success: true, data: null }],
    ['no data key', { success: true }],
  ])(
    'shows no consent-backfill alert for an absent counter (%s)',
    async (_label, result) => {
      mockSettingsGet.mockResolvedValue(result);
      render(<DiagnosticsPanel />);

      await screen.findByTestId('diagnostics-capture-health');
      await waitFor(() => expect(mockSettingsGet).toHaveBeenCalledTimes(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(
        screen.queryByTestId('diagnostics-consent-backfill-warning')
      ).toBeNull();
      expect(
        screen.queryByTestId('diagnostics-consent-backfill-unavailable')
      ).toBeNull();
    }
  );
});

// Story 89.2 (AD-31): with the list active, the LinkedIn capture snapshot is
// neither read nor shown, and only Apple Contacts gets a connector row (no
// `outlook:*` call).
describe('DiagnosticsPanel — hidden sources (Story 89.2)', () => {
  it('reads and shows no capture snapshot and lists Apple Contacts only while the list is active', async () => {
    setHiddenSourcesForListTests(['gmail', 'linkedin', 'calendar', 'outlook']);
    render(<DiagnosticsPanel />);

    await screen.findByTestId('connector-sync-health-appleContacts-readout');
    expect(mockUseCaptureDiagnostics).toHaveBeenLastCalledWith({
      enabled: false,
    });
    expect(
      screen.queryByTestId('diagnostics-capture-health')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('diagnostics-offline-queue')
    ).not.toBeInTheDocument();
    // Even with a snapshot on hand, the header names no report time.
    expect(
      screen.queryByTestId('diagnostics-last-reported')
    ).not.toBeInTheDocument();
    for (const id of ['outlook', 'gmail', 'linkedin', 'calendar']) {
      expect(
        screen.queryByTestId(`connector-sync-health-${id}`)
      ).not.toBeInTheDocument();
    }
    expect(mockOutlookHealth).not.toHaveBeenCalled();
  });

  it('reads the capture snapshot and lists every connector while the list is inactive', async () => {
    render(<DiagnosticsPanel />);

    expect(
      await screen.findByTestId('diagnostics-capture-health')
    ).toBeInTheDocument();
    expect(mockUseCaptureDiagnostics).toHaveBeenLastCalledWith({
      enabled: true,
    });
    expect(screen.getByTestId('diagnostics-last-reported')).toBeInTheDocument();
    for (const id of ['outlook', 'gmail', 'linkedin', 'calendar']) {
      expect(
        screen.getByTestId(`connector-sync-health-${id}`)
      ).toBeInTheDocument();
    }
    await waitFor(() => expect(mockOutlookHealth).toHaveBeenCalled());
  });
});

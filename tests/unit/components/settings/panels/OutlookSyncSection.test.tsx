// SPDX-License-Identifier: EUPL-1.2
/**
 * OutlookSyncSection — Story 54.2: "Sync now" with a busy state, every
 * outcome spelled out in a polite live region (including skip reasons, and
 * real singular/plural wording), and a published status refresh so the card
 * reloads — after a completed run and after a `reauth` skip, even when the
 * section was closed mid-run. A `reauth` skip is also raised as a toast: the
 * card reload unmounts the section and its notice with it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import i18next from 'i18next';
import en from '../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../src/renderer/src/i18n/locales/fr.json';

const {
  mockSync,
  mockGetSyncStatus,
  mockGetSyncHealth,
  mockSettingsGet,
  mockSettingsUpdate,
  toastApi,
} = vi.hoisted(() => ({
  mockSync: vi.fn(),
  mockGetSyncStatus: vi.fn(),
  mockGetSyncHealth: vi.fn(),
  mockSettingsGet: vi.fn(),
  mockSettingsUpdate: vi.fn(),
  // One stable object, as the real (memoized) useToast returns.
  toastApi: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toastApi,
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  outlookClient: {
    sync: (...args: unknown[]) => mockSync(...args),
    getSyncStatus: (...args: unknown[]) => mockGetSyncStatus(...args),
    getSyncHealth: (...args: unknown[]) => mockGetSyncHealth(...args),
  },
  settingsClient: {
    get: (...args: unknown[]) => mockSettingsGet(...args),
    update: (...args: unknown[]) => mockSettingsUpdate(...args),
  },
}));

vi.mock('lucide-react', () => ({
  RefreshCw: (props: Record<string, unknown>) => (
    <span data-testid="refresh-icon" {...props} />
  ),
}));

vi.mock('../../../../../src/renderer/src/ui', () => ({
  Button: ({ children, ...props }: React.ComponentProps<'button'>) => (
    <button {...props}>{children}</button>
  ),
  Separator: () => <hr />,
}));

// Echo keys with params so each assertion names the exact translation used.
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tSettings: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
  }),
}));

import { OutlookSyncSection } from '../../../../../src/renderer/src/components/settings/panels/OutlookSyncSection';
import { OUTLOOK_SYNC_REAUTH_KEY } from '../../../../../src/renderer/src/components/settings/panels/hooks/useOutlookSync';
import {
  OUTLOOK_AUTO_SYNC_SETTING_KEY,
  OUTLOOK_AUTO_SYNC_WRITE_FAILED_KEY,
} from '../../../../../src/renderer/src/components/settings/panels/hooks/useOutlookAutoSync';
import { OUTLOOK_SYNC_PROGRESS_EVENT } from '../../../../../src/shared/ipcChannelAllowlist';
import {
  resetOutlookSyncCompletionStore,
  subscribeToOutlookSyncCompletion,
} from '../../../../../src/renderer/src/hooks/app/outlookSyncCompletionStore';

const KEY = 'integrations.outlook.sync';

function idleStatus(lastCompletedAt: string | null = null) {
  return {
    success: true,
    data: { lastCompletedAt, inProgress: false },
  };
}

function completed(over: Record<string, unknown> = {}) {
  return {
    success: true,
    data: {
      status: 'completed',
      applied: 4,
      conflicts: 0,
      skipped: 0,
      failed: 0,
      aborted: false,
      quarantinedNew: 0,
      ...over,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetOutlookSyncCompletionStore();
  mockGetSyncStatus.mockResolvedValue(idleStatus());
  mockGetSyncHealth.mockResolvedValue({ success: true, data: null });
  mockSettingsGet.mockResolvedValue({ success: true, data: null });
  mockSettingsUpdate.mockResolvedValue({ success: true, data: {} });
});

describe('OutlookSyncSection', () => {
  it('labels its region, has a polite live region, and leaves the last sync to the dialog’s generic row', async () => {
    mockGetSyncStatus.mockResolvedValue(idleStatus('2026-10-08T07:00:00.000Z'));
    render(<OutlookSyncSection />);

    expect(
      screen.getByRole('region', { name: `${KEY}.title` })
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    await waitFor(() => expect(mockGetSyncStatus).toHaveBeenCalled());
    expect(screen.queryByTestId('outlook-sync-last')).not.toBeInTheDocument();
    expect(screen.getByTestId('outlook-sync-section').textContent).not.toMatch(
      /lastSync|never/
    );
  });

  it('Sync now is busy while running, then reports the result and publishes the completion', async () => {
    const published = vi.fn();
    subscribeToOutlookSyncCompletion(published);
    let finish!: (value: unknown) => void;
    mockSync.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<OutlookSyncSection />);
    await waitFor(() => expect(mockGetSyncStatus).toHaveBeenCalled());

    const button = screen.getByTestId('outlook-sync-now-button');
    button.focus();
    fireEvent.click(button);

    // Busy, but still focusable: aria-disabled, never `disabled`.
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent(`${KEY}.syncing`);

    // A click while busy is a no-op: still the one run.
    fireEvent.click(button);
    expect(mockSync).toHaveBeenCalledTimes(1);

    finish(completed());

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        `${KEY}.completed {"count":4}`
      )
    );
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).toHaveFocus();
    expect(button).toHaveTextContent(`${KEY}.syncNow`);
    expect(published).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ applied: 0 }, `${KEY}.upToDate`],
    [{ failed: 2 }, `${KEY}.partial {"count":2}`],
    // Set aside (quarantined) this run: never promise a retry for it.
    [
      { failed: 1, quarantinedNew: 1 },
      `${KEY}.partialSetAside {"count":1,"setAside":1}`,
    ],
    [
      { failed: 3, quarantinedNew: 1 },
      `${KEY}.partialSetAside {"count":3,"setAside":1}`,
    ],
    [{ applied: 0, aborted: true }, `${KEY}.aborted`],
  ])('a completed run %j reads %s', async (over, text) => {
    mockSync.mockResolvedValue(completed(over));
    render(<OutlookSyncSection />);
    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(text)
    );
  });

  it.each([
    ['not_connected', `${KEY}.skippedNotConnected`],
    ['consent', `${KEY}.skippedConsent`],
  ])(
    'a %s skip explains itself and publishes nothing',
    async (reason, text) => {
      const published = vi.fn();
      subscribeToOutlookSyncCompletion(published);
      mockSync.mockResolvedValue({
        success: true,
        data: { status: 'skipped', reason },
      });
      render(<OutlookSyncSection />);

      fireEvent.click(screen.getByTestId('outlook-sync-now-button'));

      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent(text)
      );
      expect(published).not.toHaveBeenCalled();
    }
  );

  it('a reauth skip explains itself and reloads the card (the integration is now in error)', async () => {
    const published = vi.fn();
    subscribeToOutlookSyncCompletion(published);
    mockSync.mockResolvedValue({
      success: true,
      data: { status: 'skipped', reason: 'reauth' },
    });
    render(<OutlookSyncSection />);

    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        `${KEY}.skippedReauth`
      )
    );
    expect(published).toHaveBeenCalledTimes(1);
    // The reload unmounts this section, so the explanation is a toast too.
    expect(toastApi.error).toHaveBeenCalledTimes(1);
    expect(toastApi.error).toHaveBeenCalledWith(
      i18next.t(OUTLOOK_SYNC_REAUTH_KEY)
    );
  });

  it('other outcomes raise no toast', async () => {
    mockSync.mockResolvedValue(completed());
    render(<OutlookSyncSection />);
    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(`${KEY}.completed`)
    );
    expect(toastApi.error).not.toHaveBeenCalled();
  });

  it.each([
    ['a completed run', completed(), false],
    [
      'a reauth skip',
      { success: true, data: { status: 'skipped', reason: 'reauth' } },
      true,
    ],
  ])(
    '%s still reloads the card when the section was closed mid-run',
    async (_label, outcome, toasts) => {
      const published = vi.fn();
      subscribeToOutlookSyncCompletion(published);
      let finish!: (value: unknown) => void;
      mockSync.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      const { unmount } = render(<OutlookSyncSection />);
      await waitFor(() => expect(mockGetSyncStatus).toHaveBeenCalled());
      fireEvent.click(screen.getByTestId('outlook-sync-now-button'));

      unmount();
      finish(outcome);

      await waitFor(() => expect(published).toHaveBeenCalledTimes(1));
      expect(toastApi.error).toHaveBeenCalledTimes(toasts ? 1 : 0);
    }
  );

  it('a failed sync says so', async () => {
    mockSync.mockResolvedValue({ success: false, error: 'network' });
    render(<OutlookSyncSection />);
    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(`${KEY}.failed`)
    );
  });

  it('a run blocked by an empty Outlook listing explains that nothing changed (Story 54.3)', async () => {
    mockSync.mockResolvedValue({
      success: false,
      error: 'Outlook returned no contacts',
      code: 'OUTLOOK_EMPTY_LISTING',
    });
    render(<OutlookSyncSection />);
    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        `${KEY}.emptyListing`
      )
    );
  });

  it('shows the sync-health readout as labelled text and reloads it after a run (Story 54.3)', async () => {
    const H = 'integrations.outlook.health';
    mockGetSyncHealth.mockResolvedValue({
      success: true,
      data: {
        lastCompletedAt: null,
        hasCursor: true,
        foldersWithDeltaLink: 2,
        openConflicts: 1,
        quarantined: 0,
        photosPending: 5,
        lastResyncAt: '2026-10-14T08:00:00.000Z',
        lastResyncReason: 'folder-removed',
      },
    });
    mockSync.mockResolvedValue(completed());
    render(<OutlookSyncSection />);

    const readout = await screen.findByTestId('outlook-sync-health-readout');
    expect(
      screen.getByRole('region', { name: `${H}.title` })
    ).toBeInTheDocument();
    expect(readout.tagName).toBe('DL');
    expect(
      screen.getByTestId('outlook-sync-health-last-sync')
    ).toHaveTextContent(`${H}.never`);
    expect(screen.getByTestId('outlook-sync-health-cursor')).toHaveTextContent(
      `${H}.cursorPresent`
    );
    expect(screen.getByTestId('outlook-sync-health-folders')).toHaveTextContent(
      '2'
    );
    expect(screen.getByTestId('outlook-sync-health-photos')).toHaveTextContent(
      '5'
    );
    expect(screen.getByTestId('outlook-sync-health-resync')).toHaveTextContent(
      `${H}.resyncReasonFolderRemoved`
    );
    const loads = mockGetSyncHealth.mock.calls.length;

    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(mockGetSyncHealth.mock.calls.length).toBeGreaterThan(loads)
    );
  });

  it('a slower earlier health response never overwrites a newer one', async () => {
    const health = (folders: number) => ({
      success: true,
      data: {
        lastCompletedAt: null,
        hasCursor: true,
        foldersWithDeltaLink: folders,
        openConflicts: 0,
        quarantined: 0,
        photosPending: 0,
        lastResyncAt: null,
        lastResyncReason: null,
      },
    });
    let resolveFirst!: (value: unknown) => void;
    mockGetSyncHealth
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
      )
      .mockResolvedValue(health(9));
    mockSync.mockResolvedValue(completed());
    render(<OutlookSyncSection />);
    await waitFor(() => expect(mockGetSyncHealth).toHaveBeenCalledTimes(1));

    // A run completes: the readout reloads, and the newer answer lands first.
    fireEvent.click(screen.getByTestId('outlook-sync-now-button'));
    await waitFor(() =>
      expect(
        screen.getByTestId('outlook-sync-health-folders')
      ).toHaveTextContent('9')
    );

    resolveFirst(health(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByTestId('outlook-sync-health-folders')).toHaveTextContent(
      '9'
    );
  });

  it('says the readout is unavailable when no health can be read', async () => {
    mockGetSyncHealth.mockResolvedValue({ success: false, error: 'x' });
    render(<OutlookSyncSection />);
    expect(
      await screen.findByTestId('outlook-sync-health-unavailable')
    ).toHaveTextContent('integrations.outlook.health.unavailable');
  });

  it('joins a run already in flight when it mounts', async () => {
    mockGetSyncStatus.mockResolvedValue({
      success: true,
      data: { lastCompletedAt: null, inProgress: true },
    });
    mockSync.mockResolvedValue(completed());

    render(<OutlookSyncSection />);

    await waitFor(() => expect(mockSync).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(`${KEY}.completed`)
    );
  });
});

describe('OutlookSyncSection — auto-sync (Story 54.5)', () => {
  const A = 'integrationServices.outlook';
  let progressHandler: ((data?: unknown) => void) | undefined;
  let unsubscribe: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    progressHandler = undefined;
    unsubscribe = vi.fn();
    Object.defineProperty(globalThis, 'kg', {
      value: {
        on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
          if (channel === OUTLOOK_SYNC_PROGRESS_EVENT)
            progressHandler = handler;
          return unsubscribe;
        }),
      },
      writable: true,
      configurable: true,
    });
  });

  it('shows a labelled switch, on by default when the setting is unset', async () => {
    render(<OutlookSyncSection />);
    const toggle = screen.getByRole('switch', { name: `${A}.autoSyncLabel` });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription(`${A}.autoSyncDescription`);
    await waitFor(() =>
      expect(mockSettingsGet).toHaveBeenCalledWith({
        key: OUTLOOK_AUTO_SYNC_SETTING_KEY,
      })
    );
    expect(OUTLOOK_AUTO_SYNC_SETTING_KEY).toBe('plugin.outlook.autoSync');
  });

  it.each([
    ['false', 'false'],
    [false, 'false'],
    ['true', 'true'],
  ])('reads a stored %j as aria-checked=%s', async (stored, checked) => {
    mockSettingsGet.mockResolvedValue({ success: true, data: stored });
    render(<OutlookSyncSection />);
    await waitFor(() =>
      expect(screen.getByRole('switch')).toHaveAttribute(
        'aria-checked',
        checked
      )
    );
  });

  it("writes 'false' then 'true' as the user flips it", async () => {
    render(<OutlookSyncSection />);
    const toggle = screen.getByRole('switch');
    await waitFor(() => expect(mockSettingsGet).toHaveBeenCalled());

    fireEvent.click(toggle);
    await waitFor(() =>
      expect(toggle).toHaveAttribute('aria-checked', 'false')
    );
    expect(mockSettingsUpdate).toHaveBeenLastCalledWith({
      key: OUTLOOK_AUTO_SYNC_SETTING_KEY,
      value: 'false',
    });

    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(mockSettingsUpdate).toHaveBeenLastCalledWith({
      key: OUTLOOK_AUTO_SYNC_SETTING_KEY,
      value: 'true',
    });
  });

  it.each([
    [
      'a failed result',
      () =>
        mockSettingsUpdate.mockResolvedValue({ success: false, error: 'x' }),
    ],
    [
      'a rejected write',
      () => mockSettingsUpdate.mockRejectedValue(new Error('ipc')),
    ],
  ])(
    '%s keeps the switch on and shows an error notice',
    async (_label, arrange) => {
      arrange();
      render(<OutlookSyncSection />);
      const toggle = screen.getByRole('switch');
      await waitFor(() => expect(mockSettingsGet).toHaveBeenCalled());

      fireEvent.click(toggle);

      await waitFor(() =>
        expect(toastApi.error).toHaveBeenCalledWith(
          i18next.t(OUTLOOK_AUTO_SYNC_WRITE_FAILED_KEY)
        )
      );
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      expect(toggle).toHaveAttribute('aria-disabled', 'false');
    }
  );

  it('ignores a click while a write is pending', async () => {
    let finish!: (value: unknown) => void;
    mockSettingsUpdate.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<OutlookSyncSection />);
    const toggle = screen.getByRole('switch');
    await waitFor(() => expect(mockSettingsGet).toHaveBeenCalled());

    fireEvent.click(toggle);
    await waitFor(() =>
      expect(toggle).toHaveAttribute('aria-disabled', 'true')
    );
    fireEvent.click(toggle);
    expect(mockSettingsUpdate).toHaveBeenCalledTimes(1);
    finish({ success: true, data: {} });
    await waitFor(() =>
      expect(toggle).toHaveAttribute('aria-checked', 'false')
    );
  });

  it('a background run shows busy, then reloads the health readout when it finishes', async () => {
    render(<OutlookSyncSection />);
    await waitFor(() => expect(mockGetSyncHealth).toHaveBeenCalledTimes(1));
    const button = screen.getByTestId('outlook-sync-now-button');

    act(() => progressHandler?.({ phase: 'started', trigger: 'interval' }));
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent(`${KEY}.syncing`);

    act(() =>
      progressHandler?.({
        phase: 'finished',
        trigger: 'interval',
        status: 'completed',
      })
    );
    expect(button).toHaveAttribute('aria-busy', 'false');
    await waitFor(() => expect(mockGetSyncHealth).toHaveBeenCalledTimes(2));
    // A background run never raises a toast or a notice.
    expect(toastApi.error).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('ignores malformed progress and unsubscribes on unmount', async () => {
    const { unmount } = render(<OutlookSyncSection />);
    await waitFor(() => expect(mockGetSyncHealth).toHaveBeenCalledTimes(1));
    act(() => progressHandler?.({ phase: 'bogus' }));
    act(() => progressHandler?.(undefined));
    expect(screen.getByTestId('outlook-sync-now-button')).toHaveAttribute(
      'aria-busy',
      'false'
    );
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

describe('auto-sync wording (real locales)', () => {
  it.each([
    ['en', en],
    ['fr', fr],
  ])(
    '%s has the switch label, description and error notice',
    (_lng, resources) => {
      const outlook = (
        resources as unknown as {
          settings: {
            integrationServices: { outlook: Record<string, string> };
          };
        }
      ).settings.integrationServices.outlook;
      for (const key of [
        'autoSyncLabel',
        'autoSyncDescription',
        'autoSyncUpdateFailed',
      ]) {
        expect(outlook[key]).toEqual(expect.any(String));
        expect(outlook[key].length).toBeGreaterThan(0);
      }
    }
  );
});

describe('completed-sync wording (real locales)', () => {
  it.each([
    ['en', en, '1 change applied', '3 changes applied'],
    ['fr', fr, '1 modification appliquée', '3 modifications appliquées'],
  ])(
    '%s counts changes (removals included), with singular and plural forms',
    async (lng, resources, one, other) => {
      const i18n = i18next.createInstance();
      await i18n.init({
        lng,
        resources: { [lng]: { translation: resources } },
        interpolation: { escapeValue: false },
      });

      expect(i18n.t(`settings.${KEY}.completed`, { count: 1 })).toContain(one);
      expect(i18n.t(`settings.${KEY}.completed`, { count: 3 })).toContain(
        other
      );
      expect(i18n.t(`settings.${KEY}.completed`, { count: 3 })).not.toMatch(
        /added or updated|ajoutés ou mis à jour/
      );
    }
  );
});

describe('partial-sync wording (real locales)', () => {
  it.each([
    ['en', en, 'contact could not', 'contacts could not'],
    ['fr', fr, "contact n'a pas pu", "contacts n'ont pas pu"],
  ])(
    '%s has distinct singular and plural forms',
    async (lng, resources, one, other) => {
      const i18n = i18next.createInstance();
      await i18n.init({
        lng,
        resources: { [lng]: { translation: resources } },
        interpolation: { escapeValue: false },
      });

      expect(i18n.t(`settings.${KEY}.partial`, { count: 1 })).toContain(one);
      expect(i18n.t(`settings.${KEY}.partial`, { count: 3 })).toContain(other);
      expect(i18n.t(`settings.${KEY}.partial`, { count: 3 })).toContain('3');
    }
  );

  it.each([
    [
      'en',
      en,
      'contact could not',
      'no longer be retried',
      'contacts could not',
      'stopped for 2 of them',
      /next sync/,
    ],
    [
      'fr',
      fr,
      "contact n'a pas pu",
      'ne sera plus retenté',
      "contacts n'ont pas pu",
      "cessé pour 2 d'entre eux",
      /prochaine synchronisation/,
    ],
  ])(
    '%s says set-aside contacts will NOT be retried, in singular and plural',
    async (lng, resources, one, oneStop, other, otherStop, retryPromise) => {
      const i18n = i18next.createInstance();
      await i18n.init({
        lng,
        resources: { [lng]: { translation: resources } },
        interpolation: { escapeValue: false },
      });
      const key = `settings.${KEY}.partialSetAside`;
      const single = i18n.t(key, { count: 1, setAside: 1 });
      const plural = i18n.t(key, { count: 3, setAside: 2 });

      expect(single).toContain(one);
      expect(single).toContain(oneStop);
      expect(plural).toContain(other);
      expect(plural).toContain('3');
      expect(plural).toContain(otherStop);
      expect(single).not.toMatch(retryPromise);
      expect(plural).not.toMatch(retryPromise);
    }
  );
});

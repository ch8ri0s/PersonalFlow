// SPDX-License-Identifier: EUPL-1.2
/**
 * SettingsPage — the page must stay mounted once its first load finished
 * (Epic 62 retro findings 1, 8).
 *
 * The page used to swap its whole subtree for a spinner whenever
 * `useSettings` reloaded, and a language change re-ran that load (a new `t`
 * identity). Either one unmounted the Integrations panel mid-interaction: the
 * Gmail consent disclosure vanished before Allow, and the integration detail
 * dialog lost its controls.
 *
 * The real `useSettings` and the real consent gate run under the real page;
 * only IPC, the dialog body and the tab bodies are stubbed. The tab stub owns
 * the gate, so a remount of the tabs drops the pending dialog exactly as the
 * Integrations panel did.
 */
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import i18n from 'i18next';
import { SettingsPage } from '../../../../src/renderer/src/pages/settings';

const { getAll, hasConsent, declineConsent, harness } = vi.hoisted(() => ({
  getAll: vi.fn(),
  hasConsent: vi.fn(),
  declineConsent: vi.fn(),
  harness: {
    reload: null as null | (() => Promise<void>),
    dialogMounts: 0,
  },
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: { getAll: () => getAll(), update: vi.fn() },
  privacyClient: {
    hasConsent: (params: unknown) => hasConsent(params),
    declineConsent: (params: unknown) => declineConsent(params),
  },
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

vi.mock('../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => ({ grantConsent: vi.fn() }),
}));

// The page's business logic, minus integrations/search/prompts — but with
// the real `useSettings`, whose load lifecycle is what this file pins.
vi.mock(
  '../../../../src/renderer/src/pages/settings/useSettingsLogic',
  async () => {
    const { useSettings } =
      await import('../../../../src/renderer/src/hooks/app/useSettings');
    const noop = () => undefined;
    return {
      useSettingsLogic: () => {
        const settingsState = useSettings();
        harness.reload = settingsState.loadSettings;
        return {
          activeTab: 'integrations',
          showPromptModal: false,
          settings: settingsState.settings,
          isLoading: settingsState.isLoading,
          isSaving: settingsState.isSaving,
          setActiveTab: noop,
          setShowPromptModal: noop,
          setSelectedPromptCategory: noop,
          updateSettings: settingsState.updateSettings,
          showMessage: settingsState.showMessage,
          searchQuery: '',
          handleSearch: noop,
          integrationServices: [],
          integrationActions: {},
          availablePrompts: [],
          handleSavePrompt: async () => undefined,
          handleResetPrompts: async () => undefined,
        };
      },
    };
  }
);

vi.mock(
  '../../../../src/renderer/src/pages/settings/SettingsTabs',
  async () => {
    const { useConsentGatedConnect } =
      await import('../../../../src/renderer/src/hooks/privacy/useConsentGatedConnect');
    const startOAuth = async () => ({ oauthAttemptId: 'oauth-state-1' });
    return {
      SettingsTabs: () => {
        const { requestConnect, consentDialog } = useConsentGatedConnect();
        return (
          <div data-testid="settings-tabs">
            <button
              data-testid="connect-gmail"
              onClick={() => void requestConnect('gmail', startOAuth)}
            >
              connect
            </button>
            {consentDialog}
          </div>
        );
      },
    };
  }
);

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  async () => {
    const { useState } = await import('react');
    return {
      default: ({ integrationType }: { integrationType: string }) => {
        // Counts mounts: a remount is the bug, even if a dialog is back.
        useState(() => (harness.dialogMounts += 1));
        return (
          <div
            data-testid="consent-dialog"
            data-integration-type={integrationType}
          />
        );
      },
    };
  }
);

vi.mock('../../../../src/renderer/src/pages/settings/SettingsHeader', () => ({
  SettingsHeader: () => <div data-testid="settings-header" />,
}));

vi.mock(
  '../../../../src/renderer/src/components/settings/modals/PromptManagementModal',
  () => ({ default: () => null })
);

vi.mock('../../../../src/renderer/src/components/ServiceStatusDebug', () => ({
  ServiceStatusDebug: () => null,
}));

/** A promise plus its settle functions, to hold a load open. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const loadedSettings = { success: true, data: { 'app.language': 'en' } };

function renderPage() {
  return render(
    <MemoryRouter>
      <SettingsPage themeMode="system" setThemeMode={vi.fn()} />
    </MemoryRouter>
  );
}

/** Render the loaded page and open the Gmail disclosure from it. */
async function openGmailDisclosure() {
  renderPage();
  await screen.findByTestId('settings-tabs');
  fireEvent.click(screen.getByTestId('connect-gmail'));
  await screen.findByTestId('consent-dialog');
  expect(harness.dialogMounts).toBe(1);
}

beforeEach(() => {
  vi.clearAllMocks();
  harness.reload = null;
  harness.dialogMounts = 0;
  getAll.mockResolvedValue(loadedSettings);
  hasConsent.mockResolvedValue({ success: true, data: false });
  declineConsent.mockResolvedValue({ success: true });
});

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('SettingsPage', () => {
  it('shows the spinner only until the first load completes', async () => {
    const firstLoad = deferred<typeof loadedSettings>();
    getAll.mockReturnValueOnce(firstLoad.promise);
    renderPage();

    expect(screen.getByText('Loading settings...')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-page')).toBeNull();

    await act(async () => firstLoad.resolve(loadedSettings));

    expect(screen.getByTestId('settings-tabs')).toBeInTheDocument();
    expect(screen.queryByText('Loading settings...')).toBeNull();
  });

  it('leaves the spinner after a failed first load', async () => {
    getAll.mockRejectedValueOnce(new Error('settings unavailable'));
    renderPage();

    expect(await screen.findByTestId('settings-tabs')).toBeInTheDocument();
    expect(screen.queryByText('Loading settings...')).toBeNull();
  });

  it('keeps an open consent dialog mounted through a settings reload', async () => {
    await openGmailDisclosure();
    const reload = deferred<typeof loadedSettings>();
    getAll.mockReturnValueOnce(reload.promise);

    let reloading!: Promise<void>;
    act(() => {
      reloading = harness.reload!();
    });

    // Mid-reload: no spinner swap, the panel and its dialog stay mounted.
    expect(screen.queryByText('Loading settings...')).toBeNull();
    expect(screen.getByTestId('settings-tabs')).toBeInTheDocument();
    expect(screen.getByTestId('consent-dialog')).toBeInTheDocument();

    await act(async () => {
      reload.reject(new Error('settings unavailable'));
      await reloading;
    });

    expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
      'data-integration-type',
      'gmail'
    );
    expect(harness.dialogMounts).toBe(1);
  });

  it('keeps an open consent dialog mounted through a language change', async () => {
    await openGmailDisclosure();

    await act(async () => {
      await i18n.changeLanguage('fr');
    });

    await waitFor(() => expect(i18n.language).toBe('fr'));
    expect(screen.getByTestId('consent-dialog')).toBeInTheDocument();
    expect(harness.dialogMounts).toBe(1);
    // A language change is not a reason to reload settings at all.
    expect(getAll).toHaveBeenCalledTimes(1);
  });
});

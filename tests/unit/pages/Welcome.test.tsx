/**
 * @vitest-environment happy-dom
 *
 * Step 1 of 3 inside the onboarding frame (Stories 93.1, 93.3, 93.4, 93.5):
 * the supported ways in, Apple Contacts syncing in place, the import dialog
 * over the step, the live contact count
 * in the footer, and no hidden source.
 */
import React, { useSyncExternalStore } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import enLocale from '../../../src/renderer/src/i18n/locales/en.json';
import frLocale from '../../../src/renderer/src/i18n/locales/fr.json';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';
import {
  resetWaysInSession,
  setWayInState,
} from '../../../src/renderer/src/pages/onboarding/step1/waysInSession';
import {
  getAppleSyncSnapshot,
  resetAppleSync,
} from '../../../src/renderer/src/pages/onboarding/step1/appleSync';
import { OnboardingFrameContext } from '../../../src/renderer/src/pages/onboarding/frame/onboardingFrameContext';

const mockNavigate = vi.fn();
const mockAnnounce = vi.fn();
const mac = vi.hoisted(() => ({
  getPermissionStatus: vi.fn(),
  requestPermission: vi.fn(),
  import: vi.fn(),
}));
const hasConsent = vi.hoisted(() => vi.fn());

vi.mock('../../../src/renderer/src/ipc/clients', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../src/renderer/src/ipc/clients')
    >();
  return {
    ...actual,
    appleSyncClient: mac,
    privacyClient: { ...actual.privacyClient, hasConsent },
  };
});
vi.mock(
  '../../../src/renderer/src/pages/onboarding/step1/useStoredContactCount',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    readStoredContactCount: () => Promise.resolve(count.value ?? 0),
    useStoredContactCount: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          count.listeners.add(listener);
          return () => count.listeners.delete(listener);
        },
        () => count.value
      ),
  })
);
const mockRecordStep = vi.fn().mockResolvedValue(undefined);
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);

/** The stored contact count the page sees; `setCount` re-renders it. */
const count = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    value: 0 as number | null,
    listeners,
    set(next: number | null) {
      this.value = next;
      listeners.forEach((listener) => listener());
    },
  };
});

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 1,
    status: { state: 'not_started', step: 1, completed: false },
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: vi.fn(),
    recordStep: mockRecordStep,
  }),
}));

const { Welcome } = await import('../../../src/renderer/src/pages/Welcome');

const renderWelcome = () =>
  render(
    <OnboardingFrameContext.Provider value={{ announce: mockAnnounce }}>
      <MemoryRouter initialEntries={['/welcome']}>
        <Welcome />
      </MemoryRouter>
    </OnboardingFrameContext.Provider>
  );

type Platform = 'darwin' | 'win32' | 'linux';
let previousElectron: typeof window.electron;
const setPlatform = (platform: Platform) => {
  window.electron = { platform } as typeof window.electron;
};

const rowTitles = () =>
  within(screen.getByRole('list', { name: /Bring your contacts in/ }))
    .getAllByRole('button')
    .map((button) => button.querySelector('[id$="-title"]')?.textContent);

/** Every string value under `node`. */
const strings = (node: unknown): string[] =>
  typeof node === 'string'
    ? [node]
    : Object.values(node as Record<string, unknown>).flatMap(strings);

const hiddenSourcePattern = new RegExp(HIDDEN_SOURCES.join('|'), 'i');

describe('Welcome (step 1 of 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWaysInSession();
    resetAppleSync();
    hasConsent.mockResolvedValue({ success: true, data: true });
    mac.getPermissionStatus.mockResolvedValue({
      success: true,
      data: { status: 'authorized', canRequest: false },
    });
    mac.requestPermission.mockResolvedValue({
      success: true,
      data: { granted: true },
    });
    mac.import.mockResolvedValue({
      success: true,
      data: { created: 512, updated: 0, conflicts: 0, errors: 0 },
    });
    count.value = 0;
    previousElectron = window.electron;
    setPlatform('darwin');
  });

  afterEach(() => {
    window.electron = previousElectron;
  });

  it('renders inside an onboarding pane as step 1', () => {
    renderWelcome();
    expect(screen.getByTestId('welcome-screen')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Step 1 of 3: Bring your contacts in'
    );
    expect(screen.getByTestId('step-indicator')).toHaveTextContent(
      'Step 1 of 3'
    );
  });

  it('records step 1 on entry', () => {
    renderWelcome();
    expect(mockRecordStep).toHaveBeenCalledWith(1);
  });

  it('shows the privacy line', () => {
    renderWelcome();
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      'Your contacts stay on this computer.'
    );
  });

  it('has the labelled language control in the pane header', () => {
    renderWelcome();
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveAttribute(
      'data-testid',
      'language-selector'
    );
  });

  describe('ways in', () => {
    it('macOS: three equal choice rows, labelled by the step h1', () => {
      renderWelcome();
      const heading = screen.getByRole('heading', { level: 1 });
      const list = screen.getByRole('list', { name: /Bring your contacts in/ });
      expect(list).toHaveAttribute('aria-labelledby', heading.id);
      expect(rowTitles()).toEqual([
        'Apple Contacts',
        'Import a file',
        'Create a contact',
      ]);
      expect(within(list).getAllByRole('listitem')).toHaveLength(3);
      within(list)
        .getAllByRole('listitem')
        .forEach((row) => expect(row).toHaveAttribute('data-state', 'idle'));
      // The import row has no export pointer on macOS.
      expect(
        screen.queryByText(/Export your contacts/)
      ).not.toBeInTheDocument();
    });

    it.each(['win32', 'linux'] as const)(
      '%s: two rows (no Apple row) and the import row points at exporting',
      (platform) => {
        setPlatform(platform);
        renderWelcome();
        expect(rowTitles()).toEqual(['Import a file', 'Create a contact']);
        expect(screen.queryByText('Apple Contacts')).not.toBeInTheDocument();
        expect(
          screen.getByText(
            'From another app? Export your contacts as a CSV or vCard file first.'
          )
        ).toBeInTheDocument();
        expect(screen.getByTestId('onboarding-skip')).toBeInTheDocument();
      }
    );

    it('activating "Create a contact" replaces the rows with the contact form, no navigation (Story 93.6)', async () => {
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Create a contact' }));

      expect(
        screen.queryByRole('list', { name: /Bring your contacts in/ })
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('form', { name: 'Create a contact' })
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByLabelText(/^First name/)).toHaveFocus()
      );
      expect(mockNavigate).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Back to choices' }));
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Create a contact' })
        ).toHaveFocus()
      );
    });

    it.each([
      ['darwin', 'false'],
      ['win32', undefined],
    ] as const)(
      '%s: "Import a file" opens the import dialog over the step, no navigation',
      async (platform, hintsExpanded) => {
        setPlatform(platform);
        renderWelcome();
        fireEvent.click(screen.getByRole('button', { name: 'Import a file' }));

        const dialog = await screen.findByRole('dialog', {
          name: 'Import a file',
        });
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(
          within(dialog).getByTestId('csv-upload-zone')
        ).toBeInTheDocument();
        // The report never offers "View contacts" here (it would mount the shell).
        expect(
          within(dialog).queryByRole('button', { name: 'View contacts' })
        ).not.toBeInTheDocument();
        if (hintsExpanded) {
          // macOS: the export steps sit behind a collapsed toggle.
          expect(
            within(dialog).getByRole('button', {
              name: 'Exporting from another app',
            })
          ).toHaveAttribute('aria-expanded', hintsExpanded);
        } else {
          // Elsewhere they show first, expanded, at heading level 3.
          expect(
            within(dialog).getByRole('heading', {
              level: 3,
              name: 'Export your contacts from another app',
            })
          ).toBeInTheDocument();
        }

        fireEvent.keyDown(dialog, { key: 'Escape' });
        await waitFor(() =>
          expect(
            screen.getByRole('button', { name: 'Import a file' })
          ).toHaveFocus()
        );
        expect(
          screen.getAllByRole('listitem').map((r) => r.dataset.state)
        ).toEqual(
          platform === 'darwin' ? ['idle', 'idle', 'idle'] : ['idle', 'idle']
        );
        expect(mockAnnounce).not.toHaveBeenCalled();
      }
    );

    it('no consent: activating Apple Contacts shows the consent dialog in the page, no sync IPC', async () => {
      hasConsent.mockResolvedValue({ success: true, data: false });
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Apple Contacts' }));

      expect(
        await screen.findByTestId('integration-consent-cancel')
      ).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(mac.getPermissionStatus).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('Apple Contacts syncs in place: no navigation, Done with the count, one announcement with the Continue hint', async () => {
      renderWelcome();
      const apple = () => screen.getAllByRole('listitem')[0];
      fireEvent.click(screen.getByRole('button', { name: 'Apple Contacts' }));

      await waitFor(() =>
        expect(apple()).toHaveAttribute('data-state', 'done')
      );
      expect(apple()).toHaveTextContent('512 contacts added');
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockAnnounce).toHaveBeenCalledTimes(1);
      expect(mockAnnounce).toHaveBeenCalledWith(
        '512 contacts added from Apple Contacts. Continue is available.'
      );
    });

    it('AC: Continue during a sync opens step 2 and the store later reads Done with the count', async () => {
      let resolveImport!: (value: unknown) => void;
      mac.import.mockReturnValue(
        new Promise((resolve) => {
          resolveImport = resolve;
        })
      );
      count.value = 3;
      const view = renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Apple Contacts' }));
      await waitFor(() =>
        expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
          'data-state',
          'inProgress'
        )
      );

      fireEvent.click(screen.getByTestId('onboarding-continue'));
      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai');
      view.unmount();

      await act(async () => {
        resolveImport({
          success: true,
          data: { created: 40, updated: 0, conflicts: 0, errors: 0 },
        });
      });
      await waitFor(() =>
        expect(getAppleSyncSnapshot()).toMatchObject({
          phase: 'done',
          added: 40,
        })
      );
    });

    it('AC: Done survives Back and return in the same session', async () => {
      const first = renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Apple Contacts' }));
      await waitFor(() =>
        expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
          'data-state',
          'done'
        )
      );
      first.unmount();

      renderWelcome();
      const apple = screen.getAllByRole('listitem')[0];
      expect(apple).toHaveAttribute('data-state', 'done');
      expect(apple).toHaveTextContent('512 contacts added');
      expect(mockAnnounce).toHaveBeenCalledTimes(1);
    });

    it('an Apple sync finishing while the contact form is open still announces and lands Done (Story 93.6)', async () => {
      let resolveImport!: (value: unknown) => void;
      mac.import.mockReturnValue(
        new Promise((resolve) => {
          resolveImport = resolve;
        })
      );
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Apple Contacts' }));
      await waitFor(() =>
        expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
          'data-state',
          'inProgress'
        )
      );

      // The form replaces the rows; the rows' hooks stay mounted.
      fireEvent.click(screen.getByRole('button', { name: 'Create a contact' }));
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
      await act(async () => {
        resolveImport({
          success: true,
          data: { created: 40, updated: 0, conflicts: 0, errors: 0 },
        });
      });
      await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1));
      expect(mockAnnounce.mock.calls[0][0]).toMatch(/Apple Contacts/);

      fireEvent.click(screen.getByRole('button', { name: 'Back to choices' }));
      expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
        'data-state',
        'done'
      );
    });

    it('a row used this session keeps its state when step 1 mounts again', () => {
      // The row words its status from `count` at render (Story 93.6).
      setWayInState('createContact', { state: 'done', count: 1 });
      renderWelcome();
      const rows = screen.getAllByRole('listitem');
      expect(rows.map((row) => row.getAttribute('data-state'))).toEqual([
        'idle',
        'idle',
        'done',
      ]);
      expect(rows[2]).toHaveTextContent('Done: 1 contact added');
    });
  });

  describe('no hidden source', () => {
    it.each(['darwin', 'win32'] as const)(
      '%s: no step-1 text names a hidden source',
      (platform) => {
        setPlatform(platform);
        count.value = 0;
        const { unmount } = renderWelcome();
        expect(document.body.textContent).not.toMatch(hiddenSourcePattern);
        unmount();
        count.value = 4;
        renderWelcome();
        expect(document.body.textContent).not.toMatch(hiddenSourcePattern);
      }
    );

    it.each([
      ['en', enLocale],
      ['fr', frLocale],
    ])('%s: no step-1 string names a hidden source', (_lang, locale) => {
      const values = [
        ...strings(locale.onboarding.contacts),
        ...strings(locale.onboarding.steps.welcome),
        ...strings(locale.onboarding.steps.continueWithContacts_one),
        ...strings(locale.onboarding.steps.continueWithContacts_other),
        locale.onboarding.steps.skip,
      ];
      expect(values.length).toBeGreaterThan(8);
      values.forEach((value) => expect(value).not.toMatch(hiddenSourcePattern));
    });
  });

  describe('footer (step 1)', () => {
    it('has no Back', () => {
      renderWelcome();
      expect(screen.queryByTestId('onboarding-back')).not.toBeInTheDocument();
    });

    it('fresh install: Skip, no Continue', () => {
      renderWelcome();
      expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
      expect(
        screen.queryByTestId('onboarding-continue')
      ).not.toBeInTheDocument();
    });

    it('holds the forward control back while the first count read is pending', () => {
      count.value = null;
      renderWelcome();
      expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('onboarding-continue')
      ).not.toBeInTheDocument();
    });

    it('Skip goes to step 2 without completing onboarding', async () => {
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai')
      );
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    });

    it('contacts stored: a primary "Continue with 512 contacts" that takes no focus', () => {
      count.value = null;
      renderWelcome();
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading).toHaveFocus();

      act(() => count.set(512));
      const proceed = screen.getByTestId('onboarding-continue');
      expect(proceed).toHaveTextContent('Continue with 512 contacts');
      expect(proceed).toHaveAttribute('data-variant', 'default');
      expect(heading).toHaveFocus();

      fireEvent.click(proceed);
      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai');
    });

    it('a focused Skip that becomes Continue keeps focus on the same element (DW-583)', () => {
      renderWelcome();
      const skip = screen.getByRole('button', { name: 'Skip' });
      skip.focus();
      expect(skip).toHaveFocus();

      act(() => count.set(3));
      const proceed = screen.getByTestId('onboarding-continue');
      expect(proceed).toBe(skip);
      expect(proceed).toHaveFocus();
      expect(proceed).toHaveTextContent('Continue with 3 contacts');
    });

    it('never navigates by itself when the count changes', () => {
      count.value = null;
      renderWelcome();
      act(() => count.set(0));
      act(() => count.set(1));
      act(() => count.set(40));
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});

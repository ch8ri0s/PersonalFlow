// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The Apple Contacts row (Story 93.4): the real consent gate in front of the
 * runner (decline, granted), the row's states and actions, focus on return,
 * and one announcement per outcome.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../i18n/locales/en.json';

const mac = vi.hoisted(() => ({
  getPermissionStatus: vi.fn(),
  requestPermission: vi.fn(),
  import: vi.fn(),
  openPrivacySettings: vi.fn(),
}));
const privacy = vi.hoisted(() => ({
  hasConsent: vi.fn(),
  declineConsent: vi.fn(),
  getIntegrationManifest: vi.fn(),
}));
/** A well-formed disclosure, so the dialog's Allow enables. */
const MANIFEST = {
  integrationType: 'mac_contacts',
  displayNameKey: 'k',
  summaryKey: 'k',
  syncDirection: 'read_only',
  syncDirectionKey: 'k',
  accessedData: [{ labelKey: 'k', descriptionKey: 'k' }],
  notAccessedData: [{ labelKey: 'k', descriptionKey: 'k' }],
  dataFlowDescriptionKey: 'k',
  learnMoreContentKey: 'k',
};
const openExternal = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const grantConsent = vi.hoisted(() => vi.fn());
const mockReadCount = vi.hoisted(() => vi.fn());

vi.mock('../../../../ipc/clients', () => ({
  appleSyncClient: mac,
  privacyClient: privacy,
  systemClient: { openExternal },
}));
vi.mock('../../../../hooks/useConsent', () => ({
  useConsent: () => ({ grantConsent }),
}));
vi.mock('../../../../hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: toastError, info: vi.fn() }),
}));
vi.mock('../useStoredContactCount', () => ({
  readStoredContactCount: () => mockReadCount(),
}));

import { ChoiceRow } from '../../../../components/setup/ChoiceRow';
import { resetAppleSync, startAppleSync } from '../appleSync';
import {
  useAppleContactsRow,
  type UseAppleContactsRowOptions,
} from '../useAppleContactsRow';

const apple = en.onboarding.contacts.appleContacts;
const pane = en.settings.integrations.macContacts.privacyPane;
const announce = vi.fn();

const Harness = (props: Partial<UseAppleContactsRowOptions>) => {
  const { consentDialog, ...row } = useAppleContactsRow({
    storedCount: 0,
    announce,
    ...props,
  });
  return (
    <>
      <ul>
        <ChoiceRow
          id="apple"
          title="Apple Contacts"
          detail="Sync the contacts on this Mac."
          {...row}
        />
      </ul>
      {consentDialog}
    </>
  );
};

const permission = (value: string) => ({
  success: true,
  data: { status: value, canRequest: value === 'notDetermined' },
});
const imported = (created: number) => ({
  success: true,
  data: { created, updated: 0, conflicts: 0, errors: 0 },
});

const row = () => screen.getByRole('listitem');
const primary = () => screen.getByRole('button', { name: 'Apple Contacts' });

/** Resolves the import when called; the returned promise stays pending until then. */
function deferredImport() {
  let resolve!: (value: unknown) => void;
  mac.import.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    })
  );
  return (value: unknown) => act(async () => resolve(value));
}

describe('useAppleContactsRow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mac.requestPermission.mockResolvedValue({
      success: true,
      data: { granted: true },
    });
    resetAppleSync();
    privacy.hasConsent.mockResolvedValue({ success: true, data: true });
    privacy.declineConsent.mockResolvedValue({ success: true });
    privacy.getIntegrationManifest.mockResolvedValue({
      success: true,
      data: MANIFEST,
    });
    grantConsent.mockResolvedValue(undefined);
    mac.openPrivacySettings.mockResolvedValue({ success: true });
    mockReadCount.mockResolvedValue(10);
    mac.getPermissionStatus.mockResolvedValue(permission('authorized'));
    mac.import.mockResolvedValue(imported(512));
  });

  it('idle: no state words, no action, no IPC at mount', () => {
    render(<Harness />);
    expect(row()).toHaveAttribute('data-state', 'idle');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(mac.getPermissionStatus).not.toHaveBeenCalled();
    expect(privacy.hasConsent).not.toHaveBeenCalled();
  });

  it('no consent: the dialog shows; Cancel records the decline and leaves the row unchanged, no sync IPC', async () => {
    privacy.hasConsent.mockResolvedValue({ success: true, data: false });
    render(<Harness />);
    fireEvent.click(primary());
    const cancel = await screen.findByTestId('integration-consent-cancel');
    fireEvent.click(cancel);

    await waitFor(() =>
      expect(privacy.declineConsent).toHaveBeenCalledWith({
        integrationType: 'mac_contacts',
      })
    );
    expect(row()).toHaveAttribute('data-state', 'idle');
    expect(mac.getPermissionStatus).not.toHaveBeenCalled();
    expect(mac.import).not.toHaveBeenCalled();
    expect(grantConsent).not.toHaveBeenCalled();
  });

  it('no consent: Allow writes the grant, then the sync runs', async () => {
    privacy.hasConsent.mockResolvedValue({ success: true, data: false });
    render(<Harness />);
    fireEvent.click(primary());
    const allow = await screen.findByTestId('integration-consent-allow');
    await waitFor(() => expect(allow).toBeEnabled());
    fireEvent.click(allow);

    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'done'));
    expect(grantConsent).toHaveBeenCalledWith('mac_contacts');
    expect(mac.import).toHaveBeenCalledTimes(1);
  });

  it('consent already granted: no dialog, In progress with the running count, then Done with the count', async () => {
    const resolveImport = deferredImport();
    const view = render(<Harness storedCount={10} />);
    fireEvent.click(primary());

    await waitFor(() =>
      expect(row()).toHaveAttribute('data-state', 'inProgress')
    );
    expect(
      screen.queryByTestId('integration-consent-allow')
    ).not.toBeInTheDocument();
    await waitFor(() => expect(row()).toHaveTextContent('0 contacts so far'));

    // Contacts land as the import commits them (kg:change → count refetch).
    view.rerender(<Harness storedCount={42} />);
    expect(row()).toHaveTextContent('32 contacts so far');
    expect(primary()).toHaveAttribute('aria-disabled', 'true');

    await resolveImport(imported(512));
    expect(row()).toHaveAttribute('data-state', 'done');
    expect(row()).toHaveTextContent('512 contacts added');
  });

  it('busy: activating the row while it runs is ignored', async () => {
    const resolveImport = deferredImport();
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(mac.import).toHaveBeenCalledTimes(1));
    fireEvent.click(primary());
    fireEvent.click(primary());
    await resolveImport(imported(1));
    expect(mac.getPermissionStatus).toHaveBeenCalledTimes(2);
    expect(privacy.hasConsent).toHaveBeenCalledTimes(1);
  });

  it('zero: Done "No new contacts"', async () => {
    mac.import.mockResolvedValue(imported(0));
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'done'));
    expect(row()).toHaveTextContent(apple.noneAdded);
  });

  it('refused: Failed with the explanation and "Open System Settings"; returning focuses the row and starts nothing', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('denied'));
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'failed'));
    expect(row()).toHaveTextContent(apple.refused);

    const open = screen.getByRole('button', { name: apple.openSettings });
    open.focus();
    fireEvent.click(open);
    // DW-1326: the dedicated channel, no URL from the renderer.
    expect(mac.openPrivacySettings).toHaveBeenCalledWith();
    expect(openExternal).not.toHaveBeenCalled();
    await act(async () => undefined);
    expect(toastError).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(primary()).toHaveFocus();
    expect(mac.getPermissionStatus).toHaveBeenCalledTimes(1);

    // Only the first focus after opening Settings moves focus.
    open.focus();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(open).toHaveFocus();
  });

  it.each([
    [
      'resolves success:false',
      () =>
        mac.openPrivacySettings.mockResolvedValue({
          success: false,
          error: 'x',
          code: 'OPEN_FAILED',
        }),
    ],
    [
      'rejects',
      () => mac.openPrivacySettings.mockRejectedValue(new Error('IPC gone')),
    ],
  ])(
    'System Settings that never opened (%s): the user is told, and a later window focus moves nothing',
    async (_label, arrange) => {
      mac.getPermissionStatus.mockResolvedValue(permission('denied'));
      arrange();
      render(<Harness />);
      fireEvent.click(primary());
      await waitFor(() =>
        expect(row()).toHaveAttribute('data-state', 'failed')
      );
      const open = screen.getByRole('button', { name: apple.openSettings });
      open.focus();
      fireEvent.click(open);
      await waitFor(() =>
        expect(mac.openPrivacySettings).toHaveBeenCalledTimes(1)
      );
      await act(async () => undefined);
      expect(toastError).toHaveBeenCalledWith(pane.failedTitle, {
        description: pane.failedDescription,
      });

      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      expect(open).toHaveFocus();
    }
  );

  it('checking: the row says it is checking access while the permission read runs', async () => {
    mac.getPermissionStatus.mockReturnValue(new Promise(() => undefined));
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() =>
      expect(row()).toHaveAttribute('data-state', 'inProgress')
    );
    expect(row()).toHaveTextContent(apple.checking);
  });

  it.each([
    ['the baseline read failed', null, 5],
    ['the stored count is pending', 10, null],
  ])(
    'syncing without a count (%s): the plain syncing words',
    async (_label, baseline, storedCount) => {
      mockReadCount.mockResolvedValue(baseline);
      deferredImport();
      render(<Harness storedCount={storedCount} />);
      fireEvent.click(primary());
      await waitFor(() => expect(mac.import).toHaveBeenCalledTimes(1));
      expect(row()).toHaveAttribute('data-state', 'inProgress');
      expect(row()).toHaveTextContent(apple.syncing);
      expect(row()).not.toHaveTextContent('so far');
    }
  );

  it('a window focus without opening Settings moves nothing', () => {
    render(<Harness />);
    const other = document.createElement('button');
    document.body.appendChild(other);
    other.focus();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(other).toHaveFocus();
    other.remove();
  });

  it('the system prompt returning focuses the row', async () => {
    mac.getPermissionStatus
      .mockResolvedValueOnce(permission('notDetermined'))
      .mockResolvedValueOnce(permission('authorized'));
    mac.requestPermission.mockResolvedValue({
      success: true,
      data: { granted: true },
    });
    render(<Harness />);
    const other = document.createElement('button');
    document.body.appendChild(other);
    fireEvent.click(primary());
    other.focus();
    await waitFor(() => expect(primary()).toHaveFocus());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'done'));
    other.remove();
  });

  it('restricted: Failed with the restricted explanation and no action', async () => {
    mac.getPermissionStatus.mockResolvedValue(permission('restricted'));
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'failed'));
    expect(row()).toHaveTextContent(apple.restricted);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('sync failed: the generic reason (no backend text) and "Try again" runs it again', async () => {
    mac.import.mockResolvedValueOnce({ success: false, error: 'SQLITE_BUSY' });
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'failed'));
    expect(row()).toHaveTextContent(apple.syncFailed);
    expect(row()).not.toHaveTextContent('SQLITE_BUSY');

    mac.import.mockResolvedValueOnce(imported(3));
    const tryAgain = screen.getByRole('button', { name: apple.tryAgain });
    tryAgain.focus();
    fireEvent.click(tryAgain);
    // The action unmounts once the row runs; focus stays on the row.
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'done'));
    expect(primary()).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    expect(row()).toHaveTextContent('3 contacts added');
    expect(privacy.hasConsent).toHaveBeenCalledTimes(2);
  });

  it('consent refused at IPC: the consent message and "Try again"', async () => {
    mac.import.mockResolvedValue({
      success: false,
      error: 'Integration mac_contacts has no active consent',
      code: 'CONSENT_REQUIRED',
    });
    render(<Harness />);
    fireEvent.click(primary());
    await waitFor(() => expect(row()).toHaveAttribute('data-state', 'failed'));
    expect(row()).toHaveTextContent(
      en.settings.integrations.consentInactiveMessage
    );
    expect(row()).not.toHaveTextContent('mac_contacts');
    expect(
      screen.getByRole('button', { name: apple.tryAgain })
    ).toBeInTheDocument();
  });

  describe('announcements', () => {
    it('one per outcome, with the Continue hint on step 1', async () => {
      render(<Harness continueHint />);
      fireEvent.click(primary());
      await waitFor(() => expect(row()).toHaveAttribute('data-state', 'done'));
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(
        'onboarding.contacts.appleContacts.announce.addedContinue',
        { count: 512 }
      );
    });

    it('without the hint off step 1', async () => {
      render(<Harness />);
      fireEvent.click(primary());
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
      expect(announce).toHaveBeenCalledWith(
        'onboarding.contacts.appleContacts.announce.added',
        { count: 512 }
      );
    });

    it.each([
      [
        'zero',
        () => mac.import.mockResolvedValue(imported(0)),
        'announce.noneAdded',
      ],
      [
        'refused',
        () => mac.getPermissionStatus.mockResolvedValue(permission('denied')),
        'announce.refused',
      ],
      [
        'restricted',
        () =>
          mac.getPermissionStatus.mockResolvedValue(permission('restricted')),
        'announce.restricted',
      ],
      [
        'failed',
        () => mac.import.mockRejectedValue(new Error('boom')),
        'announce.syncFailed',
      ],
    ])('%s', async (_label, arrange, key) => {
      arrange();
      render(<Harness continueHint />);
      fireEvent.click(primary());
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
      expect(announce).toHaveBeenCalledWith(
        `onboarding.contacts.appleContacts.${key}`,
        undefined
      );
    });

    it('a consent refusal announces the consent copy key', async () => {
      mac.import.mockResolvedValue({
        success: false,
        code: 'CONSENT_UNAVAILABLE',
      });
      render(<Harness />);
      fireEvent.click(primary());
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
      expect(announce).toHaveBeenCalledWith(
        'settings.integrations.consentUnavailableMessage',
        undefined
      );
    });

    it('an outcome is never replayed: Back and return shows Done without announcing again', async () => {
      const first = render(<Harness continueHint />);
      fireEvent.click(primary());
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
      first.unmount();

      render(<Harness continueHint />);
      expect(row()).toHaveAttribute('data-state', 'done');
      expect(row()).toHaveTextContent('512 contacts added');
      await act(async () => undefined);
      expect(announce).toHaveBeenCalledTimes(1);
    });

    it('an outcome that lands while no row is mounted is not announced later', async () => {
      await startAppleSync();
      render(<Harness />);
      await act(async () => undefined);
      expect(announce).not.toHaveBeenCalled();
      expect(row()).toHaveAttribute('data-state', 'done');
    });
  });
});

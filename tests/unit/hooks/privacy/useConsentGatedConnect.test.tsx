// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsentGatedConnect — the single choke point between a Connect click and
 * any connect channel (Story 62.2 AC1, AC5-AC9, AC13).
 *
 * Load-bearing properties, each with its own case:
 *  - consent is read FRESH at click time, and anything but `true` discloses;
 *  - the grant is written BEFORE the connect action, never after;
 *  - a failed grant aborts the connect and stays on the dialog;
 *  - a decline writes an audit entry and no Consent record;
 *  - the success confirmation is correlated to THIS flow's grant, so an
 *    abandoned OAuth and a reauth never claim a consent that was not written.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { useConsentGatedConnect } from '../../../../src/renderer/src/hooks/privacy/useConsentGatedConnect';
import {
  consumePendingConsentGrant,
  consumePendingOAuthConsentGrant,
  noteCompletedOAuthAttempt,
  resetPendingConsentGrants,
} from '../../../../src/renderer/src/hooks/privacy/pendingConsentGrant';
import { useOutlookOAuthCompleted } from '../../../../src/renderer/src/hooks/app/useOutlookOAuthCompleted';
import { resetOutlookOAuthCompletionStore } from '../../../../src/renderer/src/hooks/app/outlookOAuthCompletionStore';
import { OUTLOOK_OAUTH_COMPLETED_EVENT } from '../../../../src/shared/ipcChannelAllowlist';
import { logger } from '../../../../src/renderer/src/utils/logger';

// Stable toast + identity `t` so the consent-recorded confirmation is
// assertable by key (useConsentRecordedToast reads react-i18next directly).
const toast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
};
const translate = (key: string) => key;
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toast,
}));

/** The consent-recorded confirmations shown so far. */
const consentRecordedToasts = () =>
  toast.success.mock.calls.filter(
    ([title]) => title === 'settings.consentDialog.consentRecordedTitle'
  );

const hasConsent = vi.fn();
const declineConsent = vi.fn();
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  privacyClient: {
    hasConsent: (params: any) => hasConsent(params),
    declineConsent: (params: any) => declineConsent(params),
  },
}));

// Ordered log of the writes whose sequence AC5 pins down.
const callOrder: string[] = [];

// Connect-time setup (Outlook's Microsoft application id). Null by default:
// nothing to collect, so the gate behaves exactly as it did before.
const readConnectSetup = vi.fn();
const saveConnectSetup = vi.fn();
vi.mock('../../../../src/renderer/src/hooks/privacy/connectSetup', () => ({
  readConnectSetup: (serviceId: string) => readConnectSetup(serviceId),
  saveConnectSetup: (...args: unknown[]) => saveConnectSetup(...args),
}));
const grantConsent = vi.fn(async (integrationType: string) => {
  callOrder.push(`grant:${integrationType}`);
});
vi.mock('../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => ({ grantConsent }),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tSettings: (key: string) => key,
  }),
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

// Stand-in for the disclosure dialog: this file tests the gate, and
// IntegrationConsentDialog.test.tsx tests the dialog's own contract.
vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({
      integrationType,
      isGranting,
      error,
      setup,
      onAllow,
      onCancel,
    }: any) => (
      <div
        data-testid="consent-dialog"
        data-integration-type={integrationType}
        data-setup={setup?.kind ?? ''}
      >
        <span data-testid="dialog-granting">{String(isGranting)}</span>
        {error && <span data-testid="dialog-error">{error}</span>}
        <button data-testid="dialog-allow" onClick={() => onAllow()}>
          allow
        </button>
        <button
          data-testid="dialog-allow-with-setup"
          onClick={() =>
            onAllow({
              clientId: '11111111-2222-3333-4444-555555555555',
              tenant: 'organizations',
            })
          }
        >
          allow with setup
        </button>
        <button data-testid="dialog-cancel" onClick={onCancel}>
          cancel
        </button>
      </div>
    ),
  })
);

const connect = vi.fn(async (serviceId: string) => {
  callOrder.push(`connect:${serviceId}`);
  return { oauthAttemptId: 'oauth-state-1' };
});

function Harness({
  serviceId = 'gmail',
  action = connect,
  onConsentGranted,
}: {
  serviceId?: string;
  action?: (serviceId: string) => Promise<void | { oauthAttemptId?: string }>;
  onConsentGranted?: () => void | Promise<void>;
}) {
  const { requestConnect, consentDialog, isDialogOpen } =
    useConsentGatedConnect({ onConsentGranted });
  return (
    <div>
      <button
        data-testid="connect-button"
        onClick={() => void requestConnect(serviceId, action)}
      >
        connect
      </button>
      <span data-testid="dialog-open">{String(isDialogOpen)}</span>
      {consentDialog}
    </div>
  );
}

/** Shape of a successful `hasConsent` reply for a given boolean. */
const consentReply = (granted: boolean) => ({ success: true, data: granted });

beforeEach(() => {
  vi.clearAllMocks();
  callOrder.length = 0;
  resetPendingConsentGrants();
  hasConsent.mockResolvedValue(consentReply(true));
  declineConsent.mockResolvedValue({ success: true });
  readConnectSetup.mockResolvedValue(null);
  saveConnectSetup.mockImplementation(async () => {
    callOrder.push('setup');
    return null;
  });
});

describe('useConsentGatedConnect', () => {
  describe('AC1 — the gate', () => {
    it('runs the connect action with no dialog when consent is granted', async () => {
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalledWith('gmail'));
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });

    it('reads consent fresh on every click rather than a mount-time snapshot', async () => {
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));

      // Consent revoked elsewhere in the session between the two clicks.
      hasConsent.mockResolvedValue(consentReply(false));
      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      expect(hasConsent).toHaveBeenCalledTimes(2);
      expect(connect).toHaveBeenCalledTimes(1);
    });

    it('coalesces rapid granted Connect clicks into one action', async () => {
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));
      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
      expect(hasConsent).toHaveBeenCalledTimes(1);
    });

    it('keeps the latest integration when consent reads resolve out of order', async () => {
      let resolveFirst!: (value: { success: true; data: false }) => void;
      hasConsent
        .mockReturnValueOnce(
          new Promise<{ success: true; data: false }>((resolve) => {
            resolveFirst = resolve;
          })
        )
        .mockResolvedValueOnce(consentReply(false));
      const { rerender } = render(<Harness serviceId="gmail" />);

      fireEvent.click(screen.getByTestId('connect-button'));
      rerender(<Harness serviceId="macContacts" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
          'data-integration-type',
          'mac_contacts'
        )
      );

      await act(async () => {
        resolveFirst({ success: true, data: false });
      });
      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'mac_contacts'
      );
    });

    it('discloses when the consent record is absent', async () => {
      hasConsent.mockResolvedValue({ success: true, data: undefined });
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      expect(connect).not.toHaveBeenCalled();
    });

    it('discloses when the record exists with granted: false', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      expect(connect).not.toHaveBeenCalled();
    });

    it('fails closed and discloses when the consent read throws', async () => {
      hasConsent.mockRejectedValue(new Error('ipc down'));
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      expect(connect).not.toHaveBeenCalled();
    });

    it('maps macContacts to the mac_contacts integration type', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness serviceId="macContacts" />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(hasConsent).toHaveBeenCalledWith({
          integrationType: 'mac_contacts',
        })
      );
      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'mac_contacts'
      );
    });

    it('gates outlook (Story 54.1) on the outlook integration type', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness serviceId="outlook" />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() =>
        expect(hasConsent).toHaveBeenCalledWith({ integrationType: 'outlook' })
      );
      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'outlook'
      );
      expect(connect).not.toHaveBeenCalled();
    });

    it('leaves linkedin and calendar untouched', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness serviceId="linkedin" />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalledWith('linkedin'));
      expect(hasConsent).not.toHaveBeenCalled();
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });
  });

  describe('AC5 / AC6 — Allow', () => {
    beforeEach(() => {
      hasConsent.mockResolvedValue(consentReply(false));
    });

    it('writes the grant before invoking the connect action', async () => {
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));

      await waitFor(() => expect(connect).toHaveBeenCalledWith('gmail'));
      expect(callOrder).toEqual(['grant:gmail', 'connect:gmail']);
      // Renderer never sends `source` — the backend defaults it.
      expect(grantConsent).toHaveBeenCalledWith('gmail');
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });

    it('AC6: a failed grant aborts the connect and keeps the dialog open', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));

      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toHaveTextContent(
          'consentDialog.grantFailed'
        )
      );
      expect(connect).not.toHaveBeenCalled();
      expect(screen.getByTestId('consent-dialog')).toBeInTheDocument();
      expect(screen.getByTestId('dialog-granting')).toHaveTextContent('false');
    });

    it('AC6: a failed grant never bubbles out to the call site', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      const onUnhandled = vi.fn();
      globalThis.addEventListener('unhandledrejection', onUnhandled);
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));

      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toBeInTheDocument()
      );
      expect(onUnhandled).not.toHaveBeenCalled();
      globalThis.removeEventListener('unhandledrejection', onUnhandled);
    });

    it('AC6: a failed grant leaves no pending confirmation marker', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toBeInTheDocument()
      );

      expect(consumePendingConsentGrant('gmail')).toBe(false);
    });

    it('AC6: Allow can be retried after a failed grant', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));

      await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
      expect(grantConsent).toHaveBeenCalledTimes(2);
    });

    it('AC6: Cancel still works after a failed grant', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(declineConsent).toHaveBeenCalledWith({
          integrationType: 'gmail',
        })
      );
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });

    it('drops the marker when the grant succeeded but the connect failed', async () => {
      const failingConnect = vi.fn(async () => {
        throw new Error('oauth channel down');
      });
      render(<Harness action={failingConnect} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));

      await waitFor(() => expect(failingConnect).toHaveBeenCalled());
      expect(consumePendingConsentGrant('gmail')).toBe(false);
    });

    it('does not connect after the gate unmounts during the grant', async () => {
      let resolveGrant!: () => void;
      grantConsent.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveGrant = resolve;
        })
      );
      const { unmount } = render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      unmount();
      await act(async () => resolveGrant());

      expect(connect).not.toHaveBeenCalled();
      expect(consumePendingConsentGrant('gmail')).toBe(false);
    });
  });

  // DW-252 — a grant written by the disclosure refreshes the caller's
  // consent snapshot, so the card is not re-stamped from a stale read.
  describe('onConsentGranted', () => {
    beforeEach(() => {
      hasConsent.mockResolvedValue(consentReply(false));
    });

    async function allowFromDialog() {
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('dialog-allow'));
    }

    it('runs once after the grant is written', async () => {
      const onConsentGranted = vi.fn(async () => {
        callOrder.push('refresh');
      });
      render(<Harness onConsentGranted={onConsentGranted} />);

      await allowFromDialog();

      await waitFor(() => expect(connect).toHaveBeenCalledWith('gmail'));
      await waitFor(() => expect(onConsentGranted).toHaveBeenCalledTimes(1));
      expect(callOrder.indexOf('grant:gmail')).toBeLessThan(
        callOrder.indexOf('refresh')
      );
    });

    it('does not run when the grant fails', async () => {
      grantConsent.mockRejectedValueOnce(new Error('write failed'));
      const onConsentGranted = vi.fn();
      render(<Harness onConsentGranted={onConsentGranted} />);

      await allowFromDialog();

      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toBeInTheDocument()
      );
      expect(onConsentGranted).not.toHaveBeenCalled();
    });

    it('does not run for an already-granted connect (no grant written)', async () => {
      hasConsent.mockResolvedValue(consentReply(true));
      const onConsentGranted = vi.fn();
      render(<Harness onConsentGranted={onConsentGranted} />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalledWith('gmail'));
      expect(onConsentGranted).not.toHaveBeenCalled();
    });

    it('a failing refresh is logged and never blocks the connect', async () => {
      const onConsentGranted = vi.fn(async () => {
        throw new Error('snapshot read failed');
      });
      render(<Harness onConsentGranted={onConsentGranted} />);

      await allowFromDialog();

      await waitFor(() => expect(connect).toHaveBeenCalledWith('gmail'));
      await waitFor(() =>
        expect(logger.warn).toHaveBeenCalledWith(
          'Consent refresh after grant failed',
          expect.objectContaining({ error: 'snapshot read failed' })
        )
      );
    });
  });

  describe('AC7 — Decline', () => {
    beforeEach(() => {
      hasConsent.mockResolvedValue(consentReply(false));
    });

    it('records an audit-only decline, grants nothing and connects nothing', async () => {
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(declineConsent).toHaveBeenCalledWith({
          integrationType: 'gmail',
        })
      );
      expect(grantConsent).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
      expect(consumePendingConsentGrant('gmail')).toBe(false);
    });

    it('still closes the dialog when the decline write fails', async () => {
      declineConsent.mockResolvedValue({
        success: false,
        error: 'audit unavailable',
      });
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(screen.queryByTestId('consent-dialog')).toBeNull()
      );
      expect(connect).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        'Failed to record consent decline',
        expect.objectContaining({ error: 'audit unavailable' })
      );
    });
  });

  describe('AC8 / AC9 — confirmation correlation', () => {
    it('AC8: sets a pending marker the completion handler can consume once', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(connect).toHaveBeenCalled());

      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        true
      );
      // Consumed: a later reauth on the same channel must not re-confirm.
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        false
      );
    });

    it('Outlook: Allow grants, connects, and defers the confirmation to its OAuth attempt', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      render(<Harness serviceId="outlook" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(connect).toHaveBeenCalledWith('outlook'));

      expect(callOrder).toEqual(['grant:outlook', 'connect:outlook']);
      // Deferred like Gmail's: only the `outlook:oauth:completed` for THIS
      // attempt may consume it.
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        false
      );
      expect(consumePendingOAuthConsentGrant('outlook', 'oauth-state-1')).toBe(
        true
      );
    });

    it('Outlook: an OAuth start without an attempt id logs instead of confirming', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      const noAttempt = vi.fn(async () => undefined);
      render(<Harness serviceId="outlook" action={noAttempt} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(noAttempt).toHaveBeenCalledWith('outlook'));

      expect(logger.error).toHaveBeenCalledWith(
        'Consent granted and OAuth started without an attempt id',
        { integrationType: 'outlook' }
      );
      expect(consumePendingConsentGrant('outlook')).toBe(false);
    });

    it('Outlook: Cancel records a decline and starts no OAuth', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      declineConsent.mockResolvedValue({ success: true });
      render(<Harness serviceId="outlook" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(declineConsent).toHaveBeenCalledWith({
          integrationType: 'outlook',
        })
      );
      expect(grantConsent).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
    });

    it('AC8: an already-granted connect sets no marker, so reauth stays silent', async () => {
      render(<Harness />);

      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalled());
      expect(consumePendingConsentGrant('gmail')).toBe(false);
    });

    it('AC9: an abandoned OAuth leaves consent granted and skips the dialog next time', async () => {
      hasConsent.mockResolvedValueOnce(consentReply(false));
      render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
      // Browser closed: no `gmail:oauth:completed`, so nothing consumed the
      // marker and no confirmation was shown.

      // Second attempt — the grant from the first attempt is now on record.
      hasConsent.mockResolvedValue(consentReply(true));
      fireEvent.click(screen.getByTestId('connect-button'));

      await waitFor(() => expect(connect).toHaveBeenCalledTimes(2));
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
      expect(grantConsent).toHaveBeenCalledTimes(1);
    });

    it('confirms exactly once when the OAuth completion beat its marker', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      let resolveConnect!: (value: { oauthAttemptId: string }) => void;
      const slowConnect = vi.fn(
        () =>
          new Promise<{ oauthAttemptId: string }>((resolve) => {
            resolveConnect = resolve;
          })
      );
      render(<Harness action={slowConnect} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(slowConnect).toHaveBeenCalled());

      // `gmail:oauth:completed` lands while the action is still awaiting the
      // Settings status reloads: no marker yet, so nothing is confirmed and
      // the completion is buffered (as `useConsentRecordedToast` does).
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        false
      );
      noteCompletedOAuthAttempt('gmail', 'oauth-state-1');
      expect(toast.success).not.toHaveBeenCalled();

      await act(async () => {
        resolveConnect({ oauthAttemptId: 'oauth-state-1' });
      });

      expect(toast.success).toHaveBeenCalledTimes(1);
      // The marker installed for the early completion was consumed by it.
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        false
      );
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    it('never confirms from an early completion of a different attempt', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      let resolveConnect!: (value: { oauthAttemptId: string }) => void;
      const slowConnect = vi.fn(
        () =>
          new Promise<{ oauthAttemptId: string }>((resolve) => {
            resolveConnect = resolve;
          })
      );
      render(<Harness action={slowConnect} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(slowConnect).toHaveBeenCalled());

      // A reauth (no grant) and an Outlook attempt complete meanwhile.
      noteCompletedOAuthAttempt('gmail', 'reauth-state');
      noteCompletedOAuthAttempt('outlook', 'oauth-state-1');
      await act(async () => {
        resolveConnect({ oauthAttemptId: 'oauth-state-1' });
      });

      expect(toast.success).not.toHaveBeenCalled();
      // This attempt's own completion can still confirm it later.
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        true
      );
    });

    describe('Outlook: a completion that outruns the connect action', () => {
      let completionHandler: ((data?: unknown) => void) | undefined;
      const COMPLETION = {
        integration_id: 'int-1',
        email: 'ada@contoso.com',
        oauth_state: 'outlook-state-1',
      };

      /** The app-root bridge, mounted beside the gate as in the real app. */
      function CompletionBridge() {
        useOutlookOAuthCompleted();
        return null;
      }

      /** A connect action that stays pending until the test resolves it. */
      function deferredStart() {
        let resolve!: (result: { oauthAttemptId: string }) => void;
        const action = vi.fn(
          () =>
            new Promise<{ oauthAttemptId: string }>((r) => {
              resolve = r;
            })
        );
        return {
          action,
          resolve: (id: string) => resolve({ oauthAttemptId: id }),
        };
      }

      beforeEach(() => {
        resetOutlookOAuthCompletionStore();
        completionHandler = undefined;
        Object.defineProperty(globalThis, 'kg', {
          value: {
            on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
              if (channel === OUTLOOK_OAUTH_COMPLETED_EVENT)
                completionHandler = handler;
              return vi.fn();
            }),
          },
          writable: true,
          configurable: true,
        });
      });

      it('still confirms the grant exactly once', async () => {
        hasConsent.mockResolvedValue(consentReply(false));
        const start = deferredStart();
        render(
          <>
            <CompletionBridge />
            <Harness serviceId="outlook" action={start.action} />
          </>
        );
        fireEvent.click(screen.getByTestId('connect-button'));
        await waitFor(() =>
          expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
        );
        fireEvent.click(screen.getByTestId('dialog-allow'));
        await waitFor(() =>
          expect(start.action).toHaveBeenCalledWith('outlook')
        );

        // Silent Microsoft redirect: the completion lands while the connect
        // action is still reloading statuses, before the marker exists.
        expect(completionHandler).toBeDefined();
        act(() => completionHandler?.(COMPLETION));
        expect(consentRecordedToasts()).toHaveLength(0);

        await act(async () => start.resolve('outlook-state-1'));

        await waitFor(() => expect(consentRecordedToasts()).toHaveLength(1));
        // Claimed, not orphaned: nothing left for a later completion.
        expect(
          consumePendingOAuthConsentGrant('outlook', 'outlook-state-1')
        ).toBe(false);
      });

      it('stays silent for an already-granted reconnect (no grant written)', async () => {
        const start = deferredStart();
        render(
          <>
            <CompletionBridge />
            <Harness serviceId="outlook" action={start.action} />
          </>
        );
        fireEvent.click(screen.getByTestId('connect-button'));
        await waitFor(() =>
          expect(start.action).toHaveBeenCalledWith('outlook')
        );

        act(() => completionHandler?.(COMPLETION));
        await act(async () => start.resolve('outlook-state-1'));

        expect(consentRecordedToasts()).toHaveLength(0);
        expect(grantConsent).not.toHaveBeenCalled();
      });
    });

    it('AC9: the OAuth-attempt marker survives route unmounting', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      const { unmount } = render(<Harness />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(connect).toHaveBeenCalled());

      unmount();

      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        true
      );
    });
  });

  describe('connect-time setup (the Outlook application ID)', () => {
    const SETUP_VALUES = {
      clientId: '11111111-2222-3333-4444-555555555555',
      tenant: 'organizations',
    };

    async function openOutlookDialog(): Promise<void> {
      render(<Harness serviceId="outlook" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toBeInTheDocument()
      );
    }

    beforeEach(() => {
      readConnectSetup.mockResolvedValue({
        kind: 'outlookAppRegistration',
        initialValues: { clientId: '', tenant: '' },
      });
    });

    it('opens the dialog for setup even when consent is already granted', async () => {
      await openOutlookDialog();

      expect(readConnectSetup).toHaveBeenCalledWith('outlook');
      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-setup',
        'outlookAppRegistration'
      );
      expect(connect).not.toHaveBeenCalled();
    });

    it('passes no setup to the dialog when the service needs none', async () => {
      readConnectSetup.mockResolvedValue(null);
      hasConsent.mockResolvedValue(consentReply(false));
      await openOutlookDialog();

      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-setup',
        ''
      );
    });

    it('saves the setup, then grants, then connects', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-allow-with-setup'));
      await waitFor(() => expect(connect).toHaveBeenCalledWith('outlook'));

      expect(saveConnectSetup).toHaveBeenCalledWith(
        'outlookAppRegistration',
        SETUP_VALUES,
        'consentDialog.outlookSetup.saveFailed'
      );
      expect(callOrder).toEqual(['setup', 'grant:outlook', 'connect:outlook']);
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });

    it('with consent already granted: saves and connects, writes no grant and confirms none', async () => {
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-allow-with-setup'));
      await waitFor(() => expect(connect).toHaveBeenCalledWith('outlook'));

      expect(callOrder).toEqual(['setup', 'connect:outlook']);
      expect(grantConsent).not.toHaveBeenCalled();
      expect(consentRecordedToasts()).toHaveLength(0);
      expect(consumePendingOAuthConsentGrant('outlook', 'oauth-state-1')).toBe(
        false
      );
    });

    it('a refused setup shows its message, writes no grant, connects nothing, and can be retried', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      saveConnectSetup.mockResolvedValueOnce('The ID must be a GUID');
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-allow-with-setup'));
      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toHaveTextContent(
          'The ID must be a GUID'
        )
      );
      expect(screen.getByTestId('dialog-granting')).toHaveTextContent('false');
      expect(grantConsent).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('dialog-allow-with-setup'));
      await waitFor(() => expect(connect).toHaveBeenCalledWith('outlook'));
      expect(callOrder).toEqual(['setup', 'grant:outlook', 'connect:outlook']);
    });

    it('an Allow that carries no setup values saves nothing and connects nothing', async () => {
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() =>
        expect(screen.getByTestId('dialog-error')).toHaveTextContent(
          'consentDialog.outlookSetup.saveFailed'
        )
      );
      expect(saveConnectSetup).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
    });

    it('cancelling a setup-only dialog records no consent decline', async () => {
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(screen.queryByTestId('consent-dialog')).toBeNull()
      );
      expect(declineConsent).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
    });

    it('cancelling still records a decline when consent was not granted', async () => {
      hasConsent.mockResolvedValue(consentReply(false));
      await openOutlookDialog();

      fireEvent.click(screen.getByTestId('dialog-cancel'));

      await waitFor(() =>
        expect(declineConsent).toHaveBeenCalledWith({
          integrationType: 'outlook',
        })
      );
    });
  });

  describe('a pending dialog replaced by another Connect', () => {
    beforeEach(() => {
      hasConsent.mockResolvedValue(consentReply(false));
    });

    const dialogFor = (integrationType: string) =>
      waitFor(() =>
        expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
          'data-integration-type',
          integrationType
        )
      );

    it('shows the new dialog, frees the displaced service, and records no decline', async () => {
      const { rerender } = render(<Harness serviceId="gmail" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('gmail');

      rerender(<Harness serviceId="macContacts" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('mac_contacts');

      // Gmail's dialog was never answered: no decline, and Gmail is not
      // stranded behind its in-flight guard.
      rerender(<Harness serviceId="gmail" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('gmail');
      expect(hasConsent).toHaveBeenCalledTimes(3);
      expect(declineConsent).not.toHaveBeenCalled();
      expect(grantConsent).not.toHaveBeenCalled();
    });

    it("a displaced dialog's late grant neither closes the new dialog nor connects", async () => {
      let resolveGmailGrant!: () => void;
      grantConsent.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveGmailGrant = resolve;
        })
      );
      const { rerender } = render(<Harness serviceId="gmail" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('gmail');
      fireEvent.click(screen.getByTestId('dialog-allow'));
      expect(screen.getByTestId('dialog-granting')).toHaveTextContent('true');

      rerender(<Harness serviceId="macContacts" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('mac_contacts');
      expect(screen.getByTestId('dialog-granting')).toHaveTextContent('false');

      await act(async () => resolveGmailGrant());

      expect(screen.getByTestId('consent-dialog')).toHaveAttribute(
        'data-integration-type',
        'mac_contacts'
      );
      expect(screen.getByTestId('dialog-open')).toHaveTextContent('true');
      expect(connect).not.toHaveBeenCalled();
      expect(consumePendingOAuthConsentGrant('gmail', 'oauth-state-1')).toBe(
        false
      );
    });

    it('a later dialog never releases a granted connect that is still running', async () => {
      // Gmail undisclosed, then macContacts undisclosed, then Gmail granted.
      hasConsent
        .mockResolvedValueOnce(consentReply(false))
        .mockResolvedValueOnce(consentReply(false))
        .mockResolvedValue(consentReply(true));
      let finishGmail!: () => void;
      const heldConnect = vi.fn(
        () =>
          new Promise<{ oauthAttemptId: string }>((resolve) => {
            finishGmail = () => resolve({ oauthAttemptId: 'oauth-state-1' });
          })
      );
      const { rerender } = render(
        <Harness serviceId="gmail" action={heldConnect} />
      );
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('gmail');
      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(heldConnect).toHaveBeenCalledTimes(1));

      rerender(<Harness serviceId="macContacts" action={heldConnect} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('mac_contacts');
      fireEvent.click(screen.getByTestId('dialog-cancel'));
      await waitFor(() =>
        expect(screen.queryByTestId('consent-dialog')).toBeNull()
      );

      // Gmail's OAuth is still starting: a second click must coalesce.
      rerender(<Harness serviceId="gmail" action={heldConnect} />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(heldConnect).toHaveBeenCalledTimes(1);
      await act(async () => finishGmail());
    });

    it("the new dialog's Allow is not blocked by the displaced dialog's grant", async () => {
      let resolveGmailGrant!: () => void;
      grantConsent.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveGmailGrant = resolve;
        })
      );
      const { rerender } = render(<Harness serviceId="gmail" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('gmail');
      fireEvent.click(screen.getByTestId('dialog-allow'));
      rerender(<Harness serviceId="macContacts" />);
      fireEvent.click(screen.getByTestId('connect-button'));
      await dialogFor('mac_contacts');

      fireEvent.click(screen.getByTestId('dialog-allow'));
      await waitFor(() => expect(connect).toHaveBeenCalledWith('macContacts'));
      await act(async () => resolveGmailGrant());

      expect(grantConsent).toHaveBeenLastCalledWith('mac_contacts');
      expect(connect).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('consent-dialog')).toBeNull();
    });
  });
});

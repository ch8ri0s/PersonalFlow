/**
 * @vitest-environment happy-dom
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmailOAuthCompleted } from '../../../src/renderer/src/hooks/app/useGmailOAuthCompleted';
import {
  consumePendingOAuthConsentGrant,
  markPendingConsentGrant,
  resetPendingConsentGrants,
} from '../../../src/renderer/src/hooks/privacy/pendingConsentGrant';
import {
  resetGmailOAuthCompletionStore,
  subscribeToGmailOAuthCompletion,
  subscribeToGmailOAuthFailure,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';
import {
  GMAIL_OAUTH_FAILED_EVENT,
  GMAIL_OAUTH_REPLACED_CODE,
  GMAIL_OAUTH_REPLACED_ERROR,
  GMAIL_OAUTH_TIMEOUT_CODE,
  GMAIL_OAUTH_TIMEOUT_ERROR,
} from '../../../src/shared/ipcChannelAllowlist';
import { useConsentRecordedToast } from '../../../src/renderer/src/hooks/privacy/useConsentRecordedToast';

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

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toast,
}));

describe('useGmailOAuthCompleted', () => {
  let completionHandler: ((data?: unknown) => void) | undefined;
  let failureHandler: ((data?: unknown) => void) | undefined;
  let unsubscribes: ReturnType<typeof vi.fn>[];

  beforeEach(() => {
    vi.clearAllMocks();
    resetPendingConsentGrants();
    resetGmailOAuthCompletionStore();
    completionHandler = undefined;
    failureHandler = undefined;
    unsubscribes = [];
    Object.defineProperty(globalThis, 'kg', {
      value: {
        on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
          if (channel === 'gmail:oauth:completed') completionHandler = handler;
          if (channel === GMAIL_OAUTH_FAILED_EVENT) failureHandler = handler;
          const unsubscribe = vi.fn();
          unsubscribes.push(unsubscribe);
          return unsubscribe;
        }),
      },
      writable: true,
      configurable: true,
    });
  });

  it('confirms consent only for the matching OAuth attempt', () => {
    markPendingConsentGrant('gmail', 'state-1');
    renderHook(() => useGmailOAuthCompleted());

    act(() => {
      completionHandler?.({
        integration_id: 'gmail-1',
        email: 'user@example.com',
        oauth_state: 'state-1',
      });
    });

    expect(toast.success).toHaveBeenCalledWith(
      'settings.consentDialog.consentRecordedTitle',
      expect.anything()
    );
  });

  it('keeps reauthentication completion silent about consent', () => {
    renderHook(() => useGmailOAuthCompleted());

    act(() => {
      completionHandler?.({
        integration_id: 'gmail-1',
        email: 'user@example.com',
        oauth_state: 'reauth-state',
      });
    });

    expect(toast.success).toHaveBeenCalledWith(
      'companies.integrationConnected',
      expect.anything()
    );
    expect(toast.success).not.toHaveBeenCalledWith(
      'settings.consentDialog.consentRecordedTitle',
      expect.anything()
    );
  });

  it('confirms once when the completion arrives before its marker', () => {
    const { result } = renderHook(() => {
      useGmailOAuthCompleted();
      return useConsentRecordedToast();
    });
    const consentToasts = () =>
      toast.success.mock.calls.filter(
        ([title]) => title === 'settings.consentDialog.consentRecordedTitle'
      ).length;

    act(() => {
      completionHandler?.({
        integration_id: 'gmail-1',
        email: 'user@example.com',
        oauth_state: 'state-1',
      });
    });
    expect(consentToasts()).toBe(0);

    // The gate installs the marker only once its connect action resolved;
    // that attempt already completed, so the gate confirms right away.
    expect(markPendingConsentGrant('gmail', 'state-1')).toBe(true);
    act(() => result.current('gmail', 'state-1'));
    act(() => result.current('gmail', 'state-1'));

    expect(consentToasts()).toBe(1);
  });

  it('never matches an early completion to a different attempt', () => {
    renderHook(() => useGmailOAuthCompleted());

    act(() => {
      completionHandler?.({
        integration_id: 'gmail-1',
        email: 'user@example.com',
        oauth_state: 'reauth-state',
      });
    });

    expect(markPendingConsentGrant('gmail', 'state-1')).toBe(false);
  });

  it('deduplicates repeated completion events for one attempt', () => {
    renderHook(() => useGmailOAuthCompleted());
    const completion = {
      integration_id: 'gmail-1',
      email: 'user@example.com',
      oauth_state: 'state-1',
    };

    act(() => {
      completionHandler?.(completion);
      completionHandler?.(completion);
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  // DW-201 — a denied or failed loopback attempt.
  describe('gmail:oauth:failed', () => {
    const failure = {
      integration_id: 'gmail-1',
      oauth_state: 'state-1',
      error: 'Gmail authorization was not completed (access_denied)',
    };

    it('shows one error toast, drops the consent marker, and publishes the failure', () => {
      markPendingConsentGrant('gmail', 'state-1');
      const published = vi.fn();
      subscribeToGmailOAuthFailure(published);
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        failureHandler?.({ ...failure, code: 'CONSENT_REQUIRED' });
        failureHandler?.({ ...failure, code: 'CONSENT_REQUIRED' });
      });

      expect(toast.error).toHaveBeenCalledTimes(1);
      // Translated consent copy, never the main-process English `error`.
      expect(toast.error).toHaveBeenCalledWith('companies.failedToConnect', {
        description: 'settings.integrations.consentInactiveMessage',
      });
      expect(toast.success).not.toHaveBeenCalled();
      expect(consumePendingOAuthConsentGrant('gmail', 'state-1')).toBe(false);
      expect(published).toHaveBeenCalledTimes(1);
      expect(published).toHaveBeenCalledWith({
        integrationId: 'gmail-1',
        oauthAttemptId: 'state-1',
        error: failure.error,
        code: 'CONSENT_REQUIRED',
      });
    });

    it.each([
      ['an untranslated main-process error', failure],
      ['no error at all', { oauth_state: 'state-1' }],
    ])('shows the generic translated description for %s', (_label, payload) => {
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        failureHandler?.(payload);
      });

      expect(toast.error).toHaveBeenCalledWith('companies.failedToConnect', {
        description: 'companies.integrationConnectionFailed',
      });
    });

    // DW-277 — the Google tab was closed and the loopback window ran out.
    it('shows the translated timeout copy for a timed-out sign-in and publishes it', () => {
      const published = vi.fn();
      subscribeToGmailOAuthFailure(published);
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        failureHandler?.({
          integration_id: 'gmail-1',
          oauth_state: 'state-1',
          error: GMAIL_OAUTH_TIMEOUT_ERROR,
          code: GMAIL_OAUTH_TIMEOUT_CODE,
        });
      });

      expect(toast.error).toHaveBeenCalledWith('companies.failedToConnect', {
        description: 'companies.gmailSignInTimedOut',
      });
      expect(published).toHaveBeenCalledWith(
        expect.objectContaining({
          oauthAttemptId: 'state-1',
          code: GMAIL_OAUTH_TIMEOUT_CODE,
        })
      );
    });

    // DW-310 — a newer Connect replaced this attempt: only the marker goes.
    it('drops the marker of a replaced attempt without a toast or a publish', () => {
      markPendingConsentGrant('gmail', 'state-old');
      const published = vi.fn();
      subscribeToGmailOAuthFailure(published);
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        failureHandler?.({
          integration_id: 'gmail-1',
          oauth_state: 'state-old',
          error: GMAIL_OAUTH_REPLACED_ERROR,
          code: GMAIL_OAUTH_REPLACED_CODE,
        });
      });

      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(consumePendingOAuthConsentGrant('gmail', 'state-old')).toBe(false);
      // A status re-read would clear the newer attempt's `loading`.
      expect(published).not.toHaveBeenCalled();
    });

    it('ignores a failure without an attempt identity', () => {
      const published = vi.fn();
      subscribeToGmailOAuthFailure(published);
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        failureHandler?.({ integration_id: 'gmail-1', error: 'boom' });
        failureHandler?.(undefined);
      });

      expect(toast.error).not.toHaveBeenCalled();
      expect(published).not.toHaveBeenCalled();
    });

    it('ignores a failure for an attempt that already completed', () => {
      const failed = vi.fn();
      const completed = vi.fn();
      subscribeToGmailOAuthFailure(failed);
      subscribeToGmailOAuthCompletion(completed);
      renderHook(() => useGmailOAuthCompleted());

      act(() => {
        completionHandler?.({
          integration_id: 'gmail-1',
          email: 'user@example.com',
          oauth_state: 'state-1',
        });
        failureHandler?.(failure);
      });

      expect(completed).toHaveBeenCalledTimes(1);
      expect(failed).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('unsubscribes both channels on unmount', () => {
      const { unmount } = renderHook(() => useGmailOAuthCompleted());
      expect(unsubscribes).toHaveLength(2);

      unmount();

      for (const unsubscribe of unsubscribes) {
        expect(unsubscribe).toHaveBeenCalledTimes(1);
      }
    });
  });
});

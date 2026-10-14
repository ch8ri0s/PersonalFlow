/**
 * @vitest-environment happy-dom
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmailOAuthCompleted } from '../../../src/renderer/src/hooks/app/useGmailOAuthCompleted';
import {
  markPendingConsentGrant,
  resetPendingConsentGrants,
} from '../../../src/renderer/src/hooks/privacy/pendingConsentGrant';
import { resetGmailOAuthCompletionStore } from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';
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

  beforeEach(() => {
    vi.clearAllMocks();
    resetPendingConsentGrants();
    resetGmailOAuthCompletionStore();
    completionHandler = undefined;
    Object.defineProperty(globalThis, 'kg', {
      value: {
        on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
          if (channel === 'gmail:oauth:completed') completionHandler = handler;
          return vi.fn();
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
});

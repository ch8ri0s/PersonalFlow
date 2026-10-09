/**
 * @vitest-environment happy-dom
 *
 * useOutlookOAuthCompleted — Story 54.1, the app-root twin of
 * useGmailOAuthCompleted: one toast + one consent confirmation per attempt,
 * correlated by OAuth `state`, published to the completion store.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOutlookOAuthCompleted } from '../../../src/renderer/src/hooks/app/useOutlookOAuthCompleted';
import {
  markPendingConsentGrant,
  resetPendingConsentGrants,
} from '../../../src/renderer/src/hooks/privacy/pendingConsentGrant';
import {
  resetOutlookOAuthCompletionStore,
  subscribeToOutlookOAuthCompletion,
} from '../../../src/renderer/src/hooks/app/outlookOAuthCompletionStore';
import { OUTLOOK_OAUTH_COMPLETED_EVENT } from '../../../src/shared/ipcChannelAllowlist';
import { useConsentRecordedToast } from '../../../src/renderer/src/hooks/privacy/useConsentRecordedToast';

const toast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
};
const translate = vi.fn((key: string) => key);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}));

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toast,
}));

const COMPLETION = {
  integration_id: 'int-1',
  email: 'ada@contoso.com',
  oauth_state: 'state-1',
};

describe('useOutlookOAuthCompleted', () => {
  let completionHandler: ((data?: unknown) => void) | undefined;
  let unsubscribe: ReturnType<typeof vi.fn>;
  let on: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    resetPendingConsentGrants();
    resetOutlookOAuthCompletionStore();
    completionHandler = undefined;
    unsubscribe = vi.fn();
    on = vi.fn((channel: string, handler: (data?: unknown) => void) => {
      if (channel === OUTLOOK_OAUTH_COMPLETED_EVENT)
        completionHandler = handler;
      return unsubscribe;
    });
    Object.defineProperty(globalThis, 'kg', {
      value: { on },
      writable: true,
      configurable: true,
    });
  });

  it('subscribes to the shared outlook:oauth:completed constant', () => {
    renderHook(() => useOutlookOAuthCompleted());
    expect(on).toHaveBeenCalledWith(
      'outlook:oauth:completed',
      expect.any(Function)
    );
  });

  it('toasts "connected as", confirms the matching consent grant, and publishes once', () => {
    markPendingConsentGrant('outlook', 'state-1');
    const published = vi.fn();
    subscribeToOutlookOAuthCompletion(published);
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(COMPLETION);
    });

    expect(translate).toHaveBeenCalledWith(
      'settings.integrationServices.outlook.connectedToast',
      { email: 'ada@contoso.com' }
    );
    expect(toast.success).toHaveBeenCalledWith(
      'settings.integrationServices.outlook.connectedToast'
    );
    expect(toast.success).toHaveBeenCalledWith(
      'settings.consentDialog.consentRecordedTitle',
      expect.anything()
    );
    expect(published).toHaveBeenCalledWith({
      integrationId: 'int-1',
      email: 'ada@contoso.com',
      oauthAttemptId: 'state-1',
    });
  });

  it('stays silent about consent when no grant preceded this attempt', () => {
    markPendingConsentGrant('outlook', 'another-attempt');
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(COMPLETION);
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalledWith(
      'settings.consentDialog.consentRecordedTitle',
      expect.anything()
    );
  });

  it('does not consume a Gmail grant for the same attempt id', () => {
    markPendingConsentGrant('gmail', 'state-1');
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(COMPLETION);
    });

    expect(toast.success).not.toHaveBeenCalledWith(
      'settings.consentDialog.consentRecordedTitle',
      expect.anything()
    );
  });

  it('deduplicates repeated completion events for one attempt', () => {
    markPendingConsentGrant('outlook', 'state-1');
    const published = vi.fn();
    subscribeToOutlookOAuthCompletion(published);
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(COMPLETION);
      completionHandler?.(COMPLETION);
    });

    // One "connected as" + one consent-recorded toast, one publish.
    expect(toast.success).toHaveBeenCalledTimes(2);
    expect(published).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no payload', undefined],
    ['no integration_id', { email: 'a@b.c', oauth_state: 's' }],
    ['no email', { integration_id: 'int-1', oauth_state: 's' }],
    ['no oauth_state', { integration_id: 'int-1', email: 'a@b.c' }],
  ])('ignores a payload with %s', (_label, payload) => {
    const published = vi.fn();
    subscribeToOutlookOAuthCompletion(published);
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(payload);
    });

    expect(toast.success).not.toHaveBeenCalled();
    expect(published).not.toHaveBeenCalled();
  });

  it('confirms once when the completion arrives before its marker', () => {
    const { result } = renderHook(() => {
      useOutlookOAuthCompleted();
      return useConsentRecordedToast();
    });
    const consentToasts = () =>
      toast.success.mock.calls.filter(
        ([title]) => title === 'settings.consentDialog.consentRecordedTitle'
      ).length;

    act(() => {
      completionHandler?.(COMPLETION);
    });
    expect(consentToasts()).toBe(0);

    expect(markPendingConsentGrant('outlook', 'state-1')).toBe(true);
    act(() => result.current('outlook', 'state-1'));
    act(() => result.current('outlook', 'state-1'));

    expect(consentToasts()).toBe(1);
  });

  it('never lets an early Outlook completion confirm a Gmail grant', () => {
    renderHook(() => useOutlookOAuthCompleted());

    act(() => {
      completionHandler?.(COMPLETION);
    });

    expect(markPendingConsentGrant('gmail', 'state-1')).toBe(false);
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = renderHook(() => useOutlookOAuthCompleted());
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

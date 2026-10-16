// SPDX-License-Identifier: EUPL-1.2
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmailStatus } from '../../../src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus';
import {
  publishGmailOAuthCompletion,
  publishGmailOAuthFailure,
  resetGmailOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';

const { getStatus, startOAuth } = vi.hoisted(() => ({
  getStatus: vi.fn(),
  startOAuth: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  gmailClient: { getStatus, startOAuth },
}));
// Run the connect action straight away, as a granted consent gate does.
vi.mock(
  '../../../src/renderer/src/hooks/privacy/useConsentGatedConnect',
  () => ({
    useConsentGatedConnect: () => ({
      requestConnect: (_type: string, action: () => Promise<unknown>) =>
        action(),
      consentDialog: null,
    }),
  })
);
vi.mock('../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('useGmailStatus OAuth completion refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGmailOAuthCompletionStore();
    getStatus.mockResolvedValue({
      success: true,
      data: { connected: false },
    });
  });

  it('refreshes when the application publishes OAuth completion', async () => {
    renderHook(() => useGmailStatus());
    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(1));

    await act(async () => {
      publishGmailOAuthCompletion({
        integrationId: 'gmail-1',
        email: 'user@example.com',
        oauthAttemptId: 'state-1',
      });
    });

    await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(2));
  });

  // DW-201 — a failed attempt never completes; without this the `loading`
  // set by the connect action never settled.
  it('settles loading when the application publishes an OAuth failure', async () => {
    startOAuth.mockResolvedValue({ success: true, data: { state: 'state-1' } });
    const { result } = renderHook(() => useGmailStatus());
    await waitFor(() => expect(result.current.gmailStatus.loading).toBe(false));

    await act(async () => {
      await result.current.handleConnectGmail();
    });
    expect(result.current.gmailStatus.loading).toBe(true);

    await act(async () => {
      publishGmailOAuthFailure({
        integrationId: 'gmail-1',
        oauthAttemptId: 'state-1',
        error: 'Gmail authorization was not completed (access_denied)',
      });
    });

    await waitFor(() => expect(result.current.gmailStatus.loading).toBe(false));
    expect(getStatus).toHaveBeenCalledTimes(2);
    expect(result.current.gmailStatus.isConnected).toBe(false);
  });
});

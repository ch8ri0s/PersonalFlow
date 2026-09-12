// SPDX-License-Identifier: EUPL-1.2
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmailStatus } from '../../../src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus';
import {
  publishGmailOAuthCompletion,
  resetGmailOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';

const { getStatus } = vi.hoisted(() => ({ getStatus: vi.fn() }));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  gmailClient: { getStatus, startOAuth: vi.fn() },
}));
vi.mock(
  '../../../src/renderer/src/hooks/privacy/useConsentGatedConnect',
  () => ({
    useConsentGatedConnect: () => ({
      requestConnect: vi.fn(),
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
});

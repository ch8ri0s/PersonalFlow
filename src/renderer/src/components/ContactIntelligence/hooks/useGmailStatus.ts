// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useRef, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { gmailClient } from '../../../ipc/clients';
import { useConsentGatedConnect } from '../../../hooks/privacy/useConsentGatedConnect';
import {
  subscribeToGmailOAuthCompletion,
  subscribeToGmailOAuthFailure,
} from '../../../hooks/app/gmailOAuthCompletionStore';
import { useTranslation } from '../../../hooks';

interface GmailStatus {
  isConnected: boolean;
  userEmail?: string;
  loading: boolean;
  error?: string;
}

export const useGmailStatus = () => {
  const { t } = useTranslation();
  const [gmailStatus, setGmailStatus] = useState<GmailStatus>({
    isConnected: false,
    loading: true,
  });
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Story 62.2 AC13: this hook has no render surface of its own, so the
  // dialog element is handed back for the consuming panel to render.
  const { requestConnect, consentDialog } = useConsentGatedConnect();

  const checkGmailStatus = useCallback(async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));

      const response = await gmailClient.getStatus();

      if (response && response.success && response.data !== undefined) {
        const data = response.data;
        const isConnected = data.connected;

        setGmailStatus({
          isConnected,
          userEmail: data.email || undefined,
          loading: false,
        });
        return true;
      } else {
        setGmailStatus({
          isConnected: false,
          loading: false,
          error: response?.error || 'Failed to check Gmail status',
        });
        return false;
      }
    } catch (error) {
      logger.error('Error checking Gmail status:', { error });
      setGmailStatus({
        isConnected: false,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return false;
    }
  }, []);

  const startOAuthFlow = async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      const response = await gmailClient.startOAuth();

      if (response.success && response.data) {
        const oauthAttemptId = response.data.state;
        if (!oauthAttemptId.trim()) {
          throw new Error(t('common.unexpectedError'));
        }
        return { oauthAttemptId };
      }
      throw new Error(response.error || 'Failed to start Gmail OAuth');
    } catch (error) {
      logger.error('Error connecting to Gmail:', { error });
      setGmailStatus((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
      throw error;
    }
  };

  const handleConnectGmail = () => requestConnect('gmail', startOAuthFlow);

  useEffect(() => {
    let cancelled = false;
    const unsubscribeCompletion = subscribeToGmailOAuthCompletion(() => {
      if (!cancelled) void checkGmailStatus();
    });
    // DW-201: a failed attempt never completes, so re-read status to settle
    // the `loading` that `startOAuthFlow` left set.
    const unsubscribeFailure = subscribeToGmailOAuthFailure(() => {
      if (!cancelled) void checkGmailStatus();
    });

    const checkWithRetry = async () => {
      const success = await checkGmailStatus();
      // Only retry if the initial check failed and component is still mounted
      if (!success && !cancelled) {
        retryTimeoutRef.current = setTimeout(async () => {
          if (cancelled) return;
          await checkGmailStatus();
        }, 3000);
      }
    };

    checkWithRetry();

    return () => {
      cancelled = true;
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
      }
      unsubscribeCompletion();
      unsubscribeFailure();
    };
  }, [checkGmailStatus]);

  return {
    gmailStatus,
    checkGmailStatus,
    handleConnectGmail,
    consentDialog,
  };
};

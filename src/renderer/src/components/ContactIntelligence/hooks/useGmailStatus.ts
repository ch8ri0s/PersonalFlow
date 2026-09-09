// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useRef, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { gmailClient } from '../../../ipc/clients';
import { useConsentGatedConnect } from '../../../hooks/privacy/useConsentGatedConnect';

interface GmailStatus {
  isConnected: boolean;
  userEmail?: string;
  loading: boolean;
  error?: string;
}

export const useGmailStatus = () => {
  const [gmailStatus, setGmailStatus] = useState<GmailStatus>({
    isConnected: false,
    loading: true,
  });
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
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

      if (response.success) {
        connectTimerRef.current = setTimeout(() => {
          checkGmailStatus();
        }, 2000);
      } else {
        setGmailStatus((prev) => ({
          ...prev,
          loading: false,
          error: response.error || 'Failed to start Gmail OAuth',
        }));
      }
    } catch (error) {
      logger.error('Error connecting to Gmail:', { error });
      setGmailStatus((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  };

  const handleConnectGmail = () => requestConnect('gmail', startOAuthFlow);

  useEffect(() => {
    let cancelled = false;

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
      if (connectTimerRef.current) {
        clearTimeout(connectTimerRef.current);
      }
    };
  }, [checkGmailStatus]);

  return {
    gmailStatus,
    checkGmailStatus,
    handleConnectGmail,
    consentDialog,
  };
};

import { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';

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

  const checkGmailStatus = async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      const api = window.kg as any;

      const response = await api.invoke('gmail:getStatus');

      if (response && response.success && response.data !== undefined) {
        const hasEmail =
          response.data.userEmail && response.data.userEmail !== undefined;
        const isConnectedStatus = response.data.isConnected;

        // Handle undefined connection status with email present
        if (hasEmail && isConnectedStatus === undefined) {
          setGmailStatus({
            isConnected: true,
            userEmail: response.data.userEmail,
            loading: false,
          });
        } else {
          setGmailStatus({
            isConnected: response.data.isConnected || false,
            userEmail: response.data.userEmail || undefined,
            loading: false,
          });
        }
      } else {
        setGmailStatus({
          isConnected: false,
          loading: false,
          error: response?.error || 'Failed to check Gmail status',
        });
      }
    } catch (error) {
      logger.error('Error checking Gmail status:', { error });
      setGmailStatus({
        isConnected: false,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  };

  const handleConnectGmail = async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      const api = window.kg as any;
      const response = await api['gmail:startOAuth']();

      if (response.success) {
        setTimeout(() => {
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

  useEffect(() => {
    checkGmailStatus();

    const retryTimeout = setTimeout(() => {
      checkGmailStatus();
    }, 2000);

    const longRetryTimeout = setTimeout(() => {
      checkGmailStatus();
    }, 5000);

    return () => {
      clearTimeout(retryTimeout);
      clearTimeout(longRetryTimeout);
    };
  }, []);

  return {
    gmailStatus,
    checkGmailStatus,
    handleConnectGmail,
  };
};

/**
 * useGmailDisconnect - Story 5.5: Revoke Gmail Access
 *
 * Hook for managing Gmail disconnection flow:
 * 1. Cancel any active scan
 * 2. Clear pending Gmail suggestions
 * 3. Delete OAuth tokens from keychain
 * 4. Revoke token with Google (best effort)
 * 5. Update integration entity status
 * 6. Create audit log entry
 */

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';

export interface UseGmailDisconnectReturn {
  dialogOpen: boolean;
  disconnecting: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  handleDisconnect: () => Promise<void>;
  pendingSuggestionsCount: number;
  isScanning: boolean;
}

export function useGmailDisconnect(options?: {
  onDisconnected?: () => void;
}): UseGmailDisconnectReturn {
  const { t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);
  const [isScanning, setIsScanning] = useState(false);

  const openDialog = useCallback(async () => {
    try {
      const api = window.kg as any;

      // Fetch pending suggestions count
      const suggestionsResult = await api.invoke('gmail:getContactSuggestions', {
        limit: 0,
        offset: 0,
      });

      if (suggestionsResult?.success && Array.isArray(suggestionsResult.data)) {
        setPendingSuggestionsCount(suggestionsResult.data.length);
      } else {
        // Fallback: try to count pending suggestions
        setPendingSuggestionsCount(0);
      }

      // Check if a scan is in progress
      const scanResult = await api.invoke('gmail:scan:status');
      if (scanResult?.success && scanResult.data?.status === 'scanning') {
        setIsScanning(true);
      } else {
        setIsScanning(false);
      }
    } catch (error) {
      logger.error('Error fetching disconnect context:', { error });
      setPendingSuggestionsCount(0);
      setIsScanning(false);
    }

    setDialogOpen(true);
  }, []);

  const closeDialog = useCallback(() => {
    if (!disconnecting) {
      setDialogOpen(false);
    }
  }, [disconnecting]);

  const handleDisconnect = useCallback(async () => {
    setDisconnecting(true);
    try {
      const api = window.kg as any;

      // 1. Cancel any active scan first
      if (isScanning) {
        try {
          await api.invoke('gmail:scan:cancel');
          logger.info('Active scan cancelled before disconnect');
        } catch (error) {
          logger.warn('Failed to cancel scan, proceeding with disconnect:', { error });
        }
      }

      // 2. Disconnect Gmail (handler takes care of token deletion, entity update, consent revocation)
      const result = await api.invoke('gmail:disconnect');

      if (result?.success) {
        logger.info('Gmail disconnected successfully');
        setDialogOpen(false);
        options?.onDisconnected?.();
      } else {
        throw new Error(result?.error || t('gmailDisconnectFailed'));
      }
    } catch (error) {
      logger.error('Gmail disconnect error:', { error });
      throw error;
    } finally {
      setDisconnecting(false);
    }
  }, [isScanning, options, t]);

  return {
    dialogOpen,
    disconnecting,
    openDialog,
    closeDialog,
    handleDisconnect,
    pendingSuggestionsCount,
    isScanning,
  };
}

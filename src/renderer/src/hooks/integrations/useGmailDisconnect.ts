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

import { useState, useCallback, useRef, useEffect } from 'react';
import { logger } from '../../utils/logger';

const SUGGESTIONS_FETCH_LIMIT = 100;

export interface UseGmailDisconnectReturn {
  dialogOpen: boolean;
  disconnecting: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  handleDisconnect: () => Promise<void>;
  pendingSuggestionsCount: number;
  /** True when the count hit the fetch limit and the real total may be higher */
  pendingSuggestionsApproximate: boolean;
  isScanning: boolean;
}

export function useGmailDisconnect(options?: {
  onDisconnected?: () => void;
}): UseGmailDisconnectReturn {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);
  const [pendingSuggestionsApproximate, setPendingSuggestionsApproximate] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  const onDisconnectedRef = useRef(options?.onDisconnected);
  useEffect(() => {
    onDisconnectedRef.current = options?.onDisconnected;
  }, [options?.onDisconnected]);

  const openDialog = useCallback(async () => {
    try {
      // Fetch pending suggestions to check if any exist
      const suggestionsResult = await window.kg.invoke('gmail:getContactSuggestions', {
        limit: SUGGESTIONS_FETCH_LIMIT,
        offset: 0,
      });

      if (suggestionsResult?.success && Array.isArray(suggestionsResult.data)) {
        setPendingSuggestionsCount(suggestionsResult.data.length);
        setPendingSuggestionsApproximate(suggestionsResult.data.length >= SUGGESTIONS_FETCH_LIMIT);
      } else {
        setPendingSuggestionsCount(0);
        setPendingSuggestionsApproximate(false);
      }

      // Check if a scan is in progress
      const scanResult = await window.kg.invoke('gmail:scan:status');
      if (scanResult?.success && scanResult.data?.status === 'scanning') {
        setIsScanning(true);
      } else {
        setIsScanning(false);
      }
    } catch (error) {
      logger.error('Error fetching disconnect context:', { error });
      setPendingSuggestionsCount(0);
      setPendingSuggestionsApproximate(false);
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
      // The handler already cancels active scans internally,
      // so we just call disconnect directly
      const result = await window.kg.invoke('gmail:disconnect');

      if (result?.success) {
        logger.info('Gmail disconnected successfully');
        setDialogOpen(false);
        onDisconnectedRef.current?.();
      } else {
        logger.error('Gmail disconnect failed:', { error: result?.error });
      }
    } catch (error) {
      logger.error('Gmail disconnect error:', { error });
    } finally {
      setDisconnecting(false);
    }
  }, []);

  return {
    dialogOpen,
    disconnecting,
    openDialog,
    closeDialog,
    handleDisconnect,
    pendingSuggestionsCount,
    pendingSuggestionsApproximate,
    isScanning,
  };
}

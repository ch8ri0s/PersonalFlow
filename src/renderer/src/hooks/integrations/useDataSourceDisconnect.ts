// SPDX-License-Identifier: EUPL-1.2
/**
 * useDataSourceDisconnect - Generic data source disconnect hook
 * Story 5.10 Task 3.3: Provides disconnect dialog state and actions for any data source.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { logger } from '../../utils/logger';

export interface UseDataSourceDisconnectReturn {
  dialogOpen: boolean;
  disconnecting: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  handleDisconnect: () => Promise<void>;
  pendingSuggestionsCount: number;
  pendingSuggestionsApproximate: boolean;
  isScanning: boolean;
}

const SUGGESTIONS_FETCH_LIMIT = 100;

export function useDataSourceDisconnect(
  sourceId: string,
  options?: { onDisconnected?: () => void }
): UseDataSourceDisconnectReturn {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);
  const [pendingSuggestionsApproximate, setPendingSuggestionsApproximate] =
    useState(false);
  const [isScanning, setIsScanning] = useState(false);

  const onDisconnectedRef = useRef(options?.onDisconnected);
  useEffect(() => {
    onDisconnectedRef.current = options?.onDisconnected;
  }, [options?.onDisconnected]);

  const openDialog = useCallback(async () => {
    try {
      // Fetch pending suggestions count for this source
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const suggestionsResult = await window.kg.invoke('suggestion:list', {
        source_context: `${sourceId}_scan`,
        status: 'pending',
        limit: SUGGESTIONS_FETCH_LIMIT,
        offset: 0,
      });

      if (suggestionsResult?.success && Array.isArray(suggestionsResult.data)) {
        setPendingSuggestionsCount(suggestionsResult.data.length);
        setPendingSuggestionsApproximate(
          suggestionsResult.data.length >= SUGGESTIONS_FETCH_LIMIT
        );
      } else {
        setPendingSuggestionsCount(0);
        setPendingSuggestionsApproximate(false);
      }

      // Check if a scan is in progress
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const scanResult = await window.kg.invoke(
        `datasource:${sourceId}:scan:status`,
        {}
      );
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
  }, [sourceId]);

  const closeDialog = useCallback(() => {
    if (!disconnecting) {
      setDialogOpen(false);
    }
  }, [disconnecting]);

  const handleDisconnect = useCallback(async () => {
    setDisconnecting(true);
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        `datasource:${sourceId}:disconnect`,
        {}
      );

      if (result?.success) {
        logger.info(`Data source '${sourceId}' disconnected successfully`);
        setDialogOpen(false);
        onDisconnectedRef.current?.();
      } else {
        logger.error(`Data source '${sourceId}' disconnect failed:`, {
          error: result?.error,
        });
      }
    } catch (error) {
      logger.error(`Data source '${sourceId}' disconnect error:`, { error });
    } finally {
      setDisconnecting(false);
    }
  }, [sourceId]);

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

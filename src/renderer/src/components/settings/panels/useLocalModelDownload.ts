// SPDX-License-Identifier: EUPL-1.2
/**
 * useLocalModelDownload — encapsulates download progress state for the
 * in-app SLM, including the IPC event subscription, the auto-trigger on
 * first-use, and the user-initiated Re-download flow.
 *
 * Extracted from AIProvidersPanel to keep that file under the max-lines
 * ESLint cap.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { aiClient, aiEvents } from '../../../ipc/clients';
import type { AIMode } from './AIProvidersPanel.types';

export interface DownloadState {
  active: boolean;
  percent: number | null;
  loaded?: number;
  total?: number;
  currentFile?: string;
  error?: string;
}

export interface UseLocalModelDownloadArgs {
  mode: AIMode;
  localModelInstalled: boolean;
  localModelDeletedByUser: boolean;
  setLocalModelDeletedByUser: (value: boolean) => void;
  loadLocalModelInfo: () => Promise<void> | void;
  showMessage: (type: 'info' | 'error' | 'success', message: string) => void;
  t: TFunction;
}

export function useLocalModelDownload(args: UseLocalModelDownloadArgs): {
  download: DownloadState;
  handleRedownload: () => Promise<void>;
} {
  const {
    mode,
    localModelInstalled,
    localModelDeletedByUser,
    setLocalModelDeletedByUser,
    loadLocalModelInfo,
    showMessage,
    t,
  } = args;

  const [download, setDownload] = useState<DownloadState>({
    active: false,
    percent: null,
  });
  const autoTriggeredRef = useRef(false);

  // Stream progress events from the main process.
  useEffect(() => {
    return aiEvents.on('localModelDownloadProgress', (data) => {
      if (data.status === 'error') {
        setDownload({
          active: false,
          percent: null,
          error: data.error,
        });
        setLocalModelDeletedByUser(true);
        return;
      }
      if (data.status === 'ready') {
        setDownload({ active: false, percent: 100 });
        void loadLocalModelInfo();
        return;
      }
      if (data.status === 'initiate') {
        setDownload({ active: true, percent: null });
        return;
      }
      setDownload((prev) => ({
        active: true,
        percent:
          typeof data.progress === 'number' ? data.progress : prev.percent,
        loaded: data.loaded ?? prev.loaded,
        total: data.total ?? prev.total,
        currentFile: data.file ?? prev.currentFile,
      }));
    });
  }, [loadLocalModelInfo, setLocalModelDeletedByUser]);

  const handleRedownload = useCallback(async () => {
    setDownload({ active: true, percent: null, error: undefined });
    setLocalModelDeletedByUser(false);
    try {
      const result = (await aiClient.redownloadLocalModel()) as {
        success: boolean;
      };
      if (result?.success) {
        showMessage(
          'success',
          t('settings.aiProviders.localModel.downloadComplete')
        );
        await loadLocalModelInfo();
      } else {
        showMessage(
          'error',
          t('settings.aiProviders.localModel.downloadFailed')
        );
        setLocalModelDeletedByUser(true);
      }
    } catch {
      showMessage('error', t('settings.aiProviders.localModel.downloadFailed'));
      setLocalModelDeletedByUser(true);
    } finally {
      setDownload((prev) => ({ ...prev, active: false }));
    }
  }, [loadLocalModelInfo, setLocalModelDeletedByUser, showMessage, t]);

  // Auto-trigger download when Local mode is active and the model is genuinely
  // missing (never installed), NOT when the user explicitly deleted it.
  useEffect(() => {
    if (autoTriggeredRef.current) return;
    if (mode !== 'local') return;
    if (localModelInstalled) return;
    if (localModelDeletedByUser) return;
    if (download.active) return;
    autoTriggeredRef.current = true;
    void handleRedownload();
    // handleRedownload captures all dependencies it needs; we intentionally
    // gate the trigger on state values, not on the callback identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, localModelInstalled, localModelDeletedByUser, download.active]);

  return { download, handleRedownload };
}

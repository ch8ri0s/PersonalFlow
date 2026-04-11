// SPDX-License-Identifier: EUPL-1.2
/**
 * useUpdateNotification - Hook for managing update lifecycle state and IPC events
 * Handles update-available, download-progress, and update-downloaded events
 */
import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { versionDirectClient } from '../../ipc/clients';

export interface UpdateInfo {
  version: string;
  releaseNotes?: string;
  releaseDate?: string;
  releaseName?: string;
}

/**
 * Format download speed in human-readable units
 */
export const formatSpeed = (bytesPerSecond: number): string => {
  if (bytesPerSecond > 1024 * 1024) {
    return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSecond > 1024) {
    return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
  }
  return `${bytesPerSecond} B/s`;
};

export function useUpdateNotification() {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadSpeed, setDownloadSpeed] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const cleanups: Array<() => void> = [];

    const offAvailable = window.kg.on('update-available', (data: any) => {
      setUpdateInfo({
        version: data?.version ?? '',
        releaseNotes: data?.releaseNotes,
        releaseDate: data?.releaseDate,
      });
      setIsVisible(true);
      setIsReady(false);
    });
    cleanups.push(offAvailable);

    const offProgress = window.kg.on('download-progress', (data: any) => {
      setIsDownloading(true);
      setDownloadProgress(data?.percent ?? 0);
      setDownloadSpeed(data?.bytesPerSecond ?? 0);
    });
    cleanups.push(offProgress);

    const offDownloaded = window.kg.on('update-downloaded', (data: any) => {
      setIsDownloading(false);
      setDownloadProgress(100);
      setIsReady(true);
      setIsVisible(true);
      setErrorMessage(null);
      if (data?.version) {
        setUpdateInfo((prev) => ({
          ...(prev ?? { version: '' }),
          version: data.version,
        }));
      }
    });
    cleanups.push(offDownloaded);

    const offError = window.kg.on('update-error', (data: any) => {
      setIsDownloading(false);
      setIsInstalling(false);
      setErrorMessage(data?.error ?? 'An unknown error occurred');
      logger.error('Update error received:', {
        error: data?.error ?? 'unknown',
      });
    });
    cleanups.push(offError);

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);

  const handleDownload = useCallback(async () => {
    setIsDownloading(true);
    setDownloadProgress(0);
    setErrorMessage(null);
    try {
      const result = await versionDirectClient.download();
      if (result && !result.success) {
        setIsDownloading(false);
        logger.error('Failed to download update', { result });
      }
    } catch (error) {
      logger.error('Failed to download update', {
        error: error instanceof Error ? error.message : String(error),
      });
      setIsDownloading(false);
    }
  }, []);

  const handleInstall = useCallback(async () => {
    setIsInstalling(true);
    try {
      const result = await versionDirectClient.install();
      if (result && !result.success) {
        logger.error('Failed to install update', { result });
        setIsInstalling(false);
      }
    } catch (error) {
      logger.error('Failed to install update', {
        error: error instanceof Error ? error.message : String(error),
      });
      setIsInstalling(false);
    }
  }, []);

  const handleDismiss = useCallback(() => {
    setIsVisible(false);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
    updateInfo,
    isDownloading,
    downloadProgress,
    downloadSpeed,
    isReady,
    isInstalling,
    isVisible,
    errorMessage,
    handleDownload,
    handleInstall,
    handleDismiss,
    clearError,
    formatSpeed,
  };
}

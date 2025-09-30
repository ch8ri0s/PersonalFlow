import React, { useState, useEffect } from 'react';
import { Download, X, RefreshCw, CheckCircle } from 'lucide-react';
import { Button } from './ui';
import { logger } from '../utils/logger';

interface UpdateInfo {
  version: string;
  releaseNotes?: string;
  releaseDate?: string;
  releaseName?: string;
}

interface UpdateNotificationProps {
  className?: string;
}

/* eslint-disable max-lines-per-function, complexity */
export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  className = '',
}) => {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Listen for update events from main process
    const handleUpdateAvailable = (_event: unknown, info: UpdateInfo) => {
      logger.info('Update available:', info);
      setUpdateInfo(info);
      setIsVisible(true);
    };

    const handleUpdateDownloaded = (_event: unknown, info: UpdateInfo) => {
      logger.info('Update downloaded:', info);
      setIsDownloading(false);
      setDownloadProgress(100);
    };

    const handleDownloadProgress = (_event: unknown, progress: any) => {
      logger.info('Download progress:', progress);
      setDownloadProgress(progress.percent || 0);
    };

    // Register event listeners using new update handlers
    const removeUpdateAvailable = window.Electron?.ipcRenderer.on(
      'update:available',
      handleUpdateAvailable
    ) as unknown as (() => void) | undefined;
    const removeUpdateDownloaded = window.Electron?.ipcRenderer.on(
      'update:downloaded',
      handleUpdateDownloaded
    ) as unknown as (() => void) | undefined;
    const removeDownloadProgress = window.Electron?.ipcRenderer.on(
      'update:download-progress',
      handleDownloadProgress
    ) as unknown as (() => void) | undefined;

    return () => {
      if (removeUpdateAvailable) removeUpdateAvailable();
      if (removeUpdateDownloaded) removeUpdateDownloaded();
      if (removeDownloadProgress) removeDownloadProgress();
    };
  }, []);

  const handleDownloadUpdate = async () => {
    if (!updateInfo) return;

    setIsDownloading(true);
    setDownloadProgress(0);

    try {
      // Trigger download via version service
      const result = await window.kg.version.download();
      if (result && !result.success) {
        setIsDownloading(false);
        logger.error('Failed to download update:', { result });
      }

    } catch (error) {
      logger.error('Failed to download update:', error as Record<string, any>);
      setIsDownloading(false);
    }
  };

  const handleInstallUpdate = async () => {
    setIsInstalling(true);
    try {
      // Install and restart via version service
      const result = await window.kg.version.install();
      if (result && !result.success) {
        logger.error('Failed to install update:', { result });
        setIsInstalling(false);
      }
      // If successful, the app will restart automatically

    } catch (error) {
      logger.error('Failed to install update:', error as Record<string, any>);
      setIsInstalling(false);
    }
  };

  const handleDismiss = () => {
    setIsVisible(false);
    setUpdateInfo(null);
    setDownloadProgress(0);
  };

  const handleOpenGitHub = async () => {
    try {
      await window.kg.version.openReleases();
    } catch (error) {
      logger.error('Failed to open releases page:', error as Record<string, any>);
      // Fallback to direct URL if available
      if (updateInfo?.version) {
        window.kg.system('openExternal', `https://github.com/ch8ri0s/PersonalFlow/releases/tag/v${updateInfo.version}`);
      }
    }
  };

  if (!isVisible || !updateInfo) {
    return null;
  }

  return (
    <div className={`fixed top-4 right-4 z-50 max-w-md ${className}`}>
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-blue-500" />
            <h3 className="font-semibold text-gray-900 dark:text-white">
              Update Available
            </h3>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDismiss}
            className="h-6 w-6 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Version <span className="font-medium">{updateInfo.version}</span>{' '}
              is now available.
            </p>
            {updateInfo.releaseNotes && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                {updateInfo.releaseNotes}
              </p>
            )}
          </div>

          {/* Download Progress */}
          {isDownloading && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Downloading...</span>
                <span>{Math.round(downloadProgress)}%</span>
              </div>
              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${downloadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-2">
            {!isDownloading && downloadProgress === 0 && (
              <Button
                onClick={handleDownloadUpdate}
                size="sm"
                className="flex items-center gap-2"
              >
                <Download className="h-4 w-4" />
                Download
              </Button>
            )}

            {downloadProgress === 100 && !isInstalling && (
              <Button
                onClick={handleInstallUpdate}
                size="sm"
                className="flex items-center gap-2"
              >
                <RefreshCw className="h-4 w-4" />
                Install & Restart
              </Button>
            )}

            {isInstalling && (
              <Button disabled size="sm" className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" />
                Installing...
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenGitHub}
              className="flex items-center gap-2"
            >
              View Release
            </Button>
          </div>

          {/* Status Messages */}
          {isDownloading && downloadProgress > 0 && downloadProgress < 100 && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Downloading update... Please don't close the app.
            </p>
          )}

          {downloadProgress === 100 && !isInstalling && (
            <div className="flex items-center gap-2 text-xs text-green-600 dark:text-green-400">
              <CheckCircle className="h-4 w-4" />
              Update downloaded successfully. Ready to install.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

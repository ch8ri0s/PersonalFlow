// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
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
  'data-testid'?: string;
}

export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  className = '',
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handleUpdateAvailable = (info: UpdateInfo) => {
      logger.info('Update available:', info);
      setUpdateInfo(info);
      setIsVisible(true);
    };

    const handleUpdateDownloaded = (info: UpdateInfo) => {
      logger.info('Update downloaded:', info);
      setIsDownloading(false);
      setDownloadProgress(100);
    };

    const handleDownloadProgress = (progress: any) => {
      logger.info('Download progress:', progress);
      setDownloadProgress(progress.percent || 0);
    };

    const removeUpdateAvailable = window.kg.on(
      'update-available',
      handleUpdateAvailable
    );
    const removeUpdateDownloaded = window.kg.on(
      'update-downloaded',
      handleUpdateDownloaded
    );
    const removeDownloadProgress = window.kg.on(
      'download-progress',
      handleDownloadProgress
    );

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
      const result = await window.kg.version.install();
      if (result && !result.success) {
        logger.error('Failed to install update:', { result });
        setIsInstalling(false);
      }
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
      logger.error(
        'Failed to open releases page:',
        error as Record<string, any>
      );
      if (updateInfo?.version) {
        window.kg.system(
          'openExternal',
          `https://github.com/ch8ri0s/PersonalFlow/releases/tag/v${updateInfo.version}`
        );
      }
    }
  };

  if (!isVisible || !updateInfo) {
    return null;
  }

  return (
    <div
      className={`fixed top-4 right-4 z-50 max-w-md ${className}`}
      data-testid={dataTestId || 'update-notification'}
    >
      <div
        className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-4"
        data-testid={
          dataTestId ? `${dataTestId}-card` : 'update-notification-card'
        }
      >
        <div
          className="flex items-start justify-between mb-3"
          data-testid={
            dataTestId ? `${dataTestId}-header` : 'update-notification-header'
          }
        >
          <div
            className="flex items-center gap-2"
            data-testid={
              dataTestId
                ? `${dataTestId}-title-section`
                : 'update-notification-title-section'
            }
          >
            <Download
              className="h-5 w-5 text-info-600"
              aria-hidden="true"
              data-testid={
                dataTestId ? `${dataTestId}-icon` : 'update-notification-icon'
              }
            />
            <h3
              className="font-semibold text-gray-900 dark:text-white"
              data-testid={
                dataTestId ? `${dataTestId}-title` : 'update-notification-title'
              }
            >
              {t('updates.availableTitle')}
            </h3>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDismiss}
            className="h-6 w-6 p-0"
            aria-label={t('common.dismiss')}
            data-testid={
              dataTestId
                ? `${dataTestId}-dismiss-button`
                : 'update-notification-dismiss-button'
            }
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div
          className="space-y-3"
          data-testid={
            dataTestId ? `${dataTestId}-content` : 'update-notification-content'
          }
        >
          <div
            data-testid={
              dataTestId ? `${dataTestId}-info` : 'update-notification-info'
            }
          >
            <p
              className="text-sm text-gray-600 dark:text-gray-300"
              data-testid={
                dataTestId
                  ? `${dataTestId}-version-text`
                  : 'update-notification-version-text'
              }
            >
              {t('updates.versionAvailable', { version: updateInfo.version })}
            </p>
            {updateInfo.releaseNotes && (
              <p
                className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-release-notes`
                    : 'update-notification-release-notes'
                }
              >
                {updateInfo.releaseNotes}
              </p>
            )}
          </div>

          {/* Download Progress */}
          {isDownloading && (
            <div
              className="space-y-2"
              data-testid={
                dataTestId
                  ? `${dataTestId}-progress-section`
                  : 'update-notification-progress-section'
              }
            >
              <div
                className="flex items-center justify-between text-xs text-gray-500"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-progress-text`
                    : 'update-notification-progress-text'
                }
              >
                <span>{t('updates.downloading')}</span>
                <span
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-progress-percent`
                      : 'update-notification-progress-percent'
                  }
                >
                  {Math.round(downloadProgress)}%
                </span>
              </div>
              <div
                className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-progress-bar-container`
                    : 'update-notification-progress-bar-container'
                }
              >
                <div
                  className="bg-info-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${downloadProgress}%` }}
                  role="progressbar"
                  aria-valuenow={downloadProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-progress-bar`
                      : 'update-notification-progress-bar'
                  }
                />
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div
            className="flex gap-2"
            data-testid={
              dataTestId
                ? `${dataTestId}-actions`
                : 'update-notification-actions'
            }
          >
            {!isDownloading && downloadProgress === 0 && (
              <Button
                onClick={handleDownloadUpdate}
                size="sm"
                className="flex items-center gap-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-download-button`
                    : 'update-notification-download-button'
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('updates.downloadNow')}
              </Button>
            )}

            {downloadProgress === 100 && !isInstalling && (
              <Button
                onClick={handleInstallUpdate}
                size="sm"
                className="flex items-center gap-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-install-button`
                    : 'update-notification-install-button'
                }
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {t('updates.installAndRestart')}
              </Button>
            )}

            {isInstalling && (
              <Button
                disabled
                size="sm"
                className="flex items-center gap-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-installing-button`
                    : 'update-notification-installing-button'
                }
              >
                <RefreshCw
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-installing-spinner`
                      : 'update-notification-installing-spinner'
                  }
                />
                {t('updates.installing')}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenGitHub}
              className="flex items-center gap-2"
              data-testid={
                dataTestId
                  ? `${dataTestId}-view-release-button`
                  : 'update-notification-view-release-button'
              }
            >
              {t('updates.viewRelease')}
            </Button>
          </div>

          {/* Status Messages */}
          {isDownloading && downloadProgress > 0 && downloadProgress < 100 && (
            <p
              className="text-xs text-gray-500 dark:text-gray-400"
              data-testid={
                dataTestId
                  ? `${dataTestId}-downloading-message`
                  : 'update-notification-downloading-message'
              }
            >
              {t('updates.downloadingMessage')}
            </p>
          )}

          {downloadProgress === 100 && !isInstalling && (
            <div
              className="flex items-center gap-2 text-xs text-success-600 dark:text-success-400"
              data-testid={
                dataTestId
                  ? `${dataTestId}-success-message`
                  : 'update-notification-success-message'
              }
            >
              <CheckCircle
                className="h-4 w-4"
                aria-hidden="true"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-success-icon`
                    : 'update-notification-success-icon'
                }
              />
              {t('updates.readyToInstall')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

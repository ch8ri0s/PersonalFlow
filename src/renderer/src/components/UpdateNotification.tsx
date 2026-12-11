// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Download,
  X,
  RefreshCw,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';
import { Button } from './ui';
import { logger } from '../utils/logger';
import { systemClient, versionDirectClient } from '../ipc/clients';
import {
  useUpdateNotification,
  type UpdateInfo,
} from '../hooks/app/useUpdateNotification';

export type { UpdateInfo };

interface UpdateNotificationProps {
  className?: string;
  'data-testid'?: string;
}

export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  className = '',
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const {
    updateInfo,
    isDownloading,
    downloadProgress,
    isReady,
    isInstalling,
    isVisible,
    errorMessage,
    handleDownload,
    handleInstall,
    handleDismiss,
    clearError,
  } = useUpdateNotification();

  const handleOpenGitHub = async () => {
    try {
      const result = await versionDirectClient.openReleases();
      // The direct client answers a failed invoke with { success: false }
      // instead of throwing, so the fallback must read the result too.
      if (result?.success !== false) return;
      logger.error('Failed to open releases page:', { error: result.error });
    } catch (error) {
      logger.error(
        'Failed to open releases page:',
        error as Record<string, any>
      );
    }
    if (updateInfo?.version) {
      await systemClient.openExternal({
        url: `https://www.personalflow.ai/download/${navigator.platform?.startsWith('Win') ? 'windows' : 'mac'}`,
      });
    }
  };

  const handleRetryDownload = async () => {
    clearError();
    await handleDownload();
  };

  if (!isVisible || !updateInfo) {
    return null;
  }

  const tid = (suffix: string) =>
    dataTestId ? `${dataTestId}-${suffix}` : `update-notification-${suffix}`;

  return (
    <div
      // Story 87.5: right-4 measured from the LinkedIn column's left edge
      // while it is open (`--linkedin-column-inset`, 0px otherwise).
      className={`fixed top-4 right-[calc(var(--linkedin-column-inset,0px)+1rem)] z-50 max-w-md ${className}`}
      data-testid={dataTestId || 'update-notification'}
    >
      {/* Surface uses the same popover tokens as Popover/Dialog so the
          notification adopts whichever theme is active (light, dark,
          Notion) without per-mode overrides. */}
      <div
        className="bg-popover text-popover-foreground border border-border rounded-lg shadow-lg p-4"
        data-testid={tid('card')}
      >
        <div
          className="flex items-start justify-between mb-3"
          data-testid={tid('header')}
        >
          <div
            className="flex items-center gap-2"
            data-testid={tid('title-section')}
          >
            <Download
              className="h-5 w-5 text-primary"
              aria-hidden="true"
              data-testid={tid('icon')}
            />
            <h3
              className="font-semibold text-foreground"
              data-testid={tid('title')}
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
            data-testid={tid('dismiss-button')}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-3" data-testid={tid('content')}>
          <div data-testid={tid('info')}>
            <p
              className="text-sm text-foreground"
              data-testid={tid('version-text')}
            >
              {t('updates.versionAvailable', { version: updateInfo.version })}
            </p>
            {updateInfo.releaseNotes && (
              <p
                className="text-xs text-muted-foreground mt-1 line-clamp-2"
                data-testid={tid('release-notes')}
              >
                {updateInfo.releaseNotes}
              </p>
            )}
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div
              className="flex items-center gap-2 text-xs text-destructive"
              data-testid={tid('error-message')}
            >
              <AlertTriangle
                className="h-4 w-4 flex-shrink-0"
                aria-hidden="true"
              />
              <span>{t('updates.errorOccurred', { error: errorMessage })}</span>
            </div>
          )}

          {/* Download Progress */}
          {isDownloading && !errorMessage && (
            <div className="space-y-2" data-testid={tid('progress-section')}>
              <div
                className="flex items-center justify-between text-xs text-muted-foreground"
                data-testid={tid('progress-text')}
              >
                <span>{t('updates.downloading')}</span>
                <span data-testid={tid('progress-percent')}>
                  {Math.round(downloadProgress)}%
                </span>
              </div>
              <div
                className="w-full bg-muted rounded-full h-2"
                data-testid={tid('progress-bar-container')}
              >
                <div
                  className="bg-primary h-2 rounded-full transition-all duration-300"
                  style={{ width: `${downloadProgress}%` }}
                  role="progressbar"
                  aria-valuenow={downloadProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  data-testid={tid('progress-bar')}
                />
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-2" data-testid={tid('actions')}>
            {errorMessage && (
              <Button
                onClick={handleRetryDownload}
                size="sm"
                className="flex items-center gap-2"
                data-testid={tid('retry-button')}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {t('updates.retry')}
              </Button>
            )}

            {!errorMessage && !isDownloading && !isReady && (
              <Button
                onClick={handleDownload}
                size="sm"
                className="flex items-center gap-2"
                data-testid={tid('download-button')}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('updates.downloadNow')}
              </Button>
            )}

            {!errorMessage && isReady && !isInstalling && (
              <Button
                onClick={handleInstall}
                size="sm"
                className="flex items-center gap-2"
                data-testid={tid('install-button')}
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
                data-testid={tid('installing-button')}
              >
                <RefreshCw
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                  data-testid={tid('installing-spinner')}
                />
                {t('updates.installing')}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenGitHub}
              className="flex items-center gap-2"
              data-testid={tid('view-release-button')}
            >
              {t('updates.viewRelease')}
            </Button>
          </div>

          {/* Status Messages */}
          {isDownloading &&
            !errorMessage &&
            downloadProgress > 0 &&
            downloadProgress < 100 && (
              <p
                className="text-xs text-muted-foreground"
                data-testid={tid('downloading-message')}
              >
                {t('updates.downloadingMessage')}
              </p>
            )}

          {!errorMessage && isReady && !isInstalling && (
            <div
              className="flex items-center gap-2 text-xs text-success-600 dark:text-success-400"
              data-testid={tid('success-message')}
            >
              <CheckCircle
                className="h-4 w-4"
                aria-hidden="true"
                data-testid={tid('success-icon')}
              />
              {t('updates.readyToInstall')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

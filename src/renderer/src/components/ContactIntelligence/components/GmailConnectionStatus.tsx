// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Plug, CheckCircle2, Unplug, RefreshCw } from 'lucide-react';
import { Button } from '../../../ui';
import { LoadingSpinner } from '../../LoadingSpinner';

interface GmailConnectionStatusProps {
  loading: boolean;
  isConnected: boolean;
  userEmail?: string;
  error?: string;
  onConnect: () => void;
  onDisconnect?: () => void;
  disconnecting?: boolean;
  /** Story 5.6: Refresh callback */
  onRefresh?: () => void;
  /** Story 5.6: Whether a scan/refresh is running */
  isScanning?: boolean;
  /** Story 5.6: Last scan timestamp (ISO string) */
  lastScanAt?: string | null;
  /** Story 5.6: Rate limit status */
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
}

export const GmailConnectionStatus: React.FC<GmailConnectionStatusProps> = ({
  loading,
  isConnected,
  userEmail,
  error,
  onConnect,
  onDisconnect,
  disconnecting = false,
  onRefresh,
  isScanning = false,
  lastScanAt,
  rateLimited = false,
  rateLimitRetryInSeconds,
}) => {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div
        className="flex items-center justify-center py-8"
        data-testid="gmail-suggestions-panel-connection-checking"
      >
        <LoadingSpinner size="sm" centered={false} />
        <span className="text-muted-foreground ml-2">
          {t('intelligence.checkingGmailConnection')}
        </span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div
        className="text-center py-8"
        data-testid="gmail-suggestions-panel-not-connected"
      >
        <Plug
          className="h-8 w-8 text-muted-foreground mx-auto mb-4"
          aria-hidden="true"
        />
        <p className="text-sm text-muted-foreground mb-4">
          {t('intelligence.gmailNotConnected')}
        </p>
        <Button
          onClick={onConnect}
          disabled={loading}
          className="flex items-center gap-2"
          data-testid="gmail-suggestions-panel-connect-button"
        >
          {t('intelligence.connectGmail')}
        </Button>
        {error && (
          <p
            className="text-sm text-error-600 mt-2"
            data-testid="gmail-suggestions-panel-connection-error"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  // Connected state - show status with refresh and disconnect options
  return (
    <div
      className="space-y-2 py-2"
      data-testid="gmail-connection-status-connected"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CheckCircle2
            className="h-4 w-4 text-success-600"
            aria-hidden="true"
          />
          <span className="text-sm text-muted-foreground">
            {userEmail
              ? `${t('settings.connected')}: ${userEmail}`
              : t('settings.connected')}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {onRefresh && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRefresh}
              disabled={isScanning || disconnecting}
              className="text-muted-foreground"
              data-testid="gmail-refresh-button"
              aria-label={t('intelligence.gmailRefresh')}
            >
              <RefreshCw
                className={`h-4 w-4 mr-1 ${isScanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {t('intelligence.gmailRefresh')}
            </Button>
          )}
          {onDisconnect && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onDisconnect}
              disabled={disconnecting || isScanning}
              className="text-muted-foreground hover:text-destructive"
              data-testid="gmail-disconnect-button"
              aria-label={t('disconnect')}
            >
              <Unplug className="h-4 w-4 mr-1" aria-hidden="true" />
              {t('disconnect')}
            </Button>
          )}
        </div>
      </div>
      {lastScanAt && (
        <p
          className="text-xs text-muted-foreground"
          data-testid="gmail-last-scan"
        >
          {t('intelligence.gmailLastScan')}:{' '}
          {new Date(lastScanAt).toLocaleString()}
        </p>
      )}
      {rateLimited && (
        <p
          className="text-xs text-warning-600"
          data-testid="gmail-rate-limit-status"
        >
          {t('intelligence.gmailRateLimited', {
            seconds: rateLimitRetryInSeconds ?? '...',
          })}
        </p>
      )}
    </div>
  );
};

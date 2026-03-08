// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceConnectionStatus - Generic connection status for any data source
 * Story 5.10 Task 4.3: Shows connection state, scan/refresh controls.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Plug, CheckCircle2, Unplug, RefreshCw } from 'lucide-react';
import { Button } from '../../../ui';

interface DataSourceConnectionStatusProps {
  sourceId: string;
  loading: boolean;
  isConnected: boolean;
  userEmail?: string;
  error?: string;
  onConnect: () => void;
  onDisconnect?: () => void;
  disconnecting?: boolean;
  onRefresh?: () => void;
  isScanning?: boolean;
  lastScanAt?: string | null;
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
}

export const DataSourceConnectionStatus: React.FC<
  DataSourceConnectionStatusProps
> = ({
  sourceId,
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
        data-testid={`datasource-${sourceId}-checking`}
      >
        <Loader2 className="h-6 w-6 animate-spin mr-2" aria-hidden="true" />
        <span className="text-muted-foreground">
          {t('intelligence.checkingGmailConnection', {
            defaultValue: 'Checking connection...',
          })}
        </span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div
        className="text-center py-8"
        data-testid={`datasource-${sourceId}-not-connected`}
      >
        <Plug
          className="h-8 w-8 text-muted-foreground mx-auto mb-4"
          aria-hidden="true"
        />
        <p className="text-sm text-muted-foreground mb-4">
          {t(`datasource.${sourceId}.disconnected`, {
            defaultValue: 'Not Connected',
          })}
        </p>
        <Button
          onClick={onConnect}
          disabled={loading}
          className="flex items-center gap-2"
          data-testid={`datasource-${sourceId}-connect-button`}
        >
          {t('intelligence.connectGmail', { defaultValue: 'Connect' })}
        </Button>
        {error && (
          <p
            className="text-sm text-error-600 mt-2"
            data-testid={`datasource-${sourceId}-connection-error`}
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <ConnectedState
      sourceId={sourceId}
      userEmail={userEmail}
      onRefresh={onRefresh}
      isScanning={isScanning}
      disconnecting={disconnecting}
      onDisconnect={onDisconnect}
      lastScanAt={lastScanAt}
      rateLimited={rateLimited}
      rateLimitRetryInSeconds={rateLimitRetryInSeconds}
    />
  );
};

const ConnectedState: React.FC<
  Pick<
    DataSourceConnectionStatusProps,
    | 'sourceId'
    | 'userEmail'
    | 'onRefresh'
    | 'isScanning'
    | 'disconnecting'
    | 'onDisconnect'
    | 'lastScanAt'
    | 'rateLimited'
    | 'rateLimitRetryInSeconds'
  >
> = ({
  sourceId,
  userEmail,
  onRefresh,
  isScanning = false,
  disconnecting = false,
  onDisconnect,
  lastScanAt,
  rateLimited = false,
  rateLimitRetryInSeconds,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="space-y-2 py-2"
      data-testid={`datasource-${sourceId}-connected`}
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
              data-testid={`datasource-${sourceId}-refresh-button`}
              aria-label={t(`datasource.${sourceId}.refreshButton`, {
                defaultValue: 'Refresh',
              })}
            >
              <RefreshCw
                className={`h-4 w-4 mr-1 ${isScanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {t('datasource.common.refreshButton', {
                defaultValue: 'Refresh',
              })}
            </Button>
          )}
          {onDisconnect && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onDisconnect}
              disabled={disconnecting || isScanning}
              className="text-muted-foreground hover:text-destructive"
              data-testid={`datasource-${sourceId}-disconnect-button`}
              aria-label={t(`datasource.${sourceId}.disconnectButton`, {
                defaultValue: 'Disconnect',
              })}
            >
              <Unplug className="h-4 w-4 mr-1" aria-hidden="true" />
              {t('datasource.common.disconnectButton', {
                defaultValue: 'Disconnect',
              })}
            </Button>
          )}
        </div>
      </div>
      {lastScanAt && (
        <p
          className="text-xs text-muted-foreground"
          data-testid={`datasource-${sourceId}-last-scan`}
        >
          {t('intelligence.gmailLastScan', { defaultValue: 'Last scan' })}:{' '}
          {new Date(lastScanAt).toLocaleString()}
        </p>
      )}
      {rateLimited && (
        <p
          className="text-xs text-warning-600"
          data-testid={`datasource-${sourceId}-rate-limit`}
        >
          {t(`datasource.${sourceId}.rateLimited`, {
            seconds: rateLimitRetryInSeconds ?? '...',
            defaultValue: `Rate limited, retrying in ${rateLimitRetryInSeconds}s`,
          })}
        </p>
      )}
    </div>
  );
};

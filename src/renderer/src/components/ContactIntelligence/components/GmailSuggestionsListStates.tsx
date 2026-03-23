// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Mail, RefreshCw } from 'lucide-react';
import { Button } from '../../../ui';
import { LoadingSpinner } from '../../LoadingSpinner';

interface LoadingStateProps {
  message: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ message }) => (
  <div
    className="flex items-center justify-center py-8"
    data-testid="gmail-suggestions-panel-loading"
  >
    <LoadingSpinner size="sm" centered={false} />
    <span className="text-muted-foreground ml-2">{message}</span>
  </div>
);

interface EmptyStateProps {
  userEmail?: string;
  onScanNow?: () => void;
  isScanning?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  userEmail,
  onScanNow,
  isScanning = false,
}) => {
  const { t } = useTranslation();
  return (
    <div
      className="text-center py-8"
      data-testid="gmail-suggestions-panel-empty"
    >
      <Mail
        className="h-8 w-8 text-muted-foreground mx-auto mb-2"
        aria-hidden="true"
      />
      <p className="text-sm text-muted-foreground">
        {isScanning
          ? t('intelligence.gmailScanning', 'Scanning Gmail for contacts...')
          : t('intelligence.noGmailSuggestions', 'No Gmail suggestions found')}
      </p>
      {userEmail && (
        <p
          className="text-xs text-muted-foreground mt-1"
          data-testid="gmail-suggestions-panel-user-email"
        >
          {t('intelligence.connectedAs', 'Connected as')}: {userEmail}
        </p>
      )}
      {onScanNow && !isScanning && (
        <Button
          variant="outline"
          size="sm"
          onClick={onScanNow}
          className="mt-4"
          data-testid="gmail-scan-now-button"
        >
          <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
          {t('intelligence.scanGmailNow', 'Scan Gmail for contacts')}
        </Button>
      )}
      {isScanning && (
        <div className="flex items-center justify-center mt-4">
          <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
          <span className="text-xs text-muted-foreground">
            {t('intelligence.scanInProgress', 'Scan in progress...')}
          </span>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Plug, CheckCircle2, Unplug } from 'lucide-react';
import { Button } from '../../../ui';

interface GmailConnectionStatusProps {
  loading: boolean;
  isConnected: boolean;
  userEmail?: string;
  error?: string;
  onConnect: () => void;
  onDisconnect?: () => void;
  disconnecting?: boolean;
}

export const GmailConnectionStatus: React.FC<GmailConnectionStatusProps> = ({
  loading,
  isConnected,
  userEmail,
  error,
  onConnect,
  onDisconnect,
  disconnecting = false,
}) => {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div
        className="flex items-center justify-center py-8"
        data-testid="gmail-suggestions-panel-connection-checking"
      >
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        <span className="text-muted-foreground">
          {t('checkingGmailConnection')}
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
        <Plug className="h-8 w-8 text-muted-foreground mx-auto mb-4" />
        <p className="text-sm text-muted-foreground mb-4">
          {t('gmailNotConnected')}
        </p>
        <div className="flex items-center justify-center gap-2">
          <Button
            onClick={onConnect}
            disabled={loading}
            className="flex items-center gap-2"
            data-testid="gmail-suggestions-panel-connect-button"
          >
            {t('connectGmail')}
          </Button>
          {onDisconnect && (
            <Button
              variant="outline"
              onClick={onConnect}
              data-testid="gmail-reconnect-button"
            >
              {t('reconnect')}
            </Button>
          )}
        </div>
        {error && (
          <p
            className="text-sm text-red-600 mt-2"
            data-testid="gmail-suggestions-panel-connection-error"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  // Connected state - show status with disconnect option
  return (
    <div
      className="flex items-center justify-between py-2"
      data-testid="gmail-connection-status-connected"
    >
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-green-500" aria-hidden="true" />
        <span className="text-sm text-muted-foreground">
          {userEmail ? `${t('connected')}: ${userEmail}` : t('connected')}
        </span>
      </div>
      {onDisconnect && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onDisconnect}
          disabled={disconnecting}
          className="text-muted-foreground hover:text-destructive"
          data-testid="gmail-disconnect-button"
          aria-label={t('disconnect')}
        >
          <Unplug className="h-4 w-4 mr-1" aria-hidden="true" />
          {t('disconnect')}
        </Button>
      )}
    </div>
  );
};

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Mail, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { LoadingSpinner } from '../LoadingSpinner';
import { Button, Badge } from '../../ui';
import { logger } from '../../utils/logger';
import RecentEmailsCard from './RecentEmailsCard';
import UpcomingEventsCard from './UpcomingEventsCard';
import type { EmailSnippet } from './RecentEmailsCard';
import type { CalendarEventPreview } from './UpcomingEventsCard';

interface GmailConnectionStatus {
  connected: boolean;
  authenticated?: boolean;
  email?: string;
  error?: string;
}

const PREVIEW_LIMIT = 5;

// eslint-disable-next-line max-lines-per-function -- Gmail connection state management
const GmailSyncPanel: React.FC = () => {
  const { t } = useTranslation();
  const [connectionStatus, setConnectionStatus] =
    React.useState<GmailConnectionStatus>({ connected: false });
  const [isLoading, setIsLoading] = React.useState(true);
  const [emails, setEmails] = React.useState<EmailSnippet[]>([]);
  const [emailsLoading, setEmailsLoading] = React.useState(false);
  const [emailsError, setEmailsError] = React.useState<string | null>(null);
  const [events, setEvents] = React.useState<CalendarEventPreview[]>([]);
  const [eventsLoading, setEventsLoading] = React.useState(false);
  const [eventsError, setEventsError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const connectTimerRef =
    React.useRef<ReturnType<typeof setTimeout>>(undefined);

  // Clean up connect timer on unmount
  React.useEffect(() => {
    return () => {
      if (connectTimerRef.current) {
        clearTimeout(connectTimerRef.current);
      }
    };
  }, []);

  const checkConnectionStatus = React.useCallback(async () => {
    try {
      setIsLoading(true);
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const response = await window.kg.invoke('gmail:getStatus', {});

      if (response.success && response.data) {
        setConnectionStatus(response.data);
      } else {
        setConnectionStatus({
          connected: false,
          error: response.error || 'Failed to get connection status',
        });
      }
    } catch (error) {
      logger.error('Error checking Gmail connection status:', {
        error: String(error),
      });
      setConnectionStatus({
        connected: false,
        error: 'Failed to check Gmail connection status',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadRecentEmails = React.useCallback(async () => {
    setEmailsLoading(true);
    setEmailsError(null);
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('gmail:getRecentEmails', {
        limit: PREVIEW_LIMIT,
      });
      if (result.success && result.data) {
        setEmails(result.data);
      } else {
        setEmailsError(result.error || 'Failed to load emails');
        setEmails([]);
      }
    } catch (error) {
      logger.error('Error loading recent emails:', { error: String(error) });
      setEmailsError('Failed to load recent emails');
    } finally {
      setEmailsLoading(false);
    }
  }, []);

  const loadUpcomingEvents = React.useCallback(async () => {
    setEventsLoading(true);
    setEventsError(null);
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('gmail:getUpcomingEvents', {
        limit: PREVIEW_LIMIT,
      });
      if (result.success && result.data) {
        setEvents(result.data);
      } else {
        setEventsError(result.error || 'Failed to load events');
        setEvents([]);
      }
    } catch (error) {
      logger.error('Error loading upcoming events:', { error: String(error) });
      setEventsError('Failed to load calendar events');
    } finally {
      setEventsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    checkConnectionStatus();
  }, [checkConnectionStatus]);

  // Load emails and events when connected
  React.useEffect(() => {
    if (
      connectionStatus.connected &&
      connectionStatus.authenticated !== false
    ) {
      loadRecentEmails();
      loadUpcomingEvents();
    } else {
      setEmails([]);
      setEvents([]);
    }
  }, [
    connectionStatus.connected,
    connectionStatus.authenticated,
    loadRecentEmails,
    loadUpcomingEvents,
  ]);

  const handleConnect = async () => {
    try {
      setIsConnecting(true);
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const response = await window.kg.invoke('gmail:startOAuth', {});
      if (response.success) {
        connectTimerRef.current = setTimeout(
          () => checkConnectionStatus(),
          3000
        );
      } else {
        setConnectionStatus((prev) => ({
          ...prev,
          error: response.error || 'Failed to start Gmail OAuth',
        }));
      }
    } catch (error) {
      logger.error('Error connecting to Gmail:', { error: String(error) });
      setConnectionStatus((prev) => ({
        ...prev,
        error: 'Failed to connect to Gmail',
      }));
    } finally {
      setIsConnecting(false);
    }
  };

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('gmail:forceReloadCredentials', {});
      await checkConnectionStatus();
      await Promise.all([loadRecentEmails(), loadUpcomingEvents()]);
    } catch (error) {
      logger.error('Error refreshing Gmail:', { error: String(error) });
    } finally {
      setIsRefreshing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-6">
        <LoadingSpinner size="sm" centered={false} />
        <span className="ml-2">{t('aiPanel.loadingGmail')}</span>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      {/* Connection Status */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5" aria-hidden="true" />
          <span className="font-medium">{t('aiPanel.gmailCalendar')}</span>
          {connectionStatus.connected ? (
            <Badge
              variant="default"
              className="bg-success-100 text-success-800 dark:bg-success-950 dark:text-success-300"
            >
              <CheckCircle className="h-3 w-3 mr-1" aria-hidden="true" />
              {t('aiPanel.connected')}
            </Badge>
          ) : (
            <Badge variant="outline" className="bg-muted text-muted-foreground">
              <XCircle className="h-3 w-3 mr-1" aria-hidden="true" />
              {t('aiPanel.disconnected')}
            </Badge>
          )}
        </div>

        {connectionStatus.connected && (
          <Button
            onClick={handleRefresh}
            disabled={isRefreshing}
            size="sm"
            variant="ghost"
          >
            {isRefreshing ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin mr-1"
                  aria-hidden="true"
                />
                {t('aiPanel.refreshing')}
              </>
            ) : (
              t('aiPanel.refresh')
            )}
          </Button>
        )}
      </div>

      {connectionStatus.connected ? (
        <div className="space-y-4">
          {connectionStatus.email && (
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.connectedAs')}{' '}
              <span className="font-medium">{connectionStatus.email}</span>
            </p>
          )}

          <RecentEmailsCard
            emails={emails}
            loading={emailsLoading}
            error={emailsError}
          />
          <UpcomingEventsCard
            events={events}
            loading={eventsLoading}
            error={eventsError}
          />
        </div>
      ) : (
        <div className="text-center p-6 space-y-4">
          <XCircle
            className="h-12 w-12 mx-auto text-muted-foreground"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-medium text-foreground">
              {t('aiPanel.gmailNotConnected')}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.gmailConnectDescription')}
            </p>
          </div>
          <Button
            onClick={handleConnect}
            disabled={isConnecting}
            variant="outline"
            className="flex items-center gap-2"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t('aiPanel.connecting')}
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" aria-hidden="true" />
                {t('aiPanel.connectGmail')}
              </>
            )}
          </Button>
          {connectionStatus.error && (
            <div className="bg-error-50 dark:bg-error-950 p-3 rounded-lg">
              <p className="text-sm text-error-700 dark:text-error-300">
                {connectionStatus.error}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GmailSyncPanel;

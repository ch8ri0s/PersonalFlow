// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function */
import React from 'react';
import {
  X,
  Brain,
  MessageCircle,
  BarChart3,
  Settings,
  Mail,
  CheckCircle,
  XCircle,
  Loader2,
  Calendar,
  Users,
  Building2,
  FileText,
} from 'lucide-react';
import { useTranslation } from '../../hooks';
import { LoadingSpinner } from '../LoadingSpinner';
import AIContextBar from './ui/AIContextBar';
import AIProcessingDashboard from './components/AIProcessingDashboard';
import AIContextualChat from './components/AIContextualChat';
import ResizeHandle from './ui/ResizeHandle';
import ReportInsightsPanel from './panels/ReportInsightsPanel';
import {
  Button,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '../../ui';
import ContactIntelligencePanel from '../ContactIntelligence/ContactIntelligencePanel';
import CompanyIntelligencePanel from './panels/CompanyIntelligencePanel';
// ContactEnhancementPanel removed
import { logger } from '../../utils/logger';
import { createAIContext } from '../../types/aiContext';
import { settingsDirectClient } from '../../ipc/clients';

interface GmailConnectionStatus {
  connected: boolean;
  authenticated?: boolean;
  email?: string;
  error?: string;
}

interface EmailSnippet {
  id: string;
  subject: string;
  from: string;
  date: string;
}

interface CalendarEventPreview {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
}

const PREVIEW_LIMIT = 5;

/**
 * Format a "From" header into a display name.
 * "John Doe <john@example.com>" → "John Doe"
 */
function formatFrom(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*</);
  return match ? match[1].trim() : from;
}

/**
 * Format a date string for display (short relative-ish).
 */
function formatDate(dateStr: string, yesterdayLabel?: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffDays === 0) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    if (diffDays === 1) return yesterdayLabel || 'Yesterday';
    if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

/**
 * Format a calendar event time for display.
 */
function formatEventTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const isTomorrow = d.toDateString() === tomorrow.toDateString();

    const time = d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (isToday) return `Today ${time}`;
    if (isTomorrow) return `Tomorrow ${time}`;
    return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
  } catch {
    return dateStr;
  }
}

const RecentEmailsCard: React.FC<{
  emails: EmailSnippet[];
  loading: boolean;
  error: string | null;
}> = ({ emails, loading, error }) => {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4" aria-hidden="true" />
          {t('aiPanel.recentEmails', { count: emails.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">
              {t('aiPanel.loadingEmails')}
            </span>
          </div>
        ) : error ? (
          <div className="text-center py-3">
            <p className="text-sm text-error-600 dark:text-error-300">
              {error}
            </p>
          </div>
        ) : emails.length > 0 ? (
          <div className="space-y-1">
            {emails.map((email) => (
              <div
                key={email.id}
                className="py-2 border-b border-border last:border-b-0"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground truncate flex-1 mr-2">
                    {formatFrom(email.from)}
                  </p>
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    {formatDate(email.date, t('aiPanel.yesterday'))}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {email.subject}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-4">
            <Mail
              className="h-6 w-6 text-muted-foreground mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.noRecentEmails')}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

const UpcomingEventsCard: React.FC<{
  events: CalendarEventPreview[];
  loading: boolean;
  error: string | null;
}> = ({ events, loading, error }) => {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Calendar className="h-4 w-4" aria-hidden="true" />
          {t('aiPanel.upcomingEvents', { count: events.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">
              {t('aiPanel.loadingEvents')}
            </span>
          </div>
        ) : error ? (
          <div className="text-center py-3">
            <p className="text-sm text-warning-600 dark:text-warning-400">
              {error}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('aiPanel.calendarReconnectHint')}
            </p>
          </div>
        ) : events.length > 0 ? (
          <div className="space-y-1">
            {events.map((event) => (
              <div
                key={event.id}
                className="py-2 border-b border-border last:border-b-0"
              >
                <p className="text-sm font-medium text-foreground truncate">
                  {event.summary}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    {formatEventTime(event.start)}
                  </span>
                  {event.location && (
                    <span className="text-[11px] text-muted-foreground truncate">
                      · {event.location}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-4">
            <Calendar
              className="h-6 w-6 text-muted-foreground mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.noUpcomingEvents')}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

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

interface AIAssistantPanelProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  selectedData?: any;
  onWidthChange?: (width: number) => void;
}

type AIMode =
  | 'chat'
  | 'processing'
  | 'insights'
  | 'gmail-sync'
  | 'contact-intelligence'
  | 'contact-enhancement'
  | 'company-intelligence'
  | 'report-insights';

const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  isOpen,
  onClose,
  currentPage,
  selectedData,
  onWidthChange,
}) => {
  const { t } = useTranslation();
  const [activeMode, setActiveMode] = React.useState<AIMode>('chat');
  const [panelWidth, setPanelWidth] = React.useState(384); // Default width (w-96)

  // Load panel width from settings on mount
  React.useEffect(() => {
    const loadPanelWidth = async () => {
      try {
        const result = await settingsDirectClient.get('aiAssistantPanelWidth');
        if (result?.success && result.data?.value) {
          const width = parseInt(String(result.data.value), 10);
          if (!isNaN(width) && width >= 320 && width <= 600) {
            setPanelWidth(width);
          }
        }
      } catch (error) {
        logger.warn('Failed to load AI panel width from settings:', {
          error: String(error),
        });
      }
    };

    if (isOpen) {
      loadPanelWidth();
    }
  }, [isOpen]);

  // Save panel width to settings
  const savePanelWidth = async (width: number) => {
    try {
      await settingsDirectClient.set('aiAssistantPanelWidth', width.toString());
    } catch (error) {
      logger.warn('Failed to save AI panel width to settings:', {
        error: String(error),
      });
    }
  };

  const debounceTimerRef =
    React.useRef<ReturnType<typeof setTimeout>>(undefined);

  // Clean up debounce timer on unmount
  React.useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleResize = (newWidth: number) => {
    setPanelWidth(newWidth);
    onWidthChange?.(newWidth);
    // Debounce the settings save to avoid too many writes
    clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      savePanelWidth(newWidth);
    }, 300);
  };

  // Determine panel behavior based on current page
  const getPanelConfig = () => {
    switch (currentPage) {
      case 'dashboard':
      case 'home':
        return {
          title: t('aiPanel.titleDataAssistant'),
          subtitle: t('aiPanel.subtitleDataAssistant'),
          icon: MessageCircle,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat', 'insights'] as AIMode[],
        };
      case 'contacts':
        return {
          title: t('aiPanel.titleContactManagement'),
          subtitle: selectedData
            ? t('aiPanel.subtitleManaging', { name: selectedData.name })
            : t('aiPanel.subtitleContactTools'),
          icon: Users,
          defaultMode: 'contact-intelligence' as AIMode,
          availableModes: ['contact-intelligence'] as AIMode[],
        };
      case 'contact-detail':
        return {
          title: t('aiPanel.titleContactIntelligence'),
          subtitle: selectedData
            ? t('aiPanel.subtitleContactInsights', { name: selectedData.name })
            : t('aiPanel.subtitleContactAI'),
          icon: Brain,
          defaultMode: 'contact-intelligence' as AIMode,
          availableModes: ['contact-intelligence'] as AIMode[],
        };
      case 'companies':
        return {
          title: t('aiPanel.titleCompanyIntelligence'),
          subtitle: t('aiPanel.subtitleCompanyIntelligence'),
          icon: Building2,
          defaultMode: 'company-intelligence' as AIMode,
          availableModes: [
            'company-intelligence',
            'chat',
            'insights',
          ] as AIMode[],
        };
      case 'network':
        return {
          title: t('aiPanel.titleNetworkInsights'),
          subtitle: selectedData
            ? t('aiPanel.subtitleNetworkAnalysis', {
                name: selectedData.name || 'current network',
              })
            : t('aiPanel.subtitleNetworkDefault'),
          icon: FileText,
          defaultMode: 'report-insights' as AIMode,
          availableModes: ['report-insights', 'insights', 'chat'] as AIMode[],
        };
      case 'settings':
        return {
          title: t('aiPanel.titleAIConfig'),
          subtitle: t('aiPanel.subtitleAIConfig'),
          icon: Settings,
          defaultMode: 'gmail-sync' as AIMode,
          availableModes: ['gmail-sync', 'chat'] as AIMode[],
        };
      default:
        return {
          title: t('aiPanel.titleAIAssistant'),
          subtitle: t('aiPanel.subtitleAIAssistant'),
          icon: Brain,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat'] as AIMode[],
        };
    }
  };

  const config = getPanelConfig();

  // Set default mode when page changes
  React.useEffect(() => {
    setActiveMode(config.defaultMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only reset mode when page changes
  }, [currentPage]);

  if (!isOpen) {
    return null;
  }

  const renderModeButtons = () => {
    const modes = [
      {
        key: 'contact-intelligence',
        label: t('aiPanel.modeIntelligence'),
        icon: Users,
      },
      {
        key: 'contact-enhancement',
        label: t('aiPanel.modeEnhancement'),
        icon: Brain,
      },
      {
        key: 'company-intelligence',
        label: t('aiPanel.modeCompanies'),
        icon: Building2,
      },
      {
        key: 'report-insights',
        label: t('aiPanel.modeNetwork'),
        icon: FileText,
      },
      { key: 'gmail-sync', label: t('aiPanel.modeGmailSync'), icon: Mail },
      { key: 'chat', label: t('aiPanel.modeChat'), icon: MessageCircle },
      { key: 'processing', label: t('aiPanel.modeProcessing'), icon: Brain },
      { key: 'insights', label: t('aiPanel.modeInsights'), icon: BarChart3 },
    ];

    return (
      <div className="flex space-x-1">
        {modes
          .filter((mode) => config.availableModes.includes(mode.key as AIMode))
          .map((mode) => {
            const Icon = mode.icon;
            return (
              <button
                key={mode.key}
                onClick={() => setActiveMode(mode.key as AIMode)}
                className={`
                  flex items-center space-x-1 px-3 py-1.5 rounded-md text-sm font-medium transition-colors
                  ${
                    activeMode === mode.key
                      ? 'bg-action-accent text-action-primary'
                      : 'text-muted-foreground hover:text-foreground hover:bg-action-accent/50'
                  }
                `}
              >
                <Icon className="w-4 h-4" />
                <span>{mode.label}</span>
              </button>
            );
          })}
      </div>
    );
  };

  const renderContent = () => {
    switch (activeMode) {
      case 'contact-intelligence':
      case 'contact-enhancement':
        return (
          <ContactIntelligencePanel selectedContactId={selectedData?.id} />
        );
      case 'company-intelligence':
        return <CompanyIntelligencePanel />;
      case 'report-insights':
        return (
          <ReportInsightsPanel
            contextData={
              currentPage === 'network'
                ? (createAIContext(
                    'network',
                    selectedData ? [selectedData] : [],
                    'detail',
                    ['viewing'],
                    {
                      reportType: selectedData?.type,
                      dateRange: selectedData?.dateRange,
                      metrics: selectedData?.metrics,
                    }
                  ) as any)
                : undefined
            }
            currentReport={selectedData}
          />
        );
      case 'gmail-sync':
        return <GmailSyncPanel />;
      case 'chat':
        return (
          <AIContextualChat
            currentPage={currentPage}
            selectedData={selectedData}
          />
        );
      case 'processing':
        return (
          <AIProcessingDashboard
            currentPage={currentPage}
            selectedData={selectedData}
          />
        );
      case 'insights':
        return (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <BarChart3
                className="w-12 h-12 mx-auto mb-2 opacity-50"
                aria-hidden="true"
              />
              <p>{t('aiPanel.insightsComingSoon')}</p>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="fixed right-0 top-0 h-full bg-background border-l border-border shadow-lg z-40 flex flex-col"
      style={{ width: `${panelWidth}px` }}
    >
      {/* Resize Handle */}
      <ResizeHandle
        onResize={handleResize}
        minWidth={320}
        maxWidth={600}
        initialWidth={panelWidth}
      />
      {/* Header */}
      <div className="flex-shrink-0 border-b border-border p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <config.icon
              className="w-5 h-5 text-action-primary"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold text-foreground">
              {config.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label={t('aiPanel.closePanel')}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-action-accent/50 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Selection */}
        {config.availableModes.length > 1 && (
          <>
            <p className="text-sm text-muted-foreground mb-3 mt-3">
              {config.subtitle}
            </p>
            {renderModeButtons()}
          </>
        )}
      </div>

      {/* Context Bar */}
      {activeMode !== 'contact-intelligence' && (
        <AIContextBar
          currentPage={currentPage}
          selectedData={selectedData}
          activeMode={activeMode}
        />
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {renderContent()}
      </div>
    </div>
  );
};

export default AIAssistantPanel;

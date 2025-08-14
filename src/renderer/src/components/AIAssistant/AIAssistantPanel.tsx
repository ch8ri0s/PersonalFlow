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
  Clock,
  FileText,
} from 'lucide-react';
import AIContextBar from './ui/AIContextBar';
import AIProcessingDashboard from './components/AIProcessingDashboard';
import AIContextualChat from './components/AIContextualChat';
import ResizeHandle from './ui/ResizeHandle';
import ReminderIntelligencePanel from './panels/ReminderIntelligencePanel';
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

interface GmailConnectionStatus {
  connected: boolean;
  email?: string;
  lastSync?: Date;
  error?: string;
}

interface GmailMessage {
  id: string;
  from: string;
  subject: string;
  date: Date;
  snippet: string;
}

interface GmailEvent {
  id: string;
  summary: string;
  start: Date;
  end: Date;
  attendees: string[];
}

const GmailSyncPanel: React.FC = () => {
  const [connectionStatus, setConnectionStatus] =
    React.useState<GmailConnectionStatus>({ connected: false });
  const [isLoading, setIsLoading] = React.useState(true);
  const [recentMessages, setRecentMessages] = React.useState<GmailMessage[]>(
    []
  );
  const [recentEvents, setRecentEvents] = React.useState<GmailEvent[]>([]);
  const [isSyncing, setIsSyncing] = React.useState(false);

  const checkConnectionStatus = React.useCallback(async () => {
    try {
      setIsLoading(true);
      const api = window.api as any;
      const response = await api.invoke('gmail:getConnectionStatus');

      // Handle the wrapped response format
      if (response.success && response.data) {
        setConnectionStatus(response.data);

        if (response.data.connected) {
          await loadRecentData();
        }
      } else {
        // Handle error response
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

  React.useEffect(() => {
    checkConnectionStatus();
  }, [checkConnectionStatus]);

  const loadRecentData = async () => {
    try {
      const api = window.api as any;
      const response = await api.invoke('gmail:getSyncData', 10);

      // Handle the wrapped response format
      if (response.success && response.data) {
        const data = response.data;
        setRecentMessages(data.recentMessages || []);
        setRecentEvents(data.recentEvents || []);
        setConnectionStatus(data.connectionStatus);
      } else {
        logger.error('Failed to load Gmail sync data:', response.error);
      }
    } catch (error) {
      logger.error('Error loading recent Gmail data:', {
        error: String(error),
      });
    }
  };

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      const api = window.api as any;
      const response = await api.invoke('gmail:getSyncData', 10);

      // Handle the wrapped response format
      if (response.success && response.data) {
        const data = response.data;
        setRecentMessages(data.recentMessages || []);
        setRecentEvents(data.recentEvents || []);
        setConnectionStatus(data.connectionStatus);
        logger.info('[Gmail Sync] Manual sync completed successfully');
      } else {
        logger.error('Manual sync failed:', response.error);
      }
    } catch (error) {
      logger.error('Error during manual sync:', { error: String(error) });
    } finally {
      setIsSyncing(false);
    }
  };

  const formatDate = (date: Date | string) => {
    const d = new Date(date);
    return (
      d.toLocaleDateString() +
      ' ' +
      d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-6">
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        <span>Loading Gmail integration...</span>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      {/* Connection Status */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5" />
          <span className="font-medium">Gmail Integration</span>
          {connectionStatus.connected ? (
            <Badge
              variant="default"
              className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
            >
              <CheckCircle className="h-3 w-3 mr-1" />
              Connected
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200"
            >
              <XCircle className="h-3 w-3 mr-1" />
              Disconnected
            </Badge>
          )}
        </div>

        {connectionStatus.connected && (
          <Button onClick={handleSync} disabled={isSyncing} size="sm">
            {isSyncing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Syncing...
              </>
            ) : (
              'Sync Now'
            )}
          </Button>
        )}
      </div>

      {connectionStatus.connected ? (
        <div className="space-y-4">
          {connectionStatus.email && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Connected as:{' '}
              <span className="font-medium">{connectionStatus.email}</span>
            </p>
          )}

          {/* Recent Messages */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4" />
                Recent Messages ({recentMessages.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentMessages.length > 0 ? (
                <div className="space-y-3 max-h-40 overflow-y-auto">
                  {recentMessages.slice(0, 5).map((message) => (
                    <div
                      key={message.id}
                      className="border-b border-gray-200 dark:border-gray-700 pb-2 last:border-b-0"
                    >
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {message.from}
                      </p>
                      <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
                        {message.subject}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500">
                        {formatDate(message.date)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No recent messages found
                </p>
              )}
            </CardContent>
          </Card>

          {/* Recent Calendar Events */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Calendar className="h-4 w-4" />
                Recent Events ({recentEvents.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentEvents.length > 0 ? (
                <div className="space-y-3 max-h-40 overflow-y-auto">
                  {recentEvents.slice(0, 5).map((event) => (
                    <div
                      key={event.id}
                      className="border-b border-gray-200 dark:border-gray-700 pb-2 last:border-b-0"
                    >
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {event.summary}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500">
                        {formatDate(event.start)}
                      </p>
                      {event.attendees.length > 0 && (
                        <p className="text-xs text-gray-500 dark:text-gray-500">
                          {event.attendees.length} attendee
                          {event.attendees.length !== 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No recent events found
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="text-center p-6 space-y-4">
          <XCircle className="h-12 w-12 mx-auto text-gray-400" />
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Gmail Not Connected
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Go to Settings → Integrations → Gmail to connect your account
            </p>
          </div>
          {connectionStatus.error && (
            <div className="bg-red-50 dark:bg-red-950 p-3 rounded-lg">
              <p className="text-sm text-red-700 dark:text-red-300">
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
  | 'reminder-intelligence'
  | 'report-insights';

const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  isOpen,
  onClose,
  currentPage,
  selectedData,
  onWidthChange,
}) => {
  const [activeMode, setActiveMode] = React.useState<AIMode>('chat');
  const [panelWidth, setPanelWidth] = React.useState(384); // Default width (w-96)

  // Load panel width from settings on mount
  React.useEffect(() => {
    const loadPanelWidth = async () => {
      try {
        const api = window.api as any;
        if (api && typeof api.getSettings === 'function') {
          const settings = await api.getSettings();
          const savedWidth = settings?.aiAssistantPanelWidth;
          if (savedWidth && typeof savedWidth === 'number') {
            setPanelWidth(savedWidth);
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
      const api = window.api as any;
      if (api && typeof api.saveSettings === 'function') {
        await api.saveSettings({ aiAssistantPanelWidth: width });
      }
    } catch (error) {
      logger.warn('Failed to save AI panel width to settings:', {
        error: String(error),
      });
    }
  };

  const handleResize = (newWidth: number) => {
    setPanelWidth(newWidth);
    onWidthChange?.(newWidth);
    // Debounce the settings save to avoid too many writes
    const debounceTimer = setTimeout(() => {
      savePanelWidth(newWidth);
    }, 300);

    return () => clearTimeout(debounceTimer);
  };

  // Determine panel behavior based on current page
  const getPanelConfig = () => {
    switch (currentPage) {
      case 'dashboard':
      case 'home':
        return {
          title: 'AI Data Assistant',
          subtitle: 'Explore and analyze your CRM data',
          icon: MessageCircle,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat', 'insights'] as AIMode[],
        };
      case 'contacts':
        return {
          title: 'Contact Management',
          subtitle: selectedData
            ? `Managing ${selectedData.name}`
            : 'Contact management tools',
          icon: Users,
          defaultMode: 'contact-intelligence' as AIMode,
          availableModes: ['contact-intelligence'] as AIMode[],
        };
      case 'contact-detail':
        return {
          title: 'Contact Intelligence',
          subtitle: selectedData
            ? `AI insights for ${selectedData.name}`
            : 'Contact AI insights and enhancement',
          icon: Brain,
          defaultMode: 'contact-intelligence' as AIMode,
          availableModes: ['contact-intelligence'] as AIMode[],
        };
      case 'companies':
        return {
          title: 'Company Intelligence',
          subtitle: 'AI-powered company analysis and insights',
          icon: Building2,
          defaultMode: 'company-intelligence' as AIMode,
          availableModes: [
            'company-intelligence',
            'chat',
            'insights',
          ] as AIMode[],
        };
      case 'reminders':
        return {
          title: 'Reminder Intelligence',
          subtitle: selectedData
            ? `Smart suggestions for ${selectedData.title || 'selected reminder'}`
            : 'AI-powered reminder management and suggestions',
          icon: Clock,
          defaultMode: 'reminder-intelligence' as AIMode,
          availableModes: ['reminder-intelligence', 'chat'] as AIMode[],
        };
      case 'network':
        return {
          title: 'Network Insights',
          subtitle: selectedData
            ? `AI analysis for ${selectedData.name || 'current network'}`
            : 'Intelligent network analysis and recommendations',
          icon: FileText,
          defaultMode: 'report-insights' as AIMode,
          availableModes: ['report-insights', 'insights', 'chat'] as AIMode[],
        };
      case 'settings':
        return {
          title: 'AI Configuration',
          subtitle: 'Configure AI settings and Gmail sync',
          icon: Settings,
          defaultMode: 'gmail-sync' as AIMode,
          availableModes: ['gmail-sync', 'chat'] as AIMode[],
        };
      default:
        return {
          title: 'AI Assistant',
          subtitle: 'AI-powered insights and analysis',
          icon: Brain,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat'] as AIMode[],
        };
    }
  };

  const config = getPanelConfig();

  // Set default mode when page changes
  React.useEffect(() => {
    if (config.availableModes.includes(config.defaultMode)) {
      setActiveMode(config.defaultMode);
    }
  }, [currentPage, config.defaultMode, config.availableModes]);

  if (!isOpen) {
    return null;
  }

  const renderModeButtons = () => {
    const modes = [
      { key: 'contact-intelligence', label: 'Intelligence', icon: Users },
      { key: 'contact-enhancement', label: 'Enhancement', icon: Brain },
      { key: 'company-intelligence', label: 'Companies', icon: Building2 },
      { key: 'reminder-intelligence', label: 'Reminders', icon: Clock },
      { key: 'report-insights', label: 'Network', icon: FileText },
      { key: 'gmail-sync', label: 'Gmail Sync', icon: Mail },
      { key: 'chat', label: 'Chat', icon: MessageCircle },
      { key: 'processing', label: 'Processing', icon: Brain },
      { key: 'insights', label: 'Insights', icon: BarChart3 },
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
                      ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]'
                      : 'text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] hover:text-[var(--color-gray-900)] dark:hover:text-[var(--color-gray-200)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20'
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
        return (
          <ContactIntelligencePanel selectedContactId={selectedData?.id} />
        );
      case 'contact-enhancement':
        return (
          <ContactIntelligencePanel selectedContactId={selectedData?.id} />
        );
      case 'company-intelligence':
        return <CompanyIntelligencePanel />;
      case 'reminder-intelligence':
        return (
          <ReminderIntelligencePanel
            contextData={
              currentPage === 'reminders'
                ? (createAIContext(
                    'reminders',
                    selectedData ? [selectedData] : [],
                    'list',
                    ['viewing'],
                    {
                      totalReminders: 0,
                      upcomingCount: 0,
                      overdueCount: 0,
                    }
                  ) as any)
                : undefined
            }
            selectedReminderId={selectedData?.id}
          />
        );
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
          <div className="flex-1 flex items-center justify-center text-gray-500 dark:text-gray-400">
            <div className="text-center">
              <BarChart3 className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p>Insights view coming soon</p>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="fixed right-0 top-0 h-full bg-[var(--surface-default)] border-l border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] shadow-lg z-40 flex flex-col"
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
      <div className="flex-shrink-0 border-b border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <config.icon className="w-5 h-5 text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]" />
            <h2 className="text-lg font-semibold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              {config.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--color-gray-400)] hover:text-[var(--color-gray-600)] dark:hover:text-[var(--color-gray-300)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Selection */}
        {config.availableModes.length > 1 && (
          <>
            <p className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3 mt-3">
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

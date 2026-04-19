// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  X,
  Brain,
  MessageCircle,
  BarChart3,
  Settings,
  Mail,
  Users,
  Building2,
  FileText,
} from 'lucide-react';
import { useTranslation } from '../../hooks';
import AIContextBar from './ui/AIContextBar';
import AIProcessingDashboard from './components/AIProcessingDashboard';
import AIContextualChat from './components/AIContextualChat';
import ResizeHandle from './ui/ResizeHandle';
import ReportInsightsPanel from './panels/ReportInsightsPanel';
import ContactIntelligencePanel from '../ContactIntelligence/ContactIntelligencePanel';
import CompanyIntelligencePanel from './panels/CompanyIntelligencePanel';
import GmailSyncPanel from './GmailSyncPanel';
import { logger } from '../../utils/logger';
import { createAIContext } from '../../types/aiContext';
import { settingsDirectClient } from '../../ipc/clients';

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

// eslint-disable-next-line max-lines-per-function -- panel orchestrator with mode routing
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

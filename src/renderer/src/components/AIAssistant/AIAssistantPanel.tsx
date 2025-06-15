import React from 'react';
import { X, Brain, MessageCircle, BarChart3, Settings } from 'lucide-react';
import AIContextBar from './AIContextBar';
import AIProcessingDashboard from './AIProcessingDashboard';
import AIContextualChat from './AIContextualChat';
import ResizeHandle from './ResizeHandle';

interface AIAssistantPanelProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  selectedData?: any;
  onWidthChange?: (width: number) => void;
}

type AIMode = 'chat' | 'processing' | 'insights';

const AIAssistantPanel: React.FC<AIAssistantPanelProps> = ({
  isOpen,
  onClose,
  currentPage,
  selectedData,
  onWidthChange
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
        console.warn('Failed to load AI panel width from settings:', error);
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
      console.warn('Failed to save AI panel width to settings:', error);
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
          availableModes: ['chat', 'insights'] as AIMode[]
        };
      case 'contacts':
        return {
          title: 'Contact Intelligence',
          subtitle: selectedData ? `Analysis for ${selectedData.name}` : 'Select a contact for AI insights',
          icon: Brain,
          defaultMode: 'processing' as AIMode,
          availableModes: ['processing', 'chat', 'insights'] as AIMode[]
        };
      case 'companies':
        return {
          title: 'Company Intelligence',
          subtitle: selectedData ? `Analysis for ${selectedData.name}` : 'Select a company for AI insights',
          icon: BarChart3,
          defaultMode: 'processing' as AIMode,
          availableModes: ['processing', 'chat', 'insights'] as AIMode[]
        };
      case 'settings':
        return {
          title: 'AI Configuration',
          subtitle: 'Configure AI settings and preferences',
          icon: Settings,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat'] as AIMode[]
        };
      default:
        return {
          title: 'AI Assistant',
          subtitle: 'AI-powered insights and analysis',
          icon: Brain,
          defaultMode: 'chat' as AIMode,
          availableModes: ['chat'] as AIMode[]
        };
    }
  };

  const config = getPanelConfig();

  // Set default mode when page changes
  React.useEffect(() => {
    if (config.availableModes.includes(config.defaultMode)) {
      setActiveMode(config.defaultMode);
    }
  }, [currentPage, config.defaultMode]);

  if (!isOpen) {
    return null;
  }

  const renderModeButtons = () => {
    const modes = [
      { key: 'chat', label: 'Chat', icon: MessageCircle },
      { key: 'processing', label: 'Processing', icon: Brain },
      { key: 'insights', label: 'Insights', icon: BarChart3 }
    ];

    return (
      <div className="flex space-x-1">
        {modes
          .filter(mode => config.availableModes.includes(mode.key as AIMode))
          .map(mode => {
            const Icon = mode.icon;
            return (
              <button
                key={mode.key}
                onClick={() => setActiveMode(mode.key as AIMode)}
                className={`
                  flex items-center space-x-1 px-3 py-1.5 rounded-md text-sm font-medium transition-colors
                  ${activeMode === mode.key
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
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
      className="fixed right-0 top-0 h-full bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 shadow-lg z-40 flex flex-col"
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
      <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <config.icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              {config.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
          {config.subtitle}
        </p>

        {/* Mode Selection */}
        {config.availableModes.length > 1 && renderModeButtons()}
      </div>

      {/* Context Bar */}
      <AIContextBar
        currentPage={currentPage}
        selectedData={selectedData}
        activeMode={activeMode}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {renderContent()}
      </div>
    </div>
  );
};

export default AIAssistantPanel;
/**
 * useSettingsLogic - Business logic hook for Settings page
 * Manages all settings state and operations
 */

import { useState, useCallback, useEffect } from 'react';
import { Mail, Linkedin, User } from 'lucide-react';
import { useSettings, Message } from '../../hooks/app/useSettings';
import { useIntegrationStatus } from '../../hooks/app/useIntegrationStatus';
import { useSettingsSearch } from '../../hooks/useSettingsSearch';
import { usePostHogAnalytics } from '../../hooks/usePostHogAnalytics';
import { logger } from '../../utils/logger';
import type {
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';
import type { PromptCategory } from '../../components/settings/modals/PromptManagementModal';

export interface SettingsTab {
  id: string;
  label: string;
  icon: string;
  searchTerms: string[];
}

// Default AI prompts configuration
const DEFAULT_PROMPTS: PromptCategory[] = [
  {
    name: 'Contact Enhancement',
    description: 'Prompts for enriching contact information',
    prompts: {
      linkedin_profile: {
        name: 'LinkedIn Profile Analysis',
        description: 'Extract structured data from LinkedIn profiles',
        version: '1.0.0',
        template:
          'Analyze the following LinkedIn profile and extract: name, job title, company, location, skills, and summary. Format the output as JSON.',
      },
      company_research: {
        name: 'Company Research',
        description: 'Research company information',
        version: '1.0.0',
        template:
          'Research the following company and provide: industry, size, founded year, headquarters, and key products/services. Format as JSON.',
      },
    },
  },
  {
    name: 'Communication',
    description: 'Prompts for drafting communications',
    prompts: {
      email_draft: {
        name: 'Email Draft',
        description: 'Generate professional email drafts',
        version: '1.0.0',
        template:
          'Draft a professional email with the following details: [Purpose], [Tone], [Key Points]. Keep it concise and action-oriented.',
      },
      follow_up: {
        name: 'Follow-up Message',
        description: 'Generate follow-up messages',
        version: '1.0.0',
        template:
          'Create a follow-up message referencing: [Previous Interaction], [Next Steps]. Keep it friendly and professional.',
      },
    },
  },
];

// Helper function to create integration services
const createIntegrationServices = (
  gmailStatus: any,
  linkedinStatus: any,
  macContactsStatus: any
): IntegrationService[] => {
  const services: IntegrationService[] = [
    {
      id: 'gmail',
      name: 'Gmail',
      icon: Mail,
      description: 'Sync contacts and emails',
      status: gmailStatus || { connected: false },
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      icon: Linkedin,
      description: 'Import LinkedIn connections',
      status: linkedinStatus || { connected: false },
    },
  ];

  if ((window as any).electron?.platform === 'darwin') {
    services.push({
      id: 'macContacts',
      name: 'Apple Contacts',
      icon: User,
      description: 'Sync with Apple Contacts app',
      status: macContactsStatus || { connected: false },
    });
  }

  return services;
};

export interface UseSettingsLogicReturn {
  // State
  activeTab: string;
  showPromptModal: boolean;
  selectedPromptCategory: string | null;

  // Settings data
  settings: any;
  isLoading: boolean;
  isSaving: boolean;
  saveMessage: Message | null;

  // Integration status
  gmailStatus: any;
  linkedinStatus: any;
  macContactsStatus: any;

  // Handlers
  setActiveTab: (tab: string) => void;
  setShowPromptModal: (show: boolean) => void;
  setSelectedPromptCategory: (category: string | null) => void;
  updateSetting: (key: string, value: any) => void;
  connectIntegration: (service: string) => void;
  disconnectIntegration: (service: string) => void;
  showMessage: (type: 'success' | 'error' | 'info', message: string) => void;

  // Search
  searchQuery: string;
  searchResults: any[];
  handleSearch: (query: string) => void;

  // Theme
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;

  // Integration services
  integrationServices: IntegrationService[];
  integrationActions: IntegrationActions;

  // Prompt management
  availablePrompts: PromptCategory[];
  handleSavePrompt: (
    category: string,
    key: string,
    template: string
  ) => Promise<void>;
  handleResetPrompts: () => Promise<void>;
}

// eslint-disable-next-line max-lines-per-function
export function useSettingsLogic(
  themeMode: 'light' | 'dark' | 'system',
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void
): UseSettingsLogicReturn {
  const {
    settings,
    isLoading,
    isSaving,
    saveMessage,
    updateSetting,
    showMessage,
  } = useSettings();

  const {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  } = useIntegrationStatus();

  const { searchQuery, searchResults, handleSearch } = useSettingsSearch();
  const { trackEvent } = usePostHogAnalytics();

  // Local state
  const [activeTab, setActiveTab] = useState<string>('general');
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [selectedPromptCategory, setSelectedPromptCategory] = useState<
    string | null
  >(null);
  const [availablePrompts, setAvailablePrompts] =
    useState<PromptCategory[]>(DEFAULT_PROMPTS);

  // Load integration statuses on mount
  useEffect(() => {
    loadAllStatuses();
  }, [loadAllStatuses]);

  // Track tab changes
  useEffect(() => {
    if (activeTab) {
      trackEvent('settings_tab_viewed', { tab: activeTab });
    }
  }, [activeTab, trackEvent]);

  // Handle search navigation
  useEffect(() => {
    if (searchResults.length > 0 && (searchResults[0] as any)?.section) {
      const tabMapping: Record<string, string> = {
        General: 'general',
        Privacy: 'privacy',
        Integrations: 'integrations',
        'AI Assistant': 'ai',
        Sync: 'sync',
      };
      const targetTab = tabMapping[(searchResults[0] as any).section];
      if (targetTab && targetTab !== activeTab) {
        setActiveTab(targetTab);
      }
    }
  }, [searchResults, activeTab]);

  // Integration services configuration
  const integrationServices = createIntegrationServices(
    gmailStatus,
    linkedinStatus,
    macContactsStatus
  );

  const integrationActions: IntegrationActions = {
    onConnect: async (serviceId: string) => {
      await connectIntegration(serviceId);
    },
    onDisconnect: async (serviceId: string) => {
      await disconnectIntegration(serviceId);
    },
    onRefresh: async (serviceId: string) => {
      logger.info('Refreshing integration:', { serviceId });
      await refreshIntegration(serviceId);
    },
  };

  const handleTabChange = useCallback(
    (tab: string) => {
      setActiveTab(tab);
      trackEvent('settings_tab_changed', { from: activeTab, to: tab });
    },
    [activeTab, trackEvent]
  );

  const handleUpdateSetting = useCallback(
    (key: string, value: any) => {
      logger.info('Updating setting', { key, value } as Record<string, any>);
      updateSetting(key as keyof typeof settings, value);
      trackEvent('setting_changed', { setting: key, value });
    },
    [updateSetting, trackEvent]
  );

  const handleThemeModeChange = useCallback(
    (mode: 'light' | 'dark' | 'system') => {
      setThemeMode(mode);
      trackEvent('theme_changed', { theme: mode });
    },
    [setThemeMode, trackEvent]
  );

  // Prompt management functions
  const handleSavePrompt = useCallback(
    async (category: string, key: string, template: string) => {
      try {
        // Save to settings via IPC
        const result = await window.kg.invoke('kg:settings:update', {
          [`ai_prompts_${category}_${key}`]: template,
        });

        if (result.success) {
          // Update local state
          setAvailablePrompts((prev) => {
            // eslint-disable-next-line max-nested-callbacks
            return prev.map((cat) => {
              if (cat.name === category) {
                return {
                  ...cat,
                  prompts: {
                    ...cat.prompts,
                    [key]: {
                      ...cat.prompts[key],
                      template,
                    },
                  },
                };
              }
              return cat;
            });
          });

          trackEvent('prompt_saved', { category, key });
        } else {
          throw new Error(result.error || 'Failed to save prompt');
        }
      } catch (error) {
        logger.error('Failed to save prompt:', error as Record<string, any>);
        throw error;
      }
    },
    [trackEvent]
  );

  const handleResetPrompts = useCallback(async () => {
    try {
      // Reset to defaults via IPC (delete custom prompt settings)
      const result = await window.kg.invoke('kg:settings:update', {
        ai_prompts_reset: true,
      });

      if (result.success) {
        // Reset local state to defaults
        setAvailablePrompts(DEFAULT_PROMPTS);
        trackEvent('prompts_reset');
        showMessage('success', 'Prompts reset to defaults successfully');
      } else {
        throw new Error(result.error || 'Failed to reset prompts');
      }
    } catch (error) {
      logger.error('Failed to reset prompts:', error as Record<string, any>);
      showMessage('error', 'Failed to reset prompts');
      throw error;
    }
  }, [trackEvent, showMessage]);

  return {
    // State
    activeTab,
    showPromptModal,
    selectedPromptCategory,

    // Settings data
    settings,
    isLoading,
    isSaving,
    saveMessage,

    // Integration status
    gmailStatus,
    linkedinStatus,
    macContactsStatus,

    // Handlers
    setActiveTab: handleTabChange,
    setShowPromptModal,
    setSelectedPromptCategory,
    updateSetting: handleUpdateSetting,
    connectIntegration,
    disconnectIntegration,
    showMessage,

    // Search
    searchQuery,
    searchResults,
    handleSearch,

    // Theme
    themeMode,
    setThemeMode: handleThemeModeChange,

    // Integration services
    integrationServices,
    integrationActions,

    // Prompt management
    availablePrompts,
    handleSavePrompt,
    handleResetPrompts,
  };
}

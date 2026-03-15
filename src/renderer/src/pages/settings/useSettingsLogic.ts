// SPDX-License-Identifier: EUPL-1.2
/**
 * useSettingsLogic - Business logic hook for Settings page
 * Manages all settings state and operations
 */

import { useState, useCallback, useEffect } from 'react';
import { Mail, Linkedin, User } from 'lucide-react';
import {
  useSettings,
  useIntegrationStatus,
  useSettingsSearch,
  useTranslation,
} from '../../hooks';
import type { Message } from '../../hooks/app/useSettings';
import { logger } from '../../utils/logger';
import type {
  IntegrationStatus,
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';
import type { PromptCategory } from '../../components/settings/modals/PromptManagementModal';
import type { Settings } from '../../hooks/app/useSettings';
import { updatePromptInCategory } from './helpers/promptHelpers';

export interface SettingsTab {
  id: string;
  label: string;
  icon: string;
  searchTerms: string[];
}

/**
 * Static registry of searchable settings items.
 * Each item maps to a tab so the search can auto-navigate.
 */
const SETTINGS_ITEMS = [
  // General tab
  {
    id: 'theme',
    title: 'Theme',
    description: 'Light, dark, or system theme',
    keywords: ['appearance', 'dark mode', 'light mode', 'color'],
    tabId: 'general',
  },
  {
    id: 'language',
    title: 'Language',
    description: 'Display language',
    keywords: ['locale', 'english', 'french', 'français'],
    tabId: 'general',
  },
  {
    id: 'display-density',
    title: 'Display Density',
    description: 'Spacing between interface elements',
    keywords: ['compact', 'comfortable', 'spacing'],
    tabId: 'general',
  },
  {
    id: 'pagination',
    title: 'Table Pagination',
    description: 'Items per page in tables',
    keywords: ['page size', 'rows', 'contacts per page'],
    tabId: 'general',
  },
  {
    id: 'auto-update',
    title: 'Auto Update',
    description: 'Automatic application updates',
    keywords: ['update', 'version'],
    tabId: 'general',
  },
  // Profile tab
  {
    id: 'profile-name',
    title: 'Display Name',
    description: 'Your profile name',
    keywords: ['name', 'user', 'identity'],
    tabId: 'profile',
  },
  {
    id: 'profile-email',
    title: 'Email',
    description: 'Your profile email',
    keywords: ['email', 'address'],
    tabId: 'profile',
  },
  {
    id: 'profile-avatar',
    title: 'Avatar',
    description: 'Profile picture',
    keywords: ['photo', 'image', 'picture'],
    tabId: 'profile',
  },
  // Privacy tab
  {
    id: 'data-storage',
    title: 'Data Storage',
    description: 'Local data storage settings',
    keywords: ['database', 'local', 'storage'],
    tabId: 'privacy',
  },
  {
    id: 'consent',
    title: 'Consent Management',
    description: 'Integration consent controls',
    keywords: ['permission', 'access', 'integration consent'],
    tabId: 'privacy',
  },
  {
    id: 'telemetry',
    title: 'Telemetry',
    description: 'Analytics and telemetry settings',
    keywords: ['analytics', 'tracking', 'usage data'],
    tabId: 'privacy',
  },
  {
    id: 'audit-log',
    title: 'Audit Log',
    description: 'Activity audit log',
    keywords: ['log', 'history', 'activity'],
    tabId: 'privacy',
  },
  // Integrations tab
  {
    id: 'gmail',
    title: 'Gmail',
    description: 'Gmail integration',
    keywords: ['email', 'google', 'mail'],
    tabId: 'integrations',
  },
  {
    id: 'linkedin',
    title: 'LinkedIn',
    description: 'LinkedIn integration',
    keywords: ['social', 'professional', 'network'],
    tabId: 'integrations',
  },
  {
    id: 'apple-contacts',
    title: 'Apple Contacts',
    description: 'macOS Contacts sync',
    keywords: ['mac', 'contacts', 'sync', 'import'],
    tabId: 'integrations',
  },
  // AI tab
  {
    id: 'ai-model',
    title: 'AI Model',
    description: 'AI model selection',
    keywords: ['model', 'provider', 'openai', 'local', 'embedded'],
    tabId: 'ai',
  },
  {
    id: 'api-key',
    title: 'API Key',
    description: 'OpenAI API key configuration',
    keywords: ['key', 'openai', 'authentication'],
    tabId: 'ai',
  },
  {
    id: 'prompts',
    title: 'Prompt Management',
    description: 'AI prompt templates',
    keywords: ['prompt', 'template', 'customize'],
    tabId: 'ai',
  },
  {
    id: 'deduplication',
    title: 'Deduplication',
    description: 'Duplicate detection thresholds',
    keywords: ['duplicate', 'merge', 'threshold', 'similarity'],
    tabId: 'ai',
  },
];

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
  gmailStatus: IntegrationStatus | null,
  linkedinStatus: IntegrationStatus | null,
  macContactsStatus: IntegrationStatus | null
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
      description: 'Capture LinkedIn profiles with Chrome extension',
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

/** Shape of a searchable settings item */
interface SettingsSearchItem {
  id: string;
  title: string;
  description?: string;
  keywords?: string[];
  tabId: string;
}

export interface UseSettingsLogicReturn {
  // State
  activeTab: string;
  showPromptModal: boolean;
  selectedPromptCategory: string | null;

  // Settings data
  settings: Settings;
  isLoading: boolean;
  isSaving: boolean;
  saveMessage: Message | null;

  // Integration status
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;

  // Handlers
  setActiveTab: (tab: string) => void;
  setShowPromptModal: (show: boolean) => void;
  setSelectedPromptCategory: (category: string | null) => void;
  updateSetting: (key: keyof Settings, value: Settings[keyof Settings]) => void;
  connectIntegration: (service: string) => Promise<void>;
  disconnectIntegration: (service: string) => Promise<void>;
  showMessage: (type: 'success' | 'error' | 'info', message: string) => void;

  // Search
  searchQuery: string;
  searchResults: SettingsSearchItem[];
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
  const { tSettings } = useTranslation();

  const {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  } = useIntegrationStatus();

  const { searchQuery, searchResults, handleSearch, activeTabIds } =
    useSettingsSearch(SETTINGS_ITEMS);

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

  // Handle search navigation — switch to the first matching tab
  useEffect(() => {
    if (activeTabIds.length > 0 && !activeTabIds.includes(activeTab)) {
      setActiveTab(activeTabIds[0]);
    }
  }, [activeTabIds, activeTab]);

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
      window.kg?.invoke('analytics:track', {
        event: 'settings_tab_changed',
        properties: { from: activeTab, to: tab },
      });
    },
    [activeTab]
  );

  const handleUpdateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      logger.info('Updating setting', { key, value } as Record<
        string,
        unknown
      >);
      updateSetting(key, value);
      window.kg?.invoke('analytics:track', {
        event: 'setting_changed',
        properties: { setting: key, value },
      });
    },
    [updateSetting]
  );

  const handleThemeModeChange = useCallback(
    (mode: 'light' | 'dark' | 'system') => {
      setThemeMode(mode);
      window.kg?.invoke('analytics:track', {
        event: 'theme_changed',
        properties: { theme: mode },
      });
    },
    [setThemeMode]
  );

  // Prompt management functions
  const handleSavePrompt = useCallback(
    async (category: string, key: string, template: string) => {
      try {
        // Save to settings via IPC
        const settingsKey = `ai_prompts_${category}_${key}`;
        const result = await window.kg.invoke('kg:settings:update', {
          [settingsKey]: template,
        });

        if (result.success) {
          // Update local state
          setAvailablePrompts((prev) =>
            updatePromptInCategory(prev, category, key, template)
          );

          window.kg?.invoke('analytics:track', {
            event: 'prompt_saved',
            properties: { category, key },
          });
        } else {
          throw new Error(result.error || 'Failed to save prompt');
        }
      } catch (error) {
        logger.error('Failed to save prompt:', error as Record<string, any>);
        throw error;
      }
    },
    []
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
        window.kg?.invoke('analytics:track', {
          event: 'prompts_reset',
        });
        showMessage('success', tSettings('prompts.resetSuccess'));
      } else {
        throw new Error(result.error || 'Failed to reset prompts');
      }
    } catch (error) {
      logger.error('Failed to reset prompts:', error as Record<string, any>);
      showMessage('error', tSettings('prompts.resetError'));
      throw error;
    }
  }, [showMessage, tSettings]);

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

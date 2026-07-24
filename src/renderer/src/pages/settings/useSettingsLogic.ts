// SPDX-License-Identifier: EUPL-1.2
/**
 * useSettingsLogic - Business logic hook for Settings page
 * Manages all settings state and operations
 */

import { useState, useCallback, useEffect } from 'react';
import { Mail, User, Calendar } from 'lucide-react';
import { LinkedInIcon } from '../../components/icons/LinkedInIcon';
import {
  useSettings,
  useIntegrationStatus,
  useSettingsSearch,
  useTranslation,
} from '../../hooks';
import type { Message } from '../../hooks/app/useSettings';
import { logger } from '../../utils/logger';
import { analyticsService } from '../../services/AnalyticsService';
import type {
  IntegrationStatus,
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';
import type { PromptCategory } from '../../components/settings/modals/PromptManagementModal';
import type { Settings } from '../../hooks/app/useSettings';
import { updatePromptInCategory } from './helpers/promptHelpers';
import { settingsClient } from '../../ipc/clients';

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
/** Build searchable settings items with translated titles/descriptions */
function buildSettingsItems(tSettings: (key: string) => string) {
  return [
    // General tab
    {
      id: 'theme',
      title: tSettings('items.theme.title'),
      description: tSettings('items.theme.description'),
      keywords: ['appearance', 'dark mode', 'light mode', 'color'],
      tabId: 'general',
    },
    {
      id: 'language',
      title: tSettings('items.language.title'),
      description: tSettings('items.language.description'),
      keywords: ['locale', 'english', 'french', 'français'],
      tabId: 'general',
    },
    {
      id: 'display-density',
      title: tSettings('items.displayDensity.title'),
      description: tSettings('items.displayDensity.description'),
      keywords: ['compact', 'comfortable', 'spacing'],
      tabId: 'general',
    },
    {
      id: 'pagination',
      title: tSettings('items.pagination.title'),
      description: tSettings('items.pagination.description'),
      keywords: ['page size', 'rows', 'contacts per page'],
      tabId: 'general',
    },
    {
      id: 'auto-update',
      title: tSettings('items.autoUpdate.title'),
      description: tSettings('items.autoUpdate.description'),
      keywords: ['update', 'version'],
      tabId: 'general',
    },
    // Profile tab
    {
      id: 'profile-name',
      title: tSettings('items.profileName.title'),
      description: tSettings('items.profileName.description'),
      keywords: ['name', 'user', 'identity'],
      tabId: 'profile',
    },
    {
      id: 'profile-email',
      title: tSettings('items.profileEmail.title'),
      description: tSettings('items.profileEmail.description'),
      keywords: ['email', 'address'],
      tabId: 'profile',
    },
    {
      id: 'profile-avatar',
      title: tSettings('items.profileAvatar.title'),
      description: tSettings('items.profileAvatar.description'),
      keywords: ['photo', 'image', 'picture'],
      tabId: 'profile',
    },
    // Privacy tab
    {
      id: 'data-storage',
      title: tSettings('items.dataStorage.title'),
      description: tSettings('items.dataStorage.description'),
      keywords: ['database', 'local', 'storage'],
      tabId: 'privacy',
    },
    {
      id: 'consent',
      title: tSettings('items.consent.title'),
      description: tSettings('items.consent.description'),
      keywords: ['permission', 'access', 'integration consent'],
      tabId: 'privacy',
    },
    {
      id: 'telemetry',
      title: tSettings('items.telemetry.title'),
      description: tSettings('items.telemetry.description'),
      keywords: ['analytics', 'tracking', 'usage data'],
      tabId: 'privacy',
    },
    {
      id: 'audit-log',
      title: tSettings('items.auditLog.title'),
      description: tSettings('items.auditLog.description'),
      keywords: ['log', 'history', 'activity'],
      tabId: 'privacy',
    },
    // Integrations tab
    {
      id: 'gmail',
      title: tSettings('items.gmail.title'),
      description: tSettings('items.gmail.description'),
      keywords: ['email', 'google', 'mail'],
      tabId: 'integrations',
    },
    {
      id: 'linkedin',
      title: tSettings('items.linkedin.title'),
      description: tSettings('items.linkedin.description'),
      keywords: ['social', 'professional', 'network'],
      tabId: 'integrations',
    },
    {
      id: 'apple-contacts',
      title: tSettings('items.appleContacts.title'),
      description: tSettings('items.appleContacts.description'),
      keywords: ['mac', 'contacts', 'sync', 'import'],
      tabId: 'integrations',
    },
    {
      id: 'mcp-server',
      title: tSettings('items.mcpServer.title'),
      description: tSettings('items.mcpServer.description'),
      keywords: ['mcp', 'agent', 'ai', 'access', 'protocol'],
      tabId: 'integrations',
    },
    // AI tab
    {
      id: 'ai-model',
      title: tSettings('items.aiModel.title'),
      description: tSettings('items.aiModel.description'),
      keywords: ['model', 'provider', 'openai', 'local', 'embedded'],
      tabId: 'ai',
    },
    {
      id: 'api-key',
      title: tSettings('items.apiKey.title'),
      description: tSettings('items.apiKey.description'),
      keywords: ['key', 'openai', 'authentication'],
      tabId: 'ai',
    },
    {
      id: 'prompts',
      title: tSettings('items.prompts.title'),
      description: tSettings('items.prompts.description'),
      keywords: ['prompt', 'template', 'customize'],
      tabId: 'ai',
    },
    {
      id: 'deduplication',
      title: tSettings('items.deduplication.title'),
      description: tSettings('items.deduplication.description'),
      keywords: ['duplicate', 'merge', 'threshold', 'similarity'],
      tabId: 'ai',
    },
    // AI Providers tab
    {
      id: 'ai-providers',
      title: tSettings('tabs.aiProviders'),
      description: tSettings('items.aiProviders.description'),
      keywords: [
        'anthropic',
        'openai',
        'mistral',
        'ollama',
        'api key',
        'cloud',
        'local model',
        'llm',
      ],
      tabId: 'aiProviders',
    },
    // Diagnostics tab (Story 57.2) — settings search indexes THESE items,
    // not tab labels, so the tab is unreachable from search without them.
    {
      id: 'capture-health',
      title: tSettings('items.captureHealth.title'),
      description: tSettings('items.captureHealth.description'),
      // prettier-ignore
      keywords: ['diagnostics', 'capture', 'linkedin', 'extraction', 'dom', 'voyager', 'drift', 'queue'],
      tabId: 'diagnostics',
    },
    {
      id: 'connector-sync-health',
      title: tSettings('items.connectorSyncHealth.title'),
      description: tSettings('items.connectorSyncHealth.description'),
      // prettier-ignore
      keywords: ['diagnostics', 'sync health', 'connector', 'last sync', 'conflicts', 'token'],
      tabId: 'diagnostics',
    },
  ];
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
  tSettings: (key: string) => string,
  gmailStatus: IntegrationStatus | null,
  linkedinStatus: IntegrationStatus | null,
  macContactsStatus: IntegrationStatus | null,
  calendarStatus: IntegrationStatus | null
): IntegrationService[] => {
  const services: IntegrationService[] = [
    {
      id: 'gmail',
      name: tSettings('integrationServices.gmail.name'),
      icon: Mail,
      description: tSettings('integrationServices.gmail.description'),
      status: gmailStatus || { connected: false },
    },
    {
      id: 'linkedin',
      name: tSettings('integrationServices.linkedin.name'),
      icon: LinkedInIcon,
      description: tSettings('integrationServices.linkedin.description'),
      status: linkedinStatus || { connected: false },
    },
  ];

  if ((window as any).electron?.platform === 'darwin') {
    services.push({
      id: 'macContacts',
      name: tSettings('integrationServices.appleContacts.name'),
      icon: User,
      description: tSettings('integrationServices.appleContacts.description'),
      status: macContactsStatus || { connected: false },
    });
  }

  services.push({
    id: 'calendar',
    name: tSettings('integrationServices.calendar.name'),
    icon: Calendar,
    description: tSettings('integrationServices.calendar.description'),
    status: calendarStatus || { connected: false },
  });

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
  calendarStatus: IntegrationStatus | null;

  // Handlers
  setActiveTab: (tab: string) => void;
  setShowPromptModal: (show: boolean) => void;
  setSelectedPromptCategory: (category: string | null) => void;
  updateSetting: (key: keyof Settings, value: Settings[keyof Settings]) => void;
  updateSettings: (changes: Partial<Settings>) => void;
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
    updateSettings,
    showMessage,
  } = useSettings();
  const { tSettings } = useTranslation();

  const {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  } = useIntegrationStatus();

  const settingsItems = buildSettingsItems(tSettings);

  const { searchQuery, searchResults, handleSearch, activeTabIds } =
    useSettingsSearch(settingsItems);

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
    tSettings,
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus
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
      analyticsService.trackEvent('settings_tab_changed', {
        from: activeTab,
        to: tab,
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
      analyticsService.trackEvent('setting_changed', {
        setting: key,
        value,
      });
    },
    [updateSetting]
  );

  const handleThemeModeChange = useCallback(
    (mode: 'light' | 'dark' | 'system') => {
      setThemeMode(mode);
      analyticsService.trackEvent('theme_changed', { theme: mode });
    },
    [setThemeMode]
  );

  // Prompt management functions
  const handleSavePrompt = useCallback(
    async (category: string, key: string, template: string) => {
      try {
        // Save to settings via IPC
        const settingsKey = `ai_prompts_${category}_${key}`;
        const result = await settingsClient.update({
          [settingsKey]: template,
        });

        if (result.success) {
          // Update local state
          setAvailablePrompts((prev) =>
            updatePromptInCategory(prev, category, key, template)
          );

          analyticsService.trackEvent('prompt_saved', { category, key });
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
      const result = await settingsClient.update({
        ai_prompts_reset: true,
      });

      if (result.success) {
        // Reset local state to defaults
        setAvailablePrompts(DEFAULT_PROMPTS);
        analyticsService.trackEvent('prompts_reset');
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
    calendarStatus,

    // Handlers
    setActiveTab: handleTabChange,
    setShowPromptModal,
    setSelectedPromptCategory,
    updateSetting: handleUpdateSetting,
    updateSettings,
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

/**
 * useSettingsLogic - Business logic hook for Settings page
 * Manages all settings state and operations
 */

import { useState, useCallback, useEffect } from 'react';
import { Mail, Linkedin, User } from 'lucide-react';
import { useSettings, Message } from '../../hooks/app/useSettings';
import { useSettingsSearch } from '../../hooks/useSettingsSearch';
import { usePostHogAnalytics } from '../../hooks/usePostHogAnalytics';
import { logger } from '../../utils/logger';
import type {
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';

export interface SettingsTab {
  id: string;
  label: string;
  icon: string;
  searchTerms: string[];
}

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
      actions: {
        connect: () => Promise.resolve(),
        disconnect: () => Promise.resolve(),
      },
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      icon: Linkedin,
      description: 'Import LinkedIn connections',
      status: linkedinStatus || { connected: false },
      actions: {
        connect: () => Promise.resolve(),
        disconnect: () => Promise.resolve(),
      },
    },
  ];

  if ((window as any).electron?.platform === 'darwin') {
    services.push({
      id: 'mac-contacts',
      name: 'macOS Contacts',
      icon: User,
      description: 'Sync with macOS Contacts app',
      status: macContactsStatus || { connected: false },
      actions: {
        connect: () => Promise.resolve(),
        disconnect: () => Promise.resolve(),
      },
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
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    updateSetting,
    showMessage,
    connectIntegration,
    disconnectIntegration,
  } = useSettings();

  const { searchQuery, searchResults, handleSearch } = useSettingsSearch();
  const { trackEvent } = usePostHogAnalytics();

  // Local state
  const [activeTab, setActiveTab] = useState<string>('general');
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [selectedPromptCategory, setSelectedPromptCategory] = useState<
    string | null
  >(null);

  // Track tab changes
  useEffect(() => {
    if (activeTab) {
      trackEvent('settings_tab_viewed', { tab: activeTab });
    }
  }, [activeTab, trackEvent]);

  // Handle search navigation
  useEffect(() => {
    if (searchResults.length > 0 && searchResults[0]?.section) {
      const tabMapping: Record<string, string> = {
        General: 'general',
        Privacy: 'privacy',
        Integrations: 'integrations',
        'AI Assistant': 'ai',
        Sync: 'sync',
      };
      const targetTab = tabMapping[searchResults[0].section];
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
      logger.info('Refreshing integration:', serviceId);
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
      logger.info('Updating setting', { key, value });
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
  };
}

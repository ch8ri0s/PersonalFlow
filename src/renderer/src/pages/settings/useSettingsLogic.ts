// SPDX-License-Identifier: EUPL-1.2
/**
 * useSettingsLogic - Business logic hook for Settings page
 * Manages all settings state and operations
 */

import { useState, useCallback, useEffect } from 'react';
import {
  useSettings,
  useIntegrationStatus,
  useSettingsSearch,
  useTranslation,
} from '../../hooks';
import { logger } from '../../utils/logger';
import { analyticsService } from '../../services/AnalyticsService';
import type {
  IntegrationStatus,
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';
import type { Settings } from '../../hooks/app/useSettings';
import { createIntegrationServices } from './integrationServices';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';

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
      tabId: 'integrations', // consent is managed per integration, not here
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
    // Agent Activity tab (Story 71.6)
    {
      id: 'agent-activity',
      title: tSettings('items.agentActivity.title'),
      description: tSettings('items.agentActivity.description'),
      keywords: ['assistant', 'agent', 'activity', 'revoke', 'calls'],
      tabId: 'agentActivity',
    },
    // AI tab
    {
      id: 'deduplication',
      title: tSettings('items.deduplication.title'),
      description: tSettings('items.deduplication.description'),
      keywords: ['duplicate', 'merge', 'threshold', 'similarity'],
      tabId: 'ai',
    },
    // Local AI tab (id `aiProviders`, Story 91.10)
    {
      id: 'ai-providers',
      title: tSettings('tabs.aiProviders'),
      description: tSettings('items.aiProviders.description'),
      keywords: [
        'local ai',
        'ollama',
        'model',
        'llm',
        'qwen',
        'setup',
        'status',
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

  // Settings data
  settings: Settings;
  isLoading: boolean;
  isSaving: boolean;

  // Integration status
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;
  calendarStatus: IntegrationStatus | null;

  // Handlers
  setActiveTab: (tab: string) => void;
  updateSetting: (key: keyof Settings, value: Settings[keyof Settings]) => void;
  updateSettings: (changes: Partial<Settings>) => void;
  connectIntegration: (
    service: string
  ) => Promise<void | { oauthAttemptId: string }>;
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
}

/**
 * Story 89.2 (AD-31): the source behind each search item that leads to a
 * hidden-source surface. Items absent from this map are never hidden.
 */
const SEARCH_ITEM_SOURCES: ReadonlyMap<string, string> = new Map([
  ['gmail', 'gmail'],
  ['linkedin', 'linkedin'],
  ['capture-health', 'linkedin'],
]);

const isSearchItemHidden = (
  itemId: string,
  isHidden: (source: string) => boolean
): boolean => {
  const source = SEARCH_ITEM_SOURCES.get(itemId);
  return source !== undefined && isHidden(source);
};

export function useSettingsLogic(
  themeMode: 'light' | 'dark' | 'system',
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void
): UseSettingsLogicReturn {
  const {
    settings,
    isLoading,
    isSaving,
    updateSetting,
    updateSettings,
    showMessage,
  } = useSettings();
  const { tSettings } = useTranslation();

  const integrationStatus = useIntegrationStatus();
  const { isHidden } = useHiddenSources();
  const {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  } = integrationStatus;

  // Story 89.2 (AD-31): a search item that leads to a hidden source's
  // surface is not offered.
  const settingsItems = buildSettingsItems(tSettings).filter(
    (item) => !isSearchItemHidden(item.id, isHidden)
  );

  const { searchQuery, searchResults, handleSearch, activeTabIds } =
    useSettingsSearch(settingsItems);

  // Local state
  const [activeTab, setActiveTab] = useState<string>('general');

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
    integrationStatus,
    isHidden
  );

  const integrationActions: IntegrationActions = {
    onConnect: connectIntegration,
    onDisconnect: disconnectIntegration,
    onRefresh: async (serviceId: string) => {
      logger.info('Refreshing integration:', { serviceId });
      await refreshIntegration(serviceId);
    },
    onConsentChange: loadAllStatuses,
    onConsentGranted: integrationStatus.refreshConsentStatus,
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

  return {
    // State
    activeTab,

    // Settings data
    settings,
    isLoading,
    isSaving,

    // Integration status
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,

    // Handlers
    setActiveTab: handleTabChange,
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
  };
}

/* eslint-disable max-lines -- Settings page requires comprehensive UI with multiple panels and configuration options */
import React, { FC, useState, useEffect } from 'react';
import {
  Mail,
  Contact,
  Settings as SettingsIcon,
  Bot,
  Shield,
  Cloud,
  Link,
  Linkedin,
  Save,
  Check,
  CheckCircle,
  Info,
  AlertCircle,
} from 'lucide-react';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui';
import { Alert, AlertDescription } from '../ui';
import useTranslation from '../hooks/useTranslation';
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics';

// Panels
import IntegrationsPanel from '../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../components/settings/panels/SyncSettingsPanel';

// Modals
import PromptManagementModal from '../components/settings/modals/PromptManagementModal';

// Components
import SettingsSearch from '../components/settings/components/SettingsSearch';

// Types and hooks
import {
  IntegrationService,
  IntegrationActions,
} from '../components/settings/types';
import { useSettings } from '../hooks/app/useSettings';
import { useSettingsSearch } from '../hooks/useSettingsSearch';
import { logger } from '../utils/logger';
import { ServiceStatusDebug } from '../components/ServiceStatusDebug';

interface SettingsProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
}

// Prompt template interface
interface PromptTemplate {
  name: string;
  description: string;
  version: string;
  template: string;
}

// Available prompts by category
interface PromptCategory {
  name: string;
  description: string;
  prompts: Record<string, PromptTemplate>;
}

// eslint-disable-next-line max-lines-per-function, complexity -- Settings page requires comprehensive UI composition
const SettingsPage: FC<SettingsProps> = ({
  themeMode,
  setThemeMode: _setThemeMode,
  // eslint-disable-next-line sonarjs/cognitive-complexity -- Settings page requires comprehensive conditional rendering
}) => {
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
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    clearMessage: _clearMessage,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
  } = useSettings(themeMode);

  const [activeTab, setActiveTab] = useState('general');
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [availablePrompts, setAvailablePrompts] = useState<
    Record<string, PromptCategory>
  >({});

  // Settings search functionality
  const settingsItems = [
    {
      id: 'theme',
      title: 'Theme',
      description: 'Choose your preferred theme',
      keywords: ['dark', 'light', 'appearance'],
      tabId: 'general',
    },
    {
      id: 'language',
      title: 'Language',
      description: 'Select your preferred language',
      keywords: ['locale', 'translation'],
      tabId: 'general',
    },
    {
      id: 'pagination',
      title: 'Table Pagination',
      description: 'Number of items per page in tables',
      keywords: ['items', 'rows', 'display'],
      tabId: 'general',
    },
    {
      id: 'aiModel',
      title: 'AI Model',
      description: 'Choose which AI model to use',
      keywords: ['openai', 'embedded', 'gpt'],
      tabId: 'ai',
    },
    {
      id: 'gmail',
      title: 'Gmail',
      description: 'Connect Gmail for email sync',
      keywords: ['email', 'sync', 'google'],
      tabId: 'integrations',
    },
    {
      id: 'privacy',
      title: 'Privacy',
      description: 'Control how your data is used',
      keywords: ['analytics', 'tracking', 'security'],
      tabId: 'privacy',
    },
    {
      id: 'sync',
      title: 'Cloud Sync',
      description: 'Keep data synchronized across devices',
      keywords: ['backup', 'cloud'],
      tabId: 'sync',
    },
  ];

  const {
    searchQuery,
    setSearchQuery,
    filteredItems,
    hasResults,
    isSearching,
  } = useSettingsSearch(settingsItems);

  const { tCommon, tSettings, setLanguage } = useTranslation();
  const { trackEvent } = usePostHogAnalytics();

  // Load prompts
  useEffect(() => {
    const loadPrompts = async () => {
      try {
        const result = await window.kg.invoke('getAvailablePrompts');
        if (result.success) {
          setAvailablePrompts(result.data);
        }
      } catch (error) {
        logger.error('Failed to load prompts:', error as any);
      }
    };
    loadPrompts();
  }, []);

  // Create integration services
  const integrationServices: IntegrationService[] = [
    {
      id: 'gmail',
      name: 'Gmail',
      description: 'Sync contacts and emails from your Gmail account',
      icon: Mail,
      status: {
        connected: gmailStatus?.connected || false,
        email: gmailStatus?.email,
        lastSync: gmailStatus?.lastSync,
      },
      isLoading: false,
      comingSoon: false,
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      description: 'Import professional connections from LinkedIn',
      icon: Linkedin,
      status: {
        connected: linkedinStatus?.connected || false,
        email: linkedinStatus?.email,
        lastSync: linkedinStatus?.lastSync,
      },
      isLoading: false,
      comingSoon: false,
    },
    {
      id: 'macContacts',
      name: 'Mac Contacts',
      description: 'Import contacts from your Mac Contacts app',
      icon: Contact,
      status: {
        connected: macContactsStatus?.connected || false,
        lastSync: macContactsStatus?.lastSync,
      },
      isLoading: false,
      comingSoon: false,
    },
  ];

  // Integration actions
  const integrationActions: IntegrationActions = {
    onConnect: connectIntegration,
    onDisconnect: disconnectIntegration,
    onRefresh: refreshIntegration,
  };

  // Handle theme change
  const handleThemeChange = (newTheme: 'light' | 'dark' | 'system') => {
    updateSetting('theme', newTheme);
    _setThemeMode(newTheme);
    trackEvent('settings_theme_changed', { theme: newTheme });
  };

  // Reserved for future direct AI model changes (currently handled by AISettingsPanel)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _handleAIModelChange = (model: 'embedded' | 'openai') => {
    updateSetting('aiModel', model);
    trackEvent('settings_ai_model_changed', { model });
  };

  // Reserved for future direct OpenAI key changes (currently handled by AISettingsPanel)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _handleOpenAIKeyChange = (apiKey: string) => {
    updateSetting('openaiApiKey', apiKey);
  };

  // Handle prompt updates
  const handlePromptUpdate = async (
    category: string,
    promptId: string,
    template: string
  ) => {
    try {
      const result = await window.kg.invoke('saveCustomPrompt', {
        category,
        promptId,
        template,
      });

      if (result.success) {
        showMessage('success', 'Prompt updated successfully');
        // Reload prompts
        const promptsResult = await window.kg.invoke('getAvailablePrompts');
        if (promptsResult.success) {
          setAvailablePrompts(promptsResult.data);
        }
      } else {
        showMessage('error', 'Failed to update prompt');
      }
    } catch (error) {
      logger.error('Failed to update prompt:', error as any);
      showMessage('error', 'Failed to update prompt');
    }
  };

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-muted rounded w-1/4"></div>
          <div className="h-32 bg-muted rounded"></div>
          <div className="h-48 bg-muted rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-page h-full flex flex-col space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {tSettings('title')}
          </h1>
          <p className="text-muted-foreground">{tSettings('description')}</p>
        </div>

        {/* Auto-save indicator */}
        <div className="flex items-center gap-2 text-sm">
          {isSaving ? (
            <div className="flex items-center gap-2 text-blue-600 bg-blue-50 dark:bg-blue-950 px-3 py-1 rounded-full border border-blue-200 dark:border-blue-800">
              <Save className="h-4 w-4 animate-pulse" />
              <span className="font-medium">Saving...</span>
            </div>
          ) : saveMessage?.type === 'error' ? (
            <div className="flex items-center gap-2 text-red-600 bg-red-50 dark:bg-red-950 px-3 py-1 rounded-full border border-red-200 dark:border-red-800">
              <AlertCircle className="h-4 w-4" />
              <span className="font-medium">Save failed</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-green-600 bg-green-50 dark:bg-green-950 px-3 py-1 rounded-full border border-green-200 dark:border-green-800">
              <Check className="h-4 w-4" />
              <span className="font-medium">Auto-saved</span>
            </div>
          )}
        </div>
      </div>

      {/* Message Display */}
      {saveMessage && (
        <div className="mb-4 animate-in slide-in-from-top-2 duration-300">
          <Alert
            variant={
              saveMessage.type === 'error'
                ? 'destructive'
                : saveMessage.type === 'success'
                  ? 'success'
                  : saveMessage.type === 'info'
                    ? 'info'
                    : 'default'
            }
            className="shadow-md"
          >
            {saveMessage.type === 'error' && (
              <AlertCircle className="h-4 w-4" />
            )}
            {saveMessage.type === 'success' && (
              <CheckCircle className="h-4 w-4" />
            )}
            {saveMessage.type === 'info' && <Info className="h-4 w-4" />}
            <AlertDescription className="font-medium">
              {saveMessage.text}
            </AlertDescription>
          </Alert>
        </div>
      )}

      {/* Search Bar */}
      <div className="max-w-md">
        <SettingsSearch
          value={searchQuery}
          onValueChange={setSearchQuery}
          placeholder={tCommon('search')}
        />
      </div>

      {/* Search Results or Settings Tabs */}
      {isSearching && !hasResults ? (
        <div className="text-center py-8">
          <p className="text-muted-foreground">
            No settings found matching "{searchQuery}"
          </p>
        </div>
      ) : isSearching && hasResults ? (
        <Card>
          <CardHeader>
            <CardTitle>{tCommon('search')}</CardTitle>
            <CardDescription>
              {filteredItems.length} {tCommon('results') || 'results'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg border hover:bg-accent cursor-pointer"
                onClick={() => {
                  setActiveTab(item.tabId);
                  setSearchQuery('');
                }}
              >
                <div className="font-medium">{item.title}</div>
                {item.description && (
                  <div className="text-sm text-muted-foreground mt-1">
                    {item.description}
                  </div>
                )}
                <div className="text-xs text-blue-600 mt-2 capitalize">
                  {item.tabId}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="space-y-6"
        >
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="general" className="flex items-center gap-2">
              <SettingsIcon className="h-4 w-4" />
              {tSettings('general')}
            </TabsTrigger>
            <TabsTrigger value="sync" className="flex items-center gap-2">
              <Cloud className="h-4 w-4" />
              {tSettings('sync')}
            </TabsTrigger>
            <TabsTrigger value="ai" className="flex items-center gap-2">
              <Bot className="h-4 w-4" />
              {tSettings('ai')}
            </TabsTrigger>
            <TabsTrigger
              value="integrations"
              className="flex items-center gap-2"
            >
              <Link className="h-4 w-4" />
              {tSettings('integrations')}
            </TabsTrigger>
            <TabsTrigger value="privacy" className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              {tSettings('privacy')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-foreground">
                  {tSettings('general')}
                </CardTitle>
                <CardDescription>{tSettings('description')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* eslint-disable react/jsx-max-depth -- Complex settings form requires nested structure for Cards > Content > Inputs */}
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <label className="text-foreground font-medium">
                      {tSettings('theme')}
                    </label>
                    <p className="text-sm text-muted-foreground">
                      {tSettings('appearance')}
                    </p>
                  </div>
                  <Select
                    value={settings.theme}
                    onValueChange={(val) =>
                      handleThemeChange(val as 'light' | 'dark' | 'system')
                    }
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue>
                        {settings.theme === 'system'
                          ? tSettings('systemMode')
                          : settings.theme === 'light'
                            ? tSettings('lightMode')
                            : settings.theme === 'dark'
                              ? tSettings('darkMode')
                              : tCommon('select') || 'Select'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system">
                        {tSettings('systemMode')}
                      </SelectItem>
                      <SelectItem value="light">
                        {tSettings('lightMode')}
                      </SelectItem>
                      <SelectItem value="dark">
                        {tSettings('darkMode')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* eslint-enable react/jsx-max-depth */}
              </CardContent>
            </Card>

            <GeneralSettingsPanel
              settings={{
                language: settings.language,
                contactsPerPage: settings.contactsPerPage as
                  | 5
                  | 10
                  | 20
                  | 50
                  | 100,
                companiesPerPage: settings.companiesPerPage as
                  | 5
                  | 10
                  | 20
                  | 50
                  | 100,
              }}
              onSettingsChange={(newSettings) => {
                Object.entries(newSettings).forEach(([key, value]) => {
                  updateSetting(key as keyof typeof settings, value);
                });
              }}
              onLanguageChange={async (lang: 'en' | 'fr') => {
                // Apply language immediately for i18n
                await setLanguage(lang);
              }}
            />
          </TabsContent>

          <TabsContent value="sync" className="space-y-6">
            <SyncSettingsPanel />
          </TabsContent>

          <TabsContent value="ai" className="space-y-6">
            <AISettingsPanel
              settings={{
                aiModel: settings.aiModel,
                openaiApiKey: settings.openaiApiKey,
                customPrompts: settings.customPrompts,
              }}
              onSettingsChange={(newSettings) => {
                Object.entries(newSettings).forEach(([key, value]) => {
                  updateSetting(key as keyof typeof settings, value);
                });
              }}
              onShowMessage={showMessage}
              onManagePrompts={() => setShowPromptModal(true)}
            />
          </TabsContent>

          <TabsContent value="integrations" className="space-y-6">
            <IntegrationsPanel
              services={integrationServices}
              actions={integrationActions}
              onShowMessage={showMessage}
            />
          </TabsContent>

          <TabsContent value="privacy" className="space-y-6">
            <PrivacySettingsPanel
              settings={{
                debugTraces: settings.debugTraces,
                opikEnabled: settings.opikEnabled || false,
              }}
              onSettingsChange={(newSettings) => {
                Object.entries(newSettings).forEach(([key, value]) => {
                  updateSetting(key as keyof typeof settings, value);
                });
              }}
              onDeleteAllData={async () => {
                // TODO: Implement delete all data
                showMessage('info', tCommon('info'));
              }}
            />
          </TabsContent>
        </Tabs>
      )}

      {/* Prompt Management Modal */}
      {showPromptModal && (
        <PromptManagementModal
          isOpen={showPromptModal}
          onClose={() => setShowPromptModal(false)}
          availablePrompts={Object.values(availablePrompts)}
          onSavePrompt={handlePromptUpdate}
          onResetPrompts={async () => {
            showMessage('info', 'Reset prompts functionality coming soon');
          }}
          onShowMessage={showMessage}
        />
      )}

      {/* Service Status Debug - for debugging service readiness issues */}
      <ServiceStatusDebug />
    </div>
  );
};

export default SettingsPage;

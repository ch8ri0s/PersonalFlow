import React, { FC, useState, useEffect } from 'react';
import { Mail, Contact } from 'lucide-react';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Select,
  SelectItem,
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

// Types and hooks
import {
  IntegrationService,
  IntegrationActions,
} from '../components/settings/types';
import { useSettings } from '../hooks/app/useSettings';
import { logger } from '../utils/logger';
import PageHeader from '../components/molecules/PageHeader';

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

const SettingsPage: FC<SettingsProps> = ({
  themeMode,
  setThemeMode: _setThemeMode,
}) => {
  const {
    settings,
    isLoading,
    isSaving: _isSaving,
    saveMessage,
    gmailStatus,
    macContactsStatus,
    updateSetting,
    showMessage,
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

  const { t: _tSettings } = useTranslation();
  const { trackEvent } = usePostHogAnalytics();

  // Load prompts
  useEffect(() => {
    const loadPrompts = async () => {
      try {
        const result = await window.api.invoke('ai:getAvailablePrompts');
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

  // Handle AI model change
  const _handleAIModelChange = (model: 'embedded' | 'openai') => {
    updateSetting('aiModel', model);
    trackEvent('settings_ai_model_changed', { model });
  };

  // Handle OpenAI API key change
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
      const result = await window.api.invoke('ai:updatePrompt', {
        category,
        promptId,
        template,
      });

      if (result.success) {
        showMessage('success', 'Prompt updated successfully');
        // Reload prompts
        const promptsResult = await window.api.invoke('ai:getAvailablePrompts');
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
          <div className="h-8 bg-gray-200 rounded w-1/4"></div>
          <div className="h-32 bg-gray-200 rounded"></div>
          <div className="h-48 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-page h-full flex flex-col">
      <PageHeader
        title="Settings"
        description="Manage your application preferences and integrations"
      />

      {/* Message Display */}
      {saveMessage && (
        <div className="mb-4">
          <Alert
            variant={saveMessage.type === 'error' ? 'destructive' : 'default'}
          >
            <AlertDescription>{saveMessage.text}</AlertDescription>
          </Alert>
        </div>
      )}

      {/* Settings Tabs */}
      <div className="flex-1 overflow-hidden">
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="h-full flex flex-col"
        >
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="sync">Sync</TabsTrigger>
            <TabsTrigger value="ai">AI</TabsTrigger>
            <TabsTrigger value="integrations">Integrations</TabsTrigger>
            <TabsTrigger value="privacy">Privacy</TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto">
            <TabsContent value="general" className="h-full p-4">
              {/* Theme Settings */}
              <div className="mb-6">
                <h3 className="text-lg font-medium mb-4">Appearance</h3>
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="theme"
                      className="block text-sm font-medium mb-2"
                    >
                      Theme
                    </label>
                    <Select
                      value={settings.theme}
                      onValueChange={(val) =>
                        handleThemeChange(val as 'light' | 'dark' | 'system')
                      }
                    >
                      <SelectItem value="system">System</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                    </Select>
                  </div>
                </div>
              </div>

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
                  await updateSetting('language', lang);
                }}
              />
            </TabsContent>

            <TabsContent value="sync" className="h-full p-4">
              <SyncSettingsPanel />
            </TabsContent>

            <TabsContent value="ai" className="h-full p-4">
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

            <TabsContent value="integrations" className="h-full p-4">
              <IntegrationsPanel
                services={integrationServices}
                actions={integrationActions}
                onShowMessage={showMessage}
              />
            </TabsContent>

            <TabsContent value="privacy" className="h-full p-4">
              <PrivacySettingsPanel
                settings={{ debugTraces: settings.debugTraces }}
                onSettingsChange={(newSettings) => {
                  Object.entries(newSettings).forEach(([key, value]) => {
                    updateSetting(key as keyof typeof settings, value);
                  });
                }}
                onDeleteAllData={async () => {
                  // TODO: Implement delete all data
                  showMessage(
                    'info',
                    'Delete all data functionality coming soon'
                  );
                }}
              />
            </TabsContent>
          </div>
        </Tabs>
      </div>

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
    </div>
  );
};

export default SettingsPage;

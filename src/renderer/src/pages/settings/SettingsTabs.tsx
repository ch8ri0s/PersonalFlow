/**
 * SettingsTabs - Tab navigation and content component for Settings page
 */

import React from 'react';
import {
  Settings as SettingsIcon,
  Shield,
  Link,
  Bot,
  Cloud,
  BarChart3,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../ui';
import { useTranslation } from '../../hooks';
import { changeLanguage } from '../../i18n';

// Import panels
import IntegrationsPanel from '../../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../../components/settings/panels/SyncSettingsPanel';
import { ConnectorAnalyticsDashboard } from '../../components/ConnectorAnalyticsDashboard';

interface SettingsTabsProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  settings: any;
  themeMode: 'light' | 'dark' | 'system';
  updateSetting: (key: string, value: any) => void;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  showMessage: (type: 'info' | 'error' | 'success', message: string) => void;
  setShowPromptModal: (show: boolean) => void;
  integrationServices: any[];
  integrationActions: any;
  gmailStatus?: any;
  connectIntegration?: (serviceId: string) => Promise<void>;
  refreshIntegration?: (serviceId: string) => Promise<void>;
}

 
export const SettingsTabs: React.FC<SettingsTabsProps> = ({
  activeTab,
  onTabChange,
  settings,
  themeMode: _themeMode,
  updateSetting,
  setThemeMode: _setThemeMode,
  showMessage,
  setShowPromptModal,
  integrationServices,
  integrationActions,
  gmailStatus,
  connectIntegration,
  refreshIntegration,
}) => {
  const { tSettings } = useTranslation();

  const tabs = [
    { id: 'general', label: tSettings('tabs.general'), icon: SettingsIcon },
    { id: 'privacy', label: tSettings('tabs.privacy'), icon: Shield },
    { id: 'integrations', label: tSettings('tabs.integrations'), icon: Link },
    { id: 'analytics', label: tSettings('tabs.analytics', 'Analytics'), icon: BarChart3 },
    { id: 'ai', label: tSettings('tabs.ai'), icon: Bot },
    { id: 'sync', label: tSettings('tabs.sync'), icon: Cloud },
  ];

  return (
    <Tabs
      value={activeTab}
      onValueChange={onTabChange}
      className="w-full"
      data-testid="page-settings-tabs-container"
    >
      <TabsList
        className="grid w-full grid-cols-6"
        data-testid="page-settings-tabs-list"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <TabsTrigger
            key={id}
            value={id}
            className="flex items-center gap-2"
            data-testid={`page-settings-tab-${id}`}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div className="mt-6" data-testid="page-settings-tabs-content">
        <TabsContent value="general" data-testid="page-settings-general-panel">
          <GeneralSettingsPanel
            settings={settings}
            onSettingsChange={(changes) => {
              Object.entries(changes).forEach(([key, value]) => {
                updateSetting(key, value);
              });
            }}
            onLanguageChange={async (language) => {
              // Change the i18n language immediately for UI update
              await changeLanguage(language);
            }}
          />
        </TabsContent>

        <TabsContent value="privacy" data-testid="page-settings-privacy-panel">
          <PrivacySettingsPanel
            settings={settings}
            onSettingsChange={(changes) => {
              Object.entries(changes).forEach(([key, value]) => {
                updateSetting(key, value);
              });
            }}
            onDeleteAllData={async () => {
              // Confirmation handled by PrivacySettingsPanel component
              try {
                const result = await window.kg.invoke('data:deleteAll');

                if (result.success) {
                  showMessage(
                    'success',
                    'All data deleted successfully. Please restart the application.'
                  );
                } else {
                  showMessage('error', result.error || 'Failed to delete data');
                }
              } catch {
                showMessage(
                  'error',
                  'An unexpected error occurred while deleting data'
                );
              }
            }}
          />
        </TabsContent>

        <TabsContent
          value="integrations"
          data-testid="page-settings-integrations-panel"
        >
          <IntegrationsPanel
            services={integrationServices}
            actions={integrationActions}
            onShowMessage={showMessage}
          />
        </TabsContent>

        <TabsContent
          value="analytics"
          data-testid="page-settings-analytics-panel"
        >
          <ConnectorAnalyticsDashboard />
        </TabsContent>

        <TabsContent value="ai" data-testid="page-settings-ai-panel">
          <AISettingsPanel
            settings={settings}
            onSettingsChange={(changes) => {
              Object.entries(changes).forEach(([key, value]) => {
                updateSetting(key, value);
              });
            }}
            onShowMessage={showMessage}
            onManagePrompts={() => setShowPromptModal(true)}
            gmailStatus={gmailStatus}
            onConnectGmail={
              connectIntegration
                ? () => connectIntegration('gmail')
                : undefined
            }
            onRefreshGmail={
              refreshIntegration
                ? () => refreshIntegration('gmail')
                : undefined
            }
          />
        </TabsContent>

        <TabsContent value="sync" data-testid="page-settings-sync-panel">
          <SyncSettingsPanel />
        </TabsContent>
      </div>
    </Tabs>
  );
};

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
} from 'lucide-react';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '../../ui';
import useTranslation from '../../hooks/useTranslation';

// Import panels
import IntegrationsPanel from '../../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../../components/settings/panels/SyncSettingsPanel';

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
}

export const SettingsTabs: React.FC<SettingsTabsProps> = ({
  activeTab,
  onTabChange,
  settings,
  themeMode,
  updateSetting,
  setThemeMode,
  showMessage,
  setShowPromptModal,
  integrationServices,
  integrationActions,
}) => {
  const { tSettings } = useTranslation();

  const tabs = [
    { id: 'general', label: tSettings('tabs.general'), icon: SettingsIcon },
    { id: 'privacy', label: tSettings('tabs.privacy'), icon: Shield },
    { id: 'integrations', label: tSettings('tabs.integrations'), icon: Link },
    { id: 'ai', label: tSettings('tabs.ai'), icon: Bot },
    { id: 'sync', label: tSettings('tabs.sync'), icon: Cloud },
  ];

  return (
    <Tabs value={activeTab} onValueChange={onTabChange} className="w-full">
      <TabsList className="grid w-full grid-cols-5">
        {tabs.map(({ id, label, icon: Icon }) => (
          <TabsTrigger
            key={id}
            value={id}
            className="flex items-center gap-2"
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div className="mt-6">
        <TabsContent value="general">
          <GeneralSettingsPanel
            settings={settings}
            themeMode={themeMode}
            onSettingChange={updateSetting}
            onThemeModeChange={setThemeMode}
            showMessage={showMessage}
          />
        </TabsContent>

        <TabsContent value="privacy">
          <PrivacySettingsPanel
            settings={settings}
            onSettingChange={updateSetting}
            showMessage={showMessage}
          />
        </TabsContent>

        <TabsContent value="integrations">
          <IntegrationsPanel
            services={integrationServices}
            actions={integrationActions}
            onShowMessage={showMessage}
          />
        </TabsContent>

        <TabsContent value="ai">
          <AISettingsPanel
            settings={settings}
            onSettingsChange={(changes) => {
              Object.entries(changes).forEach(([key, value]) => {
                updateSetting(key, value);
              });
            }}
            onPromptManagement={() => setShowPromptModal(true)}
          />
        </TabsContent>

        <TabsContent value="sync">
          <SyncSettingsPanel />
        </TabsContent>
      </div>
    </Tabs>
  );
};
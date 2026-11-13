// SPDX-License-Identifier: EUPL-1.2
/**
 * SettingsTabs - Tab navigation and content component for Settings page
 */

import React from 'react';
import {
  Settings as SettingsIcon,
  Shield,
  Link,
  Bot,
  Cpu,
  UserCircle,
  Activity,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../ui';
import { useTranslation, useUserProfile } from '../../hooks';
import { changeLanguage } from '../../i18n';

// Import panels
import IntegrationsPanel from '../../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../../components/settings/panels/PrivacySettingsPanel';
import UserProfilePanel from '../../components/settings/panels/UserProfilePanel';
import AIProvidersPanel from '../../components/settings/panels/AIProvidersPanel';
import DiagnosticsPanel from '../../components/settings/panels/DiagnosticsPanel';

// Import types for props
import type { GeneralSettings } from '../../components/settings/panels/GeneralSettingsPanel';
import type { AISettings } from '../../components/settings/panels/AISettingsPanel';
import type {
  IntegrationService,
  IntegrationActions,
} from '../../components/settings/types';
import type { Settings } from '../../hooks/app/useSettings';
import type { PrivacyNavigationTarget } from './useSettingsNavigateListener';

interface SettingsTabsProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  settings: GeneralSettings & AISettings;
  themeMode: 'light' | 'dark' | 'system';
  updateSettings: (changes: Partial<Settings>) => void;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  showMessage: (type: 'info' | 'error' | 'success', message: string) => void;
  setShowPromptModal: (show: boolean) => void;
  integrationServices: IntegrationService[];
  integrationActions: IntegrationActions;
  /** Section/entry requested by a deep link (Story 69.9). */
  privacyTarget?: PrivacyNavigationTarget | null;
}

export const SettingsTabs: React.FC<SettingsTabsProps> = ({
  activeTab,
  onTabChange,
  settings,
  themeMode,
  updateSettings,
  setThemeMode,
  showMessage,
  setShowPromptModal,
  integrationServices,
  integrationActions,
  privacyTarget = null,
}) => {
  const { tSettings } = useTranslation();

  const {
    profile,
    saving,
    updateProfile,
    updateRegion,
    addEmail,
    updateEmail,
    removeEmail,
  } = useUserProfile();

  const tabs = [
    { id: 'general', label: tSettings('tabs.general'), icon: SettingsIcon },
    { id: 'profile', label: tSettings('tabs.profile'), icon: UserCircle },
    { id: 'privacy', label: tSettings('tabs.privacy'), icon: Shield },
    { id: 'integrations', label: tSettings('tabs.integrations'), icon: Link },
    { id: 'ai', label: tSettings('tabs.ai'), icon: Bot },
    { id: 'aiProviders', label: tSettings('tabs.aiProviders'), icon: Cpu },
    { id: 'diagnostics', label: tSettings('tabs.diagnostics'), icon: Activity },
  ];

  return (
    <Tabs
      value={activeTab}
      onValueChange={onTabChange}
      className="w-full"
      data-testid="page-settings-tabs-container"
    >
      <TabsList
        className="grid w-full grid-cols-7"
        data-testid="page-settings-tabs-list"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <TabsTrigger
            key={id}
            value={id}
            className="flex items-center gap-2"
            data-testid={`page-settings-tab-${id}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div className="mt-6" data-testid="page-settings-tabs-content">
        <TabsContent value="general" data-testid="page-settings-general-panel">
          <GeneralSettingsPanel
            settings={{ ...settings, theme: themeMode }}
            onSettingsChange={(changes) => {
              updateSettings(changes as Partial<Settings>);
            }}
            onLanguageChange={async (language) => {
              // Change the i18n language immediately for UI update
              await changeLanguage(language);
            }}
            onThemeChange={(theme) => {
              setThemeMode(theme);
            }}
          />
        </TabsContent>

        <TabsContent value="profile" data-testid="page-settings-profile-panel">
          <UserProfilePanel
            profile={profile}
            saving={saving}
            onProfileChange={(updates) => updateProfile(updates)}
            onRegionChange={(region) => updateRegion(region)}
            onAddEmail={addEmail}
            onUpdateEmail={updateEmail}
            onRemoveEmail={removeEmail}
          />
        </TabsContent>

        <TabsContent value="privacy" data-testid="page-settings-privacy-panel">
          <PrivacySettingsPanel
            openSectionRequest={privacyTarget?.section}
            highlightedAuditEntryId={privacyTarget?.entryId}
            requestId={privacyTarget?.requestId}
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

        <TabsContent value="ai" data-testid="page-settings-ai-panel">
          <AISettingsPanel onManagePrompts={() => setShowPromptModal(true)} />
        </TabsContent>

        <TabsContent
          value="aiProviders"
          data-testid="page-settings-aiProviders-panel"
        >
          <AIProvidersPanel showMessage={showMessage} />
        </TabsContent>

        <TabsContent
          value="diagnostics"
          data-testid="page-settings-diagnostics-panel"
        >
          <DiagnosticsPanel />
        </TabsContent>
      </div>
    </Tabs>
  );
};

/**
 * Settings Page - Refactored version
 * Main container for application settings
 */

import React, { FC } from 'react';
import { TabsContent } from '../../ui';
import { SettingsHeader } from './SettingsHeader';
import { SettingsTabs } from './SettingsTabs';
import { useSettingsLogic } from './useSettingsLogic';

// Import existing panels (already modularized)
import IntegrationsPanel from '../../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../../components/settings/panels/SyncSettingsPanel';
import PromptManagementModal from '../../components/settings/modals/PromptManagementModal';
import { ServiceStatusDebug } from '../../components/ServiceStatusDebug';

interface SettingsPageProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
}

// Loading component
const SettingsLoading = () => (
  <div className="flex h-full items-center justify-center">
    <div className="text-center">
      <div className="spinner" />
      <p className="mt-2 text-muted-foreground">Loading settings...</p>
    </div>
  </div>
);

/**
 * Settings Page Component
 * Reduced from 588 lines to ~80 lines
 * Business logic extracted to useSettingsLogic hook
 */
export const SettingsPage: FC<SettingsPageProps> = ({
  themeMode,
  setThemeMode,
}) => {
  const {
    activeTab,
    showPromptModal,
    settings,
    isLoading,
    isSaving,
    saveMessage,
    setActiveTab,
    setShowPromptModal,
    setSelectedPromptCategory,
    updateSetting,
    showMessage,
    searchQuery,
    handleSearch,
    integrationServices,
    integrationActions,
  } = useSettingsLogic(themeMode, setThemeMode);

  if (isLoading) {
    return <SettingsLoading />;
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      <SettingsHeader
        isSaving={isSaving}
        saveMessage={saveMessage}
        searchQuery={searchQuery}
        onSearch={handleSearch}
      />

      <SettingsTabs activeTab={activeTab} onTabChange={setActiveTab} />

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

      {showPromptModal && (
        <PromptManagementModal
          isOpen={showPromptModal}
          onClose={() => {
            setShowPromptModal(false);
            setSelectedPromptCategory(null);
          }}
        />
      )}

      {process.env.NODE_ENV === 'development' && <ServiceStatusDebug />}
    </div>
  );
};

export default SettingsPage;
// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings Page - Refactored version
 * Main container for application settings
 */

import React, { FC } from 'react';
import { SettingsHeader } from './SettingsHeader';
import { SettingsTabs } from './SettingsTabs';
import { useSettingsLogic } from './useSettingsLogic';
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
    setActiveTab,
    setShowPromptModal,
    setSelectedPromptCategory,
    updateSetting,
    showMessage,
    searchQuery,
    handleSearch,
    integrationServices,
    integrationActions,
    gmailStatus,
    connectIntegration,
    availablePrompts,
    handleSavePrompt,
    handleResetPrompts,
  } = useSettingsLogic(themeMode, setThemeMode);

  if (isLoading) {
    return <SettingsLoading />;
  }

  return (
    <div
      className="container mx-auto py-6 space-y-6"
      data-testid="settings-page"
    >
      <SettingsHeader
        isSaving={isSaving}
        searchQuery={searchQuery}
        onSearch={handleSearch}
      />

      <SettingsTabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        settings={settings}
        themeMode={themeMode}
        updateSetting={updateSetting}
        setThemeMode={setThemeMode}
        showMessage={showMessage}
        setShowPromptModal={setShowPromptModal}
        integrationServices={integrationServices}
        integrationActions={integrationActions}
        gmailStatus={gmailStatus}
        connectIntegration={connectIntegration}
        refreshIntegration={integrationActions.onRefresh}
      />

      {showPromptModal && (
        <PromptManagementModal
          isOpen={showPromptModal}
          onClose={() => {
            setShowPromptModal(false);
            setSelectedPromptCategory(null);
          }}
          availablePrompts={availablePrompts}
          onSavePrompt={handleSavePrompt}
          onResetPrompts={handleResetPrompts}
          onShowMessage={showMessage}
        />
      )}

      {process.env.NODE_ENV === 'development' && <ServiceStatusDebug />}
    </div>
  );
};

export default SettingsPage;

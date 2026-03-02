// SPDX-License-Identifier: EUPL-1.2
/**
 * SettingsHeader - Header component for Settings page
 * Updated to use toast notifications instead of inline alerts
 */

import React from 'react';
import { Save } from 'lucide-react';
import { Button } from '../../ui';
import SettingsSearch from '../../components/settings/components/SettingsSearch';
import { useTranslation } from '../../hooks';

interface SettingsHeaderProps {
  isSaving: boolean;
  searchQuery: string;
  onSearch: (query: string) => void;
  onSave?: () => void;
}

export const SettingsHeader: React.FC<SettingsHeaderProps> = ({
  isSaving,
  searchQuery,
  onSearch,
  onSave,
}) => {
  const { tSettings, tCommon } = useTranslation();

  return (
    <div className="space-y-4" data-testid="page-settings-header-container">
      <div
        className="flex items-center justify-between"
        data-testid="page-settings-title-section"
      >
        <div>
          <h1
            className="text-[15px] font-medium text-foreground"
            data-testid="page-settings-title-text"
          >
            {tSettings('title')}
          </h1>
          <p
            className="mt-0.5 text-xs text-muted-foreground"
            data-testid="page-settings-subtitle-text"
          >
            {tSettings('subtitle')}
          </p>
        </div>

        {onSave && (
          <Button
            onClick={onSave}
            disabled={isSaving}
            className="flex items-center gap-2"
            data-testid="page-settings-save-button"
          >
            <Save className="h-4 w-4" />
            {isSaving ? tCommon('saving') : tCommon('save')}
          </Button>
        )}
      </div>

      <div
        className="flex items-center gap-4"
        data-testid="page-settings-search-container"
      >
        <div className="flex-1">
          <SettingsSearch
            value={searchQuery}
            onValueChange={onSearch}
            placeholder={tSettings('searchPlaceholder')}
            data-testid="page-settings-search-input"
          />
        </div>
      </div>
    </div>
  );
};

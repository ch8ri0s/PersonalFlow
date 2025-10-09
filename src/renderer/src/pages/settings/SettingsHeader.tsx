/**
 * SettingsHeader - Header component for Settings page
 * Updated to use toast notifications instead of inline alerts
 */

import React from 'react';
import { Save } from 'lucide-react';
import { Button } from '../../ui';
import SettingsSearch from '../../components/settings/components/SettingsSearch';
import useTranslation from '../../hooks/useTranslation';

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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {tSettings('title')}
          </h1>
          <p className="text-muted-foreground">{tSettings('subtitle')}</p>
        </div>

        {onSave && (
          <Button
            onClick={onSave}
            disabled={isSaving}
            className="flex items-center gap-2"
          >
            <Save className="h-4 w-4" />
            {isSaving ? tCommon('saving') : tCommon('save')}
          </Button>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="flex-1">
          <SettingsSearch
            value={searchQuery}
            onValueChange={onSearch}
            placeholder={tSettings('searchPlaceholder')}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * SettingsHeader - Header component for Settings page
 */

import React from 'react';
import { Save } from 'lucide-react';
import { Button } from '../../ui';
import { Alert, AlertDescription } from '../../ui';
import SettingsSearch from '../../components/settings/components/SettingsSearch';
import useTranslation from '../../hooks/useTranslation';

interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

interface SettingsHeaderProps {
  isSaving: boolean;
  saveMessage: Message | null;
  searchQuery: string;
  onSearch: (query: string) => void;
  onSave?: () => void;
}

export const SettingsHeader: React.FC<SettingsHeaderProps> = ({
  isSaving,
  saveMessage,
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

      {saveMessage && (
        <Alert
          className={
            saveMessage.type === 'error' ? 'border-red-500' : 'border-green-500'
          }
        >
          <AlertDescription>{saveMessage.text}</AlertDescription>
        </Alert>
      )}
    </div>
  );
};

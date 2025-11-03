import React, { FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
} from '../../../ui';
import SettingsRow from '../components/SettingsRow';
import SettingsSelect from '../components/SettingsSelect';

export interface GeneralSettings {
  language: 'en' | 'fr';
  contactsPerPage: 5 | 10 | 20 | 50 | 100;
  companiesPerPage: 5 | 10 | 20 | 50 | 100;
}

export interface GeneralSettingsPanelProps {
  settings: GeneralSettings;
  onSettingsChange: (newSettings: Partial<GeneralSettings>) => void;
  onLanguageChange?: (language: 'en' | 'fr') => Promise<void>;
}

const GeneralSettingsPanel: FC<GeneralSettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onLanguageChange,
}) => {
  const { t } = useTranslation();

  const handleLanguageChange = async (value: string) => {
    const language = value as 'en' | 'fr';
    if (onLanguageChange) {
      await onLanguageChange(language);
    }
    onSettingsChange({ language });
  };

  const handleItemsPerPageChange = (value: string) => {
    const itemsPerPage = parseInt(value) as 5 | 10 | 20 | 50 | 100;
    onSettingsChange({
      contactsPerPage: itemsPerPage,
      companiesPerPage: itemsPerPage,
    });
  };

  return (
    <Card data-testid="general-panel">
      <CardHeader>
        <CardTitle className="text-foreground">{t('settings.applicationSettings')}</CardTitle>
        <CardDescription>
          {t('settings.customizePreferences')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SettingsRow
          label={t('settings.language')}
          description={t('settings.language')}
        >
          <SettingsSelect
            value={settings.language}
            onValueChange={handleLanguageChange}
            options={[
              { value: 'en', label: 'English' },
              { value: 'fr', label: 'Français' },
            ]}
            data-testid="language-select"
          />
        </SettingsRow>

        <Separator />

        <SettingsRow
          label={t('settings.tablePagination')}
          description={t('settings.tablePaginationDescription')}
        >
          <SettingsSelect
            value={settings.contactsPerPage.toString()}
            onValueChange={handleItemsPerPageChange}
            options={[
              { value: '10', label: '10' },
              { value: '25', label: '25' },
              { value: '50', label: '50' },
              { value: '100', label: '100' },
            ]}
            className="w-20"
            data-testid="pagination-select"
          />
        </SettingsRow>
      </CardContent>
    </Card>
  );
};

export default GeneralSettingsPanel;

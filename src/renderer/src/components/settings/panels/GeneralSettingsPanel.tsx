import React, { FC } from 'react';
import { Settings as SettingsIcon } from 'lucide-react';
import {
  Select,
  SelectItem,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
} from '../../../ui';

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
  const handleLanguageChange = async (value: string) => {
    const language = value as 'en' | 'fr';
    if (onLanguageChange) {
      await onLanguageChange(language);
    }
    onSettingsChange({ language });
  };

  const handleContactsPerPageChange = (value: string) => {
    const contactsPerPage = parseInt(value) as 5 | 10 | 20 | 50 | 100;
    onSettingsChange({ contactsPerPage });
  };

  const handleCompaniesPerPageChange = (value: string) => {
    const companiesPerPage = parseInt(value) as 5 | 10 | 20 | 50 | 100;
    onSettingsChange({ companiesPerPage });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SettingsIcon className="h-5 w-5" />
          General Preferences
        </CardTitle>
        <CardDescription>
          Configure your basic application settings and preferences
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Language Selection */}
        <div className="space-y-2">
          <Label htmlFor="language">Language</Label>
          <Select
            value={settings.language}
            onValueChange={handleLanguageChange}
            placeholder="Select language"
          >
            <SelectItem value="en">English</SelectItem>
            <SelectItem value="fr">Français</SelectItem>
          </Select>
        </div>

        {/* Contacts Per Page */}
        <div className="space-y-2">
          <Label htmlFor="contactsPerPage">Contacts per page</Label>
          <Select
            value={settings.contactsPerPage.toString()}
            onValueChange={handleContactsPerPageChange}
          >
            <SelectItem value="5">5 contacts</SelectItem>
            <SelectItem value="10">10 contacts</SelectItem>
            <SelectItem value="20">20 contacts</SelectItem>
            <SelectItem value="50">50 contacts</SelectItem>
            <SelectItem value="100">100 contacts</SelectItem>
          </Select>
        </div>

        {/* Companies Per Page */}
        <div className="space-y-2">
          <Label htmlFor="companiesPerPage">Companies per page</Label>
          <Select
            value={settings.companiesPerPage.toString()}
            onValueChange={handleCompaniesPerPageChange}
          >
            <SelectItem value="5">5 companies</SelectItem>
            <SelectItem value="10">10 companies</SelectItem>
            <SelectItem value="20">20 companies</SelectItem>
            <SelectItem value="50">50 companies</SelectItem>
            <SelectItem value="100">100 companies</SelectItem>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
};

export default GeneralSettingsPanel;

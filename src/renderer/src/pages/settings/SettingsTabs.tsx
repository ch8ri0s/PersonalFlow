/**
 * SettingsTabs - Tab navigation component for Settings page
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
} from '../../ui';
import useTranslation from '../../hooks/useTranslation';

interface SettingsTabsProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

export const SettingsTabs: React.FC<SettingsTabsProps> = ({
  activeTab,
  onTabChange,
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
    </Tabs>
  );
};
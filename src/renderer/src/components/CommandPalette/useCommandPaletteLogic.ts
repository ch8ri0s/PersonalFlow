/**
 * useCommandPaletteLogic Hook
 *
 * Extracted from CommandPalette.tsx for ESLint max-lines compliance.
 * Story 3.3: Cmd+K Command Palette
 */

import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import { useNavigationHistory } from '../../hooks/domain/useNavigationHistory';
import type { CommandItem } from './CommandPaletteItems';

// Available commands when user types ">"
export const COMMANDS: CommandItem[] = [
  {
    id: 'new-contact',
    labelKey: 'commandPalette.commands.newContact',
    shortcut: 'N',
    action: () => {},
  },
  {
    id: 'settings',
    labelKey: 'commandPalette.commands.settings',
    shortcut: 'S',
    action: () => {},
  },
  {
    id: 'dashboard',
    labelKey: 'commandPalette.commands.goToDashboard',
    action: () => {},
  },
  {
    id: 'contacts',
    labelKey: 'commandPalette.commands.goToContacts',
    action: () => {},
  },
  {
    id: 'companies',
    labelKey: 'commandPalette.commands.goToCompanies',
    action: () => {},
  },
];

/** Format last interaction date for display using i18n */
export const useFormatLastInteraction = () => {
  const { t } = useTranslation();

  return React.useCallback(
    (date?: string): string => {
      if (!date) return '';
      const d = new Date(date);
      const now = new Date();
      const diffMs = now.getTime() - d.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffDays === 0) return t('commandPalette.lastInteraction.today');
      if (diffDays === 1) return t('commandPalette.lastInteraction.yesterday');
      if (diffDays < 7)
        return t('commandPalette.lastInteraction.daysAgo', { count: diffDays });
      if (diffDays < 30)
        return t('commandPalette.lastInteraction.weeksAgo', {
          count: Math.floor(diffDays / 7),
        });
      if (diffDays < 365)
        return t('commandPalette.lastInteraction.monthsAgo', {
          count: Math.floor(diffDays / 30),
        });
      return d.toLocaleDateString();
    },
    [t]
  );
};

/** Custom hook for command palette logic */
export const useCommandPaletteLogic = (
  open: boolean,
  onOpenChange: (open: boolean) => void
) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [inputValue, setInputValue] = React.useState('');
  const { results, isSearching, setSearchQuery, clearSearch } =
    useContactTextSearch({ debounceMs: 100, limit: 10 });
  const { recentEntries, refresh: refreshRecent } = useNavigationHistory({
    autoFetch: false,
    limit: 5,
    entityType: undefined, // Get both contacts and companies
  });

  const isCommandMode = inputValue.startsWith('>');
  const commandQuery = isCommandMode ? inputValue.slice(1).trim() : '';
  const searchQuery = isCommandMode ? '' : inputValue;

  const filteredCommands = React.useMemo(() => {
    if (!isCommandMode) return [];
    const query = commandQuery.toLowerCase();
    return COMMANDS.filter((cmd) => {
      const label = t(cmd.labelKey);
      return label.toLowerCase().includes(query);
    });
  }, [isCommandMode, commandQuery, t]);

  React.useEffect(() => {
    if (!isCommandMode) setSearchQuery(searchQuery);
  }, [searchQuery, isCommandMode, setSearchQuery]);

  // Fetch recent entries when palette opens
  React.useEffect(() => {
    if (open) {
      refreshRecent();
    }
  }, [open, refreshRecent]);

  React.useEffect(() => {
    if (!open) {
      setInputValue('');
      clearSearch();
    }
  }, [open, clearSearch]);

  const handleSelectContact = React.useCallback(
    (contactId: string) => {
      onOpenChange(false);
      navigate(`/contacts/${contactId}`);
    },
    [navigate, onOpenChange]
  );

  const handleSelectRecentEntry = React.useCallback(
    (entityId: string, entityType: string) => {
      onOpenChange(false);
      const route = entityType === 'Company' ? '/companies' : '/contacts';
      navigate(`${route}/${entityId}`);
    },
    [navigate, onOpenChange]
  );

  const handleSelectCommand = React.useCallback(
    (command: CommandItem) => {
      onOpenChange(false);
      const routes: Record<string, string> = {
        'new-contact': '/contacts',
        settings: '/settings',
        dashboard: '/dashboard',
        contacts: '/contacts',
        companies: '/companies',
      };
      if (routes[command.id]) {
        navigate(routes[command.id]);
      } else {
        command.action();
      }
    },
    [navigate, onOpenChange]
  );

  // Determine if we should show recent entries (empty input, not command mode)
  const showRecent = !isCommandMode && inputValue.trim() === '';

  return {
    inputValue,
    setInputValue,
    isCommandMode,
    isSearching,
    results,
    filteredCommands,
    recentEntries,
    showRecent,
    handleSelectContact,
    handleSelectCommand,
    handleSelectRecentEntry,
  };
};

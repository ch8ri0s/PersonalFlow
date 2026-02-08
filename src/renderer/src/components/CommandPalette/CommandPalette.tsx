/**
 * CommandPalette Component
 *
 * Global command palette accessible via Cmd+K (Mac) or Ctrl+K (Windows/Linux).
 * Provides instant search for contacts and quick access to commands.
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K opens palette with focused search input
 * - AC #2: Search results show avatar, name, company, role, last interaction
 * - AC #3: Arrow key navigation and Enter to select
 * - AC #4: Escape closes palette
 * - AC #5: ">" prefix shows commands
 */

import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui/shadcn/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '../../ui/Avatar';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import { useNavigationHistory } from '../../hooks/domain/useNavigationHistory';
import type { NavigationEntry } from '../../hooks/domain/useNavigationHistory';
import { cn } from '../../lib/utils';

export interface CommandPaletteProps {
  /** Whether the command palette is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Optional class name for styling */
  className?: string;
}

interface CommandItem {
  id: string;
  labelKey: string;
  shortcut?: string;
  icon?: React.ReactNode;
  action: () => void;
}

// Available commands when user types ">"
const COMMANDS: CommandItem[] = [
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

/** Get initials from a name for avatar fallback */
const getInitials = (name: string): string => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

/** Format last interaction date for display using i18n */
const useFormatLastInteraction = () => {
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

// Icon components
const SearchIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
    />
  </svg>
);

const LoadingSpinner: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

const CommandIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
    />
  </svg>
);

/** Command list item component */
const CommandListItem: React.FC<{
  command: CommandItem;
  label: string;
  onSelect: (cmd: CommandItem) => void;
}> = ({ command, label, onSelect }) => (
  <Command.Item
    key={command.id}
    value={command.id}
    onSelect={() => onSelect(command)}
    className="flex items-center gap-2 px-4 py-2 cursor-pointer aria-selected:bg-accent"
    data-testid={`command-item-${command.id}`}
  >
    {command.icon || <CommandIcon className="h-4 w-4" />}
    <span>{label}</span>
    {command.shortcut && (
      <kbd className="ml-auto pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
        <span className="text-xs">
          {navigator.platform.includes('Mac') ? '' : 'Ctrl+'}
        </span>
        {command.shortcut}
      </kbd>
    )}
  </Command.Item>
);

/** Recent navigation entry item component */
const RecentEntryItem: React.FC<{
  entry: NavigationEntry;
  onSelect: (id: string, entityType: string) => void;
  formatLastInteraction: (date?: string) => string;
}> = ({ entry, onSelect, formatLastInteraction }) => {
  return (
    <Command.Item
      value={entry.entityId}
      onSelect={() => onSelect(entry.entityId, entry.entityType)}
      className="flex items-center gap-3 px-4 py-2 cursor-pointer aria-selected:bg-accent"
      data-testid={`recent-item-${entry.entityId}`}
    >
      <Avatar className="h-8 w-8">
        <AvatarFallback>{getInitials(entry.entityName)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col flex-1 min-w-0">
        <span className="font-medium truncate">{entry.entityName}</span>
        <span className="text-sm text-muted-foreground truncate">
          {entry.entityType}
        </span>
      </div>
      <span className="text-xs text-muted-foreground whitespace-nowrap">
        {formatLastInteraction(entry.lastVisited)}
      </span>
    </Command.Item>
  );
};

/** Contact result item component */
const ContactResultItem: React.FC<{
  result: ContactSearchResult;
  onSelect: (id: string) => void;
  formatLastInteraction: (date?: string) => string;
}> = ({ result, onSelect, formatLastInteraction }) => {
  const { entity } = result;
  const props = entity.properties || {};
  const displayName = entity.name || 'Unknown';
  const company = props.company || '';
  const jobTitle = props.job_title || '';
  const lastInteraction = props.last_interaction;

  return (
    <Command.Item
      value={entity.id}
      onSelect={() => onSelect(entity.id)}
      className="flex items-center gap-3 px-4 py-2 cursor-pointer aria-selected:bg-accent"
      data-testid={`contact-item-${entity.id}`}
    >
      <Avatar className="h-8 w-8">
        <AvatarImage src={props.avatar_url} alt={displayName} />
        <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col flex-1 min-w-0">
        <span className="font-medium truncate">{displayName}</span>
        <span className="text-sm text-muted-foreground truncate">
          {[jobTitle, company].filter(Boolean).join(' at ') ||
            props.email ||
            ''}
        </span>
      </div>
      {lastInteraction && (
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {formatLastInteraction(lastInteraction)}
        </span>
      )}
    </Command.Item>
  );
};

/** Keyboard hints footer */
const KeyboardHints: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
      <div className="flex gap-2">
        <kbd className="rounded border bg-muted px-1.5 py-0.5">
          <span aria-hidden="true">↑</span>
        </kbd>
        <kbd className="rounded border bg-muted px-1.5 py-0.5">
          <span aria-hidden="true">↓</span>
        </kbd>
        <span>{t('commandPalette.keyboard.toNavigate')}</span>
      </div>
      <div className="flex gap-2">
        <kbd className="rounded border bg-muted px-1.5 py-0.5">Enter</kbd>
        <span>{t('commandPalette.keyboard.toSelect')}</span>
      </div>
      <div className="flex gap-2">
        <kbd className="rounded border bg-muted px-1.5 py-0.5">Esc</kbd>
        <span>{t('commandPalette.keyboard.toClose')}</span>
      </div>
    </div>
  );
};

/** Custom hook for command palette logic */
const useCommandPaletteLogic = (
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

/**
 * CommandPalette Component
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  className,
}) => {
  const { t } = useTranslation();
  const formatLastInteraction = useFormatLastInteraction();
  const {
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
  } = useCommandPaletteLogic(open, onOpenChange);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'p-0 gap-0 max-w-xl overflow-hidden rounded-xl',
          '[&>button]:hidden',
          className
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">
          {t('commandPalette.title')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('commandPalette.description')}
        </DialogDescription>

        <Command
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground"
          loop
          shouldFilter={false}
        >
          <div className="flex items-center border-b px-3">
            <SearchIcon className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <Command.Input
              placeholder={
                isCommandMode
                  ? t('commandPalette.commandPlaceholder')
                  : t('commandPalette.searchPlaceholder')
              }
              value={inputValue}
              onValueChange={setInputValue}
              className="flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="command-palette-input"
            />
            {isSearching && (
              <LoadingSpinner className="ml-2 h-4 w-4 animate-spin" />
            )}
          </div>

          <Command.List className="max-h-[300px] overflow-y-auto overflow-x-hidden">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
              {isCommandMode
                ? t('commandPalette.noCommandsFound')
                : inputValue
                  ? t('commandPalette.noContactsFound')
                  : t('commandPalette.startTyping')}
            </Command.Empty>

            {isCommandMode && filteredCommands.length > 0 && (
              <Command.Group heading={t('navigation.commands', 'Commands')}>
                {filteredCommands.map((command) => (
                  <CommandListItem
                    key={command.id}
                    command={command}
                    label={t(command.labelKey)}
                    onSelect={handleSelectCommand}
                  />
                ))}
              </Command.Group>
            )}

            {/* Show recent entries when input is empty (Story 3.8, AC #4) */}
            {showRecent && recentEntries.length > 0 && (
              <Command.Group heading={t('navigation.recent')}>
                {recentEntries.map((entry) => (
                  <RecentEntryItem
                    key={entry.entityId}
                    entry={entry}
                    onSelect={handleSelectRecentEntry}
                    formatLastInteraction={formatLastInteraction}
                  />
                ))}
              </Command.Group>
            )}

            {!isCommandMode && results.length > 0 && (
              <Command.Group heading={t('navigation.contacts')}>
                {results.map((result) => (
                  <ContactResultItem
                    key={result.entity.id}
                    result={result}
                    onSelect={handleSelectContact}
                    formatLastInteraction={formatLastInteraction}
                  />
                ))}
              </Command.Group>
            )}
          </Command.List>

          <KeyboardHints />
        </Command>
      </DialogContent>
    </Dialog>
  );
};

export default CommandPalette;

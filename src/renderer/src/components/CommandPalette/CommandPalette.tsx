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
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ui/shadcn/dialog';
import { cn } from '../../lib/utils';

// Extracted components for ESLint max-lines compliance
import {
  SearchIcon,
  LoadingSpinner,
  CommandListItem,
  RecentEntryItem,
  ContactResultItem,
} from './CommandPaletteItems';
import {
  useCommandPaletteLogic,
  useFormatLastInteraction,
} from './useCommandPaletteLogic';

export interface CommandPaletteProps {
  /** Whether the command palette is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Optional class name for styling */
  className?: string;
}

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
              <Command.Group heading={t('commandPalette.commandsHeading', 'Commands')}>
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

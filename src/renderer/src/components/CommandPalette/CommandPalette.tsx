// SPDX-License-Identifier: EUPL-1.2
/**
 * CommandPalette Component
 *
 * Global command palette accessible via Cmd+K (Mac) or Ctrl+K (Windows/Linux).
 * Provides unified search for contacts and companies, slash commands,
 * semantic search fallback, and quick entity creation.
 *
 * Story 3.3: Cmd+K Command Palette
 * Story 16.4: Unified search, slash commands & recent activity
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import { UserPlus, Building2, Plus, Clock, Activity } from 'lucide-react';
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
  RecentEntryItem,
  ContactResultItem,
} from './CommandPaletteItems';
import type { CommandItem } from './CommandPaletteItems';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import type { NavigationEntry } from '../../hooks/domain/useNavigationHistory';
import {
  useCommandPaletteLogic,
  useFormatLastInteraction,
  COMMANDS,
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
    <div className="flex items-center justify-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-1.5">
        <kbd className="rounded border bg-muted px-1.5 py-0.5">Esc</kbd>
        <span>{t('commandPalette.keyboard.toClose')}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <kbd className="rounded border bg-muted px-1.5 py-0.5">
          {navigator.platform?.includes('Mac') ? '⌘K' : 'Ctrl+K'}
        </kbd>
        <span>{t('commandPalette.keyboard.toToggle', 'toggle')}</span>
      </div>
    </div>
  );
};

/** Command icon mapping */
const COMMAND_ICONS: Record<string, React.ReactNode> = {
  'create-contact': <Plus size={16} />,
  'create-company': <Plus size={16} />,
  recent: <Clock size={16} />,
  activity: <Activity size={16} />,
};

/** Command badge mapping */
const COMMAND_BADGES: Record<string, string> = {
  'create-contact': 'New',
  'create-company': 'New',
  recent: 'View',
  activity: 'View',
};

/** No results state with create contact and company options */
const NoResultsSection: React.FC<{
  inputValue: string;
  onCreateContact: () => void;
  onCreateCompany: () => void;
}> = ({ inputValue, onCreateContact, onCreateCompany }) => {
  const { t } = useTranslation();

  return (
    <div className="py-4 px-4 text-center text-sm text-muted-foreground">
      <p data-testid="command-palette-no-results">
        {t('commandPalette.noResultsFor', { query: inputValue.trim() })}
      </p>
      <div className="flex flex-col gap-1 mt-3">
        <Command.Item
          value="create-new-contact"
          onSelect={onCreateContact}
          className="flex items-center gap-2 px-3 py-2 rounded-md cursor-pointer hover:bg-accent justify-center text-foreground"
          data-testid="command-palette-create-contact"
        >
          <UserPlus size={16} />
          <span>
            {t('commandPalette.createContactNamed', {
              name: inputValue.trim(),
            })}
          </span>
        </Command.Item>
        <Command.Item
          value="create-new-company"
          onSelect={onCreateCompany}
          className="flex items-center gap-2 px-3 py-2 rounded-md cursor-pointer hover:bg-accent justify-center text-foreground"
          data-testid="command-palette-create-company"
        >
          <Building2 size={16} />
          <span>
            {t('commandPalette.createCompanyNamed', {
              name: inputValue.trim(),
            })}
          </span>
        </Command.Item>
      </div>
    </div>
  );
};

/** Default view: command examples + recent updates */
const DefaultViewSection: React.FC<{
  recentEntries: NavigationEntry[];
  onSelectCommand: (cmd: CommandItem) => void;
  onSelectRecentEntry: (id: string, entityType: string) => void;
  formatLastInteraction: (date?: string) => string;
  commands: CommandItem[];
}> = ({
  recentEntries,
  onSelectCommand,
  onSelectRecentEntry,
  formatLastInteraction,
  commands,
}) => {
  const { t } = useTranslation();

  // Show only the first 4 commands as examples (create contact, create company, recent, activity)
  const exampleCommands = commands.filter((c) =>
    ['create-contact', 'create-company'].includes(c.id)
  );

  return (
    <>
      {exampleCommands.length > 0 && (
        <Command.Group
          heading={t('commandPalette.commandsHeading', 'Commands')}
        >
          {exampleCommands.map((command) => (
            <Command.Item
              key={command.id}
              value={command.id}
              onSelect={() => onSelectCommand(command)}
              className="flex items-center gap-2 px-4 py-2 mx-0 rounded-none cursor-pointer data-[selected=true]:bg-accent hover:bg-accent"
              data-testid={`command-item-${command.id}`}
            >
              {COMMAND_ICONS[command.id] || null}
              <span>{t(command.labelKey)}</span>
              {COMMAND_BADGES[command.id] && (
                <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                  {COMMAND_BADGES[command.id]}
                </span>
              )}
            </Command.Item>
          ))}
        </Command.Group>
      )}

      {recentEntries.length > 0 && (
        <Command.Group
          heading={t('commandPalette.recentUpdates', 'Recent Updates')}
        >
          {recentEntries.map((entry) => (
            <RecentEntryItem
              key={entry.entityId}
              entry={entry}
              onSelect={onSelectRecentEntry}
              formatLastInteraction={formatLastInteraction}
            />
          ))}
        </Command.Group>
      )}
    </>
  );
};

/** Empty state message for command mode or initial state */
const EmptyStateMessage: React.FC<{
  isCommandMode: boolean;
  inputValue: string;
}> = ({ isCommandMode, inputValue }) => {
  const { t } = useTranslation();

  if (isCommandMode) return <>{t('commandPalette.noCommandsFound')}</>;
  if (inputValue) return <>{t('commandPalette.noContactsFound')}</>;
  return <>{t('commandPalette.startTyping')}</>;
};

/** Search results sections (contacts + companies, exact + semantic matches) */
const SearchResultsSection: React.FC<{
  contactResults: ContactSearchResult[];
  companyResults: ContactSearchResult[];
  semanticResults: ContactSearchResult[];
  onSelectEntity: (id: string, entityType: string) => void;
  formatLastInteraction: (date?: string) => string;
}> = ({
  contactResults,
  companyResults,
  semanticResults,
  onSelectEntity,
  formatLastInteraction,
}) => {
  const { t } = useTranslation();

  return (
    <>
      {contactResults.length > 0 && (
        <Command.Group heading={t('navigation.contacts')}>
          {contactResults.map((result) => (
            <ContactResultItem
              key={result.entity.id}
              result={result}
              onSelect={(id) => onSelectEntity(id, 'Contact')}
              formatLastInteraction={formatLastInteraction}
            />
          ))}
        </Command.Group>
      )}
      {companyResults.length > 0 && (
        <Command.Group heading={t('navigation.companies')}>
          {companyResults.map((result) => (
            <ContactResultItem
              key={result.entity.id}
              result={result}
              onSelect={(id) => onSelectEntity(id, 'Company')}
              formatLastInteraction={formatLastInteraction}
            />
          ))}
        </Command.Group>
      )}
      {semanticResults.length > 0 && (
        <Command.Group heading={t('commandPalette.semanticMatches')}>
          {semanticResults.map((result) => (
            <ContactResultItem
              key={result.entity.id}
              result={result}
              onSelect={(id) =>
                onSelectEntity(id, result.entity.type || 'Contact')
              }
              formatLastInteraction={formatLastInteraction}
            />
          ))}
        </Command.Group>
      )}
    </>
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
    contactResults,
    companyResults,
    semanticResults,
    filteredCommands,
    defaultRecentEntries,
    showDefaultView,
    handleSelectEntity,
    handleSelectCommand,
    handleSelectRecentEntry,
    handleCreateFromSearch,
    handleCreateCompanyFromSearch,
  } = useCommandPaletteLogic(open, onOpenChange);

  const hasNoResults =
    !isCommandMode &&
    inputValue.trim().length > 0 &&
    results.length === 0 &&
    semanticResults.length === 0 &&
    !isSearching;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'p-0 gap-0 max-w-xl overflow-hidden rounded-xl',
          'bg-background! backdrop-blur-xl border border-border/50 shadow-2xl',
          '[&>button]:hidden',
          'top-[20%] translate-y-0',
          className
        )}
        overlayClassName="bg-black/20 backdrop-blur-[2px]"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">
          {t('commandPalette.title')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('commandPalette.description')}
        </DialogDescription>

        <Command
          className="[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-item]]:rounded-none [&_[cmdk-group]]:p-0 [&_[cmdk-group]_[role=presentation]]:p-0"
          loop
          shouldFilter={false}
        >
          <div className="flex items-center border-b px-3 bg-accent">
            <SearchIcon className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <Command.Input
              placeholder={t('commandPalette.searchPlaceholder')}
              value={inputValue}
              onValueChange={setInputValue}
              autoFocus
              className="flex h-11 w-full rounded-md bg-transparent! py-3 text-sm outline-none border-none shadow-none! placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 caret-foreground"
              data-testid="command-palette-input"
            />
            {isSearching && (
              <LoadingSpinner className="ml-2 h-4 w-4 animate-spin" />
            )}
          </div>

          <Command.List className="max-h-[300px] overflow-y-auto overflow-x-hidden">
            {hasNoResults && (
              <NoResultsSection
                inputValue={inputValue}
                onCreateContact={handleCreateFromSearch}
                onCreateCompany={handleCreateCompanyFromSearch}
              />
            )}

            {!hasNoResults && !showDefaultView && (
              <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
                <EmptyStateMessage
                  isCommandMode={isCommandMode}
                  inputValue={inputValue}
                />
              </Command.Empty>
            )}

            {/* Default view: command examples + recent updates */}
            {showDefaultView && (
              <DefaultViewSection
                recentEntries={defaultRecentEntries}
                onSelectCommand={handleSelectCommand}
                onSelectRecentEntry={handleSelectRecentEntry}
                formatLastInteraction={formatLastInteraction}
                commands={COMMANDS}
              />
            )}

            {/* Slash command mode */}
            {isCommandMode && filteredCommands.length > 0 && (
              <Command.Group
                heading={t('commandPalette.commandsHeading', 'Commands')}
              >
                {filteredCommands.map((command: CommandItem) => (
                  <Command.Item
                    key={command.id}
                    value={command.id}
                    onSelect={() => handleSelectCommand(command)}
                    className="flex items-center gap-2 px-4 py-2 mx-0 rounded-none cursor-pointer data-[selected=true]:bg-accent hover:bg-accent"
                    data-testid={`command-item-${command.id}`}
                  >
                    {COMMAND_ICONS[command.id] || null}
                    <span>{t(command.labelKey)}</span>
                    {COMMAND_BADGES[command.id] && (
                      <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                        {COMMAND_BADGES[command.id]}
                      </span>
                    )}
                    {command.shortcut && (
                      <kbd className="ml-auto pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
                        <span className="text-xs">
                          {navigator.platform?.includes('Mac') ? '' : 'Ctrl+'}
                        </span>
                        {command.shortcut}
                      </kbd>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Unified search results (contacts + companies) */}
            {!isCommandMode && !showDefaultView && (
              <SearchResultsSection
                contactResults={contactResults}
                companyResults={companyResults}
                semanticResults={semanticResults}
                onSelectEntity={handleSelectEntity}
                formatLastInteraction={formatLastInteraction}
              />
            )}
          </Command.List>

          <KeyboardHints />
        </Command>
      </DialogContent>
    </Dialog>
  );
};

export default CommandPalette;

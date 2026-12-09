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
import { UserPlus, Building2, Sparkles } from 'lucide-react';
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
  SlashCommandSection,
  NLQuerySection,
  COMMAND_ICONS,
  COMMAND_BADGES,
} from './CommandPaletteItems';
import type { CommandItem } from './CommandPaletteItems';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import { SearchMoreResultsHint } from '../shared/SearchMoreResultsHint';
import type { NavigationEntry } from '../../hooks/domain/useNavigationHistory';
import {
  useCommandPaletteLogic,
  useFormatLastInteraction,
  COMMANDS,
} from './useCommandPaletteLogic';
import { matchShellShortcut } from '../../hooks/ui/useShellShortcuts';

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

/**
 * No results state with create contact and company options. When the
 * semantic fallback could not run because its embeddings model is not on
 * disk yet (Story 91.3), one sentence says so above the create rows.
 */
const NoResultsSection: React.FC<{
  inputValue: string;
  semanticNotReady: boolean;
  onCreateContact: () => void;
  onCreateCompany: () => void;
}> = ({ inputValue, semanticNotReady, onCreateContact, onCreateCompany }) => {
  const { t } = useTranslation();

  return (
    <div className="py-4 px-4 text-center text-sm text-muted-foreground">
      <p data-testid="command-palette-no-results">
        {t('commandPalette.noResultsFor', { query: inputValue.trim() })}
      </p>
      {semanticNotReady && (
        <p
          className="mt-1 text-xs"
          data-testid="command-palette-semantic-not-ready"
        >
          {t('commandPalette.semanticNotReady')}
        </p>
      )}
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

/**
 * Below the list: the "more results" hint (Story 90.3) — outside the
 * listbox, so it is not a list option — then the keyboard hints.
 */
const PaletteFooter: React.FC<{
  /** Results shown when more match; null hides the hint. */
  moreResultsShown: number | null;
}> = ({ moreResultsShown }) => (
  <>
    <SearchMoreResultsHint
      visible={moreResultsShown !== null}
      shownCount={moreResultsShown ?? 0}
      className="border-t px-3 py-2"
      data-testid="command-palette-more-results"
    />
    <KeyboardHints />
  </>
);

/**
 * Search results sections: the deterministic contacts and companies first,
 * then the semantic matches group added beside them (Story 90.5).
 */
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
    hasNoResults,
    contactResults,
    companyResults,
    moreResultsShown,
    semanticResults,
    semanticNotReady,
    filteredCommands,
    defaultRecentEntries,
    showDefaultView,
    handleSelectEntity,
    handleSelectCommand,
    handleSelectRecentEntry,
    handleCreateFromSearch,
    handleCreateCompanyFromSearch,
    handleOpenLocalAISetup,
    handleCloseAutoFocus,
    isNlMode,
    isNlQuerying,
    nlResults,
    nlError,
  } = useCommandPaletteLogic(open, onOpenChange);

  // Story 86.4: ⌘K / Ctrl+K inside the open palette closes it here. cmdk's
  // vim binding claims Ctrl+K (previous item) and prevents its default, which
  // the shell listener honours; preventing it first makes cmdk skip that
  // binding and the shell skip the event — one press, one toggle.
  const handleCommandKeyDown = React.useCallback(
    (event: React.KeyboardEvent) => {
      if (matchShellShortcut(event.nativeEvent) !== 'commandPalette') return;
      event.preventDefault();
      onOpenChange(false);
    },
    [onOpenChange]
  );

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
        onCloseAutoFocus={handleCloseAutoFocus}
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
          onKeyDown={handleCommandKeyDown}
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
            {isNlMode && (
              <span
                className="ml-2 flex items-center gap-1 text-xs text-primary whitespace-nowrap"
                data-testid="nl-mode-indicator"
              >
                <Sparkles size={14} />
                {t('intelligence.nlQuery.modeLabel')}
              </span>
            )}
            {isSearching && (
              <LoadingSpinner className="ml-2 h-4 w-4 animate-spin" />
            )}
          </div>

          <Command.List className="max-h-[300px] overflow-y-auto overflow-x-hidden">
            {hasNoResults && (
              <NoResultsSection
                inputValue={inputValue}
                semanticNotReady={semanticNotReady}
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

            <SlashCommandSection
              isCommandMode={isCommandMode}
              filteredCommands={filteredCommands}
              onSelectCommand={handleSelectCommand}
            />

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

            {/* Story 90.5 (FR-L15): the plain-language interpretation comes
                after the deterministic results, in its own group, and never
                replaces them (Story 29.3 / 91.5 section). */}
            <NLQuerySection
              isNlMode={isNlMode}
              isNlQuerying={isNlQuerying}
              nlError={nlError}
              nlResults={nlResults}
              onSelectEntity={handleSelectEntity}
              formatLastInteraction={formatLastInteraction}
              onOpenLocalAISetup={handleOpenLocalAISetup}
            />
          </Command.List>

          <PaletteFooter moreResultsShown={moreResultsShown} />
        </Command>
      </DialogContent>
    </Dialog>
  );
};

export default CommandPalette;

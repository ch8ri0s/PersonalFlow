// SPDX-License-Identifier: EUPL-1.2
/**
 * CommandPalette Item Components
 *
 * Extracted from CommandPalette.tsx for ESLint max-lines compliance.
 * Story 3.3: Cmd+K Command Palette
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import { Plus } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../ui/Avatar';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import type { NavigationEntry } from '../../hooks/domain/useNavigationHistory';
import { useLocalAIStatus } from '../../hooks/ai/useLocalAIStatus';
import { LocalAIStatusNotice } from '../ai/LocalAIStatusNotice';

/** Command item definition */
export interface CommandItem {
  id: string;
  labelKey: string;
  shortcut?: string;
  icon?: React.ReactNode;
  action: () => void;
}

/** Get initials from a name for avatar fallback */
export const getInitials = (name: string): string => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

// Icon components
export const SearchIcon: React.FC<{ className?: string }> = ({ className }) => (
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

export const LoadingSpinner: React.FC<{ className?: string }> = ({
  className,
}) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" aria-hidden="true">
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

export const CommandIcon: React.FC<{ className?: string }> = ({
  className,
}) => (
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
export const CommandListItem: React.FC<{
  command: CommandItem;
  label: string;
  onSelect: (cmd: CommandItem) => void;
}> = ({ command, label, onSelect }) => (
  <Command.Item
    key={command.id}
    value={command.id}
    onSelect={() => onSelect(command)}
    className="flex items-center gap-2 px-4 py-2 mx-0 rounded-none cursor-pointer data-[selected=true]:bg-accent hover:bg-accent"
    data-testid={`command-item-${command.id}`}
  >
    {command.icon || <CommandIcon className="h-4 w-4" />}
    <span>{label}</span>
    {command.shortcut && (
      <kbd className="ml-auto pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
        <span className="text-xs">
          {navigator.platform?.includes('Mac') ? '' : 'Ctrl+'}
        </span>
        {command.shortcut}
      </kbd>
    )}
  </Command.Item>
);

/** Recent navigation entry item component */
export const RecentEntryItem: React.FC<{
  entry: NavigationEntry;
  onSelect: (id: string, entityType: string) => void;
  formatLastInteraction: (date?: string) => string;
}> = ({ entry, onSelect, formatLastInteraction }) => {
  return (
    <Command.Item
      value={entry.entityId}
      onSelect={() => onSelect(entry.entityId, entry.entityType)}
      className="flex items-center gap-3 px-4 py-2 mx-0 rounded-none cursor-pointer data-[selected=true]:bg-accent hover:bg-accent"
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
export const ContactResultItem: React.FC<{
  result: ContactSearchResult;
  onSelect: (id: string) => void;
  formatLastInteraction: (date?: string) => string;
}> = ({ result, onSelect, formatLastInteraction }) => {
  const { t } = useTranslation();
  const { entity } = result;
  const props = entity.properties || {};
  const displayName = entity.name || 'Unknown';
  const company = props.company || '';
  const jobTitle = props.job_title || '';
  const lastInteraction = props.last_interaction;

  const subtitle =
    jobTitle && company
      ? t('commandPalette.jobAtCompany', { jobTitle, company })
      : jobTitle || company || props.email || '';

  return (
    <Command.Item
      value={entity.id}
      onSelect={() => onSelect(entity.id)}
      className="flex items-center gap-3 px-4 py-2 mx-0 rounded-none cursor-pointer data-[selected=true]:bg-accent hover:bg-accent"
      data-testid={`contact-item-${entity.id}`}
    >
      <Avatar className="h-8 w-8">
        <AvatarImage src={props.avatar_url} alt={displayName} />
        <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col flex-1 min-w-0">
        <span className="font-medium truncate">{displayName}</span>
        <span className="text-sm text-muted-foreground truncate">
          {subtitle}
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

/** Command icon mapping (Story 29.3: moved from CommandPalette.tsx) */
export const COMMAND_ICONS: Record<string, React.ReactNode> = {
  'create-contact': <Plus size={16} />,
  'create-company': <Plus size={16} />,
};

/** Commands that carry a badge, and the translation key of its text. */
export const COMMAND_BADGES: Record<string, string> = {
  'create-contact': 'commandPalette.badges.new',
  'create-company': 'commandPalette.badges.new',
};

/** Slash command section (Story 29.3: extracted from CommandPalette.tsx) */
export const SlashCommandSection: React.FC<{
  isCommandMode: boolean;
  filteredCommands: CommandItem[];
  onSelectCommand: (cmd: CommandItem) => void;
}> = ({ isCommandMode, filteredCommands, onSelectCommand }) => {
  const { t } = useTranslation();

  if (!isCommandMode || filteredCommands.length === 0) return null;

  return (
    <Command.Group heading={t('commandPalette.commandsHeading', 'Commands')}>
      {filteredCommands.map((command: CommandItem) => (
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
              {t(COMMAND_BADGES[command.id])}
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
  );
};

/**
 * Story 91.5: the NL `noProvider` state — the local AI status sentence for
 * the current state, with the setup link where allowed. While the status is
 * unknown or reads `ready` (a race with a failure right after `ready`), the
 * generic `intelligence.nlQuery.noProvider` sentence shows. No error styling.
 */
export const NLQueryNoProvider: React.FC<{ onOpenSetup: () => void }> = ({
  onOpenSetup,
}) => {
  const { t } = useTranslation();
  const { status } = useLocalAIStatus();

  if (!status || status.state === 'ready') {
    return (
      <div
        className="py-4 px-4 text-center text-sm text-muted-foreground"
        data-testid="nl-query-error"
        data-error="noProvider"
        role="status"
        aria-live="polite"
      >
        {t('intelligence.nlQuery.noProvider')}
      </div>
    );
  }

  return (
    <div
      className="py-2 px-0 text-center"
      data-testid="nl-query-error"
      data-error="noProvider"
    >
      <LocalAIStatusNotice status={status} onOpenSetup={onOpenSetup} />
    </div>
  );
};

/** NL query results and error section (Story 29.3) */
export const NLQuerySection: React.FC<{
  isNlMode: boolean;
  isNlQuerying: boolean;
  nlError: string | null;
  nlResults: ContactSearchResult[];
  onSelectEntity: (id: string, entityType: string) => void;
  formatLastInteraction: (date?: string) => string;
  /** Story 91.5: opens local AI setup (closes the palette first). */
  onOpenLocalAISetup: () => void;
}> = ({
  isNlMode,
  isNlQuerying,
  nlError,
  nlResults,
  onSelectEntity,
  formatLastInteraction,
  onOpenLocalAISetup,
}) => {
  const { t } = useTranslation();

  if (!isNlMode) return null;

  if (isNlQuerying) {
    return (
      <div className="py-4 text-center text-sm text-muted-foreground">
        {t('intelligence.nlQuery.processing')}
      </div>
    );
  }

  if (nlError === 'noProvider') {
    return <NLQueryNoProvider onOpenSetup={onOpenLocalAISetup} />;
  }

  if (nlError) {
    return (
      <div
        className="py-4 px-4 text-center text-sm text-muted-foreground"
        data-testid="nl-query-error"
        role="status"
        aria-live="polite"
      >
        {t(`intelligence.nlQuery.${nlError}`)}
      </div>
    );
  }

  if (nlResults.length > 0) {
    return (
      <Command.Group heading={t('commandPalette.aiInterpretation')}>
        {nlResults.map((result) => (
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
    );
  }

  return null;
};

// SPDX-License-Identifier: EUPL-1.2
/**
 * useCommandPaletteLogic Hook
 *
 * Extracted from CommandPalette.tsx for ESLint max-lines compliance.
 * Story 3.3: Cmd+K Command Palette
 * Story 16.4: Unified search, slash commands, recent activity
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import { useNavigationHistory } from '../../hooks/domain/useNavigationHistory';
import { useUIStore } from '../../stores/uiStore';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import type { CommandItem } from './CommandPaletteItems';
import { usePaletteCloseFocus } from './usePaletteCloseFocus';
import { searchClient, intelligenceDirectClient } from '../../ipc/clients';
import { isCompany, isContact } from '../../../../services/kg/entityType';
import { NL_QUERY_MAX_CHARS } from '../../../../shared/nlQueryLimits';
import { aiProvidersRouterState } from '../../pages/settings/settingsNavigation';

/** NL query error codes the palette shows as a sentence (Story 91.5). */
const NL_ERROR_BY_CODE: ReadonlyMap<string, string> = new Map([
  ['NL_QUERY_NO_PROVIDER', 'noProvider'],
  ['NL_QUERY_TOO_LONG', 'tooLong'],
]);

/**
 * "Go to" commands as `[id, label key suffix, route]`. Mirrors the Classic
 * rail (`buildNavItems`) plus Settings; Network is left out because it
 * switches to Graph mode instead of opening a page.
 */
const GO_TO_COMMANDS: ReadonlyArray<readonly [string, string, string]> = [
  ['dashboard', 'goToDashboard', '/dashboard'],
  ['contacts', 'goToContacts', '/contacts'],
  ['companies', 'goToCompanies', '/companies'],
  ['tasks', 'goToTasks', '/tasks'],
  ['duplicates', 'goToDuplicates', '/duplicates'],
  ['suggestions', 'goToSuggestions', '/suggestions'],
  ['recheck-queue', 'goToRecheckQueue', '/recheck-queue'],
  ['bookmarks', 'goToBookmarks', '/bookmarks'],
  ['settings', 'settings', '/settings'],
];

const COMMAND_ROUTES = new Map(
  GO_TO_COMMANDS.map(([id, , route]) => [id, route])
);

// Available commands when user types "/"
export const COMMANDS: CommandItem[] = [
  {
    id: 'create-contact',
    labelKey: 'commandPalette.commands.createContact',
    action: () => {},
  },
  {
    id: 'create-company',
    labelKey: 'commandPalette.commands.createCompany',
    action: () => {},
  },
  ...GO_TO_COMMANDS.map(([id, labelSuffix]) => ({
    id,
    labelKey: `commandPalette.commands.${labelSuffix}`,
    action: () => {},
  })),
];

/**
 * Parse a search query into initial contact data for pre-populating the create modal.
 * - Contains "@" → email field
 * - Contains a space → firstName + lastName
 * - Otherwise → firstName
 */
export function parseSearchQueryToContactData(
  query: string
): Record<string, any> {
  const trimmed = query.trim();
  if (!trimmed) return {};

  if (trimmed.includes('@')) {
    return { emails: [{ value: trimmed }] };
  }

  const spaceIndex = trimmed.indexOf(' ');
  if (spaceIndex > 0) {
    return {
      firstName: trimmed.slice(0, spaceIndex),
      lastName: trimmed.slice(spaceIndex + 1).trim(),
    };
  }

  return { firstName: trimmed };
}

/**
 * NL query detection heuristic (Story 29.3)
 *
 * Returns true when the input looks like a natural language question
 * rather than a simple keyword search.
 *
 * Triggers: starts with question words, or ends with "?"
 */
const NL_QUESTION_PREFIXES = [
  'who',
  'what',
  'show',
  'find',
  'which',
  'how many',
  'list',
  'get',
  'search for',
];

export function isNaturalLanguageQuery(input: string): boolean {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed.length < 5) return false;
  if (trimmed.endsWith('?')) return true;
  // Match on word boundaries — "find alice" triggers but "findlay" does not
  return NL_QUESTION_PREFIXES.some((prefix) => {
    if (!trimmed.startsWith(prefix)) return false;
    if (prefix.includes(' ')) return true;
    const nextChar = trimmed[prefix.length];
    return nextChar === undefined || nextChar === ' ';
  });
}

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
// eslint-disable-next-line max-lines-per-function -- Orchestrator hook managing search, commands, and navigation
export const useCommandPaletteLogic = (
  open: boolean,
  onOpenChange: (open: boolean) => void
) => {
  // Story 86.9 (AD-116): every result reaches its page through the one way
  // to a shell route, so a result picked in Graph mode opens in Classic.
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  // Story 86.4: a close that navigates moves focus to #shell-main.
  const { markNavigated, handleCloseAutoFocus } = usePaletteCloseFocus(open);
  const navigate = React.useCallback(
    (to: string) => {
      markNavigated();
      navigateClassic(to);
    },
    [markNavigated, navigateClassic]
  );
  const { t } = useTranslation();
  const [inputValue, setInputValue] = React.useState('');
  const [semanticResults, setSemanticResults] = React.useState<
    ContactSearchResult[]
  >([]);
  const [isSemanticSearching, setIsSemanticSearching] = React.useState(false);
  // Story 91.3: the embeddings model is not on disk yet, so the semantic
  // fallback cannot run; the palette says so in one sentence.
  const [semanticNotReady, setSemanticNotReady] = React.useState(false);
  const [nlResults, setNlResults] = React.useState<ContactSearchResult[]>([]);
  const [isNlQuerying, setIsNlQuerying] = React.useState(false);
  const [nlError, setNlError] = React.useState<string | null>(null);
  const {
    results,
    isSearching,
    setSearchQuery,
    clearSearch,
    hasSearched,
    hasMore,
  } = useContactTextSearch({ debounceMs: 100, limit: 10 });
  const { recentEntries, refresh: refreshRecent } = useNavigationHistory({
    autoFetch: false,
    limit: 5,
    entityType: undefined,
  });

  const isCommandMode = inputValue.startsWith('/');
  const commandQuery = isCommandMode ? inputValue.slice(1).trim() : '';
  const searchQuery = isCommandMode ? '' : inputValue;
  const isNlMode = !isCommandMode && isNaturalLanguageQuery(inputValue);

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

  // Semantic search fallback: when fullText returns 0 results and query >= 3 chars
  React.useEffect(() => {
    if (
      !isCommandMode &&
      results.length === 0 &&
      inputValue.trim().length >= 3 &&
      hasSearched &&
      !isSearching
    ) {
      let cancelled = false;
      setIsSemanticSearching(true);
      setSemanticNotReady(false);

      void (async () => {
        try {
          // IPC schema for kg:search:semantic uses snake_case param names
          const res = await searchClient.semantic({
            query: inputValue.trim(),
            entity_types: ['Contact', 'Company'],
            limit: 5,
          });

          if (cancelled) return;
          const errorCode = (res as { errorCode?: string }).errorCode;
          setSemanticNotReady(errorCode === 'SEMANTIC_SEARCH_NOT_READY');
          if (res.success && res.data) {
            const resData = res.data as any;
            const semanticData: ContactSearchResult[] = (
              Array.isArray(resData) ? resData : resData.results || []
            ).map((item: any) => ({
              entity: {
                id: item.entity?.id || item.id,
                name: item.entity?.name || item.name || 'Unknown',
                type: item.entity?.type || item.type || 'Contact',
                properties: item.entity?.properties || item.properties || {},
              },
              matchType: 'semantic' as const,
            }));
            setSemanticResults(semanticData);
          } else {
            // A failed (or not-ready) answer must not leave the previous
            // query's matches on screen.
            setSemanticResults([]);
          }
        } catch {
          // Semantic search failure is non-fatal
          if (!cancelled) {
            setSemanticResults([]);
            setSemanticNotReady(false);
          }
        } finally {
          if (!cancelled) setIsSemanticSearching(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    } else {
      setSemanticResults([]);
      setIsSemanticSearching(false);
      setSemanticNotReady(false);
    }
  }, [results.length, inputValue, hasSearched, isSearching, isCommandMode]);

  // NL query effect (Story 29.3): when input matches NL heuristic, call NL query service
  React.useEffect(() => {
    if (!isNlMode || inputValue.trim().length < 5) {
      setNlResults([]);
      setNlError(null);
      return;
    }

    // Story 91.5: an over-cap question is refused here with the "too long"
    // sentence — never cut, never sent.
    const question = inputValue.trim();
    if (question.length > NL_QUERY_MAX_CHARS) {
      setNlResults([]);
      setIsNlQuerying(false);
      setNlError('tooLong');
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsNlQuerying(true);
      setNlError(null);
      try {
        const res = await intelligenceDirectClient.nlQuery(question);
        if (cancelled) return;

        if (res.success && res.data) {
          const resData = res.data as {
            results?: Array<{
              entityId: string;
              name: string;
              entityType: string;
              properties?: Record<string, unknown>;
              score?: number;
            }>;
          };
          const mapped: ContactSearchResult[] = (resData.results || []).map(
            (item) => ({
              entity: {
                id: item.entityId,
                name: item.name || 'Unknown',
                type: item.entityType || 'Contact',
                properties: (item.properties as Record<string, unknown>) || {},
              },
              matchType: 'semantic' as const,
            })
          );
          setNlResults(mapped);
        } else {
          const errorCode = (res as { errorCode?: string }).errorCode;
          setNlError(
            (errorCode && NL_ERROR_BY_CODE.get(errorCode)) || 'parseError'
          );
          setNlResults([]);
        }
      } catch {
        if (!cancelled) {
          setNlError('parseError');
          setNlResults([]);
        }
      } finally {
        if (!cancelled) setIsNlQuerying(false);
      }
    }, 500); // 500ms debounce for NL queries (heavier than FTS)

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isNlMode, inputValue]);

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
      setSemanticResults([]);
      setSemanticNotReady(false);
      setNlResults([]);
      setNlError(null);
      setIsNlQuerying(false);
    }
  }, [open, clearSearch]);

  const handleSelectEntity = React.useCallback(
    (entityId: string, entityType: string) => {
      onOpenChange(false);
      const route = entityType === 'Company' ? '/companies' : '/contacts';
      navigate(`${route}/${entityId}`);
    },
    [navigate, onOpenChange]
  );

  // handleSelectRecentEntry reuses handleSelectEntity since they share the same logic
  const handleSelectRecentEntry = handleSelectEntity;

  const handleSelectCommand = React.useCallback(
    (command: CommandItem) => {
      onOpenChange(false);
      if (command.id === 'create-contact') {
        useUIStore.getState().setShowGlobalAddModal(true);
        return;
      }
      if (command.id === 'create-company') {
        useUIStore.getState().setShowGlobalAddCompanyModal(true);
        return;
      }
      const route = COMMAND_ROUTES.get(command.id);
      if (route) {
        navigate(route);
      } else {
        command.action();
      }
    },
    [navigate, onOpenChange]
  );

  // Story 91.5: the local AI setup link of the NL `noProvider` notice closes
  // the palette and opens Settings → AI Providers (AD-116: navigateClassic,
  // so it also leaves Graph mode).
  const handleOpenLocalAISetup = React.useCallback(() => {
    markNavigated();
    onOpenChange(false);
    navigateClassic('/settings', aiProvidersRouterState());
  }, [markNavigated, navigateClassic, onOpenChange]);

  const handleCreateFromSearch = React.useCallback(() => {
    onOpenChange(false);
    const initialData = parseSearchQueryToContactData(inputValue);
    useUIStore.getState().setShowGlobalAddModal(true, initialData);
  }, [onOpenChange, inputValue]);

  const handleCreateCompanyFromSearch = React.useCallback(() => {
    onOpenChange(false);
    const trimmed = inputValue.trim();
    useUIStore
      .getState()
      .setShowGlobalAddCompanyModal(true, trimmed ? { name: trimmed } : {});
  }, [onOpenChange, inputValue]);

  // Determine if we should show recent entries (empty input, not command mode)
  const showRecent = !isCommandMode && inputValue.trim() === '';

  // Split results by entity type for unified search
  const contactResults = React.useMemo(
    () => results.filter((r) => isContact(r.entity)),
    [results]
  );

  const companyResults = React.useMemo(
    () => results.filter((r) => isCompany(r.entity)),
    [results]
  );

  // Default view: limit recent entries to 2
  const defaultRecentEntries = React.useMemo(
    () => (showRecent ? recentEntries.slice(0, 2) : []),
    [showRecent, recentEntries]
  );

  // Default view: show command examples when input is empty
  const showDefaultView = showRecent;

  const anySearching = isSearching || isSemanticSearching || isNlQuerying;
  // Typed text, no exact or semantic match, nothing in flight: the palette
  // shows "No results" with the create rows (and the semantic-not-ready
  // sentence when it applies, Story 91.3).
  const hasNoResults =
    !isCommandMode &&
    inputValue.trim().length > 0 &&
    results.length === 0 &&
    semanticResults.length === 0 &&
    !anySearching;

  return {
    inputValue,
    setInputValue,
    isCommandMode,
    isSearching: anySearching,
    hasNoResults,
    results,
    // Story 90.3: how many results are shown when more match (the hint's
    // count), or null when there is no hint to show.
    moreResultsShown:
      !isCommandMode && !showDefaultView && hasMore
        ? contactResults.length + companyResults.length
        : null,
    contactResults,
    companyResults,
    semanticResults,
    semanticNotReady,
    filteredCommands,
    recentEntries,
    defaultRecentEntries,
    showRecent,
    showDefaultView,
    isNlMode,
    isNlQuerying,
    nlResults,
    nlError,
    handleSelectEntity,
    handleSelectCommand,
    handleSelectRecentEntry,
    handleCreateFromSearch,
    handleCreateCompanyFromSearch,
    handleOpenLocalAISetup,
    handleCloseAutoFocus,
  };
};

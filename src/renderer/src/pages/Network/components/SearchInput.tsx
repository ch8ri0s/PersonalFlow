// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, X } from 'lucide-react';
import { Badge } from '../../../ui/shadcn/badge';
import { Skeleton } from '../../../ui/shadcn/skeleton';
import type { SearchError } from '../../../hooks/domain/useNetworkSearch';

interface SearchInputProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  /** The clear button: clears the search and the selection. */
  onClearSearch: () => void;
  /**
   * Escape in the box: clears only the query and closes the results — no
   * deselect, no graph remount (DW-248).
   */
  onClearQuery: () => void;
  searchResults: Array<{
    id: string;
    name: string;
    type: string;
    isSemanticOnly: boolean;
    /** Match exists but is hidden in the current graph mode (Story 61.4). */
    notInThisView?: boolean;
  }>;
  showResults: boolean;
  searching: boolean;
  fallbackUsed: boolean;
  searchError: SearchError | null;
  onPickEntity: (entity: { id: string; name: string; type: string }) => void;
  onSearchFocus: () => void;
  tNetwork: (key: string) => string;
  t: (key: string, params?: Record<string, any>) => string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  searchQuery,
  onSearchChange,
  onClearSearch,
  onClearQuery,
  searchResults,
  showResults,
  searching,
  fallbackUsed,
  searchError,
  onPickEntity,
  onSearchFocus,
  tNetwork,
  t,
}) => {
  const semanticBadgeLabel = t('search.badge.semantic');
  // Story 61.4 — "not in this view". The accessible name comes from the
  // translated hint, NOT a hardcoded English suffix like the badge above.
  const notInViewLabel = t('graphMode.search.notInView');
  const notInViewHint = t('graphMode.search.notInViewHint');
  // Skeletons only render on cold-cache: actively searching with no
  // previous results to display (Scenario 7).
  const showSkeletons = searching && searchResults.length === 0;
  const showFallback = fallbackUsed && !searching && searchResults.length > 0;
  // Escape in the box clears only the query and keeps focus here; the
  // graph's Escape yields to text fields outside its overlays (DW-248). An
  // IME-cancelling or held Escape is left alone.
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape' || searchQuery === '') return;
    if (event.nativeEvent.isComposing || event.repeat) return;
    event.preventDefault();
    onClearQuery();
  };

  return (
    <div
      className="relative ml-auto min-w-[240px] max-w-sm"
      data-testid="page-network-search-container"
    >
      <div className="flex items-center gap-2 h-8 rounded-md bg-muted px-2">
        <Search className="h-3.5 w-3.5 text-muted-foreground" />
        <input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={onSearchFocus}
          onKeyDown={handleKeyDown}
          placeholder={tNetwork('searchPlaceholder')}
          className="w-full bg-transparent outline-none text-xs text-foreground placeholder:text-muted-foreground"
          data-testid="page-network-search-input"
          aria-label={tNetwork('searchPlaceholder')}
        />
        {searchQuery && (
          <button
            onClick={onClearSearch}
            className="text-muted-foreground hover:text-foreground focus:ring-ring rounded-sm"
            data-testid="page-network-search-clear-button"
            aria-label={t('accessibility.clearSearch')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* aria-live="polite" count region (Scenario 11): announces result
        count to screen readers without stealing focus. Visually hidden. */}
      <div
        aria-live="polite"
        className="sr-only"
        data-testid="page-network-search-aria-live"
      >
        {!searching && searchResults.length > 0
          ? t('search.results.count', { count: searchResults.length })
          : ''}
      </div>

      {showResults && (
        <div
          className="absolute left-0 right-0 top-[110%] z-10 rounded-md bg-popover p-1 max-h-64 overflow-auto"
          data-testid="page-network-search-results"
        >
          {searchError && (
            <div
              role="alert"
              className="px-2 py-1.5 text-xs text-destructive"
              data-testid="page-network-search-error"
            >
              {t('search.error.serviceUnavailable')}
            </div>
          )}

          {showFallback && (
            <output
              className="block px-2 py-1.5 text-xs text-muted-foreground"
              data-testid="page-network-search-fallback"
            >
              {t('search.fallback.lexicalOnly')}
            </output>
          )}

          {showSkeletons && (
            <div data-testid="page-network-search-skeletons">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  aria-busy="true"
                  className="px-2 py-1.5"
                  data-testid={`page-network-search-skeleton-${i}`}
                >
                  <Skeleton variant="text" className="w-3/4" />
                </div>
              ))}
            </div>
          )}

          {!searching && searchResults.length === 0 && !searchError && (
            <div className="px-2 py-1.5 text-xs text-muted-foreground">
              {tNetwork('noResults')}
            </div>
          )}
          {!searching &&
            searchResults.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() =>
                  onPickEntity({ id: r.id, name: r.name, type: r.type })
                }
                className="w-full text-left px-2 py-1.5 text-xs hover:bg-muted rounded-sm focus:ring-ring flex items-center justify-between gap-2"
                data-testid={`page-network-search-result-${r.id}`}
              >
                <span className="truncate">
                  <span className="font-medium text-foreground">{r.name}</span>
                  <span className="text-muted-foreground ml-1">({r.type})</span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  {r.notInThisView && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 text-muted-foreground"
                      aria-label={notInViewHint}
                      data-testid={`page-network-search-not-in-view-badge-${r.id}`}
                    >
                      {notInViewLabel}
                    </Badge>
                  )}
                  {r.isSemanticOnly && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0"
                      aria-label={`${semanticBadgeLabel} — found by meaning, not keyword`}
                      data-testid={`page-network-search-semantic-badge-${r.id}`}
                    >
                      {semanticBadgeLabel}
                    </Badge>
                  )}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
};

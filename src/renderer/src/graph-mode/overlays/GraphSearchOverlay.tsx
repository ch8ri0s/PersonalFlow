// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSearchOverlay - Cmd+K search overlay for graph mode
 *
 * Centers graph on selected entity instead of navigating to a page.
 * Reuses the contact search logic from useContactTextSearch. Escape is handled
 * by the graph's one Escape handler (`useGraphEscape`, Story 86.10), which
 * closes this overlay alone.
 */

import React, {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
} from 'react';
import { Search, X } from 'lucide-react';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import { useUIStore } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { ENTITY_COLORS } from '../../components/RelationshipGraph/GraphLegend';
import { annotateSearchResults } from '../../components/RelationshipGraph/graphSearchVisibility';
import { LoadingSpinner } from '../../components/LoadingSpinner';

interface GraphSearchOverlayProps {
  /** Focus a result through the canvas's own click path (Story 61.4). */
  onFocusEntity?: (entityId: string) => void;
  /** Post-`nodeReducer` visibility probe; absent means "do not flag". */
  isEntityVisible?: (entityId: string) => boolean;
  /** Re-render signal for the ref-pulled probe (Story 61.4). */
  graphRevision?: number;
}

export const GraphSearchOverlay: React.FC<GraphSearchOverlayProps> = ({
  onFocusEntity,
  isEntityVisible,
  graphRevision = 0,
}) => {
  const { tGraphMode } = useTranslation();
  const [inputValue, setInputValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const closeGraphSearch = useUIStore((state) => state.closeGraphSearch);
  const { results, isSearching, setSearchQuery, clearSearch } =
    useContactTextSearch({ debounceMs: 100, limit: 10 });

  const annotatedResults = useMemo(
    () =>
      annotateSearchResults(
        results.map((result) => ({ id: result.entity.id, result })),
        isEntityVisible
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, isEntityVisible, graphRevision]
  );

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Update search query when input changes
  useEffect(() => {
    setSearchQuery(inputValue);
  }, [inputValue, setSearchQuery]);

  // Cleanup on unmount
  useEffect(() => {
    return () => clearSearch();
  }, [clearSearch]);

  // A click on the backdrop itself closes the search; clicks inside the
  // dialog bubble up with another target. Attached here rather than as a JSX
  // `onClick`, so the backdrop stays a plain non-interactive element (a11y).
  const backdropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const backdrop = backdropRef.current;
    if (!backdrop) return undefined;
    const handleClick = (event: MouseEvent) => {
      if (event.target === backdrop) closeGraphSearch();
    };
    backdrop.addEventListener('click', handleClick);
    return () => backdrop.removeEventListener('click', handleClick);
  }, [closeGraphSearch]);

  /**
   * Focus the match — it used to call `setGraphCenterEntity`, which re-seeds a
   * 2-hop ego network: an entirely different semantic from "frame this node"
   * (Story 61.4). A match that is not in the current view is a no-op inside
   * `focusEntity`, so camera, dimming, chip and selection stay untouched.
   */
  const handleSelect = useCallback(
    (entityId: string) => {
      onFocusEntity?.(entityId);
      closeGraphSearch();
    },
    [onFocusEntity, closeGraphSearch]
  );

  return (
    <div
      ref={backdropRef}
      className="absolute inset-0 z-50 flex justify-center items-center"
      data-graph-overlay=""
    >
      {/* The dialog carries `data-graph-overlay` too: the graph's Escape
          handler yields to any dialog without it (Story 86.10). A native
          non-modal <dialog open>: `relative h-auto text-foreground` undo the
          user-agent dialog styles (absolute, fit-content, CanvasText). */}
      <dialog
        open
        className="relative h-auto w-[560px] max-h-[400px] bg-background text-foreground border border-border rounded-xl shadow-2xl overflow-hidden flex flex-col"
        data-graph-overlay=""
        aria-label={tGraphMode('search.title')}
        aria-describedby="graph-search-desc"
      >
        <span id="graph-search-desc" className="sr-only">
          {tGraphMode('search.description')}
        </span>
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search size={16} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={tGraphMode('search.placeholder')}
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            data-testid="graph-search-input"
          />
          <button
            onClick={closeGraphSearch}
            className="text-muted-foreground hover:text-foreground"
            aria-label={tGraphMode('search.close')}
          >
            <X size={16} />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2">
          {isSearching && (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <LoadingSpinner size="xs" centered={false} />
              <span className="ml-2">{tGraphMode('search.searching')}</span>
            </div>
          )}

          {!isSearching && inputValue && results.length === 0 && (
            <div className="text-center py-8 text-sm text-muted-foreground">
              {tGraphMode('search.noResults')}
            </div>
          )}

          {annotatedResults.map(({ result, notInThisView }) => {
            const entity = result.entity;
            const entityType = entity.type || 'Contact';
            const color =
              ENTITY_COLORS[entityType as keyof typeof ENTITY_COLORS] ||
              '#64748b';

            return (
              <button
                key={entity.id}
                type="button"
                onClick={() => handleSelect(entity.id)}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted text-left transition-colors"
                data-testid={`graph-search-result-${entity.id}`}
              >
                <div
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-foreground truncate">
                    {entity.name ||
                      `${entity.properties?.first_name || ''} ${entity.properties?.last_name || ''}`.trim() ||
                      'Unknown'}
                  </div>
                  {entity.properties?.company_name && (
                    <div className="text-xs text-muted-foreground truncate">
                      {entity.properties.company_name}
                    </div>
                  )}
                </div>
                {notInThisView && (
                  <span
                    className="text-[10px] text-muted-foreground border border-border rounded-full px-1.5 py-0 shrink-0"
                    aria-label={tGraphMode('search.notInViewHint')}
                    data-testid={`graph-search-not-in-view-badge-${entity.id}`}
                  >
                    {tGraphMode('search.notInView')}
                  </span>
                )}
                <span className="text-xs text-muted-foreground shrink-0">
                  {entityType}
                </span>
              </button>
            );
          })}
        </div>
      </dialog>
    </div>
  );
};

export default GraphSearchOverlay;

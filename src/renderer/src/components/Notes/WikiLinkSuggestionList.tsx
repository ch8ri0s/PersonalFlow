/**
 * WikiLink Suggestion List Component
 *
 * Autocomplete popup for [[ backlink suggestions.
 * Shows contacts, companies, and notes from the Knowledge Graph.
 *
 * Story 17.1, Task 2.3
 */
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useState,
  useCallback,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { User, Building2, FileText, Search } from 'lucide-react';

export interface WikiLinkSuggestionItem {
  entityId: string;
  entityName: string;
  entityType: 'Contact' | 'Company' | 'Note';
}

interface WikiLinkSuggestionListProps {
  items: WikiLinkSuggestionItem[];
  command: (item: WikiLinkSuggestionItem) => void;
  isLoading?: boolean;
}

export interface WikiLinkSuggestionListRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

const entityTypeIcon: Record<string, React.ReactNode> = {
  Contact: (
    <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
  ),
  Company: (
    <Building2
      className="h-3.5 w-3.5 text-muted-foreground"
      aria-hidden="true"
    />
  ),
  Note: (
    <FileText
      className="h-3.5 w-3.5 text-muted-foreground"
      aria-hidden="true"
    />
  ),
};

export const WikiLinkSuggestionList = forwardRef<
  WikiLinkSuggestionListRef,
  WikiLinkSuggestionListProps
>(({ items, command, isLoading }, ref) => {
  const { t } = useTranslation();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset selection when items change
  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  // Scroll selected item into view
  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const selected = container.querySelector('[data-selected="true"]');
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const selectItem = useCallback(
    (index: number) => {
      const item = items[index];
      if (item) {
        command(item);
      }
    },
    [items, command]
  );

  const upHandler = useCallback(() => {
    setSelectedIndex((prev) => (prev + items.length - 1) % items.length);
  }, [items.length]);

  const downHandler = useCallback(() => {
    setSelectedIndex((prev) => (prev + 1) % items.length);
  }, [items.length]);

  const enterHandler = useCallback(() => {
    selectItem(selectedIndex);
  }, [selectItem, selectedIndex]);

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }: { event: KeyboardEvent }) => {
      if (event.key === 'ArrowUp') {
        upHandler();
        return true;
      }

      if (event.key === 'ArrowDown') {
        downHandler();
        return true;
      }

      if (event.key === 'Enter') {
        enterHandler();
        return true;
      }

      return false;
    },
  }));

  if (isLoading) {
    return (
      <div
        className="z-50 rounded-lg border bg-popover p-2 shadow-md w-64"
        data-testid="wiki-link-suggestions"
        role="listbox"
        aria-label={t('notes.backlinkSuggestions')}
      >
        <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
          <Search className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
          {t('notes.searchingEntities')}
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        className="z-50 rounded-lg border bg-popover p-2 shadow-md w-64"
        data-testid="wiki-link-suggestions"
        role="listbox"
        aria-label={t('notes.backlinkSuggestions')}
      >
        <div className="px-2 py-1.5 text-sm text-muted-foreground">
          {t('notes.noEntitiesFound')}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="z-50 rounded-lg border bg-popover shadow-md w-64 max-h-56 overflow-y-auto"
      data-testid="wiki-link-suggestions"
      role="listbox"
      aria-label={t('notes.backlinkSuggestions')}
    >
      {items.map((item, index) => (
        <button
          key={item.entityId}
          type="button"
          role="option"
          aria-selected={index === selectedIndex}
          data-selected={index === selectedIndex}
          data-testid={`wiki-link-suggestion-${item.entityId}`}
          className={`flex items-center gap-2 w-full px-3 py-2 text-sm text-left transition-colors ${
            index === selectedIndex
              ? 'bg-accent text-accent-foreground'
              : 'hover:bg-accent/50'
          }`}
          onClick={() => selectItem(index)}
          onMouseEnter={() => setSelectedIndex(index)}
        >
          {entityTypeIcon[item.entityType] || (
            <FileText
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <span className="truncate flex-1">{item.entityName}</span>
          <span className="text-xs text-muted-foreground shrink-0">
            {item.entityType}
          </span>
        </button>
      ))}
    </div>
  );
});

WikiLinkSuggestionList.displayName = 'WikiLinkSuggestionList';

// SPDX-License-Identifier: EUPL-1.2
/**
 * SearchEmptyState - Empty state for contact search results
 *
 * Story 3.1: Text Search for Contacts
 * AC #4: Empty results state with "Create new contact" option
 */

import React from 'react';
import { Search, Plus, X } from 'lucide-react';
import { Button } from '../../ui/shadcn/button';

export interface SearchEmptyStateProps {
  /** The current search query */
  searchQuery: string;
  /** Callback when user clicks "Create as new contact" */
  onCreateContact: (searchTerm: string) => void;
  /** Callback when user clicks "Clear search" */
  onClearSearch: () => void;
  /** Custom "No results found" message */
  noResultsMessage?: string;
  /** Custom "Clear search" button label */
  clearSearchLabel?: string;
  /** Custom "Create as new contact" button label */
  createContactLabel?: string;
}

/**
 * Empty state component displayed when a search returns no results.
 * Provides options to clear the search or create a new contact with
 * the search term pre-populated.
 */
export const SearchEmptyState: React.FC<SearchEmptyStateProps> = ({
  searchQuery,
  onCreateContact,
  onClearSearch,
  noResultsMessage = 'No results found',
  clearSearchLabel = 'Clear search',
  createContactLabel = 'Create as new contact',
}) => {
  // Truncate long search queries for display
  const displayQuery =
    searchQuery.length > 50 ? `${searchQuery.slice(0, 50)}...` : searchQuery;

  const handleCreateClick = () => {
    onCreateContact(searchQuery);
  };

  return (
    <div
      className="flex flex-col items-center justify-center py-12 px-6"
      data-testid="search-empty-state"
      role="status"
      aria-live="polite"
    >
      {/* Search icon */}
      <div className="mb-4 rounded-full bg-muted p-3">
        <Search className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      </div>

      {/* No results message */}
      <h3 className="mb-2 text-lg font-medium text-foreground">
        {noResultsMessage}
      </h3>

      {searchQuery && (
        <p className="mb-6 text-sm text-muted-foreground">
          No contacts match "{displayQuery}"
        </p>
      )}

      {/* Action buttons */}
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onClearSearch}
          aria-label={clearSearchLabel}
        >
          <X className="mr-2 h-4 w-4" aria-hidden="true" />
          {clearSearchLabel}
        </Button>

        {searchQuery && (
          <Button
            variant="default"
            size="sm"
            onClick={handleCreateClick}
            aria-label={`${createContactLabel}: ${displayQuery}`}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            {createContactLabel}: "{displayQuery}"
          </Button>
        )}
      </div>
    </div>
  );
};

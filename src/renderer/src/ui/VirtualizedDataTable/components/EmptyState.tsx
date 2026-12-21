// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Plus } from 'lucide-react';
import { Button } from '../../shadcn/button';
import { TableCell, TableRow } from '../../Table';

interface EmptyStateProps {
  columnsLength: number;
  hasSearchFilter: boolean;
  emptyMessage: string;
  onClearSearch: () => void;
  /** The current search term to display in create button */
  searchTerm?: string;
  /** Callback when user wants to create entity from search term */
  onCreateFromSearch?: (searchTerm: string) => void;
  /** Label for the create button (e.g., "Create as new contact") */
  createFromSearchLabel?: string;
  /** Translated "No results match your search" message */
  noResultsMessage?: string;
  /** Translated "Clear search" button label */
  clearSearchLabel?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  columnsLength,
  hasSearchFilter,
  emptyMessage,
  onClearSearch,
  searchTerm,
  onCreateFromSearch,
  createFromSearchLabel,
  noResultsMessage,
  clearSearchLabel,
}) => {
  // Story 90.8: translated defaults; callers may still pass their own labels.
  const { t } = useTranslation();
  const createLabel = createFromSearchLabel ?? t('dataTable.createFromSearch');
  return (
    <TableRow>
      <TableCell colSpan={columnsLength} className="h-24 text-center py-8">
        {hasSearchFilter ? (
          <div className="flex flex-col items-center justify-center py-6 space-y-2">
            <Search
              className="h-6 w-6 text-[var(--color-gray-400)]"
              aria-hidden="true"
            />
            <p className="text-sm text-[var(--color-gray-500)]">
              {noResultsMessage ?? t('dataTable.noResultsMatchSearch')}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <Button variant="outline" size="sm" onClick={onClearSearch}>
                {clearSearchLabel ?? t('dataTable.clearSearch')}
              </Button>
              {onCreateFromSearch && searchTerm && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCreateFromSearch(searchTerm)}
                >
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  {createLabel}: "{searchTerm}"
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-6">
            <p className="text-sm text-[var(--color-gray-500)]">
              {emptyMessage}
            </p>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
};

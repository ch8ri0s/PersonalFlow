import React from 'react';
import { Search } from 'lucide-react';
import { Button } from '../../shadcn/button';
import { TableCell, TableRow } from '../../Table';

interface EmptyStateProps {
  columnsLength: number;
  hasSearchFilter: boolean;
  emptyMessage: string;
  onClearSearch: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  columnsLength,
  hasSearchFilter,
  emptyMessage,
  onClearSearch,
}) => (
  <TableRow>
    <TableCell colSpan={columnsLength} className="h-24 text-center py-8">
      {hasSearchFilter ? (
        <div className="flex flex-col items-center justify-center py-6 space-y-2">
          <Search
            className="h-6 w-6 text-[var(--color-gray-400)]"
            aria-hidden="true"
          />
          <p className="text-sm text-[var(--color-gray-500)]">
            No results match your search.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={onClearSearch}
            className="mt-2"
          >
            Clear search
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-6">
          <p className="text-sm text-[var(--color-gray-500)]">{emptyMessage}</p>
        </div>
      )}
    </TableCell>
  </TableRow>
);

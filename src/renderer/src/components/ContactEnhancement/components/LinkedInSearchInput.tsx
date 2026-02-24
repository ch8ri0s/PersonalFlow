// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '../../../ui';

interface LinkedInSearchInputProps {
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onSearch: () => void;
  searchInProgress: boolean;
  'data-testid'?: string;
}

export const LinkedInSearchInput: React.FC<LinkedInSearchInputProps> = ({
  searchQuery,
  onSearchQueryChange,
  onSearch,
  searchInProgress,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId} className="search-section mb-4">
      <h4 className="font-medium mb-2 flex items-center gap-2">
        <Search className="w-4 h-4" />
        Search LinkedIn Profiles by Name
      </h4>
      <div className="flex gap-2 mb-3">
        <input
          data-testid={dataTestId ? `${dataTestId}-input` : undefined}
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Enter first and last name"
          className="flex-1 px-3 py-2 border border-transparent rounded-md focus:outline-none focus:bg-[var(--surface-subtle)] bg-transparent text-foreground"
          disabled={searchInProgress}
        />
        <Button
          data-testid={dataTestId ? `${dataTestId}-button` : undefined}
          onClick={onSearch}
          disabled={searchInProgress || !searchQuery.trim()}
          className="px-4 py-2"
        >
          {searchInProgress ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Searching...
            </>
          ) : (
            <>
              <Search className="w-4 h-4 mr-2" />
              Search LinkedIn
            </>
          )}
        </Button>
      </div>

      <div className="bg-muted p-3 rounded-lg">
        <div className="flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-foreground">
            <p className="font-medium mb-1">What happens when you search:</p>
            <ul className="space-y-1 text-xs">
              <li>• A browser window will open visibly on your screen</li>
              <li>
                • You&apos;ll see the LinkedIn search happening in real-time
              </li>
              <li>• Multiple profile candidates will be found and displayed</li>
              <li>• You&apos;ll choose the correct profile to scrape</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

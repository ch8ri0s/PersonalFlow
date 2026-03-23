// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchInputProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClearSearch: () => void;
  searchResults: Array<{ id: string; name: string; type: string }>;
  showResults: boolean;
  searching: boolean;
  onPickEntity: (entity: { id: string; name: string; type: string }) => void;
  onSearchFocus: () => void;
  tNetwork: (key: string) => string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  searchQuery,
  onSearchChange,
  onClearSearch,
  searchResults,
  showResults,
  searching,
  onPickEntity,
  onSearchFocus,
  tNetwork,
}) => {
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
          placeholder={tNetwork('searchPlaceholder')}
          className="w-full bg-transparent outline-none text-xs text-foreground placeholder:text-muted-foreground"
          data-testid="page-network-search-input"
        />
        {searchQuery && (
          <button
            onClick={onClearSearch}
            className="text-muted-foreground hover:text-foreground focus:ring-ring rounded-sm"
            data-testid="page-network-search-clear-button"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {showResults && (
        <div
          className="absolute left-0 right-0 top-[110%] z-10 rounded-md bg-popover p-1 max-h-64 overflow-auto"
          data-testid="page-network-search-results"
        >
          {searching && (
            <div className="px-2 py-1.5 text-xs text-muted-foreground">
              {tNetwork('searching')}
            </div>
          )}
          {!searching && searchResults.length === 0 && (
            <div className="px-2 py-1.5 text-xs text-muted-foreground">
              {tNetwork('noResults')}
            </div>
          )}
          {!searching &&
            searchResults.map((r) => (
              <button
                key={r.id}
                onClick={() => onPickEntity(r)}
                className="w-full text-left px-2 py-1.5 text-xs hover:bg-muted rounded-sm focus:ring-ring"
              >
                <span className="font-medium text-foreground">{r.name}</span>
                <span className="text-muted-foreground ml-1">({r.type})</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
};

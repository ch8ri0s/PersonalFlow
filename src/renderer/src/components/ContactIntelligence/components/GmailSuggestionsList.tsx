// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../../../ui';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import { GmailSuggestionItem } from './GmailSuggestionItem';

interface GmailSuggestionsListProps {
  suggestions: ContactSuggestion[];
  hasMore: boolean;
  loadingMore: boolean;
  blacklistedIds: Set<string>;
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onRejectSuggestion: (suggestion: ContactSuggestion) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onResetBlacklist: () => void;
}

export const GmailSuggestionsList: React.FC<GmailSuggestionsListProps> = ({
  suggestions,
  hasMore,
  loadingMore,
  blacklistedIds,
  onContactClick,
  onAddContact,
  onRejectSuggestion,
  onLoadMore,
  onResetBlacklist,
}) => {
  return (
    <div className="space-y-4" data-testid="gmail-suggestions-panel-list">
      {suggestions.map((suggestion) => (
        <GmailSuggestionItem
          key={suggestion.id}
          suggestion={suggestion}
          onContactClick={onContactClick}
          onAddContact={onAddContact}
          onReject={onRejectSuggestion}
        />
      ))}

      {hasMore && (
        <div className="text-center">
          <Button
            onClick={onLoadMore}
            disabled={loadingMore}
            variant="outline"
            data-testid="gmail-suggestions-panel-load-more-button"
          >
            {loadingMore ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : null}
            Load More
          </Button>
        </div>
      )}

      {blacklistedIds.size > 0 && (
        <div className="text-center pt-4 border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
          <Button
            onClick={onResetBlacklist}
            variant="outline"
            size="sm"
            data-testid="gmail-suggestions-panel-reset-blacklist-button"
          >
            Reset Blacklist ({blacklistedIds.size} dismissed)
          </Button>
        </div>
      )}
    </div>
  );
};

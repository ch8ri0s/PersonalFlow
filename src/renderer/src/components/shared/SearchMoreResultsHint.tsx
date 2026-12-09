// SPDX-License-Identifier: EUPL-1.2
/**
 * SearchMoreResultsHint (Story 90.3) — the one sentence shown when a contact
 * search matched more contacts than the capped list shows: "Only the first
 * 50 results are shown. Type more to narrow the search." Used by the contacts
 * search box and the command palette. A polite status, so a screen reader
 * hears it once when it appears.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/utils';

export interface SearchMoreResultsHintProps {
  /** How many results are shown (plural-aware copy). */
  shownCount: number;
  className?: string;
  'data-testid'?: string;
}

export const SearchMoreResultsHint: React.FC<SearchMoreResultsHintProps> = ({
  shownCount,
  className,
  'data-testid': testId = 'search-more-results-hint',
}) => {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      className={cn('text-xs text-muted-foreground', className)}
      data-testid={testId}
    >
      {t('contactSearch.moreResults', { count: shownCount })}
    </p>
  );
};

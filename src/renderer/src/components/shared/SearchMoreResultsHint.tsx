// SPDX-License-Identifier: EUPL-1.2
/**
 * SearchMoreResultsHint (Story 90.3) — the one sentence shown when a contact
 * search matched more contacts than the capped list shows: "Only the first
 * 50 results are shown. Type more to narrow the search." Used by the contacts
 * search box and the command palette.
 *
 * The polite live region (`<output>`) stays mounted and only its text changes, so screen
 * readers announce the sentence when it appears (a region mounted together
 * with its text is often not announced).
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/utils';

export interface SearchMoreResultsHintProps {
  /** Whether more results exist than are shown. */
  visible: boolean;
  /** How many results are shown (plural-aware copy). */
  shownCount: number;
  /** Classes of the sentence (the empty region takes no space). */
  className?: string;
  'data-testid'?: string;
}

export const SearchMoreResultsHint: React.FC<SearchMoreResultsHintProps> = ({
  visible,
  shownCount,
  className,
  'data-testid': testId = 'search-more-results-hint',
}) => {
  const { t } = useTranslation();
  return (
    // <output> is a polite status live region (implicit role="status").
    <output className="block">
      {visible && (
        <p
          className={cn('text-xs text-muted-foreground', className)}
          data-testid={testId}
        >
          {t('contactSearch.moreResults', { count: shownCount })}
        </p>
      )}
    </output>
  );
};

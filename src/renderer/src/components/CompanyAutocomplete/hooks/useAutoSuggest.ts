// SPDX-License-Identifier: EUPL-1.2
import { useEffect } from 'react';
import { getCompanySuggestionsFromEmails } from '../../../utils/companyAutocomplete';
import { logger } from '../../../utils/logger';

interface UseAutoSuggestParams {
  value: string;
  emails: string[];
  onChange: (value: string) => void;
}

export const useAutoSuggest = ({
  value,
  emails,
  onChange,
}: UseAutoSuggestParams) => {
  // Only auto-suggest when emails are fully formed (have a domain with a dot)
  // e.g. "marc@softcom.pro" is valid, but "marc@s" is not
  const validEmails = emails.filter((e) => /^[^@]+@[^@]+\.[^@]+$/.test(e));

  useEffect(() => {
    if (!value && validEmails.length > 0) {
      const suggestions = getCompanySuggestionsFromEmails(validEmails);
      if (suggestions.length === 1) {
        onChange(suggestions[0]);
        logger.debug('Auto-filled company from email domain', {
          company: suggestions[0],
          emails: validEmails,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, validEmails.join(','), onChange]);
};

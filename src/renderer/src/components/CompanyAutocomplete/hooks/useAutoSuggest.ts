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
  useEffect(() => {
    if (!value && emails.length > 0) {
      const suggestions = getCompanySuggestionsFromEmails(emails);
      if (suggestions.length === 1) {
        onChange(suggestions[0]);
        logger.debug('Auto-filled company from email domain', {
          company: suggestions[0],
          emails,
        });
      }
    }
  }, [value, emails, onChange]);
};

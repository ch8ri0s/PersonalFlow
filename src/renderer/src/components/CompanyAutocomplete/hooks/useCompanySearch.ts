// SPDX-License-Identifier: EUPL-1.2
import { useState, useRef, useCallback } from 'react';
import {
  CompanySearcher,
  getCompanySuggestionsFromEmails,
} from '../../../utils/companyAutocomplete';
import type { CompanyOption } from '../../../../../types/company.types';
import { logger } from '../../../utils/logger';

interface UseCompanySearchParams {
  emails: string[];
}

export const useCompanySearch = ({ emails }: UseCompanySearchParams) => {
  const [options, setOptions] = useState<CompanyOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searcherRef = useRef(new CompanySearcher(300));

  const handleSearch = useCallback(
    async (query: string) => {
      if (query.trim().length < 3) {
        setOptions([]);
        setError(null);
        return { shouldShowDropdown: false };
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await searcherRef.current.searchDebounced(query, 10);

        if (result.error) {
          setError(result.error);
          logger.warn('Company search returned error', {
            error: result.error,
            query,
          });
        }

        const domainSuggestions = getCompanySuggestionsFromEmails(emails);
        const domainOptions: CompanyOption[] = domainSuggestions
          .filter((name) => name.toLowerCase().includes(query.toLowerCase()))
          .map((name) => ({
            id: `domain-${name}`,
            name,
            isNew: true,
          }));

        const hasExactMatch = result.companies.some(
          (c) => c.name.toLowerCase() === query.toLowerCase()
        );

        const allOptions = [
          ...result.companies,
          ...domainOptions,
          ...(hasExactMatch
            ? []
            : [
                {
                  id: `new-${Date.now()}`,
                  name: query.trim(),
                  isNew: true,
                },
              ]),
        ];

        setOptions(allOptions);
        return { shouldShowDropdown: allOptions.length > 0 || !!result.error };
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : 'Unknown error';
        setError(errorMsg);
        logger.error('Company search failed', { error: errorMsg, query });
        setOptions([]);
        return { shouldShowDropdown: true };
      } finally {
        setIsLoading(false);
      }
    },
    [emails]
  );

  const clearSearch = useCallback(() => {
    setOptions([]);
    setError(null);
  }, []);

  return {
    options,
    isLoading,
    error,
    handleSearch,
    clearSearch,
  };
};

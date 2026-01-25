import React, { useCallback } from 'react';
import { logger } from '../../../utils/logger';
import type { CompanyOption } from '../../../../../types/company.types';

interface UseCompanyInputParams {
  onChange: (value: string) => void;
  handleSearch: (query: string) => Promise<{ shouldShowDropdown: boolean }>;
  setShowDropdown: (show: boolean) => void;
  clearSearch: () => void;
}

export const useCompanyInput = ({
  onChange,
  handleSearch,
  setShowDropdown,
  clearSearch,
}: UseCompanyInputParams) => {
  const handleInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      onChange(newValue);
      const { shouldShowDropdown } = await handleSearch(newValue);
      setShowDropdown(shouldShowDropdown);
    },
    [onChange, handleSearch, setShowDropdown]
  );

  const handleOptionSelect = useCallback(
    (option: CompanyOption) => {
      onChange(option.name);
      setShowDropdown(false);
      clearSearch();
      logger.debug('Company option selected', { option, isNew: option.isNew });
    },
    [onChange, setShowDropdown, clearSearch]
  );

  const handleFocus = useCallback(
    async (value: string) => {
      if (value.trim()) {
        const { shouldShowDropdown } = await handleSearch(value);
        setShowDropdown(shouldShowDropdown);
      }
    },
    [handleSearch, setShowDropdown]
  );

  return {
    handleInputChange,
    handleOptionSelect,
    handleFocus,
  };
};

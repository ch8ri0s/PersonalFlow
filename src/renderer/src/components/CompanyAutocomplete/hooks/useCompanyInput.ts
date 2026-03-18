// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { logger } from '../../../utils/logger';
import type { CompanyOption } from '../../../../../types/company.types';

interface UseCompanyInputParams {
  onChange: (value: string) => void;
  onCompanySelect?: (option: {
    id?: string;
    name: string;
    isNew?: boolean;
  }) => void;
  handleSearch: (query: string) => Promise<{ shouldShowDropdown: boolean }>;
  setShowDropdown: (show: boolean) => void;
  clearSearch: () => void;
  onCreateNew?: (name: string) => void;
}

export const useCompanyInput = ({
  onChange,
  onCompanySelect,
  handleSearch,
  setShowDropdown,
  clearSearch,
  onCreateNew,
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
      // If creating a new company and onCreateNew callback is provided,
      // open the company creation flow instead of just setting the name
      if (option.isNew && onCreateNew) {
        setShowDropdown(false);
        clearSearch();
        onCreateNew(option.name);
        logger.debug('Opening company creation modal', { name: option.name });
        return;
      }

      onChange(option.name);
      onCompanySelect?.({
        id: option.id,
        name: option.name,
        isNew: option.isNew,
      });
      setShowDropdown(false);
      clearSearch();
      logger.debug('Company option selected', { option, isNew: option.isNew });
    },
    [onChange, onCompanySelect, setShowDropdown, clearSearch, onCreateNew]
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

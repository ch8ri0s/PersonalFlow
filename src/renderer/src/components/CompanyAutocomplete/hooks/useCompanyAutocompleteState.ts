// SPDX-License-Identifier: EUPL-1.2
import { useCompanySearch } from './useCompanySearch';
import { useDropdownVisibility } from './useDropdownVisibility';
import { useCompanyInput } from './useCompanyInput';
import { useAutoSuggest } from './useAutoSuggest';

interface UseCompanyAutocompleteStateParams {
  value: string;
  onChange: (value: string) => void;
  onCompanySelect?: (option: {
    id?: string;
    name: string;
    isNew?: boolean;
  }) => void;
  emails: string[];
  onCreateNew?: (name: string) => void;
}

export const useCompanyAutocompleteState = ({
  value,
  onChange,
  onCompanySelect,
  emails,
  onCreateNew,
}: UseCompanyAutocompleteStateParams) => {
  const searchProps = useCompanySearch({ emails });
  const visibilityProps = useDropdownVisibility();
  const inputHandlers = useCompanyInput({
    onChange,
    onCompanySelect,
    handleSearch: searchProps.handleSearch,
    setShowDropdown: visibilityProps.setShowDropdown,
    clearSearch: searchProps.clearSearch,
    onCreateNew,
  });

  useAutoSuggest({ value, emails, onChange });

  return {
    searchProps,
    visibilityProps,
    inputHandlers,
  };
};

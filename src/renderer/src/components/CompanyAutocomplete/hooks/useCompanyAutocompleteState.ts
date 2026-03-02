// SPDX-License-Identifier: EUPL-1.2
import { useCompanySearch } from './useCompanySearch';
import { useDropdownVisibility } from './useDropdownVisibility';
import { useCompanyInput } from './useCompanyInput';
import { useAutoSuggest } from './useAutoSuggest';

interface UseCompanyAutocompleteStateParams {
  value: string;
  onChange: (value: string) => void;
  emails: string[];
  onCreateNew?: (name: string) => void;
}

export const useCompanyAutocompleteState = ({
  value,
  onChange,
  emails,
  onCreateNew,
}: UseCompanyAutocompleteStateParams) => {
  const searchProps = useCompanySearch({ emails });
  const visibilityProps = useDropdownVisibility();
  const inputHandlers = useCompanyInput({
    onChange,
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

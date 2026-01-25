import { useCompanySearch } from './useCompanySearch';
import { useDropdownVisibility } from './useDropdownVisibility';
import { useCompanyInput } from './useCompanyInput';
import { useAutoSuggest } from './useAutoSuggest';

interface UseCompanyAutocompleteStateParams {
  value: string;
  onChange: (value: string) => void;
  emails: string[];
}

export const useCompanyAutocompleteState = ({
  value,
  onChange,
  emails,
}: UseCompanyAutocompleteStateParams) => {
  const searchProps = useCompanySearch({ emails });
  const visibilityProps = useDropdownVisibility();
  const inputHandlers = useCompanyInput({
    onChange,
    handleSearch: searchProps.handleSearch,
    setShowDropdown: visibilityProps.setShowDropdown,
    clearSearch: searchProps.clearSearch,
  });

  useAutoSuggest({ value, emails, onChange });

  return {
    searchProps,
    visibilityProps,
    inputHandlers,
  };
};

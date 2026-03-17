// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useCompanyAutocompleteState } from './CompanyAutocomplete/hooks/useCompanyAutocompleteState';
import { CompanyInput } from './CompanyAutocomplete/components/CompanyInput';
import { DropdownContent } from './CompanyAutocomplete/components/DropdownContent';
import { getTestIds } from './CompanyAutocomplete/utils/testIds';

export interface CompanyAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  /** Callback when a company is selected from the dropdown */
  onCompanySelect?: (option: {
    id?: string;
    name: string;
    isNew?: boolean;
  }) => void;
  emails?: string[];
  className?: string;
  placeholder?: string;
  'data-testid'?: string;
  /** Callback when user wants to create a new company. If provided, opens company creation flow instead of just setting name. */
  onCreateNew?: (name: string) => void;
}

export const CompanyAutocomplete: React.FC<CompanyAutocompleteProps> = (
  props
) => {
  const {
    value,
    onChange,
    onCompanySelect,
    emails = [],
    className = '',
    placeholder = 'Company name',
    onCreateNew,
  } = props;
  const dataTestId = props['data-testid'];

  const state = useCompanyAutocompleteState({
    value,
    onChange,
    onCompanySelect,
    emails,
    onCreateNew,
  });
  const testIds = getTestIds(dataTestId);
  const shouldShow =
    state.visibilityProps.showDropdown &&
    (state.searchProps.options.length > 0 || !!state.searchProps.error);

  return (
    <div className={`relative ${className}`} data-testid={testIds.container}>
      <CompanyInput
        inputRef={state.visibilityProps.inputRef}
        value={value}
        placeholder={placeholder}
        isLoading={state.searchProps.isLoading}
        dataTestId={dataTestId}
        onChange={state.inputHandlers.handleInputChange}
        onFocus={() => state.inputHandlers.handleFocus(value)}
        onBlur={state.visibilityProps.handleBlur}
      />

      {shouldShow && (
        <div
          ref={state.visibilityProps.dropdownRef}
          className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto"
          data-testid={testIds.dropdown}
        >
          <DropdownContent
            options={state.searchProps.options}
            error={state.searchProps.error}
            onSelect={state.inputHandlers.handleOptionSelect}
            dataTestId={dataTestId}
          />
        </div>
      )}
    </div>
  );
};

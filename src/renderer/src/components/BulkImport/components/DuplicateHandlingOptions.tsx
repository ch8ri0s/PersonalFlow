// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Handling Options Component
 * Radio group for duplicate handling strategies
 */

import React from 'react';
import { Users } from 'lucide-react';

interface DuplicateHandlingOptionsProps {
  value: 'skip' | 'update' | 'create_anyway';
  onChange: (value: 'skip' | 'update' | 'create_anyway') => void;
  'data-testid'?: string;
}

const descriptions: Record<string, string> = {
  skip: 'Existing contacts will not be modified. Only new contacts will be created.',
  update:
    'Existing contacts will be updated with new data from CSV. Missing fields will be preserved.',
  create_anyway:
    'All contacts will be created, even if duplicates exist. This may create duplicate entries.',
};

interface RadioOptionProps {
  testId: string;
  optionValue: 'skip' | 'update' | 'create_anyway';
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: 'skip' | 'update' | 'create_anyway') => void;
}

const RadioOption: React.FC<RadioOptionProps> = ({
  testId,
  optionValue,
  label,
  description,
  checked,
  onChange,
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value as 'skip' | 'update' | 'create_anyway');
  };

  return (
    <label className="flex items-start p-3 border-2 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors bg-background">
      <input
        data-testid={testId}
        type="radio"
        name="duplicate_handling"
        value={optionValue}
        checked={checked}
        onChange={handleChange}
        className="mt-1 mr-3"
      />
      <div className="flex-1">
        <div className="font-medium text-sm text-foreground">{label}</div>
        <div className="text-xs text-muted-foreground mt-1">{description}</div>
      </div>
    </label>
  );
};

export const DuplicateHandlingOptions: React.FC<
  DuplicateHandlingOptionsProps
> = ({ value, onChange, 'data-testid': dataTestId }) => (
  <div
    data-testid={dataTestId || 'import-options-panel-duplicate-handling'}
    className="bg-card border border rounded-lg p-5"
  >
    <div className="flex items-start justify-between mb-3">
      <div>
        <h4 className="text-sm font-medium text-foreground flex items-center">
          <Users className="w-4 h-4 mr-2" />
          Duplicate Handling
        </h4>
        <p className="text-xs text-muted-foreground mt-1">
          Choose how to handle contacts that already exist
        </p>
      </div>
    </div>
    <div className="space-y-3">
      <RadioOption
        testId="import-options-panel-duplicate-skip"
        optionValue="skip"
        label="Skip Duplicates (Recommended)"
        description={descriptions.skip}
        checked={value === 'skip'}
        onChange={onChange}
      />
      <RadioOption
        testId="import-options-panel-duplicate-update"
        optionValue="update"
        label="Update Existing Contacts"
        description={descriptions.update}
        checked={value === 'update'}
        onChange={onChange}
      />
      <RadioOption
        testId="import-options-panel-duplicate-create-anyway"
        optionValue="create_anyway"
        label="Create Anyway (Not Recommended)"
        description={descriptions.create_anyway}
        checked={value === 'create_anyway'}
        onChange={onChange}
      />
    </div>
  </div>
);

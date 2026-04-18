// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { cn } from '../../../utils/cn';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../ui';

interface SettingsSelectOption {
  value: string;
  label: string;
}

interface SettingsSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SettingsSelectOption[];
  placeholder?: string;
  className?: string;
  'data-testid'?: string;
  /** Required accessible name for the select trigger.
   *  shadcn renders the trigger as <button role="combobox">, which
   *  axe will flag with `button-name` if there is no aria-label or
   *  aria-labelledby. The visible value text inside SelectValue is
   *  NOT counted by axe as the accessible name for combobox role. */
  'aria-label': string;
}

/**
 * Reusable settings select component with consistent styling
 * Follows shadcn/ui Select patterns with proper accessibility
 */
export const SettingsSelect: React.FC<SettingsSelectProps> = ({
  value,
  onValueChange,
  options,
  placeholder,
  className = 'w-32',
  'data-testid': dataTestId,
  'aria-label': ariaLabel,
}) => {
  // If the provided value doesn't match any option, use empty string to show placeholder
  const validValue = options.some((option) => option.value === value)
    ? value
    : '';

  return (
    <Select value={validValue} onValueChange={onValueChange}>
      <SelectTrigger
        className={cn(
          'border border-border bg-background hover:bg-accent',
          className
        )}
        data-testid={dataTestId}
        aria-label={ariaLabel}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default SettingsSelect;

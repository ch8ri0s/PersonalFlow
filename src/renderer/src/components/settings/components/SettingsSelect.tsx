import React from 'react';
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
}) => {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={className} data-testid={dataTestId}>
        <SelectValue>
          {options.find(option => option.value === value)?.label || placeholder}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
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
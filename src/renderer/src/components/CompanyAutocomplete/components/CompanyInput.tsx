// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';

interface CompanyInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  placeholder: string;
  isLoading: boolean;
  dataTestId?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFocus: () => void;
  onBlur: () => void;
}

export const CompanyInput: React.FC<CompanyInputProps> = ({
  inputRef,
  value,
  placeholder,
  isLoading,
  dataTestId,
  onChange,
  onFocus,
  onBlur,
}) => {
  const inputTestId = dataTestId
    ? `${dataTestId}-input`
    : 'company-autocomplete-input';

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        className="w-full rounded-lg bg-input-background border border-transparent focus:bg-[var(--surface-subtle)] px-3 py-2 text-sm outline-none transition text-foreground placeholder-muted-foreground pr-10"
        placeholder={placeholder}
        data-testid={inputTestId}
      />
      <div className="absolute right-3 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
        {isLoading && (
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
        )}
        <ChevronDown className="w-4 h-4 text-zinc-400" />
      </div>
    </div>
  );
};

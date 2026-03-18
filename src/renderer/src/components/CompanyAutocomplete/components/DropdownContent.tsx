// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertCircle } from 'lucide-react';
import type { CompanyOption } from '../../../../../types/company.types';

interface DropdownContentProps {
  options: CompanyOption[];
  error: string | null;
  onSelect: (option: CompanyOption) => void;
  dataTestId?: string;
}

export const DropdownContent: React.FC<DropdownContentProps> = ({
  options,
  error,
  onSelect,
  dataTestId,
}) => {
  return (
    <>
      {error && (
        <div
          className="px-3 py-2 text-sm text-error-600 dark:text-error-300 flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-700"
          data-testid={
            dataTestId ? `${dataTestId}-error` : 'company-autocomplete-error'
          }
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {options.map((option, index) => (
        <button
          key={option.id || index}
          onClick={() => onSelect(option)}
          className="w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition text-sm border-b border-zinc-100 dark:border-zinc-700 last:border-b-0"
          data-testid={
            dataTestId
              ? `${dataTestId}-option-${index}`
              : `company-autocomplete-option-${index}`
          }
        >
          <div className="flex items-center justify-between">
            <div className="flex-1">
              <div className="font-medium text-zinc-800 dark:text-zinc-200">
                {option.name}
              </div>
              {!option.isNew && (
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {option.domain && `${option.domain} • `}
                  {option.employeeCount &&
                    (option.employeeCount === 1
                      ? '1 employee'
                      : `${option.employeeCount.toLocaleString()} employees`)}
                </div>
              )}
            </div>
            {option.isNew && (
              <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                Create new
              </div>
            )}
          </div>
        </button>
      ))}
    </>
  );
};

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ValidationError } from '../utils/errorHelpers';

interface ErrorFilterButtonsProps {
  errors: ValidationError[];
  errorGroups: Record<string, ValidationError[]>;
  selectedErrorType: string | null;
  onSelectErrorType: (type: string | null) => void;
}

export const ErrorFilterButtons: React.FC<ErrorFilterButtonsProps> = ({
  errors,
  errorGroups,
  selectedErrorType,
  onSelectErrorType,
}) => {
  const getButtonClass = (isActive: boolean) =>
    `inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium ${
      isActive
        ? 'bg-primary/10 text-primary border border-primary/30'
        : 'bg-muted text-muted-foreground border border-transparent hover:bg-muted/80'
    }`;

  return (
    <div className="flex flex-wrap gap-2 mt-3">
      <button
        data-testid="validation-results-filter-all"
        onClick={() => onSelectErrorType(null)}
        className={getButtonClass(!selectedErrorType)}
      >
        All Errors ({errors.length})
      </button>
      {Object.entries(errorGroups).map(([type, typeErrors]) => (
        <button
          key={type}
          data-testid={`validation-results-filter-${type}`}
          onClick={() => onSelectErrorType(type)}
          className={getButtonClass(selectedErrorType === type)}
        >
          {type} ({typeErrors.length})
        </button>
      ))}
    </div>
  );
};

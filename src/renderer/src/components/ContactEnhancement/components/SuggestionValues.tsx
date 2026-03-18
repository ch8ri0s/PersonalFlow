// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldSuggestion } from '../hooks/useContactEnhancement';

interface SuggestionValuesProps {
  suggestion: FieldSuggestion;
  dataTestId: string;
}

export const SuggestionValues: React.FC<SuggestionValuesProps> = ({
  suggestion,
  dataTestId,
}) => {
  return (
    <div
      data-testid={`${dataTestId}-values`}
      className="grid grid-cols-2 gap-4 mb-3"
    >
      <div>
        <span className="text-xs font-medium text-muted-foreground block mb-1">
          Current
        </span>
        <div
          data-testid={`${dataTestId}-current`}
          className="p-2 bg-muted rounded text-sm"
        >
          {suggestion.currentValue || (
            <em className="text-muted-foreground">Not set</em>
          )}
        </div>
      </div>
      <div>
        <span className="text-xs font-medium text-muted-foreground block mb-1">
          Suggested
        </span>
        <div
          data-testid={`${dataTestId}-suggested`}
          className="p-2 bg-action-accent rounded text-sm"
        >
          {suggestion.suggestedValue}
        </div>
      </div>
    </div>
  );
};

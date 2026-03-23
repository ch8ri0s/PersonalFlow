// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Badge } from '../../../ui';
import { FieldSuggestion } from '../hooks/useContactEnhancement';
import {
  getSourceIcon,
  getSourceColor,
  getConfidenceColor,
} from '../utils/enhancementUtils';

interface SuggestionHeaderProps {
  suggestion: FieldSuggestion;
  dataTestId: string;
}

const formatFieldName = (fieldName: string): string => {
  return fieldName.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
};

export const SuggestionHeader: React.FC<SuggestionHeaderProps> = ({
  suggestion,
  dataTestId,
}) => {
  return (
    <div
      data-testid={`${dataTestId}-header`}
      className="flex items-center justify-between mb-2"
    >
      <div className="flex items-center space-x-2">
        <span
          data-testid={`${dataTestId}-field-name`}
          className="font-medium text-foreground"
        >
          {formatFieldName(suggestion.field)}
        </span>
        <Badge
          data-testid={`${dataTestId}-source-badge`}
          className={getSourceColor(suggestion.source)}
        >
          {getSourceIcon(suggestion.source)}
          <span className="ml-1 capitalize">{suggestion.source}</span>
        </Badge>
        <span
          data-testid={`${dataTestId}-confidence`}
          className={`text-xs font-medium ${getConfidenceColor(suggestion.confidence)}`}
        >
          {Math.round(suggestion.confidence * 100)}%
        </span>
      </div>
    </div>
  );
};

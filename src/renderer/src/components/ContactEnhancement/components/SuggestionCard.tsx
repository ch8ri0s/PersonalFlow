// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldSuggestion } from '../hooks/useContactEnhancement';
import { SuggestionHeader } from './SuggestionHeader';
import { SuggestionValues } from './SuggestionValues';
import { SuggestionActions } from './SuggestionActions';

interface SuggestionCardProps {
  suggestion: FieldSuggestion;
  index: number;
  isAccepted: boolean;
  isRejected: boolean;
  onAccept: (field: string) => void;
  onReject: (field: string) => void;
  dataTestId?: string;
}

const getCardClassName = (isAccepted: boolean, isRejected: boolean): string => {
  const baseClasses = 'border rounded-lg p-4 transition-colors';

  if (isAccepted) {
    return `${baseClasses} border-success-300 bg-success-50 dark:bg-success-950 dark:border-success-300`;
  }

  if (isRejected) {
    return `${baseClasses} border-error-300 bg-error-50 dark:bg-error-950 dark:border-error-700`;
  }

  return `${baseClasses} border-border bg-background`;
};

export const SuggestionCard: React.FC<SuggestionCardProps> = ({
  suggestion,
  index,
  isAccepted,
  isRejected,
  onAccept,
  onReject,
  dataTestId,
}) => {
  const cardTestId = dataTestId
    ? `${dataTestId}-suggestion-${suggestion.field}`
    : `inline-enhancement-suggestion-${suggestion.field}`;

  return (
    <div
      key={`${suggestion.field}-${index}`}
      data-testid={cardTestId}
      className={getCardClassName(isAccepted, isRejected)}
    >
      <SuggestionHeader suggestion={suggestion} dataTestId={cardTestId} />
      <SuggestionValues suggestion={suggestion} dataTestId={cardTestId} />

      {suggestion.reasoning && (
        <p className="text-xs text-muted-foreground mb-3">
          {suggestion.reasoning}
        </p>
      )}

      <SuggestionActions
        suggestion={suggestion}
        isAccepted={isAccepted}
        isRejected={isRejected}
        onAccept={onAccept}
        onReject={onReject}
        dataTestId={cardTestId}
      />
    </div>
  );
};

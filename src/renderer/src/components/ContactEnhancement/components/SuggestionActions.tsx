// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import { Button } from '../../../ui';
import { FieldSuggestion } from '../hooks/useContactEnhancement';

interface SuggestionActionsProps {
  suggestion: FieldSuggestion;
  isAccepted: boolean;
  isRejected: boolean;
  onAccept: (field: string) => void;
  onReject: (field: string) => void;
  dataTestId: string;
}

export const SuggestionActions: React.FC<SuggestionActionsProps> = ({
  suggestion,
  isAccepted,
  isRejected,
  onAccept,
  onReject,
  dataTestId,
}) => {
  if (!isAccepted && !isRejected) {
    return (
      <div data-testid={`${dataTestId}-actions`} className="flex space-x-2">
        <Button
          data-testid={`${dataTestId}-accept`}
          onClick={() => onAccept(suggestion.field)}
          size="sm"
          className="bg-success-600 hover:bg-success-700 text-primary-foreground"
        >
          <CheckCircle className="w-4 h-4 mr-1" />
          Accept
        </Button>
        <Button
          data-testid={`${dataTestId}-reject`}
          onClick={() => onReject(suggestion.field)}
          variant="outline"
          size="sm"
        >
          <XCircle className="w-4 h-4 mr-1" />
          Reject
        </Button>
      </div>
    );
  }

  if (isAccepted) {
    return (
      <div
        data-testid={`${dataTestId}-accepted`}
        className="flex items-center space-x-2 text-success-700 dark:text-success-300"
      >
        <CheckCircle className="w-4 h-4" />
        <span className="text-sm font-medium">Accepted</span>
        <Button
          data-testid={`${dataTestId}-accepted-undo`}
          onClick={() => onReject(suggestion.field)}
          variant="ghost"
          size="sm"
          className="h-auto p-0 text-success-700 dark:text-success-300"
        >
          Undo
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid={`${dataTestId}-rejected`}
      className="flex items-center space-x-2 text-error-700 dark:text-error-300"
    >
      <XCircle className="w-4 h-4" />
      <span className="text-sm font-medium">Rejected</span>
      <Button
        data-testid={`${dataTestId}-rejected-undo`}
        onClick={() => onAccept(suggestion.field)}
        variant="ghost"
        size="sm"
        className="h-auto p-0 text-error-700 dark:text-error-300"
      >
        Undo
      </Button>
    </div>
  );
};

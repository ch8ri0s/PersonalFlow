// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Prompt Component
 * Initial prompt to start validation
 */

import React from 'react';
import { FileText } from 'lucide-react';

interface ValidationPromptProps {
  onStartValidation: () => void;
  onBack: () => void;
  'data-testid'?: string;
}

export const ValidationPrompt: React.FC<ValidationPromptProps> = ({
  onStartValidation,
  onBack,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId || 'validation-results'} className="space-y-6">
      <div
        data-testid="validation-results-prompt"
        className="text-center py-12"
      >
        <FileText className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-foreground mb-2">
          Ready to Validate Data
        </h3>
        <p className="text-sm text-muted-foreground mb-6">
          Click the button below to validate your CSV data before importing
        </p>
        <button
          data-testid="validation-results-start"
          onClick={onStartValidation}
          className="px-6 py-3 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90"
        >
          Start Validation
        </button>
      </div>

      <div className="flex justify-between pt-4">
        <button
          data-testid="validation-results-back"
          onClick={onBack}
          className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          Back
        </button>
      </div>
    </div>
  );
};

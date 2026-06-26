// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '../../../ui';
import type { ExtractionStepName } from './types';

interface DialogFooterActionsProps {
  currentStep: ExtractionStepName;
  isCreating: boolean;
  selectedCount: number;
  onClose: () => void;
  onCreateSelected: () => void;
}

const DialogFooterActions: React.FC<DialogFooterActionsProps> = ({
  currentStep,
  isCreating,
  selectedCount,
  onClose,
  onCreateSelected,
}) => (
  <>
    {currentStep === 'extraction' && (
      <Button
        data-testid="company-extraction-dialog-cancel"
        variant="outline"
        onClick={onClose}
      >
        Cancel
      </Button>
    )}

    {currentStep === 'review' && (
      <>
        <Button
          data-testid="company-extraction-dialog-cancel"
          variant="outline"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          data-testid="company-extraction-dialog-create"
          onClick={onCreateSelected}
          disabled={isCreating || selectedCount === 0}
        >
          {isCreating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Creating...
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Create {selectedCount} Companies
            </>
          )}
        </Button>
      </>
    )}

    {currentStep === 'complete' && (
      <Button data-testid="company-extraction-dialog-done" onClick={onClose}>
        Done
      </Button>
    )}
  </>
);

export default DialogFooterActions;

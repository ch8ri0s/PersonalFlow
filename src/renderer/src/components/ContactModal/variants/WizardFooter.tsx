/**
 * WizardFooter - Footer component for WizardVariant
 *
 * Extracted from WizardVariant.tsx to reduce component complexity
 * and comply with ESLint rules.
 */

import React from 'react';
import { Button } from '../../ui';
import { useTranslation } from '../../../hooks';

// =============================================================================
// Types
// =============================================================================

export interface WizardFooterProps {
  mode: 'create' | 'update';
  isFirstStep: boolean;
  isLastStep: boolean;
  isSubmitting: boolean;
  nextStepId?: string;
  onBack: () => void;
  onCancel: () => void;
  onNext: () => void;
  onSubmit: () => void;
}

// =============================================================================
// Helper Functions
// =============================================================================

function getNextButtonLabel(
  mode: 'create' | 'update',
  isLastStep: boolean,
  nextStepId: string | undefined,
  tContacts: (key: string) => string
): string {
  if (mode === 'update') {
    return tContacts('saveChanges');
  }

  if (isLastStep) {
    return tContacts('createContact');
  }

  if (nextStepId === 'deduplication') {
    return tContacts('nextDuplicateCheck');
  }

  if (nextStepId === 'company') {
    return tContacts('nextCompanyEmployment');
  }

  return 'Next';
}

// =============================================================================
// Component
// =============================================================================

export const WizardFooter: React.FC<WizardFooterProps> = ({
  mode,
  isFirstStep,
  isLastStep,
  isSubmitting,
  nextStepId,
  onBack,
  onCancel,
  onNext,
  onSubmit,
}) => {
  const { tContacts } = useTranslation();

  const buttonLabel = isSubmitting
    ? tContacts('validating')
    : getNextButtonLabel(mode, isLastStep, nextStepId, tContacts);

  const handlePrimaryClick = mode === 'update' ? onSubmit : onNext;

  return (
    <div
      className="flex justify-between items-center pt-4 px-4 border-t bg-background"
      data-testid="wizard-variant-footer"
    >
      <div>
        {!isFirstStep && (
          <Button
            variant="outline"
            onClick={onBack}
            data-testid="wizard-back-button"
          >
            Back
          </Button>
        )}
      </div>

      <div className="flex space-x-2">
        <Button
          variant="outline"
          onClick={onCancel}
          data-testid="wizard-cancel-button"
        >
          Cancel
        </Button>
        <Button
          onClick={handlePrimaryClick}
          disabled={isSubmitting}
          className="min-w-[200px]"
          data-testid="wizard-submit-button"
        >
          {buttonLabel}
        </Button>
      </div>
    </div>
  );
};

export default WizardFooter;

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface MappingNavigationProps {
  isValid: boolean;
  onBack: () => void;
  onNext: () => void;
}

export const MappingNavigation: React.FC<MappingNavigationProps> = ({
  isValid,
  onBack,
  onNext,
}) => {
  return (
    <div className="flex justify-between pt-4">
      <button
        data-testid="column-mapping-interface-back"
        onClick={onBack}
        className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
      >
        Back
      </button>
      <button
        data-testid="column-mapping-interface-next"
        onClick={onNext}
        disabled={!isValid}
        className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Next: Validate Data
      </button>
    </div>
  );
};

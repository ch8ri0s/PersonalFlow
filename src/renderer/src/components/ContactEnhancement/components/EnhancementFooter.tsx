// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Button } from '../../../ui';
import { EnhancementData } from '../hooks/useContactEnhancement';

interface EnhancementFooterProps {
  enhancementData: EnhancementData;
  acceptedFields: Record<string, boolean>;
  onCancel: () => void;
  onAcceptAll: () => void;
  onApply: () => void;
  dataTestId?: string;
}

export const EnhancementFooter: React.FC<EnhancementFooterProps> = ({
  enhancementData,
  acceptedFields,
  onCancel,
  onAcceptAll,
  onApply,
  dataTestId,
}) => {
  const actionsTestId = dataTestId
    ? `${dataTestId}-actions`
    : 'inline-enhancement-actions';
  const acceptedCount = Object.keys(acceptedFields).length;
  const hasAcceptedChanges = acceptedCount > 0;
  const allAccepted = acceptedCount === enhancementData.suggestions.length;

  return (
    <div
      data-testid={actionsTestId}
      className="flex items-center justify-between pt-4 border-t border-border"
    >
      <Button
        data-testid={
          dataTestId ? `${dataTestId}-cancel` : 'inline-enhancement-cancel'
        }
        onClick={onCancel}
        variant="outline"
      >
        Cancel
      </Button>
      <div className="flex space-x-2">
        <Button
          data-testid={
            dataTestId
              ? `${dataTestId}-accept-all`
              : 'inline-enhancement-accept-all'
          }
          onClick={onAcceptAll}
          variant="outline"
          disabled={allAccepted}
        >
          Accept All
        </Button>
        <Button
          data-testid={
            dataTestId ? `${dataTestId}-apply` : 'inline-enhancement-apply'
          }
          onClick={onApply}
          disabled={!hasAcceptedChanges}
          className="bg-action-primary hover:bg-action-primary/90 text-primary-foreground"
        >
          Apply Changes ({acceptedCount})
        </Button>
      </div>
    </div>
  );
};

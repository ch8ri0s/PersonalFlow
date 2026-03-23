// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle } from 'lucide-react';
import { Card, CardContent, Button } from '../../../ui';

interface EnhancementEmptyViewProps {
  onClose: () => void;
  dataTestId?: string;
}

export const EnhancementEmptyView: React.FC<EnhancementEmptyViewProps> = ({
  onClose,
  dataTestId,
}) => {
  const testId = dataTestId
    ? `${dataTestId}-empty`
    : 'inline-enhancement-empty';

  return (
    <Card data-testid={testId} className="mb-6">
      <CardContent className="p-6 text-center">
        <CheckCircle className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
        <p className="text-muted-foreground">
          No additional profile data found. Contact information appears
          complete.
        </p>
        <Button
          data-testid={`${testId}-close`}
          onClick={onClose}
          variant="outline"
          size="sm"
          className="mt-3"
        >
          Close
        </Button>
      </CardContent>
    </Card>
  );
};

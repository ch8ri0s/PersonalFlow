// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../hooks';

export const HelpText: React.FC = () => {
  const { tDuplicates } = useTranslation();

  return (
    <div
      className="rounded-lg border border-border bg-muted/50 p-4"
      data-testid="duplicates-comparison-help-container"
    >
      <p className="text-sm text-muted-foreground">
        <strong>{tDuplicates('help.howToMerge')}</strong>{' '}
        {tDuplicates('help.mergeInstructions')}
      </p>
    </div>
  );
};

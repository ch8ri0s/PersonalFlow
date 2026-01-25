import React from 'react';
import { useTranslation } from '../../../hooks';

export const HelpText: React.FC = () => {
  const { tDuplicates } = useTranslation();

  return (
    <div
      className="rounded-lg border border-blue-200 bg-blue-50 p-4"
      data-testid="duplicates-comparison-help-container"
    >
      <p className="text-sm text-blue-800">
        <strong>{tDuplicates('help.howToMerge')}</strong> {tDuplicates('help.mergeInstructions')}
      </p>
    </div>
  );
};

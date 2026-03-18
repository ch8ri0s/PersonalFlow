// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Info } from 'lucide-react';

export const DuplicateWarning: React.FC = () => {
  return (
    <div
      data-testid="import-options-panel-warning"
      className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
    >
      <Info className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-sm font-medium text-foreground">
          Warning: Duplicate Entries
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          Creating duplicates may clutter your CRM. Consider using "Skip
          Duplicates" or "Update Existing" instead.
        </p>
      </div>
    </div>
  );
};

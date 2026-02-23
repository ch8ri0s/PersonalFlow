// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Settings Info Component
 * Displays current import configuration settings
 */

import React from 'react';

interface ImportOptions {
  duplicate_handling: 'skip' | 'update' | 'create_anyway';
  create_companies: boolean;
}

interface ImportSettingsInfoProps {
  importOptions: ImportOptions;
  'data-testid'?: string;
}

const getDuplicateHandlingLabel = (strategy: string): string => {
  switch (strategy) {
    case 'skip':
      return 'Skip Duplicates';
    case 'update':
      return 'Update Existing';
    case 'create_anyway':
      return 'Create Anyway';
    default:
      return strategy;
  }
};

export const ImportSettingsInfo: React.FC<ImportSettingsInfoProps> = ({
  importOptions,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId || 'import-execution-progress-settings'}
      className="bg-muted/50 border border rounded-lg p-4"
    >
      <h4 className="text-sm font-medium text-foreground mb-2">
        Import Settings
      </h4>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <span className="text-muted-foreground">Duplicate Handling:</span>
          <span className="ml-2 font-medium text-foreground">
            {getDuplicateHandlingLabel(importOptions.duplicate_handling)}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Create Companies:</span>
          <span className="ml-2 font-medium text-foreground">
            {importOptions.create_companies ? 'Yes' : 'No'}
          </span>
        </div>
      </div>
    </div>
  );
};

// SPDX-License-Identifier: EUPL-1.2
/**
 * Additional Import Options Component
 * Company creation, tagging, and batch size options
 */

import React from 'react';
import { CompanyCreationOption } from './CompanyCreationOption';
import { AutoTagOption } from './AutoTagOption';
import { BatchSizeOption } from './BatchSizeOption';

interface AdditionalImportOptionsProps {
  createCompanies: boolean;
  autoTag: boolean;
  tagName?: string;
  batchSize: number;
  onCreateCompaniesChange: (value: boolean) => void;
  onAutoTagChange: (value: boolean) => void;
  onTagNameChange: (value: string) => void;
  onBatchSizeChange: (value: number) => void;
  'data-testid'?: string;
}

export const AdditionalImportOptions: React.FC<
  AdditionalImportOptionsProps
> = ({
  createCompanies,
  autoTag,
  tagName,
  batchSize,
  onCreateCompaniesChange,
  onAutoTagChange,
  onTagNameChange,
  onBatchSizeChange,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId || 'import-options-panel-additional'}
      className="bg-card border border rounded-lg p-5"
    >
      <h4 className="text-sm font-medium text-foreground mb-4">
        Additional Options
      </h4>

      <div className="space-y-4">
        <CompanyCreationOption
          checked={createCompanies}
          onChange={onCreateCompaniesChange}
        />

        <AutoTagOption
          autoTag={autoTag}
          tagName={tagName}
          onAutoTagChange={onAutoTagChange}
          onTagNameChange={onTagNameChange}
        />

        <BatchSizeOption batchSize={batchSize} onChange={onBatchSizeChange} />
      </div>
    </div>
  );
};

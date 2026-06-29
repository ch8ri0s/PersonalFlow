// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building2, AlertCircle } from 'lucide-react';
import { Button } from '../../../ui';
import CompanyReviewCard from './CompanyReviewCard';
import type { ExtractedCompany, ExtractionSummary } from './types';

interface ReviewStepProps {
  extractedCompanies: ExtractedCompany[];
  selectedCompanies: Set<string>;
  extractionSummary: ExtractionSummary | null;
  onToggleCompany: (companyId: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}

const ReviewStep: React.FC<ReviewStepProps> = ({
  extractedCompanies,
  selectedCompanies,
  extractionSummary,
  onToggleCompany,
  onSelectAll,
  onDeselectAll,
}) => (
  <div className="space-y-4">
    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-semibold">Review Extracted Companies</h3>
        <p className="text-sm text-muted-foreground">
          Select companies to add to your database
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button
          data-testid="company-extraction-dialog-select-all"
          variant="outline"
          size="sm"
          onClick={onSelectAll}
        >
          Select All
        </Button>
        <Button
          data-testid="company-extraction-dialog-deselect-all"
          variant="outline"
          size="sm"
          onClick={onDeselectAll}
        >
          Deselect All
        </Button>
      </div>
    </div>

    {extractionSummary && (
      <div
        data-testid="company-extraction-dialog-summary"
        className="bg-muted/50 rounded-lg p-3 text-sm"
      >
        <div className="flex items-center gap-2 mb-2">
          <AlertCircle className="w-4 h-4" />
          <span className="font-medium">Extraction Summary</span>
        </div>
        <div className="grid grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-muted-foreground">Processed:</span>
            <span className="ml-1 font-medium">
              {extractionSummary.processed}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Found:</span>
            <span className="ml-1 font-medium">
              {extractionSummary.extracted}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground">Errors:</span>
            <span className="ml-1 font-medium">
              {extractionSummary.errors.length}
            </span>
          </div>
        </div>
      </div>
    )}

    <div className="max-h-[400px] overflow-y-auto space-y-2">
      {extractedCompanies.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Building2 className="w-12 h-12 mx-auto mb-2 opacity-50" />
          <p>No new companies found</p>
        </div>
      ) : (
        extractedCompanies.map((company) => (
          <CompanyReviewCard
            key={company.id}
            company={company}
            isSelected={selectedCompanies.has(company.id)}
            onToggle={onToggleCompany}
          />
        ))
      )}
    </div>

    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>
        {selectedCompanies.size} of {extractedCompanies.length} companies
        selected
      </span>
    </div>
  </div>
);

export default ReviewStep;

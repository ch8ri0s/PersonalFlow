// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../../ui';
import { Building2 } from 'lucide-react';
import { useCompanyExtraction } from './CompanyExtractionDialog/useCompanyExtraction';
import ExtractionStep from './CompanyExtractionDialog/ExtractionStep';
import ReviewStep from './CompanyExtractionDialog/ReviewStep';
import CompleteStep from './CompanyExtractionDialog/CompleteStep';
import DialogFooterActions from './CompanyExtractionDialog/DialogFooterActions';
import type { CompanyExtractionDialogProps } from './CompanyExtractionDialog/types';

export type { CompanyExtractionDialogProps } from './CompanyExtractionDialog/types';

const CompanyExtractionDialog: React.FC<CompanyExtractionDialogProps> = ({
  isOpen,
  onClose,
  onExtractionComplete,
  'data-testid': dataTestId,
}) => {
  const {
    isExtracting,
    isCreating,
    extractedCompanies,
    selectedCompanies,
    extractionSummary,
    currentStep,
    handleExtractCompanies,
    handleToggleCompany,
    handleSelectAll,
    handleDeselectAll,
    handleCreateSelected,
  } = useCompanyExtraction({ isOpen, onExtractionComplete });

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        data-testid={dataTestId || 'company-extraction-dialog'}
        className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Auto-Extract Companies
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          {currentStep === 'extraction' && (
            <ExtractionStep
              isExtracting={isExtracting}
              onExtract={handleExtractCompanies}
            />
          )}
          {currentStep === 'review' && (
            <ReviewStep
              extractedCompanies={extractedCompanies}
              selectedCompanies={selectedCompanies}
              extractionSummary={extractionSummary}
              onToggleCompany={handleToggleCompany}
              onSelectAll={handleSelectAll}
              onDeselectAll={handleDeselectAll}
            />
          )}
          {currentStep === 'complete' && <CompleteStep />}
        </div>

        <DialogFooter>
          <DialogFooterActions
            currentStep={currentStep}
            isCreating={isCreating}
            selectedCount={selectedCompanies.size}
            onClose={onClose}
            onCreateSelected={handleCreateSelected}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CompanyExtractionDialog;

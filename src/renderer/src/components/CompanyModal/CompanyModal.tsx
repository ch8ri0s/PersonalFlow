// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyModal Component
 * Story 1.5: Create Company Entity
 * Task 1.1: Create CompanyModal.tsx mirroring ContactModal structure
 * Task 3: Integrate duplicate detection with warning
 */

import React, { useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from '../../ui';
import { Loader2 } from 'lucide-react';
import { CompanyForm } from './CompanyForm';
import { DuplicateWarning } from './DuplicateWarning';
import { useCompanyForm } from './useCompanyForm';
import { useTranslation } from '../../hooks';
import type { CompanyFormData } from './companyFormSchema';

/**
 * Company entity returned from creation
 */
export interface CreatedCompany {
  id: string;
  type: string;
  name: string;
  domain?: string;
  industry?: string;
  location?: string;
  description?: string;
  notes?: string;
}

/**
 * Props for CompanyModal
 */
export interface CompanyModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Callback when company is successfully created */
  onSuccess?: (company: CreatedCompany) => void;
  /** Initial data to pre-fill the form */
  initialData?: Partial<CompanyFormData>;
  /** Mode: create or edit (edit not yet implemented) */
  mode?: 'create' | 'edit';
}

/**
 * CompanyModal - Modal for creating new companies
 *
 * Features:
 * - Form with name (required), domain, industry, location, description, notes
 * - Zod validation
 * - Duplicate detection with warning on name blur
 * - Creates Company entity via CompanyService
 * - Success/error feedback via toast
 */
export const CompanyModal: React.FC<CompanyModalProps> = ({
  open,
  onOpenChange,
  onSuccess,
  initialData,
  mode = 'create',
}) => {
  const { tCompanies, tCommon } = useTranslation();

  const handleClose = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const {
    values,
    errors,
    isSubmitting,
    handleChange,
    handleNameBlur,
    handleSubmit,
    // Duplicate detection
    duplicates,
    hasDuplicates,
    handleUseExisting,
    handleCreateAnyway,
  } = useCompanyForm({
    initialData,
    onSuccess,
    onClose: handleClose,
    isOpen: open,
  });

  // Handle cancel
  const handleCancel = useCallback(() => {
    if (!isSubmitting) {
      handleClose();
    }
  }, [isSubmitting, handleClose]);

  // Handle name field blur for duplicate check
  const handleFieldBlur = useCallback(
    (field: keyof CompanyFormData) => {
      if (field === 'name') {
        handleNameBlur();
      }
    },
    [handleNameBlur]
  );

  // Translation keys
  const translations = {
    companyName: tCompanies('companyName'),
    companyNameRequired: tCompanies('companyNameRequired'),
    domain: tCompanies('domain'),
    domainPlaceholder: tCompanies('domainPlaceholder'),
    industry: tCompanies('industry'),
    selectIndustry: tCompanies('selectIndustry'),
    location: tCompanies('location'),
    locationPlaceholder: tCompanies('locationPlaceholder'),
    description: tCompanies('description'),
    notes: tCompanies('notesTab'),
  };

  const duplicateTranslations = {
    duplicateWarning: tCompanies('duplicateWarning'),
    useExisting: tCompanies('useExisting'),
    createAnyway: tCompanies('createAnyway'),
  };

  const modalTitle =
    mode === 'create' ? tCompanies('createCompany') : tCompanies('editCompany');

  return (
    <Dialog open={open} onOpenChange={handleCancel}>
      <DialogContent
        className="max-w-md max-h-[90vh] overflow-y-auto"
        aria-modal="true"
        data-testid="company-modal-dialog"
      >
        <DialogHeader>
          <DialogTitle>{modalTitle}</DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Create a new company to organize your contacts.'
              : 'Update company information.'}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          <CompanyForm
            values={values}
            errors={errors}
            onChange={handleChange}
            onBlur={handleFieldBlur}
            disabled={isSubmitting}
            translations={translations}
          />

          {/* Duplicate warning */}
          {hasDuplicates && (
            <DuplicateWarning
              duplicates={duplicates}
              onUseExisting={handleUseExisting}
              onCreateAnyway={handleCreateAnyway}
              translations={duplicateTranslations}
            />
          )}
        </div>

        <DialogFooter className="flex gap-2 justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={isSubmitting}
            data-testid="company-modal-cancel"
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || hasDuplicates}
            data-testid="company-modal-submit"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {tCommon('create')}...
              </>
            ) : (
              tCommon('create')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CompanyModal;

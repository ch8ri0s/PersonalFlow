// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompanyForm Hook
 * Story 1.5: Create Company Entity
 * Handles company form state, validation, and submission
 */

import { useState, useCallback, useEffect } from 'react';
import type { ZodIssue } from 'zod';
import {
  companyFormSchema,
  defaultCompanyFormValues,
  type CompanyFormData,
} from './companyFormSchema';
import { CompanyService } from '../../services/domain/CompanyService';
import { useToast } from '../../hooks/app/useToast';
import { useTranslation } from '../../hooks';
import { useCompanyDuplicateCheck } from '../../hooks/companies/useCompanyDuplicateCheck';
import { logger } from '../../utils/logger';
import type { Company } from '../../services/domain/types';
import type { DuplicateMatch } from '../../hooks/companies/useCompanyDuplicateCheck';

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

/** Build company data for API from form values */
function buildCompanyDataFromValues(values: CompanyFormData) {
  return {
    name: values.name.trim(),
    domain: values.domain || undefined,
    industry: values.industry || undefined,
    location: values.location || undefined,
    description: values.description || undefined,
    notes: values.notes || undefined,
  };
}

/** Build success callback data from form values */
function buildSuccessDataFromValues(
  id: string,
  values: CompanyFormData
): CreatedCompany {
  return {
    id,
    type: 'Company',
    name: values.name.trim(),
    domain: values.domain || undefined,
    industry: values.industry || undefined,
    location: values.location || undefined,
    description: values.description || undefined,
    notes: values.notes || undefined,
  };
}

interface UseCompanyFormOptions {
  initialData?: Partial<CompanyFormData>;
  onSuccess?: (company: CreatedCompany) => void;
  onClose: () => void;
  isOpen: boolean;
}

interface UseCompanyFormReturn {
  values: CompanyFormData;
  errors: Partial<Record<keyof CompanyFormData, string>>;
  isSubmitting: boolean;
  handleChange: (field: keyof CompanyFormData, value: string) => void;
  handleNameBlur: () => void;
  handleSubmit: () => Promise<void>;
  // Duplicate detection
  duplicates: DuplicateMatch[];
  isCheckingDuplicates: boolean;
  hasDuplicates: boolean;
  handleUseExisting: (company: Company) => void;
  handleCreateAnyway: () => void;
}

export function useCompanyForm({
  initialData,
  onSuccess,
  onClose,
  isOpen,
}: UseCompanyFormOptions): UseCompanyFormReturn {
  const { tCompanies } = useTranslation();
  const toast = useToast();

  // Duplicate checking
  const {
    checkDuplicate,
    duplicates,
    isChecking: isCheckingDuplicates,
    hasDuplicates,
    clearDuplicates,
    selectExisting,
    createAnyway,
  } = useCompanyDuplicateCheck();

  // Track if user acknowledged duplicates
  const [acknowledgedDuplicates, setAcknowledgedDuplicates] = useState(false);

  // Form state
  const [values, setValues] = useState<CompanyFormData>(() => ({
    ...defaultCompanyFormValues,
    ...initialData,
  }));
  const [errors, setErrors] = useState<
    Partial<Record<keyof CompanyFormData, string>>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setValues({ ...defaultCompanyFormValues, ...initialData });
      setErrors({});
      setIsSubmitting(false);
      clearDuplicates();
      setAcknowledgedDuplicates(false);
    }
  }, [isOpen, initialData, clearDuplicates]);

  // Handle field changes
  const handleChange = useCallback(
    (field: keyof CompanyFormData, value: string) => {
      setValues((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) {
        setErrors((prev) => ({ ...prev, [field]: undefined }));
      }
      // Reset duplicate acknowledgment when name changes
      if (field === 'name') {
        setAcknowledgedDuplicates(false);
      }
    },
    [errors]
  );

  // Handle name blur - trigger duplicate check
  const handleNameBlur = useCallback(() => {
    if (values.name.trim().length >= 2) {
      checkDuplicate(values.name);
    }
  }, [values.name, checkDuplicate]);

  // Handle using an existing company instead of creating new
  const handleUseExisting = useCallback(
    (company: Company) => {
      selectExisting(company);
      toast.info(tCompanies('usingExisting'));
      onSuccess?.({
        id: company.id,
        type: 'Company',
        name: company.name,
        domain: company.domain,
        industry: company.industry,
        location: company.location,
        description: company.description,
      });
      onClose();
    },
    [selectExisting, toast, tCompanies, onSuccess, onClose]
  );

  // Handle creating anyway despite duplicates
  const handleCreateAnyway = useCallback(() => {
    createAnyway();
    setAcknowledgedDuplicates(true);
  }, [createAnyway]);

  // Validate form
  const validateForm = useCallback((): boolean => {
    const result = companyFormSchema.safeParse(values);

    if (!result.success) {
      const newErrors: Partial<Record<keyof CompanyFormData, string>> = {};
      const zodErrors: ZodIssue[] = result.error?.issues || [];
      for (const err of zodErrors) {
        const field = err.path[0] as keyof CompanyFormData;
        newErrors[field] = err.message;
      }
      setErrors(newErrors);
      return false;
    }

    setErrors({});
    return true;
  }, [values]);

  // Handle form submission
  const handleSubmit = useCallback(async () => {
    if (!validateForm()) return;

    // Block submission if duplicates found and not acknowledged
    if (hasDuplicates && !acknowledgedDuplicates) {
      logger.debug('Blocking submission - duplicates not acknowledged');
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await CompanyService.create(
        buildCompanyDataFromValues(values)
      );

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to create company');
      }

      toast.success(tCompanies('companyCreated'));
      onSuccess?.(buildSuccessDataFromValues(result.data.id, values));
      onClose();
    } catch (error) {
      logger.error('Failed to create company', { error });
      toast.error(tCompanies('companyCreateError'));
    } finally {
      setIsSubmitting(false);
    }
  }, [
    validateForm,
    hasDuplicates,
    acknowledgedDuplicates,
    values,
    toast,
    tCompanies,
    onSuccess,
    onClose,
  ]);

  return {
    values,
    errors,
    isSubmitting,
    handleChange,
    handleNameBlur,
    handleSubmit,
    // Duplicate detection
    duplicates,
    isCheckingDuplicates,
    hasDuplicates: hasDuplicates && !acknowledgedDuplicates,
    handleUseExisting,
    handleCreateAnyway,
  };
}

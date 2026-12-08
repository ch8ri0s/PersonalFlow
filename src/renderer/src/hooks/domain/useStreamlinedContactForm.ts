// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect, useRef } from 'react';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';
import type { EmailEntry, PhoneEntry } from '../../types/domain/contact';
import {
  isValidEmail,
  isValidPhone,
} from '../../../../shared/validation/field';

export interface ValidationErrors {
  [key: string]: string;
}

export interface UseStreamlinedContactFormProps {
  initialData?: Partial<StreamlinedContactData>;
  mode?: 'simple' | 'background' | 'full';
}

export interface UseStreamlinedContactFormReturn {
  // Form data
  formData: StreamlinedContactData;
  workflowOptions: WorkflowOptions;

  // Validation
  validationErrors: ValidationErrors;
  isValid: boolean;

  // UI state
  showAdvanced: boolean;

  // Actions
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;
  setShowAdvanced: (show: boolean) => void;
  validateForm: () => boolean;
  resetForm: () => void;
  clearValidationError: (field: string) => void;
  /** Surface an error under `field` (use `'submit'` for a failed save). */
  setValidationError: (field: string, message: string) => void;

  // Email management
  addEmail: () => void;
  removeEmail: (index: number) => void;
  updateEmail: (
    index: number,
    field: 'value' | 'isPrimary',
    value: string | boolean
  ) => void;

  // Phone management
  addPhone: () => void;
  removePhone: (index: number) => void;
  updatePhone: (
    index: number,
    field: 'value' | 'isPrimary' | 'type',
    value: string | boolean
  ) => void;
}

// Validation helper function
const validateFormData = (
  formData: StreamlinedContactData
): ValidationErrors => {
  const errors: ValidationErrors = {};

  // Required fields
  if (!formData.firstName.trim()) {
    errors.firstName = 'First name is required';
  }
  if (!formData.lastName.trim()) {
    errors.lastName = 'Last name is required';
  }

  // Email validation
  if (formData.emails?.length) {
    formData.emails.forEach((email: EmailEntry, index: number) => {
      if (email.value && !isValidEmail(email.value)) {
        errors[`email-${index}`] = 'Invalid email format';
      }
    });
  }

  // Phone validation
  if (formData.phones?.length) {
    formData.phones.forEach((phone: PhoneEntry, index: number) => {
      if (phone.value && !isValidPhone(phone.value)) {
        errors[`phone-${index}`] = 'Invalid phone format';
      }
    });
  }

  return errors;
};

export const useStreamlinedContactForm = ({
  initialData = {},
  mode = 'simple',
}: UseStreamlinedContactFormProps = {}): UseStreamlinedContactFormReturn => {
  const getInitialFormData = useCallback((): StreamlinedContactData => {
    const defaultEmail = {
      value: '',
      isPrimary: true,
      type: 'work',
      key: globalThis.crypto.randomUUID(),
    };
    const defaultPhone = {
      value: '',
      isPrimary: true,
      type: 'mobile',
      key: globalThis.crypto.randomUUID(),
    };
    const base = {
      firstName: '',
      lastName: '',
      jobTitle: '',
      companyName: '',
      notes: '',
      emails: [defaultEmail],
      phones: [defaultPhone],
      linkedinUrl: '',
      ...initialData,
    };
    // Restore defaults if initialData provided empty arrays
    if (!base.emails || base.emails.length === 0) {
      base.emails = [defaultEmail];
    }
    if (!base.phones || base.phones.length === 0) {
      base.phones = [defaultPhone];
    }
    // Ensure all email/phone entries have stable keys
    base.emails = (base.emails || []).map((e) => ({
      ...e,
      key: e.key || globalThis.crypto.randomUUID(),
    }));
    base.phones = (base.phones || []).map((p) => ({
      ...p,
      key: p.key || globalThis.crypto.randomUUID(),
    }));
    return base;
  }, [initialData]);

  const getInitialWorkflowOptions = useCallback(
    (): WorkflowOptions => ({
      backgroundMode: mode === 'background',
      skipDuplicateCheck: false,
      skipCompanyExtraction: false,
      skipEnrichment: false,
      autoConfirm: false,
      enableNotifications: true,
      createMissingCompanies: true,
    }),
    [mode]
  );

  // Form state
  const [formData, setFormData] = useState<StreamlinedContactData>(() =>
    getInitialFormData()
  );
  const [workflowOptions, setWorkflowOptions] = useState<WorkflowOptions>(() =>
    getInitialWorkflowOptions()
  );
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>(
    {}
  );
  const [showAdvanced, setShowAdvanced] = useState(mode === 'full');

  // Use ref to track if initialData has meaningfully changed
  const initialDataRef = useRef(initialData);
  const hasInitialDataChanged =
    JSON.stringify(initialData) !== JSON.stringify(initialDataRef.current);

  // Reset form when initialData meaningfully changes
  useEffect(() => {
    if (hasInitialDataChanged) {
      initialDataRef.current = initialData;
      setFormData(getInitialFormData());
      setValidationErrors({});
    }
  }, [hasInitialDataChanged, getInitialFormData, initialData]);

  const validateForm = useCallback((): boolean => {
    const errors = validateFormData(formData);
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }, [formData]);

  const isValid = Object.keys(validationErrors).length === 0;

  const updateFormField = useCallback(
    (field: keyof StreamlinedContactData, value: any) => {
      setFormData((prev) => ({ ...prev, [field]: value }));

      // Clear validation error for this field
      if (validationErrors[field]) {
        setValidationErrors((prev) => {
          const { [field]: _, ...rest } = prev;
          return rest;
        });
      }
    },
    [validationErrors]
  );

  const updateWorkflowOption = useCallback(
    <K extends keyof WorkflowOptions>(key: K, value: WorkflowOptions[K]) => {
      setWorkflowOptions((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const clearValidationError = useCallback((field: string) => {
    setValidationErrors((prev) => {
      const { [field]: _, ...rest } = prev;
      return rest;
    });
  }, []);

  const setValidationError = useCallback((field: string, message: string) => {
    setValidationErrors((prev) => ({ ...prev, [field]: message }));
  }, []);

  const resetForm = useCallback(() => {
    setFormData(getInitialFormData());
    setValidationErrors({});
    setWorkflowOptions(getInitialWorkflowOptions());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, mode]);

  // Email management
  const addEmail = useCallback(() => {
    setFormData((prev) => ({
      ...prev,
      emails: [
        ...(prev.emails || []),
        {
          value: '',
          isPrimary: prev.emails?.length === 0,
          type: 'work',
          key: globalThis.crypto.randomUUID(),
        },
      ],
    }));
  }, []);

  const removeEmail = useCallback(
    (index: number) => {
      setFormData((prev) => ({
        ...prev,
        emails: prev.emails?.filter((_email, i) => i !== index) || [],
      }));
      // Clear validation error for this email
      clearValidationError(`email-${index}`);
    },
    [clearValidationError]
  );

  const updateEmail = useCallback(
    (index: number, field: 'value' | 'isPrimary', value: string | boolean) => {
      setFormData((prev) => ({
        ...prev,
        emails:
          prev.emails?.map((email, i) =>
            i === index ? { ...email, [field]: value } : email
          ) || [],
      }));

      if (field === 'value') {
        clearValidationError(`email-${index}`);
      }
    },
    [clearValidationError]
  );

  // Phone management
  const addPhone = useCallback(() => {
    setFormData((prev) => ({
      ...prev,
      phones: [
        ...(prev.phones || []),
        {
          value: '',
          isPrimary: prev.phones?.length === 0,
          type: 'work',
          key: globalThis.crypto.randomUUID(),
        },
      ],
    }));
  }, []);

  const removePhone = useCallback(
    (index: number) => {
      setFormData((prev) => ({
        ...prev,
        phones: prev.phones?.filter((_phone, i) => i !== index) || [],
      }));
      // Clear validation error for this phone
      clearValidationError(`phone-${index}`);
    },
    [clearValidationError]
  );

  const updatePhone = useCallback(
    (
      index: number,
      field: 'value' | 'isPrimary' | 'type',
      value: string | boolean
    ) => {
      setFormData((prev) => ({
        ...prev,
        phones:
          prev.phones?.map((phone, i) =>
            i === index ? { ...phone, [field]: value } : phone
          ) || [],
      }));

      if (field === 'value') {
        clearValidationError(`phone-${index}`);
      }
    },
    [clearValidationError]
  );

  return {
    // Form data
    formData,
    workflowOptions,

    // Validation
    validationErrors,
    isValid,

    // UI state
    showAdvanced,

    // Actions
    updateFormField,
    updateWorkflowOption,
    setShowAdvanced,
    validateForm,
    resetForm,
    clearValidationError,
    setValidationError,

    // Email management
    addEmail,
    removeEmail,
    updateEmail,

    // Phone management
    addPhone,
    removePhone,
    updatePhone,
  };
};

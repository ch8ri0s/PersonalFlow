/**
 * Contact Form Store - Zustand store for contact form state management
 *
 * Manages form data, validation, and workflow options for contact creation/editing.
 * This store can eventually replace useStreamlinedContactForm hook.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

// =============================================================================
// Types - Import from canonical source
// =============================================================================

import type {
  EmailEntry,
  PhoneEntry,
  WorkflowOptions,
} from '../types/domain';
import type { ValidationErrors } from '../types/ui';

// Re-export types for consumers that import from this file
export type { EmailEntry, PhoneEntry, WorkflowOptions, ValidationErrors };

/**
 * Contact form data specific to this store
 * Uses the canonical EmailEntry and PhoneEntry types
 */
export interface ContactFormData {
  firstName: string;
  lastName: string;
  jobTitle: string;
  companyName: string;
  notes: string;
  emails: EmailEntry[];
  phones: PhoneEntry[];
  linkedInUrl: string;
}

interface ContactFormState {
  // Form data
  formData: ContactFormData;
  workflowOptions: WorkflowOptions;

  // Validation
  validationErrors: ValidationErrors;
  touched: Set<string>;

  // UI state
  isDirty: boolean;
  isSubmitting: boolean;
  showAdvanced: boolean;

  // Mode
  mode: 'create' | 'edit';
  contactId: string | null;
}

interface ContactFormActions {
  // Initialization
  initForm: (
    mode: 'create' | 'edit',
    initialData?: Partial<ContactFormData>,
    contactId?: string
  ) => void;
  resetForm: () => void;

  // Field updates
  updateField: <K extends keyof ContactFormData>(
    field: K,
    value: ContactFormData[K]
  ) => void;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;

  // Validation
  validateField: (field: string) => boolean;
  validateForm: () => boolean;
  clearValidationError: (field: string) => void;
  setValidationError: (field: string, error: string) => void;
  setTouched: (field: string) => void;

  // Email management
  addEmail: () => void;
  removeEmail: (index: number) => void;
  updateEmail: (
    index: number,
    field: keyof EmailEntry,
    value: string | boolean
  ) => void;
  setPrimaryEmail: (index: number) => void;

  // Phone management
  addPhone: () => void;
  removePhone: (index: number) => void;
  updatePhone: (
    index: number,
    field: keyof PhoneEntry,
    value: string | boolean
  ) => void;
  setPrimaryPhone: (index: number) => void;

  // Submission
  setSubmitting: (submitting: boolean) => void;

  // UI
  setShowAdvanced: (show: boolean) => void;
}

export type ContactFormStore = ContactFormState & ContactFormActions;

// =============================================================================
// Default Values
// =============================================================================

const getDefaultFormData = (): ContactFormData => ({
  firstName: '',
  lastName: '',
  jobTitle: '',
  companyName: '',
  notes: '',
  emails: [{ value: '', isPrimary: true, type: 'work' }],
  phones: [],
  linkedInUrl: '',
});

const getDefaultWorkflowOptions = (): WorkflowOptions => ({
  backgroundMode: false,
  skipDuplicateCheck: false,
  skipCompanyExtraction: false,
  skipEnrichment: false,
  autoConfirm: false,
  enableNotifications: true,
  createMissingCompanies: true,
});

const initialState: ContactFormState = {
  formData: getDefaultFormData(),
  workflowOptions: getDefaultWorkflowOptions(),
  validationErrors: {},
  touched: new Set(),
  isDirty: false,
  isSubmitting: false,
  showAdvanced: false,
  mode: 'create',
  contactId: null,
};

// =============================================================================
// Validation Helpers
// =============================================================================

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s\-().]+$/;

const validateFormData = (formData: ContactFormData): ValidationErrors => {
  const errors: ValidationErrors = {};

  // Required fields
  if (!formData.firstName.trim()) {
    errors.firstName = 'First name is required';
  }
  if (!formData.lastName.trim()) {
    errors.lastName = 'Last name is required';
  }

  // Email validation
  formData.emails?.forEach((email, index) => {
    if (email.value && !EMAIL_REGEX.test(email.value)) {
      errors[`email-${index}`] = 'Invalid email format';
    }
  });

  // Phone validation
  formData.phones?.forEach((phone, index) => {
    if (phone.value) {
      if (!PHONE_REGEX.test(phone.value)) {
        errors[`phone-${index}`] = 'Invalid phone format';
      }
      const digitsOnly = phone.value.replace(/\D/g, '');
      if (digitsOnly.length < 7) {
        errors[`phone-${index}`] = 'Phone number too short';
      }
    }
  });

  return errors;
};

// =============================================================================
// Store
// =============================================================================

export const useContactFormStore = create<ContactFormStore>()(
  devtools(
    (set, get) => ({
      ...initialState,

      // Initialization
      initForm: (mode, initialData = {}, contactId) =>
        set(
          {
            formData: { ...getDefaultFormData(), ...initialData },
            workflowOptions: getDefaultWorkflowOptions(),
            validationErrors: {},
            touched: new Set(),
            isDirty: false,
            isSubmitting: false,
            mode,
            contactId: contactId ?? null,
          },
          false,
          'initForm'
        ),

      resetForm: () => set(initialState, false, 'resetForm'),

      // Field updates
      updateField: (field, value) =>
        set(
          (state) => {
            const newFormData = { ...state.formData, [field]: value };
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { [field as string]: _removed, ...restErrors } = state.validationErrors;
            return {
              formData: newFormData,
              validationErrors: restErrors,
              isDirty: true,
            };
          },
          false,
          'updateField'
        ),

      updateWorkflowOption: (key, value) =>
        set(
          (state) => ({
            workflowOptions: { ...state.workflowOptions, [key]: value },
          }),
          false,
          'updateWorkflowOption'
        ),

      // Validation
      validateField: (field) => {
        const errors = validateFormData(get().formData);
        // eslint-disable-next-line security/detect-object-injection
        const hasError = !!errors[field];
        if (hasError) {
          set(
            (state) => ({
              // eslint-disable-next-line security/detect-object-injection
              validationErrors: { ...state.validationErrors, [field]: errors[field] },
            }),
            false,
            'validateField'
          );
        }
        return !hasError;
      },

      validateForm: () => {
        const errors = validateFormData(get().formData);
        set({ validationErrors: errors }, false, 'validateForm');
        return Object.keys(errors).length === 0;
      },

      clearValidationError: (field) =>
        set(
          (state) => {
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { [field]: _removed, ...restErrors } = state.validationErrors;
            return { validationErrors: restErrors };
          },
          false,
          'clearValidationError'
        ),

      setValidationError: (field, error) =>
        set(
          (state) => ({
            validationErrors: { ...state.validationErrors, [field]: error },
          }),
          false,
          'setValidationError'
        ),

      setTouched: (field) =>
        set(
          (state) => ({
            touched: new Set(state.touched).add(field),
          }),
          false,
          'setTouched'
        ),

      // Email management
      addEmail: () =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              emails: [
                ...(state.formData.emails || []),
                {
                  value: '',
                  isPrimary: state.formData.emails?.length === 0,
                  type: 'work',
                },
              ],
            },
            isDirty: true,
          }),
          false,
          'addEmail'
        ),

      removeEmail: (index) =>
        set(
          (state) => {
            const newEmails = state.formData.emails?.filter((_, i) => i !== index) || [];
            // If we removed the primary, make the first one primary
            if (
              newEmails.length > 0 &&
              !newEmails.some((e) => e.isPrimary)
            ) {
              newEmails[0].isPrimary = true;
            }
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { [`email-${index}`]: _removed, ...restErrors } = state.validationErrors;
            return {
              formData: { ...state.formData, emails: newEmails },
              validationErrors: restErrors,
              isDirty: true,
            };
          },
          false,
          'removeEmail'
        ),

      updateEmail: (index, field, value) =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              emails:
                state.formData.emails?.map((email, i) =>
                  i === index ? { ...email, [field]: value } : email
                ) || [],
            },
            isDirty: true,
          }),
          false,
          'updateEmail'
        ),

      setPrimaryEmail: (index) =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              emails:
                state.formData.emails?.map((email, i) => ({
                  ...email,
                  isPrimary: i === index,
                })) || [],
            },
            isDirty: true,
          }),
          false,
          'setPrimaryEmail'
        ),

      // Phone management
      addPhone: () =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              phones: [
                ...(state.formData.phones || []),
                {
                  value: '',
                  isPrimary: state.formData.phones?.length === 0,
                  type: 'work',
                },
              ],
            },
            isDirty: true,
          }),
          false,
          'addPhone'
        ),

      removePhone: (index) =>
        set(
          (state) => {
            const newPhones = state.formData.phones?.filter((_, i) => i !== index) || [];
            // If we removed the primary, make the first one primary
            if (
              newPhones.length > 0 &&
              !newPhones.some((p) => p.isPrimary)
            ) {
              newPhones[0].isPrimary = true;
            }
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { [`phone-${index}`]: _removed, ...restErrors } = state.validationErrors;
            return {
              formData: { ...state.formData, phones: newPhones },
              validationErrors: restErrors,
              isDirty: true,
            };
          },
          false,
          'removePhone'
        ),

      updatePhone: (index, field, value) =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              phones:
                state.formData.phones?.map((phone, i) =>
                  i === index ? { ...phone, [field]: value } : phone
                ) || [],
            },
            isDirty: true,
          }),
          false,
          'updatePhone'
        ),

      setPrimaryPhone: (index) =>
        set(
          (state) => ({
            formData: {
              ...state.formData,
              phones:
                state.formData.phones?.map((phone, i) => ({
                  ...phone,
                  isPrimary: i === index,
                })) || [],
            },
            isDirty: true,
          }),
          false,
          'setPrimaryPhone'
        ),

      // Submission
      setSubmitting: (submitting) =>
        set({ isSubmitting: submitting }, false, 'setSubmitting'),

      // UI
      setShowAdvanced: (show) =>
        set({ showAdvanced: show }, false, 'setShowAdvanced'),
    }),
    { name: 'contact-form-store' }
  )
);

// =============================================================================
// Selectors
// =============================================================================

export const selectFormData = (state: ContactFormStore) => state.formData;
export const selectValidationErrors = (state: ContactFormStore) =>
  state.validationErrors;
export const selectIsValid = (state: ContactFormStore) =>
  Object.keys(state.validationErrors).length === 0;
export const selectIsDirty = (state: ContactFormStore) => state.isDirty;
export const selectIsSubmitting = (state: ContactFormStore) => state.isSubmitting;

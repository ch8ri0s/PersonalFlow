/**
 * Contact Form Store Tests
 *
 * Comprehensive unit tests for the Zustand Contact Form Store covering:
 * - Form initialization and reset
 * - Field updates (basic fields, emails, phones)
 * - Validation (field-level and form-level)
 * - Workflow options management
 * - Email management (add, remove, update, set primary)
 * - Phone management (add, remove, update, set primary)
 * - Submission state management
 * - UI state (showAdvanced)
 * - Selectors
 * - Integration tests for complete workflows
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act } from '@testing-library/react';
import {
  useContactFormStore,
  selectFormData,
  selectValidationErrors,
  selectIsValid,
  selectIsDirty,
  selectIsSubmitting,
  type ContactFormData,
  type EmailEntry,
  type PhoneEntry,
} from '../../../src/renderer/src/stores/contactFormStore';

describe('contactFormStore', () => {
  // Reset store before each test
  beforeEach(() => {
    useContactFormStore.setState({
      formData: {
        firstName: '',
        lastName: '',
        jobTitle: '',
        companyName: '',
        notes: '',
        emails: [{ value: '', isPrimary: true, type: 'work' }],
        phones: [],
        linkedInUrl: '',
      },
      workflowOptions: {
        backgroundMode: false,
        skipDuplicateCheck: false,
        skipCompanyExtraction: false,
        skipEnrichment: false,
        autoConfirm: false,
        enableNotifications: true,
        createMissingCompanies: true,
      },
      validationErrors: {},
      touched: new Set(),
      isDirty: false,
      isSubmitting: false,
      showAdvanced: false,
      mode: 'create',
      contactId: null,
    });
  });

  // ===========================================================================
  // Initial State Tests
  // ===========================================================================
  describe('Initial State', () => {
    it('should have correct initial form data', () => {
      const state = useContactFormStore.getState();
      expect(state.formData.firstName).toBe('');
      expect(state.formData.lastName).toBe('');
      expect(state.formData.jobTitle).toBe('');
      expect(state.formData.companyName).toBe('');
      expect(state.formData.notes).toBe('');
      expect(state.formData.linkedInUrl).toBe('');
    });

    it('should have one default email entry with isPrimary true', () => {
      const state = useContactFormStore.getState();
      expect(state.formData.emails).toHaveLength(1);
      expect(state.formData.emails[0]).toEqual({
        value: '',
        isPrimary: true,
        type: 'work',
      });
    });

    it('should have empty phones array', () => {
      const state = useContactFormStore.getState();
      expect(state.formData.phones).toEqual([]);
    });

    it('should have correct initial workflow options', () => {
      const state = useContactFormStore.getState();
      expect(state.workflowOptions).toEqual({
        backgroundMode: false,
        skipDuplicateCheck: false,
        skipCompanyExtraction: false,
        skipEnrichment: false,
        autoConfirm: false,
        enableNotifications: true,
        createMissingCompanies: true,
      });
    });

    it('should have correct initial UI state', () => {
      const state = useContactFormStore.getState();
      expect(state.validationErrors).toEqual({});
      expect(state.touched.size).toBe(0);
      expect(state.isDirty).toBe(false);
      expect(state.isSubmitting).toBe(false);
      expect(state.showAdvanced).toBe(false);
      expect(state.mode).toBe('create');
      expect(state.contactId).toBeNull();
    });
  });

  // ===========================================================================
  // Initialization Tests
  // ===========================================================================
  describe('Initialization', () => {
    describe('initForm', () => {
      it('should initialize form in create mode with defaults', () => {
        act(() => {
          useContactFormStore.getState().initForm('create');
        });

        const state = useContactFormStore.getState();
        expect(state.mode).toBe('create');
        expect(state.contactId).toBeNull();
        expect(state.isDirty).toBe(false);
        expect(state.isSubmitting).toBe(false);
      });

      it('should initialize form in edit mode with contact ID', () => {
        act(() => {
          useContactFormStore.getState().initForm('edit', {}, 'contact-123');
        });

        const state = useContactFormStore.getState();
        expect(state.mode).toBe('edit');
        expect(state.contactId).toBe('contact-123');
      });

      it('should populate form with initial data', () => {
        const initialData: Partial<ContactFormData> = {
          firstName: 'John',
          lastName: 'Doe',
          jobTitle: 'Engineer',
          companyName: 'Acme Corp',
        };

        act(() => {
          useContactFormStore
            .getState()
            .initForm('edit', initialData, 'contact-456');
        });

        const state = useContactFormStore.getState();
        expect(state.formData.firstName).toBe('John');
        expect(state.formData.lastName).toBe('Doe');
        expect(state.formData.jobTitle).toBe('Engineer');
        expect(state.formData.companyName).toBe('Acme Corp');
      });

      it('should merge initial data with defaults', () => {
        const initialData: Partial<ContactFormData> = {
          firstName: 'Jane',
        };

        act(() => {
          useContactFormStore.getState().initForm('create', initialData);
        });

        const state = useContactFormStore.getState();
        expect(state.formData.firstName).toBe('Jane');
        expect(state.formData.lastName).toBe(''); // default
        expect(state.formData.emails).toHaveLength(1); // default
      });

      it('should reset validation errors on init', () => {
        // Set some errors first
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Required');
        });
        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'Required'
        );

        // Init should clear errors
        act(() => {
          useContactFormStore.getState().initForm('create');
        });
        expect(useContactFormStore.getState().validationErrors).toEqual({});
      });

      it('should reset touched fields on init', () => {
        // Mark some fields as touched
        act(() => {
          useContactFormStore.getState().setTouched('firstName');
          useContactFormStore.getState().setTouched('lastName');
        });
        expect(useContactFormStore.getState().touched.size).toBe(2);

        // Init should clear touched
        act(() => {
          useContactFormStore.getState().initForm('create');
        });
        expect(useContactFormStore.getState().touched.size).toBe(0);
      });

      it('should reset workflow options on init', () => {
        // Modify workflow options
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('backgroundMode', true);
        });
        expect(
          useContactFormStore.getState().workflowOptions.backgroundMode
        ).toBe(true);

        // Init should reset
        act(() => {
          useContactFormStore.getState().initForm('create');
        });
        expect(
          useContactFormStore.getState().workflowOptions.backgroundMode
        ).toBe(false);
      });
    });

    describe('resetForm', () => {
      it('should reset form to initial state', () => {
        // Make changes
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().setSubmitting(true);
          useContactFormStore
            .getState()
            .setValidationError('lastName', 'Required');
        });

        // Reset
        act(() => {
          useContactFormStore.getState().resetForm();
        });

        const state = useContactFormStore.getState();
        expect(state.formData.firstName).toBe('');
        expect(state.isSubmitting).toBe(false);
        expect(state.validationErrors).toEqual({});
        expect(state.isDirty).toBe(false);
      });
    });
  });

  // ===========================================================================
  // Field Update Tests
  // ===========================================================================
  describe('Field Updates', () => {
    describe('updateField', () => {
      it('should update firstName', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });
        expect(useContactFormStore.getState().formData.firstName).toBe('John');
      });

      it('should update lastName', () => {
        act(() => {
          useContactFormStore.getState().updateField('lastName', 'Doe');
        });
        expect(useContactFormStore.getState().formData.lastName).toBe('Doe');
      });

      it('should update jobTitle', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateField('jobTitle', 'Software Engineer');
        });
        expect(useContactFormStore.getState().formData.jobTitle).toBe(
          'Software Engineer'
        );
      });

      it('should update companyName', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateField('companyName', 'Tech Corp');
        });
        expect(useContactFormStore.getState().formData.companyName).toBe(
          'Tech Corp'
        );
      });

      it('should update notes', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateField('notes', 'Important contact');
        });
        expect(useContactFormStore.getState().formData.notes).toBe(
          'Important contact'
        );
      });

      it('should update linkedInUrl', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateField('linkedInUrl', 'https://linkedin.com/in/johndoe');
        });
        expect(useContactFormStore.getState().formData.linkedInUrl).toBe(
          'https://linkedin.com/in/johndoe'
        );
      });

      it('should set isDirty to true after update', () => {
        expect(useContactFormStore.getState().isDirty).toBe(false);

        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });

      it('should clear validation error for updated field', () => {
        // Set error first
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'First name is required');
        });
        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'First name is required'
        );

        // Update field
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        // Error should be cleared
        expect(
          useContactFormStore.getState().validationErrors.firstName
        ).toBeUndefined();
      });

      it('should not affect other field errors when updating', () => {
        // Set multiple errors
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'First name required');
          useContactFormStore
            .getState()
            .setValidationError('lastName', 'Last name required');
        });

        // Update firstName only
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        // lastName error should remain
        expect(
          useContactFormStore.getState().validationErrors.firstName
        ).toBeUndefined();
        expect(useContactFormStore.getState().validationErrors.lastName).toBe(
          'Last name required'
        );
      });
    });

    describe('updateWorkflowOption', () => {
      it('should update backgroundMode', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('backgroundMode', true);
        });
        expect(
          useContactFormStore.getState().workflowOptions.backgroundMode
        ).toBe(true);
      });

      it('should update skipDuplicateCheck', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('skipDuplicateCheck', true);
        });
        expect(
          useContactFormStore.getState().workflowOptions.skipDuplicateCheck
        ).toBe(true);
      });

      it('should update skipCompanyExtraction', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('skipCompanyExtraction', true);
        });
        expect(
          useContactFormStore.getState().workflowOptions.skipCompanyExtraction
        ).toBe(true);
      });

      it('should update skipEnrichment', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('skipEnrichment', true);
        });
        expect(
          useContactFormStore.getState().workflowOptions.skipEnrichment
        ).toBe(true);
      });

      it('should update autoConfirm', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('autoConfirm', true);
        });
        expect(useContactFormStore.getState().workflowOptions.autoConfirm).toBe(
          true
        );
      });

      it('should update enableNotifications', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('enableNotifications', false);
        });
        expect(
          useContactFormStore.getState().workflowOptions.enableNotifications
        ).toBe(false);
      });

      it('should update createMissingCompanies', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('createMissingCompanies', false);
        });
        expect(
          useContactFormStore.getState().workflowOptions.createMissingCompanies
        ).toBe(false);
      });

      it('should update multiple options independently', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateWorkflowOption('backgroundMode', true);
          useContactFormStore
            .getState()
            .updateWorkflowOption('autoConfirm', true);
        });

        const options = useContactFormStore.getState().workflowOptions;
        expect(options.backgroundMode).toBe(true);
        expect(options.autoConfirm).toBe(true);
        expect(options.skipDuplicateCheck).toBe(false); // unchanged
      });
    });
  });

  // ===========================================================================
  // Validation Tests
  // ===========================================================================
  describe('Validation', () => {
    describe('validateField', () => {
      it('should return true for valid firstName', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('firstName');
        });

        expect(isValid!).toBe(true);
        expect(
          useContactFormStore.getState().validationErrors.firstName
        ).toBeUndefined();
      });

      it('should return false for empty firstName and set error', () => {
        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('firstName');
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'First name is required'
        );
      });

      it('should return false for empty lastName and set error', () => {
        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('lastName');
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors.lastName).toBe(
          'Last name is required'
        );
      });

      it('should return false for invalid email format', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'invalid-email');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('email-0');
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors['email-0']).toBe(
          'Invalid email format'
        );
      });

      it('should return true for valid email format', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'john@example.com');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('email-0');
        });

        expect(isValid!).toBe(true);
      });

      it('should return true for empty optional email', () => {
        // Email value is empty by default, which is valid (optional)
        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateField('email-0');
        });

        expect(isValid!).toBe(true);
      });
    });

    describe('validateForm', () => {
      it('should return true when all required fields are filled', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(true);
        expect(useContactFormStore.getState().validationErrors).toEqual({});
      });

      it('should return false when firstName is missing', () => {
        act(() => {
          useContactFormStore.getState().updateField('lastName', 'Doe');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'First name is required'
        );
      });

      it('should return false when lastName is missing', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors.lastName).toBe(
          'Last name is required'
        );
      });

      it('should validate all emails in the form', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
          useContactFormStore.getState().updateEmail(0, 'value', 'invalid');
          useContactFormStore.getState().addEmail();
          useContactFormStore
            .getState()
            .updateEmail(1, 'value', 'also-invalid');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors['email-0']).toBe(
          'Invalid email format'
        );
        expect(useContactFormStore.getState().validationErrors['email-1']).toBe(
          'Invalid email format'
        );
      });

      it('should validate all phones in the form', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().updatePhone(0, 'value', '123'); // too short -> invalid
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors['phone-0']).toBe(
          'Invalid phone format'
        );
      });

      it('should detect invalid phone format', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
          useContactFormStore.getState().addPhone();
          // Use letters but enough digits (7+) to avoid length check overwriting format error
          useContactFormStore
            .getState()
            .updatePhone(0, 'value', 'abc1234567def890'); // invalid chars with 10 digits
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors['phone-0']).toBe(
          'Invalid phone format'
        );
      });

      it('should detect phone number too short', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
          useContactFormStore.getState().addPhone();
          // Only 6 digits, libphonenumber-js rejects as not a valid number
          useContactFormStore.getState().updatePhone(0, 'value', '123-456');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(false);
        expect(useContactFormStore.getState().validationErrors['phone-0']).toBe(
          'Invalid phone format'
        );
      });

      it('should accept valid phone formats', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
          useContactFormStore.getState().addPhone();
          // libphonenumber-js valid: real Twilio test number
          useContactFormStore
            .getState()
            .updatePhone(0, 'value', '+1 415-555-2671');
        });

        let isValid: boolean;
        act(() => {
          isValid = useContactFormStore.getState().validateForm();
        });

        expect(isValid!).toBe(true);
      });
    });

    describe('clearValidationError', () => {
      it('should clear specific validation error', () => {
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Required');
          useContactFormStore
            .getState()
            .setValidationError('lastName', 'Required');
        });

        act(() => {
          useContactFormStore.getState().clearValidationError('firstName');
        });

        const errors = useContactFormStore.getState().validationErrors;
        expect(errors.firstName).toBeUndefined();
        expect(errors.lastName).toBe('Required');
      });

      it('should handle clearing non-existent error', () => {
        act(() => {
          useContactFormStore.getState().clearValidationError('nonExistent');
        });

        // Should not throw
        expect(useContactFormStore.getState().validationErrors).toEqual({});
      });
    });

    describe('setValidationError', () => {
      it('should set validation error for field', () => {
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Custom error message');
        });

        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'Custom error message'
        );
      });

      it('should overwrite existing error', () => {
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'First error');
        });
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Second error');
        });

        expect(useContactFormStore.getState().validationErrors.firstName).toBe(
          'Second error'
        );
      });
    });

    describe('setTouched', () => {
      it('should add field to touched set', () => {
        act(() => {
          useContactFormStore.getState().setTouched('firstName');
        });

        expect(useContactFormStore.getState().touched.has('firstName')).toBe(
          true
        );
      });

      it('should handle multiple touched fields', () => {
        act(() => {
          useContactFormStore.getState().setTouched('firstName');
          useContactFormStore.getState().setTouched('lastName');
          useContactFormStore.getState().setTouched('email-0');
        });

        const touched = useContactFormStore.getState().touched;
        expect(touched.has('firstName')).toBe(true);
        expect(touched.has('lastName')).toBe(true);
        expect(touched.has('email-0')).toBe(true);
        expect(touched.size).toBe(3);
      });

      it('should be idempotent for same field', () => {
        act(() => {
          useContactFormStore.getState().setTouched('firstName');
          useContactFormStore.getState().setTouched('firstName');
          useContactFormStore.getState().setTouched('firstName');
        });

        expect(useContactFormStore.getState().touched.size).toBe(1);
      });
    });
  });

  // ===========================================================================
  // Email Management Tests
  // ===========================================================================
  describe('Email Management', () => {
    describe('addEmail', () => {
      it('should add new email entry', () => {
        expect(useContactFormStore.getState().formData.emails).toHaveLength(1);

        act(() => {
          useContactFormStore.getState().addEmail();
        });

        expect(useContactFormStore.getState().formData.emails).toHaveLength(2);
      });

      it('should add email with type work', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[1].type).toBe('work');
      });

      it('should set new email as primary if no emails exist', () => {
        // First clear all emails
        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });
        expect(useContactFormStore.getState().formData.emails).toHaveLength(0);

        act(() => {
          useContactFormStore.getState().addEmail();
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].isPrimary).toBe(true);
      });

      it('should not set new email as primary if emails already exist', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].isPrimary).toBe(true);
        expect(emails[1].isPrimary).toBe(false);
      });

      it('should set isDirty to true', () => {
        expect(useContactFormStore.getState().isDirty).toBe(false);

        act(() => {
          useContactFormStore.getState().addEmail();
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });

    describe('removeEmail', () => {
      it('should remove email at index', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'first@test.com');
          useContactFormStore
            .getState()
            .updateEmail(1, 'value', 'second@test.com');
        });

        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails).toHaveLength(1);
        expect(emails[0].value).toBe('second@test.com');
      });

      it('should make first email primary if removed primary', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore
            .getState()
            .updateEmail(1, 'value', 'second@test.com');
        });

        // Remove first (primary)
        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].isPrimary).toBe(true);
      });

      it('should clear validation error for removed email', () => {
        act(() => {
          useContactFormStore.getState().updateEmail(0, 'value', 'invalid');
          useContactFormStore.getState().validateField('email-0');
        });
        expect(
          useContactFormStore.getState().validationErrors['email-0']
        ).toBeDefined();

        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });

        expect(
          useContactFormStore.getState().validationErrors['email-0']
        ).toBeUndefined();
      });

      it('should set isDirty to true', () => {
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });

      it('should handle removing last email', () => {
        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });

        expect(useContactFormStore.getState().formData.emails).toHaveLength(0);
      });
    });

    describe('updateEmail', () => {
      it('should update email value', () => {
        act(() => {
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'test@example.com');
        });

        expect(useContactFormStore.getState().formData.emails[0].value).toBe(
          'test@example.com'
        );
      });

      it('should update email type', () => {
        act(() => {
          useContactFormStore.getState().updateEmail(0, 'type', 'personal');
        });

        expect(useContactFormStore.getState().formData.emails[0].type).toBe(
          'personal'
        );
      });

      it('should update email isPrimary', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore.getState().updateEmail(1, 'isPrimary', true);
        });

        expect(
          useContactFormStore.getState().formData.emails[1].isPrimary
        ).toBe(true);
      });

      it('should set isDirty to true', () => {
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'test@test.com');
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });

      it('should not affect other emails when updating', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'first@test.com');
          useContactFormStore
            .getState()
            .updateEmail(1, 'value', 'second@test.com');
        });

        act(() => {
          useContactFormStore
            .getState()
            .updateEmail(0, 'value', 'updated@test.com');
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].value).toBe('updated@test.com');
        expect(emails[1].value).toBe('second@test.com');
      });
    });

    describe('setPrimaryEmail', () => {
      it('should set specified email as primary', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore.getState().addEmail();
        });

        act(() => {
          useContactFormStore.getState().setPrimaryEmail(2);
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].isPrimary).toBe(false);
        expect(emails[1].isPrimary).toBe(false);
        expect(emails[2].isPrimary).toBe(true);
      });

      it('should unset previous primary', () => {
        expect(
          useContactFormStore.getState().formData.emails[0].isPrimary
        ).toBe(true);

        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore.getState().setPrimaryEmail(1);
        });

        const emails = useContactFormStore.getState().formData.emails;
        expect(emails[0].isPrimary).toBe(false);
        expect(emails[1].isPrimary).toBe(true);
      });

      it('should set isDirty to true', () => {
        act(() => {
          useContactFormStore.getState().addEmail();
        });
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore.getState().setPrimaryEmail(1);
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });
  });

  // ===========================================================================
  // Phone Management Tests
  // ===========================================================================
  describe('Phone Management', () => {
    describe('addPhone', () => {
      it('should add new phone entry', () => {
        expect(useContactFormStore.getState().formData.phones).toHaveLength(0);

        act(() => {
          useContactFormStore.getState().addPhone();
        });

        expect(useContactFormStore.getState().formData.phones).toHaveLength(1);
      });

      it('should add phone with type work', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].type).toBe('work');
      });

      it('should set first phone as primary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].isPrimary).toBe(true);
      });

      it('should not set subsequent phones as primary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].isPrimary).toBe(true);
        expect(phones[1].isPrimary).toBe(false);
      });

      it('should set isDirty to true', () => {
        expect(useContactFormStore.getState().isDirty).toBe(false);

        act(() => {
          useContactFormStore.getState().addPhone();
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });

    describe('removePhone', () => {
      it('should remove phone at index', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
          useContactFormStore
            .getState()
            .updatePhone(0, 'value', '111-111-1111');
          useContactFormStore
            .getState()
            .updatePhone(1, 'value', '222-222-2222');
        });

        act(() => {
          useContactFormStore.getState().removePhone(0);
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones).toHaveLength(1);
        expect(phones[0].value).toBe('222-222-2222');
      });

      it('should make first phone primary if removed primary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
        });

        // Remove first (primary)
        act(() => {
          useContactFormStore.getState().removePhone(0);
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].isPrimary).toBe(true);
      });

      it('should clear validation error for removed phone', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().updatePhone(0, 'value', '123'); // invalid
          useContactFormStore.getState().validateField('phone-0');
        });
        expect(
          useContactFormStore.getState().validationErrors['phone-0']
        ).toBeDefined();

        act(() => {
          useContactFormStore.getState().removePhone(0);
        });

        expect(
          useContactFormStore.getState().validationErrors['phone-0']
        ).toBeUndefined();
      });

      it('should set isDirty to true', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
        });
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore.getState().removePhone(0);
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });

    describe('updatePhone', () => {
      it('should update phone value', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore
            .getState()
            .updatePhone(0, 'value', '+1-555-123-4567');
        });

        expect(useContactFormStore.getState().formData.phones[0].value).toBe(
          '+1-555-123-4567'
        );
      });

      it('should update phone type', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().updatePhone(0, 'type', 'mobile');
        });

        expect(useContactFormStore.getState().formData.phones[0].type).toBe(
          'mobile'
        );
      });

      it('should update phone isPrimary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().updatePhone(1, 'isPrimary', true);
        });

        expect(
          useContactFormStore.getState().formData.phones[1].isPrimary
        ).toBe(true);
      });

      it('should set isDirty to true', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
        });
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore.getState().updatePhone(0, 'value', '555-0000');
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });

    describe('setPrimaryPhone', () => {
      it('should set specified phone as primary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
        });

        act(() => {
          useContactFormStore.getState().setPrimaryPhone(2);
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].isPrimary).toBe(false);
        expect(phones[1].isPrimary).toBe(false);
        expect(phones[2].isPrimary).toBe(true);
      });

      it('should unset previous primary', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
        });

        expect(
          useContactFormStore.getState().formData.phones[0].isPrimary
        ).toBe(true);

        act(() => {
          useContactFormStore.getState().setPrimaryPhone(1);
        });

        const phones = useContactFormStore.getState().formData.phones;
        expect(phones[0].isPrimary).toBe(false);
        expect(phones[1].isPrimary).toBe(true);
      });

      it('should set isDirty to true', () => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().addPhone();
        });
        useContactFormStore.setState({ isDirty: false });

        act(() => {
          useContactFormStore.getState().setPrimaryPhone(1);
        });

        expect(useContactFormStore.getState().isDirty).toBe(true);
      });
    });
  });

  // ===========================================================================
  // Submission State Tests
  // ===========================================================================
  describe('Submission State', () => {
    describe('setSubmitting', () => {
      it('should set submitting to true', () => {
        act(() => {
          useContactFormStore.getState().setSubmitting(true);
        });

        expect(useContactFormStore.getState().isSubmitting).toBe(true);
      });

      it('should set submitting to false', () => {
        act(() => {
          useContactFormStore.getState().setSubmitting(true);
        });
        act(() => {
          useContactFormStore.getState().setSubmitting(false);
        });

        expect(useContactFormStore.getState().isSubmitting).toBe(false);
      });
    });
  });

  // ===========================================================================
  // UI State Tests
  // ===========================================================================
  describe('UI State', () => {
    describe('setShowAdvanced', () => {
      it('should show advanced options', () => {
        act(() => {
          useContactFormStore.getState().setShowAdvanced(true);
        });

        expect(useContactFormStore.getState().showAdvanced).toBe(true);
      });

      it('should hide advanced options', () => {
        act(() => {
          useContactFormStore.getState().setShowAdvanced(true);
        });
        act(() => {
          useContactFormStore.getState().setShowAdvanced(false);
        });

        expect(useContactFormStore.getState().showAdvanced).toBe(false);
      });
    });
  });

  // ===========================================================================
  // Selectors Tests
  // ===========================================================================
  describe('Selectors', () => {
    describe('selectFormData', () => {
      it('should return form data', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
          useContactFormStore.getState().updateField('lastName', 'Doe');
        });

        const formData = selectFormData(useContactFormStore.getState());
        expect(formData.firstName).toBe('John');
        expect(formData.lastName).toBe('Doe');
      });
    });

    describe('selectValidationErrors', () => {
      it('should return validation errors', () => {
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Required');
          useContactFormStore
            .getState()
            .setValidationError('email-0', 'Invalid');
        });

        const errors = selectValidationErrors(useContactFormStore.getState());
        expect(errors.firstName).toBe('Required');
        expect(errors['email-0']).toBe('Invalid');
      });

      it('should return empty object when no errors', () => {
        const errors = selectValidationErrors(useContactFormStore.getState());
        expect(errors).toEqual({});
      });
    });

    describe('selectIsValid', () => {
      it('should return true when no validation errors', () => {
        const isValid = selectIsValid(useContactFormStore.getState());
        expect(isValid).toBe(true);
      });

      it('should return false when validation errors exist', () => {
        act(() => {
          useContactFormStore
            .getState()
            .setValidationError('firstName', 'Required');
        });

        const isValid = selectIsValid(useContactFormStore.getState());
        expect(isValid).toBe(false);
      });
    });

    describe('selectIsDirty', () => {
      it('should return false initially', () => {
        const isDirty = selectIsDirty(useContactFormStore.getState());
        expect(isDirty).toBe(false);
      });

      it('should return true after field update', () => {
        act(() => {
          useContactFormStore.getState().updateField('firstName', 'John');
        });

        const isDirty = selectIsDirty(useContactFormStore.getState());
        expect(isDirty).toBe(true);
      });
    });

    describe('selectIsSubmitting', () => {
      it('should return false initially', () => {
        const isSubmitting = selectIsSubmitting(useContactFormStore.getState());
        expect(isSubmitting).toBe(false);
      });

      it('should return true when submitting', () => {
        act(() => {
          useContactFormStore.getState().setSubmitting(true);
        });

        const isSubmitting = selectIsSubmitting(useContactFormStore.getState());
        expect(isSubmitting).toBe(true);
      });
    });
  });

  // ===========================================================================
  // Integration Tests - Complete Workflows
  // ===========================================================================
  describe('Integration Tests - Complete Workflows', () => {
    it('should handle typical contact creation workflow', () => {
      // 1. Initialize form
      act(() => {
        useContactFormStore.getState().initForm('create');
      });

      // 2. Fill basic fields
      act(() => {
        useContactFormStore.getState().updateField('firstName', 'Jane');
        useContactFormStore.getState().updateField('lastName', 'Smith');
        useContactFormStore
          .getState()
          .updateField('jobTitle', 'Product Manager');
        useContactFormStore
          .getState()
          .updateField('companyName', 'Startup Inc');
      });

      // 3. Add and fill email
      act(() => {
        useContactFormStore
          .getState()
          .updateEmail(0, 'value', 'jane.smith@startup.com');
      });

      // 4. Add phone
      act(() => {
        useContactFormStore.getState().addPhone();
        useContactFormStore
          .getState()
          .updatePhone(0, 'value', '+1 415-555-2671');
      });

      // 5. Validate
      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });
      expect(isValid!).toBe(true);

      // 6. Submit
      act(() => {
        useContactFormStore.getState().setSubmitting(true);
      });
      expect(useContactFormStore.getState().isSubmitting).toBe(true);

      // 7. Complete submission
      act(() => {
        useContactFormStore.getState().setSubmitting(false);
        useContactFormStore.getState().resetForm();
      });

      const state = useContactFormStore.getState();
      expect(state.isSubmitting).toBe(false);
      expect(state.formData.firstName).toBe('');
    });

    it('should handle contact edit workflow', () => {
      const existingContact: Partial<ContactFormData> = {
        firstName: 'Bob',
        lastName: 'Johnson',
        jobTitle: 'CTO',
        companyName: 'Tech Corp',
        emails: [{ value: 'bob@techcorp.com', isPrimary: true, type: 'work' }],
        phones: [{ value: '+1 415-555-2671', isPrimary: true, type: 'work' }],
      };

      // 1. Initialize with existing data
      act(() => {
        useContactFormStore
          .getState()
          .initForm('edit', existingContact, 'contact-789');
      });

      const initialState = useContactFormStore.getState();
      expect(initialState.mode).toBe('edit');
      expect(initialState.contactId).toBe('contact-789');
      expect(initialState.formData.firstName).toBe('Bob');

      // 2. Make edits
      act(() => {
        useContactFormStore.getState().updateField('jobTitle', 'CEO');
        useContactFormStore.getState().addEmail();
        useContactFormStore
          .getState()
          .updateEmail(1, 'value', 'bob.ceo@techcorp.com');
      });

      expect(useContactFormStore.getState().isDirty).toBe(true);

      // 3. Validate and submit
      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });
      expect(isValid!).toBe(true);

      const finalState = useContactFormStore.getState();
      expect(finalState.formData.jobTitle).toBe('CEO');
      expect(finalState.formData.emails).toHaveLength(2);
    });

    it('should handle validation failure workflow', () => {
      // 1. Initialize
      act(() => {
        useContactFormStore.getState().initForm('create');
      });

      // 2. Fill partial data (missing lastName)
      act(() => {
        useContactFormStore.getState().updateField('firstName', 'John');
        useContactFormStore.getState().updateEmail(0, 'value', 'invalid-email');
      });

      // 3. Try to validate
      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });
      expect(isValid!).toBe(false);

      const errors = useContactFormStore.getState().validationErrors;
      expect(errors.lastName).toBe('Last name is required');
      expect(errors['email-0']).toBe('Invalid email format');

      // 4. Fix errors
      act(() => {
        useContactFormStore.getState().updateField('lastName', 'Doe');
        useContactFormStore
          .getState()
          .updateEmail(0, 'value', 'john@example.com');
      });

      // 5. Re-validate
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });
      expect(isValid!).toBe(true);
    });

    it('should handle advanced options workflow', () => {
      // 1. Initialize
      act(() => {
        useContactFormStore.getState().initForm('create');
      });

      // 2. Fill basic info
      act(() => {
        useContactFormStore.getState().updateField('firstName', 'Alice');
        useContactFormStore.getState().updateField('lastName', 'Wonder');
      });

      // 3. Show advanced options
      act(() => {
        useContactFormStore.getState().setShowAdvanced(true);
      });
      expect(useContactFormStore.getState().showAdvanced).toBe(true);

      // 4. Configure workflow options
      act(() => {
        useContactFormStore
          .getState()
          .updateWorkflowOption('skipDuplicateCheck', true);
        useContactFormStore
          .getState()
          .updateWorkflowOption('backgroundMode', true);
        useContactFormStore
          .getState()
          .updateWorkflowOption('enableNotifications', false);
      });

      const options = useContactFormStore.getState().workflowOptions;
      expect(options.skipDuplicateCheck).toBe(true);
      expect(options.backgroundMode).toBe(true);
      expect(options.enableNotifications).toBe(false);
    });

    it('should handle multiple contact methods workflow', () => {
      // 1. Initialize
      act(() => {
        useContactFormStore.getState().initForm('create');
      });

      // 2. Add multiple emails
      act(() => {
        useContactFormStore
          .getState()
          .updateEmail(0, 'value', 'work@example.com');
        useContactFormStore.getState().updateEmail(0, 'type', 'work');
        useContactFormStore.getState().addEmail();
        useContactFormStore
          .getState()
          .updateEmail(1, 'value', 'personal@example.com');
        useContactFormStore.getState().updateEmail(1, 'type', 'personal');
        useContactFormStore.getState().addEmail();
        useContactFormStore
          .getState()
          .updateEmail(2, 'value', 'other@example.com');
      });

      // 3. Add multiple phones
      act(() => {
        useContactFormStore.getState().addPhone();
        useContactFormStore
          .getState()
          .updatePhone(0, 'value', '+1-555-111-0001');
        useContactFormStore.getState().updatePhone(0, 'type', 'work');
        useContactFormStore.getState().addPhone();
        useContactFormStore
          .getState()
          .updatePhone(1, 'value', '+1-555-111-0002');
        useContactFormStore.getState().updatePhone(1, 'type', 'mobile');
      });

      // 4. Change primary email
      act(() => {
        useContactFormStore.getState().setPrimaryEmail(1);
      });

      // 5. Change primary phone
      act(() => {
        useContactFormStore.getState().setPrimaryPhone(1);
      });

      const state = useContactFormStore.getState();
      expect(state.formData.emails).toHaveLength(3);
      expect(state.formData.emails[1].isPrimary).toBe(true);
      expect(state.formData.phones).toHaveLength(2);
      expect(state.formData.phones[1].isPrimary).toBe(true);
    });
  });

  // ===========================================================================
  // Edge Cases
  // ===========================================================================
  describe('Edge Cases', () => {
    it('should handle whitespace-only names as invalid', () => {
      act(() => {
        useContactFormStore.getState().updateField('firstName', '   ');
        useContactFormStore.getState().updateField('lastName', '\t\n');
      });

      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });

      expect(isValid!).toBe(false);
      expect(
        useContactFormStore.getState().validationErrors.firstName
      ).toBeDefined();
      expect(
        useContactFormStore.getState().validationErrors.lastName
      ).toBeDefined();
    });

    it('should handle rapid field updates', () => {
      for (let i = 0; i < 10; i++) {
        act(() => {
          useContactFormStore.getState().updateField('firstName', `Name${i}`);
        });
      }

      expect(useContactFormStore.getState().formData.firstName).toBe('Name9');
      expect(useContactFormStore.getState().isDirty).toBe(true);
    });

    it('should handle adding and removing emails rapidly', () => {
      // Add multiple
      for (let i = 0; i < 5; i++) {
        act(() => {
          useContactFormStore.getState().addEmail();
        });
      }
      expect(useContactFormStore.getState().formData.emails).toHaveLength(6); // 1 default + 5 added

      // Remove all
      while (useContactFormStore.getState().formData.emails.length > 0) {
        act(() => {
          useContactFormStore.getState().removeEmail(0);
        });
      }
      expect(useContactFormStore.getState().formData.emails).toHaveLength(0);
    });

    it('should handle special characters in fields', () => {
      act(() => {
        useContactFormStore.getState().updateField('firstName', "O'Brien");
        useContactFormStore
          .getState()
          .updateField('lastName', 'Müller-Schmidt');
        useContactFormStore.getState().updateField('companyName', 'Uber & Co.');
        useContactFormStore
          .getState()
          .updateField('notes', 'Test <script>alert("xss")</script>');
      });

      const formData = useContactFormStore.getState().formData;
      expect(formData.firstName).toBe("O'Brien");
      expect(formData.lastName).toBe('Müller-Schmidt');
      expect(formData.companyName).toBe('Uber & Co.');
    });

    it('should handle international phone formats', () => {
      // libphonenumber-js valid numbers: country code required, real subscriber numbers.
      // The previous loose-regex test fixture mixed locally-formatted and reserved 555
      // numbers; under canonical validation those are no longer valid.
      const validPhones = [
        '+1 415-555-2671',
        '+44 20 7946 0958',
        '+81 3-1234-5678',
        '+33 1 42 86 82 00',
        '+49 30 12345678',
      ];

      act(() => {
        useContactFormStore.getState().updateField('firstName', 'Test');
        useContactFormStore.getState().updateField('lastName', 'User');
      });

      validPhones.forEach((phone, index) => {
        act(() => {
          useContactFormStore.getState().addPhone();
          useContactFormStore.getState().updatePhone(index, 'value', phone);
        });
      });

      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });

      expect(isValid!).toBe(true);
    });

    it('should handle various valid email formats', () => {
      const validEmails = [
        'simple@example.com',
        'very.common@example.com',
        'disposable.style.email.with+symbol@example.com',
        'user.name@example.co.uk',
        'user-name@example.org',
      ];

      act(() => {
        useContactFormStore.getState().updateField('firstName', 'Test');
        useContactFormStore.getState().updateField('lastName', 'User');
        useContactFormStore.getState().updateEmail(0, 'value', validEmails[0]);
      });

      for (let i = 1; i < validEmails.length; i++) {
        act(() => {
          useContactFormStore.getState().addEmail();
          useContactFormStore
            .getState()
            .updateEmail(i, 'value', validEmails[i]);
        });
      }

      let isValid: boolean;
      act(() => {
        isValid = useContactFormStore.getState().validateForm();
      });

      expect(isValid!).toBe(true);
    });

    it('should preserve form state across multiple validations', () => {
      act(() => {
        useContactFormStore.getState().updateField('firstName', 'John');
        useContactFormStore.getState().updateField('lastName', 'Doe');
        useContactFormStore
          .getState()
          .updateEmail(0, 'value', 'john@example.com');
      });

      // Validate multiple times
      for (let i = 0; i < 3; i++) {
        act(() => {
          useContactFormStore.getState().validateForm();
        });
      }

      const state = useContactFormStore.getState();
      expect(state.formData.firstName).toBe('John');
      expect(state.formData.lastName).toBe('Doe');
      expect(state.formData.emails[0].value).toBe('john@example.com');
    });

    it('should handle init with full contact data including arrays', () => {
      const fullData: Partial<ContactFormData> = {
        firstName: 'Complete',
        lastName: 'Contact',
        jobTitle: 'Full Stack Developer',
        companyName: 'Full Corp',
        notes: 'Has all fields',
        linkedInUrl: 'https://linkedin.com/in/complete',
        emails: [
          { value: 'primary@test.com', isPrimary: true, type: 'work' },
          { value: 'secondary@test.com', isPrimary: false, type: 'personal' },
        ],
        phones: [
          { value: '+1-555-000-0001', isPrimary: true, type: 'work' },
          { value: '+1-555-000-0002', isPrimary: false, type: 'mobile' },
        ],
      };

      act(() => {
        useContactFormStore
          .getState()
          .initForm('edit', fullData, 'full-contact');
      });

      const state = useContactFormStore.getState();
      expect(state.formData.firstName).toBe('Complete');
      expect(state.formData.emails).toHaveLength(2);
      expect(state.formData.phones).toHaveLength(2);
      expect(state.formData.linkedInUrl).toBe(
        'https://linkedin.com/in/complete'
      );
    });
  });
});

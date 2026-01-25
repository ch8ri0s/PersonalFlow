import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useFormValidation,
  secureValidators,
  ValidationRules,
  SanitizationRules,
} from '../../../src/renderer/src/hooks/ui/useFormValidation';

// Mock the security utilities
vi.mock('../../../src/utils/security', () => ({
  sanitizeHTML: vi.fn((value: string) => value.replace(/<[^>]*>/g, '')),
  sanitizeEmail: vi.fn((value: string) => value.toLowerCase().trim()),
  sanitizePhone: vi.fn((value: string) => value.replace(/[^\d+()-\s]/g, '')),
  isValidURL: vi.fn((value: string, protocols: string[]) => {
    try {
      const url = new URL(value);
      return protocols.includes(url.protocol.replace(':', ''));
    } catch {
      return false;
    }
  }),
  validateUUID: vi.fn((value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ),
  truncateString: vi.fn((value: string, maxLength: number) =>
    value.slice(0, maxLength)
  ),
}));

interface TestFormValues {
  firstName: string;
  lastName: string;
  email: string;
}

describe('useFormValidation', () => {
  const defaultInitialValues: TestFormValues = {
    firstName: '',
    lastName: '',
    email: '',
  };

  const defaultValidationRules: ValidationRules<TestFormValues> = {
    firstName: [[(value) => value.length > 0, 'First name is required']],
    lastName: [[(value) => value.length > 0, 'Last name is required']],
    email: [
      [(value) => value.length > 0, 'Email is required'],
      [(value) => /\S+@\S+\.\S+/.test(value), 'Email is invalid'],
    ],
  };

  const mockOnSubmit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnSubmit.mockResolvedValue(undefined);
  });

  describe('initialization', () => {
    it('should initialize with provided values', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, {}, mockOnSubmit)
      );

      expect(result.current.values).toEqual(defaultInitialValues);
      expect(result.current.errors).toEqual({});
      expect(result.current.touched).toEqual({});
      expect(result.current.isValid).toBe(true);
      expect(result.current.isSubmitting).toBe(false);
    });

    it('should initialize with pre-filled values', () => {
      const initialValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, {}, mockOnSubmit)
      );

      expect(result.current.values).toEqual(initialValues);
    });
  });

  describe('handleChange', () => {
    it('should update value on change', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.handleChange({
          target: { name: 'firstName', value: 'John' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.values.firstName).toBe('John');
    });

    it('should handle multiple field changes', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.handleChange({
          target: { name: 'firstName', value: 'John' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleChange({
          target: { name: 'lastName', value: 'Doe' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleChange({
          target: { name: 'email', value: 'john@example.com' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.values).toEqual({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      });
    });
  });

  describe('handleBlur', () => {
    it('should mark field as touched on blur', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      expect(result.current.touched.firstName).toBeUndefined();

      act(() => {
        result.current.handleBlur({
          target: { name: 'firstName' },
        } as React.FocusEvent<HTMLInputElement>);
      });

      expect(result.current.touched.firstName).toBe(true);
    });

    it('should validate field on blur', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.handleBlur({
          target: { name: 'firstName' },
        } as React.FocusEvent<HTMLInputElement>);
      });

      expect(result.current.errors.firstName).toBe('First name is required');
    });

    it('should clear error when field becomes valid', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      // First, trigger error
      act(() => {
        result.current.handleBlur({
          target: { name: 'firstName' },
        } as React.FocusEvent<HTMLInputElement>);
      });

      expect(result.current.errors.firstName).toBe('First name is required');

      // Then, fill the field and validate
      act(() => {
        result.current.handleChange({
          target: { name: 'firstName', value: 'John' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleBlur({
          target: { name: 'firstName' },
        } as React.FocusEvent<HTMLInputElement>);
      });

      expect(result.current.errors.firstName).toBeUndefined();
    });
  });

  describe('validateField', () => {
    it('should return true for valid field', () => {
      const initialValues: TestFormValues = {
        firstName: 'John',
        lastName: '',
        email: '',
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, defaultValidationRules, mockOnSubmit)
      );

      let isValid: boolean;
      act(() => {
        isValid = result.current.validateField('firstName');
      });

      expect(isValid!).toBe(true);
      expect(result.current.errors.firstName).toBeUndefined();
    });

    it('should return false and set error for invalid field', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      let isValid: boolean;
      act(() => {
        isValid = result.current.validateField('firstName');
      });

      expect(isValid!).toBe(false);
      expect(result.current.errors.firstName).toBe('First name is required');
    });

    it('should check multiple validation rules in order', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      // Email empty - should show first error
      let isValid: boolean;
      act(() => {
        isValid = result.current.validateField('email');
      });

      expect(isValid!).toBe(false);
      expect(result.current.errors.email).toBe('Email is required');

      // Email has content but invalid format
      act(() => {
        result.current.handleChange({
          target: { name: 'email', value: 'invalid-email' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        isValid = result.current.validateField('email');
      });

      expect(isValid!).toBe(false);
      expect(result.current.errors.email).toBe('Email is invalid');
    });

    it('should return true for field without validation rules', () => {
      interface FormWithOptional {
        required: string;
        optional: string;
      }

      const initialValues: FormWithOptional = {
        required: '',
        optional: '',
      };

      const rules: ValidationRules<FormWithOptional> = {
        required: [[(v) => v.length > 0, 'Required']],
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, rules, mockOnSubmit)
      );

      let isValid: boolean;
      act(() => {
        isValid = result.current.validateField('optional');
      });

      expect(isValid!).toBe(true);
    });
  });

  describe('validateForm', () => {
    it('should return true when all fields are valid', () => {
      const validValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const { result } = renderHook(() =>
        useFormValidation(validValues, defaultValidationRules, mockOnSubmit)
      );

      let isValid: boolean;
      act(() => {
        isValid = result.current.validateForm();
      });

      expect(isValid!).toBe(true);
      expect(result.current.errors).toEqual({});
    });

    it('should return false and set errors when fields are invalid', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      let isValid: boolean;
      act(() => {
        isValid = result.current.validateForm();
      });

      expect(isValid!).toBe(false);
      expect(result.current.errors).toEqual({
        firstName: 'First name is required',
        lastName: 'Last name is required',
        email: 'Email is required',
      });
    });

    it('should only show first error per field', () => {
      const multiRuleForm = {
        email: '',
      };

      const rules: ValidationRules<typeof multiRuleForm> = {
        email: [
          [(v) => v.length > 0, 'Email is required'],
          [(v) => v.includes('@'), 'Must contain @'],
          [(v) => v.endsWith('.com'), 'Must end with .com'],
        ],
      };

      const { result } = renderHook(() =>
        useFormValidation(multiRuleForm, rules, mockOnSubmit)
      );

      act(() => {
        result.current.validateForm();
      });

      // Should show only the first failing rule's error
      expect(result.current.errors.email).toBe('Email is required');
    });
  });

  describe('handleSubmit', () => {
    it('should prevent default form submission', async () => {
      const validValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const { result } = renderHook(() =>
        useFormValidation(validValues, defaultValidationRules, mockOnSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      await act(async () => {
        await result.current.handleSubmit(mockEvent);
      });

      expect(mockEvent.preventDefault).toHaveBeenCalled();
    });

    it('should mark all fields as touched on submit', async () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      await act(async () => {
        await result.current.handleSubmit(mockEvent);
      });

      expect(result.current.touched).toEqual({
        firstName: true,
        lastName: true,
        email: true,
      });
    });

    it('should not call onSubmit if validation fails', async () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      await act(async () => {
        await result.current.handleSubmit(mockEvent);
      });

      expect(mockOnSubmit).not.toHaveBeenCalled();
    });

    it('should call onSubmit with values if validation passes', async () => {
      const validValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const { result } = renderHook(() =>
        useFormValidation(validValues, defaultValidationRules, mockOnSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      await act(async () => {
        await result.current.handleSubmit(mockEvent);
      });

      expect(mockOnSubmit).toHaveBeenCalledWith(validValues);
    });

    it('should set isSubmitting during submission', async () => {
      const validValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      let resolveSubmit: () => void;
      const slowSubmit = vi.fn(
        () => new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
      );

      const { result } = renderHook(() =>
        useFormValidation(validValues, defaultValidationRules, slowSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      expect(result.current.isSubmitting).toBe(false);

      let submitPromise: Promise<void>;
      act(() => {
        submitPromise = result.current.handleSubmit(mockEvent);
      });

      await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
      });

      act(() => {
        resolveSubmit!();
      });

      await act(async () => {
        await submitPromise!;
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should reset isSubmitting even if onSubmit throws', async () => {
      const validValues: TestFormValues = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };

      const failingSubmit = vi.fn().mockRejectedValue(new Error('Submit failed'));

      const { result } = renderHook(() =>
        useFormValidation(validValues, defaultValidationRules, failingSubmit)
      );

      const mockEvent = {
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent;

      await act(async () => {
        try {
          await result.current.handleSubmit(mockEvent);
        } catch {
          // Expected
        }
      });

      expect(result.current.isSubmitting).toBe(false);
    });
  });

  describe('setFieldValue', () => {
    it('should update specific field value', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.setFieldValue('firstName', 'Jane');
      });

      expect(result.current.values.firstName).toBe('Jane');
      expect(result.current.values.lastName).toBe('');
      expect(result.current.values.email).toBe('');
    });
  });

  describe('setFieldError', () => {
    it('should set error for specific field', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.setFieldError('email', 'Email already exists');
      });

      expect(result.current.errors.email).toBe('Email already exists');
      expect(result.current.isValid).toBe(false);
    });
  });

  describe('reset', () => {
    it('should reset to initial values', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      // Make changes
      act(() => {
        result.current.handleChange({
          target: { name: 'firstName', value: 'John' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleBlur({
          target: { name: 'lastName' },
        } as React.FocusEvent<HTMLInputElement>);
      });

      expect(result.current.values.firstName).toBe('John');
      expect(result.current.touched.lastName).toBe(true);
      expect(result.current.errors.lastName).toBe('Last name is required');

      // Reset
      act(() => {
        result.current.reset();
      });

      expect(result.current.values).toEqual(defaultInitialValues);
      expect(result.current.errors).toEqual({});
      expect(result.current.touched).toEqual({});
      expect(result.current.isSubmitting).toBe(false);
    });
  });

  describe('isValid', () => {
    it('should be true when no errors', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, {}, mockOnSubmit)
      );

      expect(result.current.isValid).toBe(true);
    });

    it('should be false when errors exist', () => {
      const { result } = renderHook(() =>
        useFormValidation(defaultInitialValues, defaultValidationRules, mockOnSubmit)
      );

      act(() => {
        result.current.validateForm();
      });

      expect(result.current.isValid).toBe(false);
    });
  });

  describe('sanitization', () => {
    it('should apply sanitization rules on change', () => {
      interface FormWithSanitization {
        name: string;
        bio: string;
      }

      const initialValues: FormWithSanitization = {
        name: '',
        bio: '',
      };

      const sanitizationRules: SanitizationRules<FormWithSanitization> = {
        name: { maxLength: 10 },
        bio: { sanitizeHTML: true },
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, {}, mockOnSubmit, sanitizationRules)
      );

      act(() => {
        result.current.handleChange({
          target: { name: 'name', value: 'This is a very long name' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.values.name).toBe('This is a ');

      act(() => {
        result.current.handleChange({
          target: { name: 'bio', value: '<script>alert("xss")</script>Hello' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.values.bio).toBe('alert("xss")Hello');
    });

    it('should trim whitespace by default', () => {
      interface FormWithTrim {
        name: string;
      }

      const sanitizationRules: SanitizationRules<FormWithTrim> = {
        name: { trimWhitespace: true },
      };

      const { result } = renderHook(() =>
        useFormValidation({ name: '' }, {}, mockOnSubmit, sanitizationRules)
      );

      act(() => {
        result.current.handleChange({
          target: { name: 'name', value: '  John Doe  ' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.values.name).toBe('John Doe');
    });

    it('should not modify non-string values', () => {
      interface FormWithNumber {
        count: number;
      }

      const { result } = renderHook(() =>
        useFormValidation({ count: 0 }, {}, mockOnSubmit, { count: { maxLength: 5 } })
      );

      act(() => {
        result.current.setFieldValue('count', 12345);
      });

      expect(result.current.values.count).toBe(12345);
    });
  });

  describe('complex form scenarios', () => {
    it('should handle conditional validation', () => {
      interface ConditionalForm {
        type: string;
        companyName: string;
      }

      const initialValues: ConditionalForm = {
        type: 'individual',
        companyName: '',
      };

      // Company name only required if type is 'business'
      const rules: ValidationRules<ConditionalForm> = {
        companyName: [
          [
            (value, _form) => {
              // In real usage, you'd access form state differently
              return value.length > 0;
            },
            'Company name is required for business',
          ],
        ],
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, rules, mockOnSubmit)
      );

      // Validation fails when companyName is empty
      let isValid: boolean;
      act(() => {
        isValid = result.current.validateField('companyName');
      });

      expect(isValid!).toBe(false);
    });

    it('should work with nested object values', () => {
      interface NestedForm {
        address: {
          street: string;
          city: string;
        };
      }

      const initialValues: NestedForm = {
        address: {
          street: '',
          city: '',
        },
      };

      const { result } = renderHook(() =>
        useFormValidation(initialValues, {}, mockOnSubmit)
      );

      act(() => {
        result.current.setFieldValue('address', { street: '123 Main St', city: 'NYC' });
      });

      expect(result.current.values.address).toEqual({
        street: '123 Main St',
        city: 'NYC',
      });
    });
  });
});

describe('secureValidators', () => {
  describe('email', () => {
    it('should validate correct email formats', () => {
      expect(secureValidators.email('test@example.com')).toBe(true);
      expect(secureValidators.email('user.name@domain.org')).toBe(true);
    });

    it('should reject invalid email formats', () => {
      expect(secureValidators.email('')).toBe(false);
      expect(secureValidators.email('invalid')).toBe(false);
      expect(secureValidators.email('@domain.com')).toBe(false);
      expect(secureValidators.email('user@')).toBe(false);
    });

    it('should handle non-string values', () => {
      expect(secureValidators.email(null as any)).toBe(false);
      expect(secureValidators.email(undefined as any)).toBe(false);
    });
  });

  describe('url', () => {
    it('should validate URLs with allowed protocols', () => {
      const validator = secureValidators.url(['http', 'https']);
      expect(validator('https://example.com')).toBe(true);
      expect(validator('http://example.com')).toBe(true);
    });

    it('should reject URLs with disallowed protocols', () => {
      const validator = secureValidators.url(['https']);
      expect(validator('http://example.com')).toBe(false);
      expect(validator('ftp://example.com')).toBe(false);
    });

    it('should reject invalid URLs', () => {
      const validator = secureValidators.url();
      expect(validator('not-a-url')).toBe(false);
      expect(validator('')).toBe(false);
    });
  });

  describe('noScripts', () => {
    it('should accept clean text', () => {
      expect(secureValidators.noScripts('Hello world')).toBe(true);
      expect(secureValidators.noScripts('')).toBe(true);
    });

    it('should reject script tags', () => {
      expect(secureValidators.noScripts('<script>alert("xss")</script>')).toBe(false);
      expect(secureValidators.noScripts('<SCRIPT>evil()</SCRIPT>')).toBe(false);
    });

    it('should reject javascript: protocol', () => {
      expect(secureValidators.noScripts('javascript:alert(1)')).toBe(false);
    });
  });

  describe('maxLength', () => {
    it('should validate strings within limit', () => {
      const validator = secureValidators.maxLength(10);
      expect(validator('short')).toBe(true);
      expect(validator('exactly10!')).toBe(true);
    });

    it('should reject strings exceeding limit', () => {
      const validator = secureValidators.maxLength(5);
      expect(validator('toolong')).toBe(false);
    });

    it('should handle empty and null values', () => {
      const validator = secureValidators.maxLength(10);
      expect(validator('')).toBe(true);
      expect(validator(null as any)).toBe(true);
    });
  });

  describe('minLength', () => {
    it('should validate strings meeting minimum', () => {
      const validator = secureValidators.minLength(3);
      expect(validator('abc')).toBe(true);
      expect(validator('longer')).toBe(true);
    });

    it('should reject strings below minimum', () => {
      const validator = secureValidators.minLength(5);
      expect(validator('abc')).toBe(false);
    });

    it('should handle empty and null values', () => {
      const validator = secureValidators.minLength(1);
      expect(validator('')).toBe(false);
      expect(validator(null as any)).toBe(false);
    });
  });

  describe('uuid', () => {
    it('should validate correct UUID format', () => {
      expect(secureValidators.uuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(secureValidators.uuid('6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe(true);
    });

    it('should reject invalid UUID format', () => {
      expect(secureValidators.uuid('not-a-uuid')).toBe(false);
      expect(secureValidators.uuid('550e8400-e29b-41d4-a716')).toBe(false);
      expect(secureValidators.uuid('')).toBe(false);
    });
  });

  describe('phone', () => {
    it('should validate phone numbers with enough digits', () => {
      expect(secureValidators.phone('1234567890')).toBe(true);
      expect(secureValidators.phone('+1 (555) 123-4567')).toBe(true);
      expect(secureValidators.phone('555-1234567')).toBe(true);
    });

    it('should reject phone numbers with too few digits', () => {
      expect(secureValidators.phone('123456')).toBe(false);
      expect(secureValidators.phone('')).toBe(false);
    });
  });

  describe('alphanumeric', () => {
    it('should validate alphanumeric strings', () => {
      expect(secureValidators.alphanumeric('abc123')).toBe(true);
      expect(secureValidators.alphanumeric('ABC')).toBe(true);
      expect(secureValidators.alphanumeric('123')).toBe(true);
    });

    it('should reject strings with special characters', () => {
      expect(secureValidators.alphanumeric('abc-123')).toBe(false);
      expect(secureValidators.alphanumeric('hello world')).toBe(false);
      expect(secureValidators.alphanumeric('test@email')).toBe(false);
    });

    it('should handle empty values', () => {
      expect(secureValidators.alphanumeric('')).toBe(true);
    });
  });

  describe('noSpecialChars', () => {
    it('should allow letters, numbers, spaces, and hyphens', () => {
      expect(secureValidators.noSpecialChars('John Doe')).toBe(true);
      expect(secureValidators.noSpecialChars('hello-world')).toBe(true);
      expect(secureValidators.noSpecialChars('Test 123')).toBe(true);
    });

    it('should reject other special characters', () => {
      expect(secureValidators.noSpecialChars('hello@world')).toBe(false);
      expect(secureValidators.noSpecialChars("test's")).toBe(false);
      expect(secureValidators.noSpecialChars('hello!')).toBe(false);
    });
  });

  describe('required', () => {
    it('should validate non-empty values', () => {
      expect(secureValidators.required('value')).toBe(true);
      expect(secureValidators.required(['item'])).toBe(true);
      expect(secureValidators.required(0)).toBe(true);
      expect(secureValidators.required(false)).toBe(true);
    });

    it('should reject empty values', () => {
      expect(secureValidators.required('')).toBe(false);
      expect(secureValidators.required('   ')).toBe(false);
      expect(secureValidators.required([])).toBe(false);
      expect(secureValidators.required(null)).toBe(false);
      expect(secureValidators.required(undefined)).toBe(false);
    });
  });
});

describe('integration scenarios', () => {
  it('should handle complete contact form workflow', async () => {
    const mockSubmit = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useFormValidation<TestFormValues>(
        { firstName: '', lastName: '', email: '' },
        {
          firstName: [
            [secureValidators.required, 'First name is required'],
            [secureValidators.noSpecialChars, 'Invalid characters'],
          ],
          lastName: [
            [secureValidators.required, 'Last name is required'],
          ],
          email: [
            [secureValidators.required, 'Email is required'],
            [secureValidators.email, 'Invalid email format'],
          ],
        },
        mockSubmit
      )
    );

    // Fill form
    act(() => {
      result.current.handleChange({
        target: { name: 'firstName', value: 'John' },
      } as React.ChangeEvent<HTMLInputElement>);
    });

    act(() => {
      result.current.handleChange({
        target: { name: 'lastName', value: 'Doe' },
      } as React.ChangeEvent<HTMLInputElement>);
    });

    act(() => {
      result.current.handleChange({
        target: { name: 'email', value: 'john.doe@example.com' },
      } as React.ChangeEvent<HTMLInputElement>);
    });

    // Submit form
    const mockEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;

    await act(async () => {
      await result.current.handleSubmit(mockEvent);
    });

    expect(mockSubmit).toHaveBeenCalledWith({
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
    });
  });

  it('should handle form with dynamic validation rules', () => {
    interface DynamicForm {
      password: string;
      confirmPassword: string;
    }

    const { result, rerender } = renderHook(
      ({ password }) =>
        useFormValidation<DynamicForm>(
          { password: '', confirmPassword: '' },
          {
            password: [
              [secureValidators.minLength(8), 'Password must be at least 8 characters'],
            ],
            confirmPassword: [
              [(value) => value === password, 'Passwords must match'],
            ],
          },
          vi.fn()
        ),
      { initialProps: { password: '' } }
    );

    // Set password
    act(() => {
      result.current.setFieldValue('password', 'mypassword123');
    });

    // Set non-matching confirm password
    act(() => {
      result.current.setFieldValue('confirmPassword', 'different');
    });

    // Rerender with updated password value for validation
    rerender({ password: 'mypassword123' });

    let isValid: boolean;
    act(() => {
      isValid = result.current.validateField('confirmPassword');
    });

    expect(isValid!).toBe(false);
    expect(result.current.errors.confirmPassword).toBe('Passwords must match');

    // Set matching confirm password
    act(() => {
      result.current.setFieldValue('confirmPassword', 'mypassword123');
    });

    rerender({ password: 'mypassword123' });

    act(() => {
      isValid = result.current.validateField('confirmPassword');
    });

    expect(isValid!).toBe(true);
  });
});

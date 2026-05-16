// SPDX-License-Identifier: EUPL-1.2
/**
 * Form Validation Hook
 * Provides form validation with custom rules and error handling
 *
 * @example
 * const ContactForm = () => {
 *   const { values, errors, touched, handleChange, handleBlur, handleSubmit, isValid } = useFormValidation(
 *     {
 *       firstName: '',
 *       lastName: '',
 *       email: ''
 *     },
 *     {
 *       firstName: [(value) => value.length > 0, 'First name is required'],
 *       lastName: [(value) => value.length > 0, 'Last name is required'],
 *       email: [
 *         (value) => value.length > 0, 'Email is required',
 *         (value) => /\S+@\S+\.\S+/.test(value), 'Email is invalid'
 *       ]
 *     },
 *     async (values) => {
 *       await createContact(values)
 *     }
 *   )
 *
 *   return (
 *     <form onSubmit={handleSubmit}>
 *       <input
 *         name="firstName"
 *         value={values.firstName}
 *         onChange={handleChange}
 *         onBlur={handleBlur}
 *       />
 *       {touched.firstName && errors.firstName && <span>{errors.firstName}</span>}
 *     </form>
 *   )
 * }
 */

import {
  useState,
  useCallback,
  type Dispatch,
  type SetStateAction,
  type FormEvent,
  type ChangeEvent,
  type FocusEvent,
} from 'react';
import {
  sanitizeHTML,
  sanitizeEmail,
  sanitizePhone,
  isValidURL,
  validateUUID,
  truncateString,
} from '../../../../utils/security';
import { validateEmail } from '../../../../shared/validation/contactFields';

export type ValidationRule<T> = [(value: T) => boolean, string];

/**
 * Sanitization options for form fields
 */
export interface SanitizationOptions {
  maxLength?: number;
  sanitizeHTML?: boolean;
  trimWhitespace?: boolean;
}

export type SanitizationRules<T> = {
  [K in keyof T]?: SanitizationOptions;
};

export type ValidationRules<T> = {
  [K in keyof T]?: ValidationRule<T[K]>[];
};

export interface UseFormValidationReturn<T> {
  values: T;
  errors: Partial<Record<keyof T, string>>;
  touched: Partial<Record<keyof T, boolean>>;
  isValid: boolean;
  isSubmitting: boolean;
  handleChange: (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  handleBlur: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  handleSubmit: (e: FormEvent) => Promise<void>;
  setFieldValue: (field: keyof T, value: T[keyof T]) => void;
  setFieldError: (field: keyof T, error: string) => void;
  reset: () => void;
  validateField: (field: keyof T) => boolean;
  validateForm: () => boolean;
}

/**
 * Apply sanitization rules to a single string value. Pure helper extracted
 * from the hook so the main body stays small and the logic is easy to test.
 */
function sanitizeFieldValue(
  value: unknown,
  rules: SanitizationOptions | undefined
): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  if (!rules) {
    return value;
  }

  let sanitized = value;
  if (rules.trimWhitespace !== false) {
    sanitized = sanitized.trim();
  }
  if (rules.sanitizeHTML) {
    sanitized = sanitizeHTML(sanitized);
  }
  if (rules.maxLength) {
    sanitized = truncateString(sanitized, rules.maxLength, '');
  }
  return sanitized;
}

/**
 * Run validation rules against a value and return the first error message,
 * or `null` if all validators pass. Pure helper extracted from the hook.
 */
function findFirstRuleError<V>(
  value: V,
  rules: ValidationRule<V>[] | undefined
): string | null {
  if (!rules) return null;
  for (const [validator, errorMessage] of rules) {
    if (!validator(value)) {
      return errorMessage;
    }
  }
  return null;
}

/**
 * Build the `validateField` / `validateForm` callbacks that drive the
 * `errors` state. Extracted as a sub-hook so the main hook body stays small.
 */
function useValidators<T extends Record<string, any>>(
  values: T,
  validationRules: ValidationRules<T>,
  setErrors: Dispatch<SetStateAction<Partial<Record<keyof T, string>>>>
): { validateField: (field: keyof T) => boolean; validateForm: () => boolean } {
  const validateField = useCallback(
    (field: keyof T): boolean => {
      const error = findFirstRuleError(values[field], validationRules[field]);
      if (error !== null) {
        setErrors((prev) => ({ ...prev, [field]: error }));
        return false;
      }
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
      return true;
    },
    [values, validationRules, setErrors]
  );

  const validateForm = useCallback((): boolean => {
    const newErrors: Partial<Record<keyof T, string>> = {};
    for (const field in validationRules) {
      const error = findFirstRuleError(values[field], validationRules[field]);
      if (error !== null) {
        newErrors[field] = error;
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [values, validationRules, setErrors]);

  return { validateField, validateForm };
}

export function useFormValidation<T extends Record<string, any>>(
  initialValues: T,
  validationRules: ValidationRules<T>,
  onSubmit: (values: T) => Promise<void> | void,
  sanitizationRules?: SanitizationRules<T>
): UseFormValidationReturn<T> {
  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { validateField, validateForm } = useValidators(
    values,
    validationRules,
    setErrors
  );

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      const sanitized = sanitizeFieldValue(
        value,
        sanitizationRules?.[name as keyof T]
      );
      setValues((prev) => ({ ...prev, [name]: sanitized }));
    },
    [sanitizationRules]
  );

  const handleBlur = useCallback(
    (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name } = e.target;
      setTouched((prev) => ({ ...prev, [name]: true }));
      validateField(name as keyof T);
    },
    [validateField]
  );

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setTouched(
        Object.keys(values).reduce((acc, key) => ({ ...acc, [key]: true }), {})
      );
      if (!validateForm()) {
        return;
      }
      setIsSubmitting(true);
      try {
        await onSubmit(values);
      } finally {
        setIsSubmitting(false);
      }
    },
    [values, validateForm, onSubmit]
  );

  const setFieldValue = useCallback((field: keyof T, value: T[keyof T]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  }, []);

  const setFieldError = useCallback((field: keyof T, error: string) => {
    setErrors((prev) => ({ ...prev, [field]: error }));
  }, []);

  const reset = useCallback(() => {
    setValues(initialValues);
    setErrors({});
    setTouched({});
    setIsSubmitting(false);
  }, [initialValues]);

  const isValid = Object.keys(errors).length === 0;

  return {
    values,
    errors,
    touched,
    isValid,
    isSubmitting,
    handleChange,
    handleBlur,
    handleSubmit,
    setFieldValue,
    setFieldError,
    reset,
    validateField,
    validateForm,
  };
}

export default useFormValidation;

/**
 * Secure Validators
 * Built-in validators for common security patterns
 */
export const secureValidators = {
  /**
   * Validate email format with XSS protection
   */
  email: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return false;
    }
    const sanitized = sanitizeEmail(value);
    return sanitized.length > 0 && validateEmail(sanitized).valid;
  },

  /**
   * Validate URL with protocol whitelist
   */
  url:
    (allowedProtocols: string[] = ['http', 'https']) =>
    (value: string): boolean => {
      if (!value || typeof value !== 'string') {
        return false;
      }
      return isValidURL(value, allowedProtocols);
    },

  /**
   * Validate no script tags or javascript: protocol
   */
  noScripts: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return true;
    }
    return !/<script|javascript:/i.test(value);
  },

  /**
   * Enforce maximum length
   */
  maxLength:
    (max: number) =>
    (value: string): boolean => {
      if (!value || typeof value !== 'string') {
        return true;
      }
      return value.length <= max;
    },

  /**
   * Enforce minimum length
   */
  minLength:
    (min: number) =>
    (value: string): boolean => {
      if (!value || typeof value !== 'string') {
        return false;
      }
      return value.length >= min;
    },

  /**
   * Validate UUID format
   */
  uuid: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return false;
    }
    return validateUUID(value);
  },

  /**
   * Validate phone number format
   */
  phone: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return false;
    }
    const sanitized = sanitizePhone(value);
    // Basic phone validation: at least 7 digits
    return /\d{7,}/.test(sanitized.replace(/\D/g, ''));
  },

  /**
   * Validate alphanumeric only
   */
  alphanumeric: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return true;
    }
    return /^[a-zA-Z0-9]+$/.test(value);
  },

  /**
   * Validate no special characters (allow letters, numbers, spaces, hyphens)
   */
  noSpecialChars: (value: string): boolean => {
    if (!value || typeof value !== 'string') {
      return true;
    }
    return /^[a-zA-Z0-9\s-]+$/.test(value);
  },

  /**
   * Required field validation
   */
  required: (value: any): boolean => {
    if (value === null || value === undefined) {
      return false;
    }
    if (typeof value === 'string') {
      return value.trim().length > 0;
    }
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    return true;
  },
};

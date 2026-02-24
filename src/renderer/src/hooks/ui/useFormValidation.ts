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
  FormEvent,
  ChangeEvent,
  FocusEvent,
} from 'react';
import {
  sanitizeHTML,
  sanitizeEmail,
  sanitizePhone,
  isValidURL,
  validateUUID,
  truncateString,
} from '../../../../utils/security';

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

  /**
   * Sanitize input value based on field rules
   */
  const sanitizeValue = useCallback(
    (field: keyof T, value: any): any => {
      if (typeof value !== 'string') {
        return value;
      }

      const rules = sanitizationRules?.[field];
      if (!rules) {
        return value;
      }

      let sanitized = value;

      // Trim whitespace
      if (rules.trimWhitespace !== false) {
        sanitized = sanitized.trim();
      }

      // Sanitize HTML
      if (rules.sanitizeHTML) {
        sanitized = sanitizeHTML(sanitized);
      }

      // Enforce max length
      if (rules.maxLength) {
        sanitized = truncateString(sanitized, rules.maxLength, '');
      }

      return sanitized;
    },
    [sanitizationRules]
  );

  const validateField = useCallback(
    (field: keyof T): boolean => {
      const rules = validationRules[field];
      if (!rules) return true;

      for (const [validator, errorMessage] of rules) {
        if (!validator(values[field])) {
          setErrors((prev) => ({ ...prev, [field]: errorMessage }));
          return false;
        }
      }

      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
      return true;
    },
    [values, validationRules]
  );

  const validateForm = useCallback((): boolean => {
    let isFormValid = true;
    const newErrors: Partial<Record<keyof T, string>> = {};

    for (const field in validationRules) {
      const rules = validationRules[field];
      if (!rules) continue;

      for (const [validator, errorMessage] of rules) {
        if (!validator(values[field])) {
          newErrors[field] = errorMessage;
          isFormValid = false;
          break;
        }
      }
    }

    setErrors(newErrors);
    return isFormValid;
  }, [values, validationRules]);

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      const sanitized = sanitizeValue(name as keyof T, value);
      setValues((prev) => ({ ...prev, [name]: sanitized }));
    },
    [sanitizeValue]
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
    return sanitized.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized);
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

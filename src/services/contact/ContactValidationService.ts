import { 
  validateEmail, 
  validateAndFormatPhone, 
  validateURL, 
  validateTextField,
  formatToPascalCase,
  sanitizeInput,
  type ValidationResult 
} from '../../utils/validation';
import { logger } from '../../utils/logger';
import type { Contact, ContactMethod } from '../../types/database';

type ContactMethodType = 'email' | 'phone' | 'meeting' | 'address' | 'social';

interface ContactMethodData {
  method_type: ContactMethodType;
  subtype?: string;
  value: string;
  is_primary?: boolean;
  metadata?: any;
}

/**
 * ContactValidationService - Handles all contact-related validation logic
 */
export class ContactValidationService {
  /**
   * Validate core contact data fields
   */
  validateCoreContactData(data: any): { isValid: boolean; error?: string; sanitizedData?: any } {
    const errors: string[] = [];
    const sanitizedData: any = {};

    // First name validation (required)
    if (!data.first_name || typeof data.first_name !== 'string') {
      return { isValid: false, error: 'First name is required' };
    }
    const firstNameResult = validateTextField(data.first_name, 'first_name', {
      required: true,
      minLength: 1,
      maxLength: 100
    });
    if (!firstNameResult.isValid) {
      errors.push(...firstNameResult.errors);
    } else {
      const firstNameValue = typeof firstNameResult.sanitizedValue === 'string'
        ? firstNameResult.sanitizedValue
        : data.first_name;
      sanitizedData.first_name = formatToPascalCase(firstNameValue);
    }

    // Last name validation (required)
    if (!data.last_name || typeof data.last_name !== 'string') {
      return { isValid: false, error: 'Last name is required' };
    }
    const lastNameResult = validateTextField(data.last_name, 'last_name', {
      required: true,
      minLength: 1,
      maxLength: 100
    });
    if (!lastNameResult.isValid) {
      errors.push(...lastNameResult.errors);
    } else {
      const lastNameValue = typeof lastNameResult.sanitizedValue === 'string'
        ? lastNameResult.sanitizedValue
        : data.last_name;
      sanitizedData.last_name = formatToPascalCase(lastNameValue);
    }

    // Notes validation (optional)
    if (data.notes !== undefined) {
      const notesResult = validateTextField(data.notes || '', 'notes', {
        required: false,
        maxLength: 5000
      });
      if (!notesResult.isValid) {
        errors.push(...notesResult.errors);
      } else {
        sanitizedData.notes = typeof notesResult.sanitizedValue === 'string'
          ? notesResult.sanitizedValue
          : null;
      }
    }

    // Last contacted validation (optional)
    if (data.last_contacted !== undefined) {
      if (data.last_contacted !== null) {
        const date = new Date(data.last_contacted);
        if (isNaN(date.getTime())) {
          errors.push('Invalid last_contacted date');
        } else {
          sanitizedData.last_contacted = date.toISOString();
        }
      } else {
        sanitizedData.last_contacted = null;
      }
    }

    if (errors.length > 0) {
      return { isValid: false, error: errors.join(', ') };
    }

    return { isValid: true, sanitizedData };
  }

  /**
   * Validate contact method data
   */
  validateContactMethod(method: any): { isValid: boolean; error?: string; sanitizedData?: any } {
    if (!method || typeof method !== 'object') {
      return { isValid: false, error: 'Invalid method data' };
    }

    const validMethodTypes = ['email', 'phone', 'meeting', 'address', 'social'];
    if (!method.method_type || !validMethodTypes.includes(method.method_type)) {
      return { isValid: false, error: 'Invalid method type' };
    }

    if (!method.value || typeof method.value !== 'string') {
      return { isValid: false, error: 'Method value is required' };
    }

    const sanitizedData: ContactMethodData = {
      method_type: method.method_type as ContactMethodType,
      value: method.value.trim(),
      is_primary: method.is_primary === true,
      subtype: method.subtype || 'work',
      metadata: method.metadata || {}
    };

    // Type-specific validation
    switch (method.method_type) {
      case 'email': {
        const isValidEmail = validateEmail(method.value);
        if (!isValidEmail) {
          return { isValid: false, error: 'Invalid email format' };
        }
        sanitizedData.value = method.value.trim().toLowerCase();
        break;
      }

      case 'phone': {
        const phoneResult = validateAndFormatPhone(method.value);
        if (!phoneResult.isValid) {
          return { isValid: false, error: phoneResult.errors.join(', ') };
        }
        sanitizedData.value = typeof phoneResult.sanitizedValue === 'string'
          ? phoneResult.sanitizedValue
          : method.value;
        break;
      }

      case 'social': {
        if (method.subtype === 'linkedin' || method.subtype === 'website') {
          const urlResult = validateURL(method.value);
          if (!urlResult.isValid) {
            return { isValid: false, error: urlResult.errors.join(', ') };
          }
          sanitizedData.value = typeof urlResult.sanitizedValue === 'string'
          ? urlResult.sanitizedValue
          : method.value;
        } else {
          // For other social types, just sanitize
          sanitizedData.value = sanitizeInput(method.value);
        }
        break;
      }

      case 'address': {
        // Basic address validation
        if (method.value.length < 5 || method.value.length > 500) {
          return { isValid: false, error: 'Invalid address length' };
        }
        sanitizedData.value = sanitizeInput(method.value);
        break;
      }

      case 'meeting': {
        // Meeting links should be URLs
        const urlResult = validateURL(method.value);
        if (!urlResult.isValid) {
          return { isValid: false, error: urlResult.errors.join(', ') };
        }
        sanitizedData.value = typeof urlResult.sanitizedValue === 'string'
          ? urlResult.sanitizedValue
          : method.value;
        break;
      }
    }

    return { isValid: true, sanitizedData };
  }

  /**
   * Validate contact data for creation
   */
  validateContactForCreation(data: any): ValidationResult {
    // Ensure required fields
    if (!data.first_name || !data.last_name) {
      return {
        isValid: false,
        errors: ['First name and last name are required'],
        warnings: []
      };
    }

    // Validate core data
    const coreValidation = this.validateCoreContactData(data);
    if (!coreValidation.isValid) {
      return {
        isValid: false,
        errors: coreValidation.error ? [coreValidation.error] : ['Validation failed'],
        warnings: []
      };
    }

    return {
      isValid: true,
      errors: [],
      warnings: [],
      sanitizedValue: coreValidation.sanitizedData
    };
  }

  /**
   * Validate contact data for update
   */
  validateContactForUpdate(data: any): ValidationResult {
    // For updates, fields are optional
    const sanitizedData: any = {};
    const errors: string[] = [];

    // Validate each provided field
    if (data.first_name !== undefined) {
      const result = validateTextField(data.first_name, 'first_name', {
        required: true,
        minLength: 1,
        maxLength: 100
      });
      if (!result.isValid) {
        errors.push(...result.errors);
      } else {
        const firstNameVal = typeof result.sanitizedValue === 'string'
          ? result.sanitizedValue
          : data.first_name || '';
        sanitizedData.first_name = formatToPascalCase(firstNameVal);
      }
    }

    if (data.last_name !== undefined) {
      const result = validateTextField(data.last_name, 'last_name', {
        required: true,
        minLength: 1,
        maxLength: 100
      });
      if (!result.isValid) {
        errors.push(...result.errors);
      } else {
        const lastNameVal = typeof result.sanitizedValue === 'string'
          ? result.sanitizedValue
          : data.last_name || '';
        sanitizedData.last_name = formatToPascalCase(lastNameVal);
      }
    }

    if (data.notes !== undefined) {
      const result = validateTextField(data.notes || '', 'notes', {
        required: false,
        maxLength: 5000
      });
      if (!result.isValid) {
        errors.push(...result.errors);
      } else {
        sanitizedData.notes = typeof result.sanitizedValue === 'string'
          ? result.sanitizedValue
          : null;
      }
    }

    if (errors.length > 0) {
      return {
        isValid: false,
        errors: errors,
        warnings: []
      };
    }

    return {
      isValid: true,
      errors: [],
      warnings: [],
      sanitizedValue: sanitizedData
    };
  }

  /**
   * Validate address data
   */
  validateAddress(addressData: any): ValidationResult {
    if (!addressData || typeof addressData !== 'object') {
      return { isValid: false, errors: ['Invalid address data'], warnings: [] };
    }

    const requiredFields = ['street', 'city', 'country'];
    for (const field of requiredFields) {
      if (!addressData[field]) {
        return { isValid: false, errors: [`${field} is required`], warnings: [] };
      }
    }

    const sanitized = {
      street: sanitizeInput(addressData.street),
      city: sanitizeInput(addressData.city),
      state: addressData.state ? sanitizeInput(addressData.state) : null,
      zip: addressData.zip ? sanitizeInput(addressData.zip) : null,
      country: sanitizeInput(addressData.country),
      type: addressData.type || 'work'
    };

    return { isValid: true, errors: [], warnings: [], sanitizedValue: sanitized };
  }
}
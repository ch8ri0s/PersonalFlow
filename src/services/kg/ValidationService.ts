/**
 * Validation Service for Knowledge Graph entities
 * Validates entity data based on type-specific rules
 */
import type { EntityType } from './EntityService';

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings?: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationWarning {
  field: string;
  message: string;
  code: string;
}

export class ValidationService {
  /**
   * Validate pagination parameters
   */
  validatePagination(limit?: number, offset?: number): ValidationResult {
    const errors: ValidationError[] = [];

    if (limit !== undefined) {
      if (limit < 0) {
        errors.push({
          field: 'limit',
          message: 'Limit must be non-negative',
          code: 'INVALID_LIMIT',
        });
      }
      if (limit > 1000) {
        errors.push({
          field: 'limit',
          message: 'Limit must not exceed 1000',
          code: 'LIMIT_TOO_LARGE',
        });
      }
    }

    if (offset !== undefined && offset < 0) {
      errors.push({
        field: 'offset',
        message: 'Offset must be non-negative',
        code: 'INVALID_OFFSET',
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }
  /**
   * Validate entity data based on its type
   */
  validateEntity(type: EntityType, data: any): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    switch (type) {
      case 'Contact':
        this.validateContact(data, errors, warnings);
        break;
      case 'Company':
        this.validateCompany(data, errors, warnings);
        break;
      case 'Email':
        this.validateEmail(data, errors, warnings);
        break;
      case 'Phone':
        this.validatePhone(data, errors, warnings);
        break;
      case 'Meeting':
        this.validateMeeting(data, errors, warnings);
        break;
      case 'Tag':
        this.validateTag(data, errors, warnings);
        break;
      case 'Setting':
        this.validateSetting(data, errors, warnings);
        break;
      default:
        // Generic validation for custom entity types
        this.validateGeneric(data, errors, warnings);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  private validateContact(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // At least first name or last name required
    if (!data.first_name && !data.last_name) {
      errors.push({
        field: 'name',
        message: 'Either first name or last name is required',
        code: 'MISSING_NAME',
      });
    }

    // Validate email format if provided
    if (data.email && !this.isValidEmail(data.email)) {
      errors.push({
        field: 'email',
        message: 'Invalid email format',
        code: 'INVALID_EMAIL',
      });
    }

    // Warn if no contact method
    if (!data.email && !data.phone) {
      warnings.push({
        field: 'contact_method',
        message: 'No contact method provided (email or phone)',
        code: 'NO_CONTACT_METHOD',
      });
    }
  }

  private validateCompany(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Company name required
    if (!data.name && !data.company_name) {
      errors.push({
        field: 'name',
        message: 'Company name is required',
        code: 'MISSING_NAME',
      });
    }

    // Validate website URL if provided
    if (data.website && !this.isValidUrl(data.website)) {
      warnings.push({
        field: 'website',
        message: 'Website URL may be invalid',
        code: 'INVALID_URL',
      });
    }

    // Validate email domain matches website domain
    if (data.email && data.website) {
      const emailDomain = data.email.split('@')[1];
      const websiteDomain = this.extractDomain(data.website);

      if (emailDomain && websiteDomain && emailDomain !== websiteDomain) {
        warnings.push({
          field: 'email',
          message: 'Email domain does not match website domain',
          code: 'DOMAIN_MISMATCH',
        });
      }
    }
  }

  private validateEmail(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Email address required and must be valid
    if (!data.address) {
      errors.push({
        field: 'address',
        message: 'Email address is required',
        code: 'MISSING_ADDRESS',
      });
    } else if (!this.isValidEmail(data.address)) {
      errors.push({
        field: 'address',
        message: 'Invalid email format',
        code: 'INVALID_EMAIL',
      });
    }
  }

  private validatePhone(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Phone number required
    if (!data.number) {
      errors.push({
        field: 'number',
        message: 'Phone number is required',
        code: 'MISSING_NUMBER',
      });
    } else {
      // Basic phone validation (digits only after cleaning)
      const cleaned = data.number.replace(/\D/g, '');
      if (cleaned.length < 7 || cleaned.length > 15) {
        warnings.push({
          field: 'number',
          message: 'Phone number length seems unusual',
          code: 'UNUSUAL_LENGTH',
        });
      }
    }
  }

  private validateMeeting(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Meeting title required
    if (!data.title) {
      errors.push({
        field: 'title',
        message: 'Meeting title is required',
        code: 'MISSING_TITLE',
      });
    }

    // Validate date/time if provided
    if (data.start_time) {
      const startDate = new Date(data.start_time);
      if (isNaN(startDate.getTime())) {
        errors.push({
          field: 'start_time',
          message: 'Invalid start time',
          code: 'INVALID_DATE',
        });
      }

      if (data.end_time) {
        const endDate = new Date(data.end_time);
        if (isNaN(endDate.getTime())) {
          errors.push({
            field: 'end_time',
            message: 'Invalid end time',
            code: 'INVALID_DATE',
          });
        } else if (endDate <= startDate) {
          errors.push({
            field: 'end_time',
            message: 'End time must be after start time',
            code: 'INVALID_TIME_RANGE',
          });
        }
      }
    }
  }

  private validateTag(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Tag name required
    if (!data.name) {
      errors.push({
        field: 'name',
        message: 'Tag name is required',
        code: 'MISSING_NAME',
      });
    }
  }

  private validateSetting(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Setting key required
    if (!data.key) {
      errors.push({
        field: 'key',
        message: 'Setting key is required',
        code: 'MISSING_KEY',
      });
    }

    // Setting value required
    if (data.value === undefined || data.value === null) {
      errors.push({
        field: 'value',
        message: 'Setting value is required',
        code: 'MISSING_VALUE',
      });
    }
  }

  private validateGeneric(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Generic entities should have at least a name
    if (!data.name && !data.title && !data.label) {
      warnings.push({
        field: 'name',
        message: 'Entity should have a name, title, or label',
        code: 'NO_IDENTIFIER',
      });
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isValidUrl(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      // Try adding protocol
      try {
        new URL(`https://${url}`);
        return true;
      } catch {
        return false;
      }
    }
  }

  private extractDomain(url: string): string | null {
    try {
      const urlObj = new URL(url.includes('://') ? url : `https://${url}`);
      return urlObj.hostname.replace('www.', '');
    } catch {
      return null;
    }
  }

  /**
   * Sanitize entity data by removing invalid fields
   */
  sanitizeEntityData(type: EntityType, data: any): any {
    const sanitized = { ...data };

    // Remove null and undefined values
    Object.keys(sanitized).forEach((key) => {
      if (sanitized[key] === null || sanitized[key] === undefined) {
        delete sanitized[key];
      }
    });

    // Trim string values
    Object.keys(sanitized).forEach((key) => {
      if (typeof sanitized[key] === 'string') {
        sanitized[key] = sanitized[key].trim();
      }
    });

    // Type-specific sanitization
    switch (type) {
      case 'Contact':
        // Normalize email to lowercase
        if (sanitized.email) {
          sanitized.email = sanitized.email.toLowerCase();
        }
        break;

      case 'Email':
        // Normalize email address to lowercase
        if (sanitized.address) {
          sanitized.address = sanitized.address.toLowerCase();
        }
        break;

      case 'Phone':
        // Keep only digits and common separators
        if (sanitized.number) {
          sanitized.number = sanitized.number.replace(/[^\d\s\-\+\(\)\.]/g, '');
        }
        break;

      case 'Company':
        // Normalize website URL
        if (sanitized.website && !sanitized.website.includes('://')) {
          sanitized.website = `https://${sanitized.website}`;
        }
        break;
    }

    return sanitized;
  }
}

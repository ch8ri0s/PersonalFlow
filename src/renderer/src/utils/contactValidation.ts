/**
 * Shared Contact Form Validation Utilities
 * 
 * Provides consistent validation rules and functions for both
 * create and update contact modals. Ensures data integrity
 * and user experience consistency across all contact forms.
 */

import { parsePhoneNumber, isValidPhoneNumber, PhoneNumber } from 'libphonenumber-js';

// Types for validation
export interface ValidationRule {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  validator?: (value: any) => ValidationResult;
  message?: string;
}

export interface ValidationResult {
  isValid: boolean;
  message?: string;
  severity?: 'error' | 'warning' | 'info';
}

export interface FieldValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ContactFormValidationState {
  errors: Record<string, FieldValidationError>;
  isValid: boolean;
  isValidating: boolean;
  hasWarnings: boolean;
}

// Contact method entry interface
export interface ContactMethodEntry {
  id: string;
  value: string;
  isPrimary: boolean;
  isValid?: boolean;
  validationMessage?: string;
}

export interface MeetingIDEntry {
  id: string;
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
  meetingId: string;
  isPrimary: boolean;
  isValid?: boolean;
  validationMessage?: string;
}

// Change tracking for edit mode
export interface FieldChange {
  field: string;
  originalValue: any;
  newValue: any;
  changeType: 'modified' | 'added' | 'removed';
}

export interface FieldChanges {
  changes: FieldChange[];
  modifiedCount: number;
  addedCount: number;
  removedCount: number;
}

// Validation Rules Configuration
export const contactValidationRules: Record<string, ValidationRule> = {
  firstName: {
    required: true,
    minLength: 1,
    maxLength: 50,
    pattern: /^[a-zA-Z\s\u00C0-\u017F'-]+$/u, // Unicode support for international names
    message: 'First name must contain only letters, spaces, hyphens, and apostrophes'
  },
  lastName: {
    required: true,
    minLength: 1,
    maxLength: 50,
    pattern: /^[a-zA-Z\s\u00C0-\u017F'-]+$/u,
    message: 'Last name must contain only letters, spaces, hyphens, and apostrophes'
  },
  displayName: {
    required: false,
    maxLength: 100,
    pattern: /^[a-zA-Z\s\u00C0-\u017F'-.]+$/u,
    message: 'Display name contains invalid characters'
  },
  email: {
    required: false,
    maxLength: 254,
    validator: validateEmail,
    message: 'Please enter a valid email address'
  },
  phone: {
    required: false,
    validator: validatePhoneNumber,
    message: 'Please enter a valid phone number'
  },
  company: {
    required: false,
    maxLength: 100,
    pattern: /^[a-zA-Z0-9\s\u00C0-\u017F'&.,()-]+$/u,
    message: 'Company name contains invalid characters'
  },
  jobTitle: {
    required: false,
    maxLength: 100,
    pattern: /^[a-zA-Z\s\u00C0-\u017F'&.,-]+$/u,
    message: 'Job title contains invalid characters'
  },
  linkedinUrl: {
    required: false,
    validator: validateLinkedInUrl,
    message: 'Please enter a valid LinkedIn URL'
  },
  notes: {
    required: false,
    maxLength: 1000,
    message: 'Notes cannot exceed 1000 characters'
  }
};

// Individual field validators
export function validateEmail(email: string): ValidationResult {
  if (!email || email.trim() === '') {
    return { isValid: true }; // Optional field
  }

  const trimmedEmail = email.trim();
  
  // Basic format check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmedEmail)) {
    return {
      isValid: false,
      message: 'Please enter a valid email address',
      severity: 'error'
    };
  }

  // Length check
  if (trimmedEmail.length > 254) {
    return {
      isValid: false,
      message: 'Email address is too long',
      severity: 'error'
    };
  }

  // Additional checks for common typos
  if (trimmedEmail.includes('..') || trimmedEmail.startsWith('.') || trimmedEmail.endsWith('.')) {
    return {
      isValid: false,
      message: 'Email address format is invalid',
      severity: 'error'
    };
  }

  return { isValid: true };
}

export function validatePhoneNumber(phone: string): ValidationResult {
  if (!phone || phone.trim() === '') {
    return { isValid: true }; // Optional field
  }

  try {
    const phoneNumber = parsePhoneNumber(phone);
    
    if (!phoneNumber) {
      return {
        isValid: false,
        message: 'Please enter a valid phone number',
        severity: 'error'
      };
    }

    if (!phoneNumber.isValid()) {
      return {
        isValid: false,
        message: 'Phone number is not valid for the detected country',
        severity: 'error'
      };
    }

    return { isValid: true };
  } catch (error) {
    return {
      isValid: false,
      message: 'Please enter a valid phone number with country code',
      severity: 'error'
    };
  }
}

export function validateLinkedInUrl(url: string): ValidationResult {
  if (!url || url.trim() === '') {
    return { isValid: true }; // Optional field
  }

  const trimmedUrl = url.trim();
  const linkedinRegex = /^https?:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/i;
  
  if (!linkedinRegex.test(trimmedUrl)) {
    return {
      isValid: false,
      message: 'Please enter a valid LinkedIn profile URL (e.g., https://linkedin.com/in/username)',
      severity: 'error'
    };
  }

  return { isValid: true };
}

export function validateMeetingId(platform: string, meetingId: string): ValidationResult {
  if (!meetingId || meetingId.trim() === '') {
    return {
      isValid: false,
      message: 'Meeting ID is required',
      severity: 'error'
    };
  }

  const trimmedId = meetingId.trim();

  switch (platform) {
    case 'zoom':
      // Zoom meeting IDs are typically 9-11 digits, sometimes with hyphens
      if (!/^\d{3}[-\s]?\d{3}[-\s]?\d{3,5}$/.test(trimmedId)) {
        return {
          isValid: false,
          message: 'Zoom meeting ID should be 9-11 digits (e.g., 123-456-7890)',
          severity: 'error'
        };
      }
      break;
    case 'google-meet':
      // Google Meet codes are typically 3 groups of 4 characters separated by hyphens
      if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(trimmedId)) {
        return {
          isValid: false,
          message: 'Google Meet ID should be in format: abc-defg-hij',
          severity: 'error'
        };
      }
      break;
    case 'teams':
      // Teams meeting IDs can be various formats, more lenient validation
      if (trimmedId.length < 10 || trimmedId.length > 50) {
        return {
          isValid: false,
          message: 'Teams meeting ID appears to be invalid',
          severity: 'warning'
        };
      }
      break;
    case 'webex':
      // WebEx meeting numbers are typically 9-10 digits
      if (!/^\d{9,10}$/.test(trimmedId)) {
        return {
          isValid: false,
          message: 'WebEx meeting number should be 9-10 digits',
          severity: 'error'
        };
      }
      break;
    default:
      // For 'other' platform, just check it's not empty
      if (trimmedId.length < 3) {
        return {
          isValid: false,
          message: 'Meeting ID is too short',
          severity: 'error'
        };
      }
  }

  return { isValid: true };
}

// Comprehensive form validation
export function validateContactForm(formData: Record<string, any>): ContactFormValidationState {
  const errors: Record<string, FieldValidationError> = {};
  let hasWarnings = false;

  // Validate each field according to its rules
  Object.entries(contactValidationRules).forEach(([fieldName, rule]) => {
    const value = formData[fieldName];
    const result = validateField(fieldName, value, rule);
    
    if (!result.isValid && result.message) {
      errors[fieldName] = {
        field: fieldName,
        message: result.message,
        severity: (result.severity === 'info' ? 'warning' : result.severity) || 'error'
      };
      
      if (result.severity === 'warning') {
        hasWarnings = true;
      }
    }
  });

  // Validate contact methods (emails, phones)
  if (formData.emails && Array.isArray(formData.emails)) {
    formData.emails.forEach((email: ContactMethodEntry, index: number) => {
      if (email.value) {
        const result = validateEmail(email.value);
        if (!result.isValid && result.message) {
          errors[`email_${index}`] = {
            field: `emails[${index}]`,
            message: result.message,
            severity: (result.severity === 'info' ? 'warning' : result.severity) || 'error'
          };
        }
      }
    });
  }

  if (formData.phones && Array.isArray(formData.phones)) {
    formData.phones.forEach((phone: ContactMethodEntry, index: number) => {
      if (phone.value) {
        const result = validatePhoneNumber(phone.value);
        if (!result.isValid && result.message) {
          errors[`phone_${index}`] = {
            field: `phones[${index}]`,
            message: result.message,
            severity: (result.severity === 'info' ? 'warning' : result.severity) || 'error'
          };
        }
      }
    });
  }

  // Validate meeting IDs
  if (formData.meetingIds && Array.isArray(formData.meetingIds)) {
    formData.meetingIds.forEach((meeting: MeetingIDEntry, index: number) => {
      if (meeting.meetingId) {
        const result = validateMeetingId(meeting.platform, meeting.meetingId);
        if (!result.isValid && result.message) {
          errors[`meeting_${index}`] = {
            field: `meetingIds[${index}]`,
            message: result.message,
            severity: (result.severity === 'info' ? 'warning' : result.severity) || 'error'
          };
        }
      }
    });
  }

  // Check if we have at least one contact method (email or phone)
  const hasEmail = formData.emails?.some((email: ContactMethodEntry) => email.value?.trim());
  const hasPhone = formData.phones?.some((phone: ContactMethodEntry) => phone.value?.trim());
  
  if (!hasEmail && !hasPhone) {
    errors['contact_methods'] = {
      field: 'contact_methods',
      message: 'Please provide at least one email address or phone number',
      severity: 'warning'
    };
    hasWarnings = true;
  }

  const errorCount = Object.values(errors).filter(e => e.severity === 'error').length;
  
  return {
    errors,
    isValid: errorCount === 0,
    isValidating: false,
    hasWarnings
  };
}

// Validate individual fields
export function validateField(fieldName: string, value: any, rule: ValidationRule): ValidationResult {
  // Handle empty values
  if (!value || (typeof value === 'string' && value.trim() === '')) {
    if (rule.required) {
      return {
        isValid: false,
        message: `${fieldName.charAt(0).toUpperCase() + fieldName.slice(1)} is required`,
        severity: 'error'
      };
    }
    return { isValid: true };
  }

  // String-based validations
  if (typeof value === 'string') {
    const trimmedValue = value.trim();

    // Length validations
    if (rule.minLength && trimmedValue.length < rule.minLength) {
      return {
        isValid: false,
        message: `${fieldName} must be at least ${rule.minLength} characters`,
        severity: 'error'
      };
    }

    if (rule.maxLength && trimmedValue.length > rule.maxLength) {
      return {
        isValid: false,
        message: `${fieldName} cannot exceed ${rule.maxLength} characters`,
        severity: 'error'
      };
    }

    // Pattern validation
    if (rule.pattern && !rule.pattern.test(trimmedValue)) {
      return {
        isValid: false,
        message: rule.message || `${fieldName} format is invalid`,
        severity: 'error'
      };
    }
  }

  // Custom validator
  if (rule.validator) {
    return rule.validator(value);
  }

  return { isValid: true };
}

// Change detection utilities for edit mode
export function detectChanges(original: Record<string, any>, current: Record<string, any>): FieldChanges {
  const changes: FieldChange[] = [];
  const allKeys = new Set([...Object.keys(original), ...Object.keys(current)]);

  allKeys.forEach(key => {
    const originalValue = original[key];
    const currentValue = current[key];

    // Handle array fields (emails, phones, etc.)
    if (Array.isArray(originalValue) || Array.isArray(currentValue)) {
      const originalArray = originalValue || [];
      const currentArray = currentValue || [];
      
      if (JSON.stringify(originalArray) !== JSON.stringify(currentArray)) {
        changes.push({
          field: key,
          originalValue: originalArray,
          newValue: currentArray,
          changeType: 'modified'
        });
      }
    } else {
      // Handle primitive fields
      if (originalValue !== currentValue) {
        let changeType: 'modified' | 'added' | 'removed' = 'modified';
        
        if (originalValue === undefined || originalValue === null || originalValue === '') {
          changeType = 'added';
        } else if (currentValue === undefined || currentValue === null || currentValue === '') {
          changeType = 'removed';
        }

        changes.push({
          field: key,
          originalValue,
          newValue: currentValue,
          changeType
        });
      }
    }
  });

  return {
    changes,
    modifiedCount: changes.filter(c => c.changeType === 'modified').length,
    addedCount: changes.filter(c => c.changeType === 'added').length,
    removedCount: changes.filter(c => c.changeType === 'removed').length
  };
}

// Format phone number for display
export function formatPhoneNumber(phone: string): string {
  if (!phone) return '';
  
  try {
    const phoneNumber = parsePhoneNumber(phone);
    return phoneNumber ? phoneNumber.formatInternational() : phone;
  } catch {
    return phone;
  }
}

// Format phone number for storage (E.164)
export function formatPhoneNumberForStorage(phone: string): string {
  if (!phone) return '';
  
  try {
    const phoneNumber = parsePhoneNumber(phone);
    return phoneNumber ? phoneNumber.format('E.164') : phone;
  } catch {
    return phone;
  }
}

// Extract domain from email for company suggestions
export function extractDomainFromEmail(email: string): string | null {
  if (!email) return null;
  
  const emailRegex = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/;
  const match = email.match(emailRegex);
  return match ? match[1].toLowerCase() : null;
}

// Utility to generate unique IDs for contact methods
export function generateContactMethodId(type: string): string {
  return `${type}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// Debounced validation for real-time feedback
export function createDebouncedValidator(
  validator: (value: any) => ValidationResult,
  delay: number = 300
): (value: any) => Promise<ValidationResult> {
  let timeoutId: NodeJS.Timeout;
  
  return (value: any) => {
    return new Promise((resolve) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        resolve(validator(value));
      }, delay);
    });
  };
}

// Constants for validation
export const VALIDATION_CONSTANTS = {
  EMAIL_MAX_LENGTH: 254,
  NAME_MAX_LENGTH: 50,
  COMPANY_MAX_LENGTH: 100,
  NOTES_MAX_LENGTH: 1000,
  DEBOUNCE_DELAY: 300,
  MIN_PHONE_LENGTH: 10,
  MAX_PHONE_LENGTH: 15
} as const;

export default {
  contactValidationRules,
  validateContactForm,
  validateField,
  validateEmail,
  validatePhoneNumber,
  validateLinkedInUrl,
  validateMeetingId,
  detectChanges,
  formatPhoneNumber,
  formatPhoneNumberForStorage,
  extractDomainFromEmail,
  generateContactMethodId,
  createDebouncedValidator,
  VALIDATION_CONSTANTS
};
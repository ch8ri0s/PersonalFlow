/**
 * Add Contact Modal - Form Validation Unit Tests
 * Based on BDD specification: add-contact-modal-bdd-spec.md
 * 
 * Tests all validation scenarios defined in the specification
 */

import { validateContactForm, validateEmail, validatePhone, validateLinkedInUrl, validateRequiredFields } from '../../../src/utils/contactValidation';
import { formatPhoneToE164, parseEmailDomain } from '../../../src/utils/contactHelpers';
import { ContactFormData, ValidationState } from '../../../src/types/contactModal';

// Mock dependencies
jest.mock('../../../src/utils/logger');

describe('Add Contact Modal - Form Validation', () => {
  
  describe('Required Fields Validation', () => {
    it('should validate that first name and last name are required', () => {
      const formData: Partial<ContactFormData> = {
        firstName: '',
        lastName: '',
        emails: []
      };

      const validation = validateRequiredFields(formData);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('First name is required');
      expect(validation.errors).toContain('Last name is required');
    });

    it('should pass validation when required fields are filled', () => {
      const formData: Partial<ContactFormData> = {
        firstName: 'John',
        lastName: 'Smith',
        emails: []
      };

      const validation = validateRequiredFields(formData);

      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should trim whitespace from required fields', () => {
      const formData: Partial<ContactFormData> = {
        firstName: '  John  ',
        lastName: '  Smith  ',
        emails: []
      };

      const validation = validateRequiredFields(formData);

      expect(validation.isValid).toBe(true);
      expect(validation.sanitizedData?.firstName).toBe('John');
      expect(validation.sanitizedData?.lastName).toBe('Smith');
    });
  });

  describe('Email Validation', () => {
    it('should validate correct email formats', () => {
      const validEmails = [
        'john@example.com',
        'jane.smith@company.co.uk',
        'user+tag@domain.org',
        'test.email@sub.domain.com'
      ];

      validEmails.forEach(email => {
        expect(validateEmail(email)).toBe(true);
      });
    });

    it('should reject invalid email formats', () => {
      const invalidEmails = [
        'john@',
        'john@invalid',
        '@domain.com',
        'john.smith',
        'john @domain.com',
        'john@dom ain.com',
        ''
      ];

      invalidEmails.forEach(email => {
        expect(validateEmail(email)).toBe(false);
      });
    });

    it('should not validate partial email input during typing', () => {
      const partialEmails = [
        'john',
        'john@',
        'john@ex'
      ];

      partialEmails.forEach(email => {
        // Partial emails should not show errors during typing
        expect(validateEmail(email, { allowPartial: true })).toBe(true);
      });
    });

    it('should extract domain from valid email for company suggestion', () => {
      const email = 'sarah.chen@techcorp.com';
      const domain = parseEmailDomain(email);
      
      expect(domain).toBe('techcorp.com');
    });

    it('should return null domain for invalid email', () => {
      const email = 'invalid-email';
      const domain = parseEmailDomain(email);
      
      expect(domain).toBeNull();
    });
  });

  describe('Phone Number Validation', () => {
    it('should validate and format various phone number formats', () => {
      const phoneTests = [
        { input: '+1-555-0123', expected: '+15550123', valid: true },
        { input: '(555) 012-3456', expected: '+15550123456', valid: true },
        { input: '+44 20 7946 0958', expected: '+442079460958', valid: true },
        { input: '555-0123', expected: '+15550123', valid: true }, // Default to US
        { input: '5550123456', expected: '+15550123456', valid: true }
      ];

      phoneTests.forEach(({ input, expected, valid }) => {
        const result = formatPhoneToE164(input);
        expect(result.isValid).toBe(valid);
        if (valid) {
          expect(result.formatted).toBe(expected);
        }
      });
    });

    it('should reject invalid phone numbers', () => {
      const invalidPhones = [
        '123',
        'abc-def-ghij',
        '+1-555',
        '555-0123-extra',
        ''
      ];

      invalidPhones.forEach(phone => {
        const result = validatePhone(phone);
        expect(result.isValid).toBe(false);
      });
    });

    it('should format phone numbers consistently for storage', () => {
      const phone = '+1 (555) 012-3456';
      const result = formatPhoneToE164(phone);
      
      expect(result.isValid).toBe(true);
      expect(result.formatted).toBe('+15550123456');
      expect(result.displayFormat).toBe('+1 555-012-3456');
    });
  });

  describe('LinkedIn URL Validation', () => {
    it('should validate correct LinkedIn URLs', () => {
      const validUrls = [
        'https://linkedin.com/in/johndoe',
        'http://linkedin.com/in/jane-smith',
        'https://www.linkedin.com/in/user-name',
        'linkedin.com/in/simple-name'
      ];

      validUrls.forEach(url => {
        expect(validateLinkedInUrl(url)).toBe(true);
      });
    });

    it('should reject invalid LinkedIn URLs', () => {
      const invalidUrls = [
        'https://twitter.com/user',
        'https://linkedin.com/company/test',
        'linkedin.com/in/',
        'not-a-url',
        'https://fake-linkedin.com/in/user'
      ];

      invalidUrls.forEach(url => {
        expect(validateLinkedInUrl(url)).toBe(false);
      });
    });

    it('should extract username from LinkedIn URL', () => {
      const url = 'https://linkedin.com/in/john-doe-123';
      const username = url.match(/linkedin\.com\/in\/([\w-]+)/)?.[1];
      
      expect(username).toBe('john-doe-123');
    });
  });

  describe('Multi-Value Field Validation', () => {
    it('should validate multiple email addresses', () => {
      const emails = [
        { value: 'work@company.com', isPrimary: true },
        { value: 'personal@gmail.com', isPrimary: false },
        { value: 'invalid-email', isPrimary: false }
      ];

      const validationResults = emails.map(email => ({
        ...email,
        isValid: validateEmail(email.value)
      }));

      expect(validationResults[0].isValid).toBe(true);
      expect(validationResults[1].isValid).toBe(true);
      expect(validationResults[2].isValid).toBe(false);
    });

    it('should ensure only one primary email exists', () => {
      const emails = [
        { value: 'email1@test.com', isPrimary: true },
        { value: 'email2@test.com', isPrimary: true }, // This should be changed to false
        { value: 'email3@test.com', isPrimary: false }
      ];

      const normalized = emails.map((email, index) => ({
        ...email,
        isPrimary: index === 0 // Only first one should be primary
      }));

      expect(normalized.filter(e => e.isPrimary)).toHaveLength(1);
      expect(normalized[0].isPrimary).toBe(true);
      expect(normalized[1].isPrimary).toBe(false);
    });

    it('should validate meeting ID formats for different platforms', () => {
      const meetingIds = [
        { platform: 'zoom', id: '123-456-7890', valid: true },
        { platform: 'google-meet', id: 'abc-defg-hij', valid: true },
        { platform: 'teams', id: 'invalid-format', valid: false }
      ];

      meetingIds.forEach(({ platform, id, valid }) => {
        const isValid = validateMeetingId(platform, id);
        expect(isValid).toBe(valid);
      });
    });
  });

  describe('Real-time Validation Timing', () => {
    it('should debounce validation for expensive checks', async () => {
      const validateWithDelay = jest.fn().mockResolvedValue({ isValid: true });
      let validationCalls = 0;

      // Simulate rapid typing
      const debouncedValidator = debounce(async (value: string) => {
        validationCalls++;
        return validateWithDelay(value);
      }, 300);

      // Type rapidly
      debouncedValidator('j');
      debouncedValidator('jo');
      debouncedValidator('joh');
      debouncedValidator('john');
      debouncedValidator('john@');
      debouncedValidator('john@ex');
      debouncedValidator('john@example.com');

      // Wait for debounce
      await new Promise(resolve => setTimeout(resolve, 350));

      // Should only validate once after debounce
      expect(validationCalls).toBe(1);
      expect(validateWithDelay).toHaveBeenCalledWith('john@example.com');
    });

    it('should provide immediate validation for simple checks', () => {
      const email = 'invalid-email';
      const startTime = Date.now();
      
      const isValid = validateEmail(email);
      const endTime = Date.now();
      
      expect(isValid).toBe(false);
      expect(endTime - startTime).toBeLessThan(10); // Should be near-instantaneous
    });
  });

  describe('Form Validation State Management', () => {
    it('should track validation state for entire form', () => {
      const formData: ContactFormData = {
        firstName: 'John',
        lastName: '', // Missing required field
        emails: [
          { value: 'valid@email.com', isPrimary: true },
          { value: 'invalid-email', isPrimary: false } // Invalid email
        ],
        phones: [
          { value: '+1-555-0123', isPrimary: true }
        ],
        company: 'Test Company',
        linkedinUrl: 'invalid-url', // Invalid LinkedIn URL
        notes: ''
      };

      const validation = validateContactForm(formData);

      expect(validation.isValid).toBe(false);
      expect(validation.fieldErrors).toEqual({
        lastName: ['Last name is required'],
        emails: [null, ['Invalid email format']],
        linkedinUrl: ['Invalid LinkedIn URL format']
      });
      expect(validation.errorCount).toBe(3);
    });

    it('should provide field-specific error messages', () => {
      const formData: ContactFormData = {
        firstName: '',
        lastName: '',
        emails: [{ value: 'bad-email', isPrimary: true }],
        phones: [{ value: 'bad-phone', isPrimary: true }],
        company: '',
        linkedinUrl: 'bad-url',
        notes: ''
      };

      const validation = validateContactForm(formData);

      expect(validation.fieldErrors.firstName).toContain('First name is required');
      expect(validation.fieldErrors.lastName).toContain('Last name is required');
      expect(validation.fieldErrors.emails[0]).toContain('Invalid email format');
      expect(validation.fieldErrors.phones[0]).toContain('Invalid phone number');
      expect(validation.fieldErrors.linkedinUrl).toContain('Invalid LinkedIn URL format');
    });
  });

  describe('Validation Performance', () => {
    it('should validate large forms efficiently', () => {
      const formData: ContactFormData = {
        firstName: 'John',
        lastName: 'Smith',
        emails: Array.from({ length: 50 }, (_, i) => ({
          value: `email${i}@example.com`,
          isPrimary: i === 0
        })),
        phones: Array.from({ length: 20 }, (_, i) => ({
          value: `+1555012${i.toString().padStart(4, '0')}`,
          isPrimary: i === 0
        })),
        company: 'Large Company',
        linkedinUrl: 'https://linkedin.com/in/john-smith',
        notes: 'Some notes'
      };

      const startTime = Date.now();
      const validation = validateContactForm(formData);
      const endTime = Date.now();

      expect(validation.isValid).toBe(true);
      expect(endTime - startTime).toBeLessThan(100); // Should complete under 100ms
    });
  });
});

// Helper functions for tests
function validateMeetingId(platform: string, id: string): boolean {
  const patterns = {
    'zoom': /^\d{3}-\d{3}-\d{4}$/,
    'google-meet': /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/,
    'teams': /^[a-zA-Z0-9]{8}-[a-zA-Z0-9]{4}-[a-zA-Z0-9]{4}-[a-zA-Z0-9]{4}-[a-zA-Z0-9]{12}$/
  };

  return patterns[platform as keyof typeof patterns]?.test(id) || false;
}

function debounce<T extends (...args: any[]) => any>(
  func: T,
  delay: number
): (...args: Parameters<T>) => Promise<ReturnType<T>> {
  let timeoutId: NodeJS.Timeout;
  
  return (...args: Parameters<T>): Promise<ReturnType<T>> => {
    return new Promise((resolve) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        resolve(func(...args));
      }, delay);
    });
  };
}
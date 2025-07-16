/**
 * Tests for PII Sanitization Utility
 */

import {
  sanitizeContactForLog,
  sanitizeContactsForLog,
  sanitizeContactName,
  sanitizeEmail,
  sanitizePhone,
  sanitizeForLog,
  sanitizeContactComparisonForLog,
  sanitizeFormDataForLog,
  sanitizeSearchQueryForLog,
  Contact,
  SanitizedContact
} from '../../../src/utils/piiSanitizer';

describe('PII Sanitizer', () => {
  const mockContact: Contact = {
    id: 'contact-123',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1234567890',
    company: 'Example Corp',
    linkedin: 'https://linkedin.com/in/johndoe',
    notes: 'This is a long note about the contact'
  };

  describe('sanitizeContactForLog', () => {
    it('should sanitize a complete contact', () => {
      const result = sanitizeContactForLog(mockContact);
      
      expect(result).toEqual({
        id: 'contact-123',
        hasFirstName: true,
        hasLastName: true,
        hasEmail: true,
        hasPhone: true,
        hasCompany: true,
        hasLinkedIn: true,
        hasNotes: true,
        firstNameLength: 4,
        lastNameLength: 3,
        emailDomain: 'example.com',
        phoneCountryCode: '+123', // Phone "+1234567890" extracts first 3 digits as country code
        notesLength: 37  // "This is a long note about the contact" = 37 chars
      });
    });

    it('should handle null or undefined contact', () => {
      expect(sanitizeContactForLog(null)).toBeNull();
      expect(sanitizeContactForLog(undefined)).toBeNull();
    });

    it('should handle contact with null values', () => {
      const contactWithNulls: Contact = {
        id: 'contact-456',
        first_name: 'Jane',
        last_name: null,
        email: null,
        phone: null,
        company: null,
        linkedin: null,
        notes: null
      };

      const result = sanitizeContactForLog(contactWithNulls);
      
      expect(result).toEqual({
        id: 'contact-456',
        hasFirstName: true,
        hasLastName: false,
        hasEmail: false,
        hasPhone: false,
        hasCompany: false,
        hasLinkedIn: false,
        hasNotes: false,
        firstNameLength: 4
      });
    });

    it('should handle minimal contact', () => {
      const minimalContact: Contact = {
        id: 'contact-789'
      };

      const result = sanitizeContactForLog(minimalContact);
      
      expect(result).toEqual({
        id: 'contact-789',
        hasFirstName: false,
        hasLastName: false,
        hasEmail: false,
        hasPhone: false,
        hasCompany: false,
        hasLinkedIn: false,
        hasNotes: false
      });
    });
  });

  describe('sanitizeContactsForLog', () => {
    it('should sanitize array of contacts', () => {
      const contacts = [mockContact, { id: 'contact-456', first_name: 'Jane' }];
      const result = sanitizeContactsForLog(contacts);
      
      expect(result).toHaveLength(2);
      expect(result[0]!.id).toBe('contact-123');
      expect(result[1]!.id).toBe('contact-456');
    });

    it('should handle empty array', () => {
      expect(sanitizeContactsForLog([])).toEqual([]);
    });

    it('should handle non-array input', () => {
      expect(sanitizeContactsForLog(null as any)).toEqual([]);
    });
  });

  describe('sanitizeContactName', () => {
    it('should create initials from full name', () => {
      expect(sanitizeContactName('John', 'Doe')).toBe('J.D.');
    });

    it('should handle first name only', () => {
      expect(sanitizeContactName('John', null)).toBe('J.');
      expect(sanitizeContactName('John', undefined)).toBe('J.');
      expect(sanitizeContactName('John', '')).toBe('J.');
    });

    it('should handle last name only', () => {
      expect(sanitizeContactName(null, 'Doe')).toBe('D.');
      expect(sanitizeContactName(undefined, 'Doe')).toBe('D.');
      expect(sanitizeContactName('', 'Doe')).toBe('D.');
    });

    it('should handle no names', () => {
      expect(sanitizeContactName(null, null)).toBe('Unknown');
      expect(sanitizeContactName(undefined, undefined)).toBe('Unknown');
      expect(sanitizeContactName('', '')).toBe('Unknown');
    });

    it('should handle whitespace', () => {
      expect(sanitizeContactName('  John  ', '  Doe  ')).toBe('J.D.');
    });
  });

  describe('sanitizeEmail', () => {
    it('should sanitize valid email', () => {
      expect(sanitizeEmail('john.doe@example.com')).toBe('j***@example.com');
    });

    it('should handle single character username', () => {
      expect(sanitizeEmail('j@example.com')).toBe('j***@example.com');
    });

    it('should handle empty username', () => {
      expect(sanitizeEmail('@example.com')).toBe('***@example.com');
    });

    it('should handle invalid email', () => {
      expect(sanitizeEmail('invalid-email')).toBe('invalid-email');
    });

    it('should handle null/undefined', () => {
      expect(sanitizeEmail(null as any)).toBe('no-email');
      expect(sanitizeEmail(undefined)).toBe('no-email');
    });
  });

  describe('sanitizePhone', () => {
    it('should sanitize US phone number', () => {
      expect(sanitizePhone('+1234567890')).toBe('+1-***-**90');
    });

    it('should sanitize international phone number', () => {
      expect(sanitizePhone('+44123456789')).toBe('+XX-***-**89');
    });

    it('should handle short phone number', () => {
      expect(sanitizePhone('123')).toBe('phone-provided');
    });

    it('should handle null/undefined', () => {
      expect(sanitizePhone(null as any)).toBe('no-phone');
      expect(sanitizePhone(undefined)).toBe('no-phone');
    });

    it('should handle formatted phone numbers', () => {
      expect(sanitizePhone('(123) 456-7890')).toBe('+1-***-**90');
    });
  });

  describe('sanitizeForLog', () => {
    it('should sanitize object with PII fields', () => {
      const data = {
        first_name: 'John',
        email: 'john@example.com',
        phone: '+1234567890',
        notes: 'Some notes',
        address: '123 Main St',
        other_field: 'safe data'
      };

      const result = sanitizeForLog(data);

      expect(result).toEqual({
        first_name: 'J***',
        email: 'j***@example.com',
        phone: '+1-***-**90',
        notes: '10 chars',
        address: 'address-provided',
        other_field: 'safe data'
      });
    });

    it('should handle nested objects', () => {
      const data = {
        contact: {
          name: 'John Doe',
          email: 'john@example.com'
        },
        metadata: {
          source: 'import'
        }
      };

      const result = sanitizeForLog(data);

      expect(result.contact.name).toBe('J***');
      expect(result.contact.email).toBe('j***@example.com');
      expect(result.metadata.source).toBe('import');
    });

    it('should handle arrays', () => {
      const data = {
        contacts: [
          { name: 'John', email: 'john@example.com' },
          { name: 'Jane', email: 'jane@example.com' }
        ]
      };

      const result = sanitizeForLog(data);

      expect(result.contacts).toHaveLength(2);
      expect(result.contacts[0].name).toBe('J***');
      expect(result.contacts[1].name).toBe('J***');
    });
  });

  describe('sanitizeContactComparisonForLog', () => {
    it('should sanitize contact comparison', () => {
      const contact1 = { ...mockContact };
      const contact2 = { 
        ...mockContact, 
        id: 'contact-456',
        first_name: 'Jane',
        email: 'jane@example.com'
      };

      const result = sanitizeContactComparisonForLog(contact1, contact2, 0.85);

      expect(result.confidence).toBe(0.85);
      expect(result.comparison.contact1Name).toBe('J.D.');
      expect(result.comparison.contact2Name).toBe('J.D.');
      expect(result.comparison.sameDomain).toBe(true);
      expect(result.comparison.sameCompany).toBe(true);
    });
  });

  describe('sanitizeFormDataForLog', () => {
    it('should sanitize form data', () => {
      const formData = {
        contact_name: 'John Doe',
        contact_email: 'john@example.com',
        contact_phone: '+1234567890',
        contact_notes: 'Some notes',
        submit_button: 'Save'
      };

      const result = sanitizeFormDataForLog(formData);

      expect(result).toEqual({
        contact_name: 'J***',
        contact_email: 'j***@example.com',
        contact_phone: '+1-***-**90',
        contact_notes: '10 chars',
        submit_button: 'Save'
      });
    });
  });

  describe('sanitizeSearchQueryForLog', () => {
    it('should sanitize person name query', () => {
      expect(sanitizeSearchQueryForLog('John Doe')).toBe('J*** D***');
    });

    it('should sanitize single name', () => {
      expect(sanitizeSearchQueryForLog('John')).toBe('J***');
    });

    it('should sanitize three-word name', () => {
      expect(sanitizeSearchQueryForLog('John Paul Doe')).toBe('J*** P*** D***');
    });

    it('should handle long queries', () => {
      const longQuery = 'This is a very long search query with many words';
      expect(sanitizeSearchQueryForLog(longQuery)).toBe('query-48-chars'); // String is actually 48 chars, not 49
    });

    it('should handle empty query', () => {
      expect(sanitizeSearchQueryForLog('')).toBe('empty-query');
      expect(sanitizeSearchQueryForLog(null as any)).toBe('empty-query');
    });
  });
}); 
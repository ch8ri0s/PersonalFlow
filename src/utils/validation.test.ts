/**
 * Comprehensive Validation Tests
 * 
 * This test suite validates all security features of the validation utility
 */

import {
  validateEmail,
  validatePhone,
  validateURL,
  validateTextField,
  validateCSVField,
  validateContact,
  validateCSVData,
  validateFileUpload,
  CONTACT_VALIDATION_SCHEMA
} from './validation';

describe('Input Validation Security Tests', () => {
  
  describe('Email Validation', () => {
    test('should validate correct email formats', () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk',
        'first+last@subdomain.example.org'
      ];
      
      validEmails.forEach(email => {
        const result = validateEmail(email);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });
    });

    test('should reject malicious email formats', () => {
      const maliciousEmails = [
        'test@example.com<script>alert("xss")</script>',
        'user"<script>alert(1)</script>"@example.com',
        'test@example.com\x00null-byte',
        'test@example.com\\malicious',
        'test@exam..ple.com' // consecutive dots
      ];
      
      maliciousEmails.forEach(email => {
        const result = validateEmail(email);
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
      });
    });

    test('should enforce email length limits', () => {
      const longEmail = 'a'.repeat(250) + '@example.com';
      const result = validateEmail(longEmail);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(expect.stringContaining('exceeds maximum length'));
    });
  });

  describe('Phone Validation', () => {
    test('should validate international phone formats', () => {
      const validPhones = [
        '+1234567890',
        '+44 20 7946 0958',
        '1-800-555-0199',
        '(555) 123-4567'
      ];
      
      validPhones.forEach(phone => {
        const result = validatePhone(phone);
        expect(result.isValid).toBe(true);
      });
    });

    test('should reject malicious phone inputs', () => {
      const maliciousPhones = [
        '+1234567890<script>alert(1)</script>',
        '+1234567890\x00',
        '+1234567890"onclick="alert(1)"'
      ];
      
      maliciousPhones.forEach(phone => {
        const result = validatePhone(phone);
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('URL Validation', () => {
    test('should validate safe URL formats', () => {
      const validUrls = [
        'https://example.com',
        'http://subdomain.example.org/path',
        'https://example.com:8080/secure/path?param=value'
      ];
      
      validUrls.forEach(url => {
        const result = validateURL(url);
        expect(result.isValid).toBe(true);
      });
    });

    test('should reject dangerous URL schemes', () => {
      const dangerousUrls = [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox("xss")',
        'file:///etc/passwd'
      ];
      
      dangerousUrls.forEach(url => {
        const result = validateURL(url);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(expect.stringContaining('dangerous protocol'));
      });
    });
  });

  describe('Text Field Validation', () => {
    test('should sanitize XSS attempts', () => {
      const xssAttempts = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)">',
        '<iframe src="javascript:alert(1)"></iframe>',
        'javascript:alert(1)',
        '<link rel="stylesheet" href="javascript:alert(1)">'
      ];
      
      xssAttempts.forEach(xss => {
        const result = validateTextField(xss, 'test', { sanitize: true });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(expect.stringContaining('dangerous content'));
      });
    });

    test('should reject control characters', () => {
      const controlChars = [
        'test\x00null',
        'test\x1funit-separator',
        'test\x7fdelete',
        'test\x9fcontrol'
      ];
      
      controlChars.forEach(text => {
        const result = validateTextField(text, 'test');
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(expect.stringContaining('control characters'));
      });
    });

    test('should enforce length limits', () => {
      const longText = 'a'.repeat(1001);
      const result = validateTextField(longText, 'test');
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(expect.stringContaining('exceeds maximum length'));
    });
  });

  describe('CSV Field Validation', () => {
    test('should detect CSV injection attempts', () => {
      const csvInjections = [
        '=cmd|"/c calc"!A0',
        '@SUM(1+1)*cmd|"/c calc"!A0',
        '+cmd|"/c calc"!A0',
        '-cmd|"/c calc"!A0'
      ];
      
      csvInjections.forEach(injection => {
        const result = validateCSVField(injection, 'test');
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(expect.stringContaining('dangerous characters'));
        expect(result.sanitizedValue).toMatch(/^'/); // Should be prefixed with quote
      });
    });
  });

  describe('Contact Validation', () => {
    test('should validate complete contact objects', () => {
      const validContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890',
        company: 'Example Corp',
        job_title: 'Developer',
        notes: 'Test notes'
      };
      
      const result = validateContact(validContact);
      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue).toBeDefined();
    });

    test('should require essential fields', () => {
      const incompleteContact = {
        notes: 'Just notes'
      };
      
      const result = validateContact(incompleteContact);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(expect.stringContaining('required'));
    });

    test('should sanitize malicious contact data', () => {
      const maliciousContact = {
        first_name: 'John<script>alert(1)</script>',
        last_name: 'Doe',
        email: 'john@example.com',
        notes: '<iframe src="javascript:alert(1)"></iframe>',
        website: 'javascript:alert(1)'
      };
      
      const result = validateContact(maliciousContact);
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  describe('CSV Data Validation', () => {
    test('should validate CSV data arrays', () => {
      const csvData = [
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' }
      ];
      
      const result = validateCSVData(csvData);
      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue).toHaveLength(2);
    });

    test('should reject CSV data with injection attempts', () => {
      const maliciousCSV = [
        { first_name: '=cmd|"/c calc"!A0', email: 'test@example.com' },
        { first_name: 'John', last_name: 'Doe<script>alert(1)</script>' }
      ];
      
      const result = validateCSVData(maliciousCSV);
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    test('should enforce record limits', () => {
      const massiveCSV = Array(10001).fill({
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com'
      });
      
      const result = validateCSVData(massiveCSV);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(expect.stringContaining('too many records'));
    });
  });

  describe('File Upload Validation', () => {
    test('should validate safe file uploads', () => {
      const safeFiles = [
        { name: 'contacts.csv', size: 1024, type: 'text/csv' },
        { name: 'contacts.vcf', size: 2048, type: 'text/vcard' },
        { name: 'contacts.json', size: 512, type: 'application/json' }
      ];
      
      safeFiles.forEach(file => {
        const result = validateFileUpload(file);
        expect(result.isValid).toBe(true);
      });
    });

    test('should reject dangerous file uploads', () => {
      const dangerousFiles = [
        { name: 'malware.exe', size: 1024, type: 'application/x-msdownload' },
        { name: '../../../etc/passwd', size: 1024, type: 'text/plain' },
        { name: 'script.js', size: 1024, type: 'application/javascript' },
        { name: 'huge.csv', size: 50 * 1024 * 1024, type: 'text/csv' } // 50MB
      ];
      
      dangerousFiles.forEach(file => {
        const result = validateFileUpload(file);
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Validation Schema', () => {
    test('should have comprehensive field configurations', () => {
      expect(CONTACT_VALIDATION_SCHEMA.first_name.required).toBe(true);
      expect(CONTACT_VALIDATION_SCHEMA.last_name.required).toBe(true);
      expect(CONTACT_VALIDATION_SCHEMA.email.required).toBe(true);
      expect(CONTACT_VALIDATION_SCHEMA.phone?.required).toBe(false);
      
      expect(CONTACT_VALIDATION_SCHEMA.first_name.maxLength).toBeDefined();
      expect(CONTACT_VALIDATION_SCHEMA.email.customValidator).toBeDefined();
    });
  });
}); 
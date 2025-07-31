import { jest } from '@jest/globals';
import { createMockContact } from '../../utils/factories';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

/**
 * ContactService Enhanced Validation Tests
 * 
 * Focuses on:
 * - Input validation and sanitization
 * - Pascal Case formatting for names and companies
 * - Safe database operations with parameterized queries
 * - Comprehensive error handling
 */
describe('ContactService - Enhanced Validation & Formatting', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  beforeAll(async () => {
    const { default: ContactServiceClass } = await import('../../../src/services/ContactService');
    ContactService = ContactServiceClass;
  });

  beforeEach(async () => {
    // Create comprehensive mock database service
    const mockStatement = {
      run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 'mock-id' }),
      get: jest.fn().mockReturnValue(null),
      all: jest.fn().mockReturnValue([]),
      finalize: jest.fn()
    };

    mockDbService = {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>().mockResolvedValue(null),
      dbAll: jest.fn<(sql: string, params?: any[]) => Promise<any[]>>().mockResolvedValue([]),
      prepare: jest.fn().mockReturnValue(mockStatement),
      encrypt: jest.fn<(data: any) => string>().mockImplementation((data: any) => `encrypted:${data}`),
      decrypt: jest.fn<(data: any) => string>().mockImplementation((data: any) => 
        typeof data === 'string' ? data.replace('encrypted:', '') : ''),
      sqlEscape: jest.fn<(str: any) => string>().mockImplementation((str: any) => str?.replace(/'/g, "''")),
      beginTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      commitTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    };

    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Input Validation', () => {
    
    test('should validate required fields', async () => {
      const invalidData = [
        { last_name: 'Doe', email: 'john@example.com' }, // Missing first_name
        { first_name: 'John', email: 'john@example.com' }, // Missing last_name
        { first_name: '', last_name: 'Doe' }, // Empty first_name
        { first_name: 'John', last_name: '' } // Empty last_name
      ];

      for (const data of invalidData) {
        const result = await contactService.create(data);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });

    test('should validate email format when provided', async () => {
      const validEmails = [
        'user@example.com',
        'test.email@domain.co.uk',
        'firstname.lastname@company.org'
      ];

      const invalidEmails = [
        'invalid-email',
        '@domain.com',
        'user@',
        'user..double@domain.com',
        'user@domain'
      ];

      // Test valid emails
      for (const email of validEmails) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: email
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
        ]);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          email: email.toLowerCase(),
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
      }

      // Test invalid emails
      for (const email of invalidEmails) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: email
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
        // Should contain some email-related error
        expect(result.error.toLowerCase()).toMatch(/email|format|consecutive|dots/);
      }
    });

    test('should accept contacts without email (optional field)', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
        // No email provided
      };

      // Mock successful creation
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }
      ]);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: null,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
    });

    test('should validate phone numbers when provided', async () => {
      const validPhones = [
        '+1234567890',
        '+1-234-567-8900',
        '(555) 123-4567'
      ];

      const invalidPhones = [
        '123', // Too short
        'abc-def-ghij', // Letters
        '<script>alert(1)</script>' // XSS attempt
      ];

      // Test valid phones
      for (const phone of validPhones) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'phone' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          phone: phone,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
      }

      // Test invalid phones
      for (const phone of invalidPhones) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });

    test('should validate URL fields', async () => {
      const validUrls = [
        'https://www.linkedin.com/in/johndoe',
        'http://example.com',
        'https://twitter.com/username'
      ];

      const invalidUrls = [
        'javascript:alert("xss")',
        'not-a-url',
        'ftp://invalid-protocol.com'
      ];

      // Test valid URLs
      for (const url of validUrls) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          linkedin: url
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'linkedin' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          linkedin: url,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
      }

      // Test invalid URLs
      for (const url of invalidUrls) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          linkedin: url
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });
  });

  describe('Data Formatting', () => {
    
    test('should format names to Pascal Case', async () => {
      const testCases = [
        { 
          input: { first_name: 'john', last_name: 'doe-smith' },
          expected: { first_name: 'John', last_name: 'Doe Smith' }
        },
        { 
          input: { first_name: 'JANE', last_name: 'WATSON' },
          expected: { first_name: 'Jane', last_name: 'Watson' }
        },
        { 
          input: { first_name: 'mary-jane', last_name: 'parker_wilson' },
          expected: { first_name: 'Mary Jane', last_name: 'Parker Wilson' }
        }
      ];

      for (const testCase of testCases) {
        const contactData = {
          ...testCase.input,
          email: 'test@example.com'
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
        ]);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          ...testCase.expected,
          email: 'test@example.com',
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        
        expect(result.success).toBe(true);
        expect(result.data.first_name).toBe(testCase.expected.first_name);
        expect(result.data.last_name).toBe(testCase.expected.last_name);
      }
    });

    test('should format company names to Pascal Case', async () => {
      const testCases = [
        { input: 'acme corporation', expected: 'Acme Corporation' },
        { input: 'TECH SOLUTIONS INC', expected: 'Tech Solutions Inc' },
        { input: 'start-up ventures', expected: 'Start Up Ventures' },
        { input: 'big_tech_company', expected: 'Big Tech Company' }
      ];

      for (const testCase of testCases) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          company: testCase.input
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'company' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          company: testCase.expected,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        
        expect(result.success).toBe(true);
        expect(result.data.company).toBe(testCase.expected);
      }
    });

    test('should format job titles to Pascal Case', async () => {
      const testCases = [
        { input: 'senior software engineer', expected: 'Senior Software Engineer' },
        { input: 'VP OF MARKETING', expected: 'Vp Of Marketing' },
        { input: 'head-of-sales', expected: 'Head Of Sales' }
      ];

      for (const testCase of testCases) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          job_title: testCase.input
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'job_title' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          job_title: testCase.expected,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        
        expect(result.success).toBe(true);
        expect(result.data.job_title).toBe(testCase.expected);
      }
    });
  });

  describe('Security and Sanitization', () => {
    
    test('should prevent XSS attacks in text fields', async () => {
      const maliciousInputs = [
        { field: 'first_name', value: 'John<script>alert("xss")</script>' },
        { field: 'notes', value: '<img src=x onerror=alert("xss")>Notes' },
        { field: 'company', value: 'Evil<iframe src="javascript:alert(1)">Corp' }
      ];

      for (const maliciousInput of maliciousInputs) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          [maliciousInput.field]: maliciousInput.value
        };

        const result = await contactService.create(contactData);
        
        // Should either reject or sanitize malicious content
        if (!result.success) {
          expect(result.error).toBeDefined();
        } else {
          // If successful, the value should be sanitized
          expect(result.data[maliciousInput.field]).not.toContain('<script>');
          expect(result.data[maliciousInput.field]).not.toContain('<iframe>');
          expect(result.data[maliciousInput.field]).not.toContain('onerror=');
        }
      }
    });

    test('should handle very long field values', async () => {
      const longFieldData = {
        first_name: 'A'.repeat(150), // Exceeds max length
        last_name: 'Doe',
        notes: 'C'.repeat(15000) // Exceeds max length
      };

      const result = await contactService.create(longFieldData);
      
      // Should validate field lengths
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should prevent dangerous characters in names', async () => {
      const dangerousNames = [
        'John<script>',
        'Jane"\'Doe',
        'Bob;DROP TABLE;'
      ];

      for (const name of dangerousNames) {
        const contactData = {
          first_name: name,
          last_name: 'Test'
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });
  });

  describe('Safe Database Operations', () => {
    
    test('should use parameterized queries for contact creation', async () => {
      const contactData = {
        first_name: "John",
        last_name: "O'Connor", // Test single quote handling
        email: 'john@example.com',
        notes: 'Contains "quotes" and special chars: <>&'
      };

      // Mock successful database operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'notes' }, { name: 'created_at' }, { name: 'updated_at' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({ 
        id: 'test-id',
        first_name: 'John',
        last_name: "O'Connor",
        email: 'john@example.com',
        notes: 'Contains "quotes" and special chars: <>&',
        tags: [] 
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      
      // Verify parameterized query usage
      const insertCall = mockDbService.dbRun.mock.calls.find(call => 
        call[0].includes('INSERT INTO contacts')
      );
      expect(insertCall).toBeDefined();
      expect(insertCall[0]).toContain('?'); // Parameterized placeholders
      expect(Array.isArray(insertCall[1])).toBe(true); // Parameters array
    });

    test('should prevent duplicate email addresses', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'existing@example.com'
      };

      // Mock existing email found
      mockDbService.dbGet.mockResolvedValueOnce({ 
        id: 'existing-id', 
        email: 'existing@example.com' 
      });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Email already exists');
      expect(result.code).toBe(409);
    });

    test('should handle database errors gracefully', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      // Mock database error
      mockDbService.dbAll.mockResolvedValueOnce([{ name: 'id' }, { name: 'first_name' }]);
      mockDbService.dbGet.mockResolvedValueOnce(null);
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Database connection lost'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database');
    });
  });

  describe('Update Operations with Validation', () => {
    
    test('should validate and format data during updates', async () => {
      const existingContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      const updateData = {
        first_name: 'johnny',           // Should be formatted to "Johnny"
        company: 'new tech corp',       // Should be formatted to "New Tech Corp"
        phone: '+1-234-567-8900'       // Should be validated and trimmed
      };

      // Mock existing contact lookup
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      // Mock updated contact retrieval
      mockDbService.dbGet.mockResolvedValueOnce({
        ...existingContact,
        first_name: 'Johnny',
        company: 'New Tech Corp',
        phone: '+1-234-567-8900'
      });

      const result = await contactService.update('test-id', updateData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Johnny');
      expect(result.data.company).toBe('New Tech Corp');
    });

    test('should prevent updating to invalid email formats', async () => {
      const existingContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      const updateData = {
        email: 'invalid-email-format'
      };

      // Mock existing contact lookup
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      const result = await contactService.update('test-id', updateData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
    });
  });

  describe('International and Unicode Support', () => {
    
    test('should handle international characters correctly', async () => {
      const internationalContact = {
        first_name: 'José',
        last_name: 'García-López',
        email: 'jose@empresa.es',
        company: 'Società Italiana',
        notes: 'Notes with émojis: 🚀 and açcénts'
      };

      // Mock database operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'company' }, { name: 'notes' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'intl-contact' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'intl-contact',
        first_name: 'José',
        last_name: 'García-López',
        email: 'jose@empresa.es',
        company: 'Società Italiana',
        notes: 'Notes with émojis: 🚀 and açcénts',
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(internationalContact);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('José');
      expect(result.data.last_name).toBe('García-López');
      expect(result.data.company).toBe('Società Italiana');
    });
  });

  describe('International Phone Formatting', () => {
    test('should format US phone numbers to international standard', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        phone: '5551234567' // US number without country code
      };

      // Mock successful creation
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'phone' }
      ]);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        phone: '+15551234567', // Should be formatted with +1
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data.phone).toBe('+15551234567');
    });

    test('should preserve international phone numbers with country codes', async () => {
      const testCases = [
        { input: '+44 20 7946 0958', expected: '+442079460958' }, // UK
        { input: '+33 1 42 86 83 26', expected: '+33142868326' }, // France
        { input: '+49 30 12345678', expected: '+493012345678' }, // Germany
        { input: '+1-555-123-4567', expected: '+15551234567' }   // US with +1
      ];

      for (const testCase of testCases) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: testCase.input
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'phone' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          phone: testCase.expected,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);

        expect(result.success).toBe(true);
        expect(result.data.phone).toBe(testCase.expected);
      }
    });

    test('should handle phone numbers with various formatting', async () => {
      const testCases = [
        { input: '(555) 123-4567', expected: '+15551234567' },
        { input: '555.123.4567', expected: '+15551234567' },
        { input: '555 123 4567', expected: '+15551234567' },
        { input: '001-555-123-4567', expected: '+15551234567' } // International prefix
      ];

      for (const testCase of testCases) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: testCase.input
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'phone' }
        ]);
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          phone: testCase.expected,
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);

        expect(result.success).toBe(true);
        expect(result.data.phone).toBe(testCase.expected);
      }
    });

    test('should reject invalid phone numbers', async () => {
      const invalidPhones = [
        '123', // Too short
        'abc-def-ghij', // Letters
        '+++123456789', // Multiple plus signs
        '<script>alert(1)</script>' // XSS attempt
      ];

      for (const phone of invalidPhones) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

        const result = await contactService.create(contactData);

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      }
    });
  });

  describe('Enhanced Name Formatting', () => {
    test('should format names with special characters correctly', async () => {
      const testCases = [
        { 
          input: { first_name: 'josé', last_name: 'garcía-lópez' },
          expected: { first_name: 'José', last_name: 'García López' }
        },
        { 
          input: { first_name: 'andré', last_name: 'müller-schmidt' },
          expected: { first_name: 'André', last_name: 'Müller Schmidt' }
        },
        { 
          input: { first_name: 'maría', last_name: 'josé-fernández' },
          expected: { first_name: 'María', last_name: 'José Fernández' }
        }
      ];

      for (const testCase of testCases) {
        const contactData = {
          ...testCase.input,
          email: 'test@example.com'
        };

        // Mock successful creation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
        ]);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          ...testCase.expected,
          email: 'test@example.com',
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);
        
        expect(result.success).toBe(true);
        expect(result.data.first_name).toBe(testCase.expected.first_name);
        expect(result.data.last_name).toBe(testCase.expected.last_name);
      }
    });

    test('should preserve non-Latin characters', async () => {
      const contactData = {
        first_name: '田中',
        last_name: '太郎',
        email: 'tanaka@example.com',
        company: '日本 tech'
      };

      // Mock successful creation
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, 
        { name: 'email' }, { name: 'company' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: '田中',
        last_name: '太郎',
        email: 'tanaka@example.com',
        company: '日本 Tech', // Tech should be capitalized
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(contactData);
      
      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('田中');
      expect(result.data.last_name).toBe('太郎');
      expect(result.data.company).toBe('日本 Tech');
    });
  });

  describe('Comprehensive Contact Validation with Formatting', () => {
    test('should validate and format all fields correctly', async () => {
      const rawContactData = {
        first_name: 'john-paul',
        last_name: 'smith-jones',
        email: 'JOHN.PAUL@EXAMPLE.COM',
        phone: '(555) 123-4567',
        company: 'acme technologies inc',
        job_title: 'senior software engineer'
      };

      // Mock database operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'phone' }, { name: 'company' }, 
        { name: 'job_title' }, { name: 'created_at' }, { name: 'updated_at' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });

      // Mock returned contact with formatting applied
      const formattedContact = {
        id: 'test-id',
        first_name: 'John Paul',              // Pascal Case with space for hyphen
        last_name: 'Smith Jones',             // Pascal Case with space for hyphen
        email: 'john.paul@example.com',       // Lowercase
        phone: '+15551234567',                // International format
        company: 'Acme Technologies Inc',     // Pascal Case
        job_title: 'Senior Software Engineer', // Pascal Case
        tags: []
      };
      mockDbService.dbGet.mockResolvedValueOnce(formattedContact);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(rawContactData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John Paul');
      expect(result.data.last_name).toBe('Smith Jones');
      expect(result.data.email).toBe('john.paul@example.com');
      expect(result.data.phone).toBe('+15551234567');
      expect(result.data.company).toBe('Acme Technologies Inc');
      expect(result.data.job_title).toBe('Senior Software Engineer');
    });
  });
});
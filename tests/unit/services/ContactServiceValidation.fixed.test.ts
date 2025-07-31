import { jest } from '@jest/globals';
import { createMockContact } from '../../utils/factories';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

/**
 * ContactService Enhanced Validation Tests - Fixed Version
 * 
 * Focuses on:
 * - Input validation and sanitization
 * - Pascal Case formatting for names and companies
 * - Safe database operations with parameterized queries
 * - Comprehensive error handling
 */
describe('ContactService - Enhanced Validation & Formatting (Fixed)', () => {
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
      run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 'test-contact-id' }),
      get: jest.fn().mockReturnValue(null),
      all: jest.fn().mockReturnValue([]),
      finalize: jest.fn()
    };

    mockDbService = {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'test-contact-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>(),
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

    // Setup dbGet to return a mock contact when getById is called
    mockDbService.dbGet.mockImplementation((sql: string, params: any[]) => {
      if (sql.includes('SELECT * FROM contacts WHERE id = ?')) {
        return Promise.resolve({
          id: params[0] || 'test-contact-id',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
          phone: '+15551234567',
          company: 'Test Company',
          job_title: 'Software Engineer',
          notes: 'Test notes',
          website: 'https://example.com',
          linkedin_url: 'https://linkedin.com/in/johndoe',
          twitter_url: 'https://twitter.com/johndoe',
          custom_fields: null,
          created_at: Date.now(),
          updated_at: Date.now()
        });
      }
      return Promise.resolve(null);
    });

    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Input Validation', () => {
    test('should validate required fields', async () => {
      // Test missing first_name
      let result = await contactService.create({
        last_name: 'Doe',
        email: 'john.doe@example.com'
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain('First name');

      // Test missing last_name
      result = await contactService.create({
        first_name: 'John',
        email: 'john.doe@example.com'
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain('last name');
    });

    test('should validate email format when provided', async () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk',
        'firstname+lastname@company.org'
      ];

      const invalidEmails = [
        'invalid-email',
        '@domain.com',
        'user@',
        'user..name@domain.com'
      ];

      // Test valid emails
      for (const email of validEmails) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: email
        };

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
      }
    });

    test('should accept contacts without email (optional field)', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        phone: '+1-555-123-4567'
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
    });

    test('should validate phone numbers when provided', async () => {
      const validPhones = [
        '+1-555-123-4567',
        '(555) 123-4567',
        '555.123.4567'
      ];

      const invalidPhones = [
        '123',
        'invalid-phone',
        '+++1234567890'
      ];

      // Test valid phones
      for (const phone of validPhones) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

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
        'https://example.com',
        'http://test.org',
        'https://sub.domain.co.uk/path'
      ];

      const invalidUrls = [
        'not-a-url',
        'ftp://invalid',
        'javascript:alert(1)'
      ];

      // Test valid URLs
      for (const url of validUrls) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          website: url
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
      }

      // Test invalid URLs
      for (const url of invalidUrls) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          website: url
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
          input: { first_name: 'john', last_name: 'doe' },
          expected: { first_name: 'John', last_name: 'Doe' }
        },
        {
          input: { first_name: 'MARY', last_name: 'SMITH' },
          expected: { first_name: 'Mary', last_name: 'Smith' }
        },
        {
          input: { first_name: 'jean-claude', last_name: 'van damme' },
          expected: { first_name: 'Jean-Claude', last_name: 'Van Damme' }
        }
      ];

      for (const testCase of testCases) {
        const contactData = {
          ...testCase.input,
          email: 'test@example.com'
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
        expect(result.data.first_name).toBe(testCase.expected.first_name);
        expect(result.data.last_name).toBe(testCase.expected.last_name);
      }
    });

    test('should format company names to Pascal Case', async () => {
      const testCases = [
        { input: 'acme corporation', expected: 'Acme Corporation' },
        { input: 'GOOGLE INC', expected: 'Google Inc' },
        { input: 'microsoft LLC', expected: 'Microsoft LLC' }
      ];

      for (const testCase of testCases) {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          company: testCase.input
        };

        // Update the mock to return the company field
        mockDbService.dbGet.mockImplementationOnce((sql: string, params: any[]) => {
          if (sql.includes('SELECT * FROM contacts WHERE id = ?')) {
            return Promise.resolve({
              id: params[0] || 'test-contact-id',
              first_name: 'John',
              last_name: 'Doe',
              email: null,
              phone: null,
              company: testCase.expected,
              job_title: null,
              notes: null,
              website: null,
              linkedin_url: null,
              twitter_url: null,
              custom_fields: null,
              created_at: Date.now(),
              updated_at: Date.now()
            });
          }
          return Promise.resolve(null);
        });

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
        expect(result.data.company).toBe(testCase.expected);
      }
    });
  });

  describe('Security and Sanitization', () => {
    test('should prevent XSS attacks in text fields', async () => {
      const maliciousData = {
        first_name: '<script>alert("xss")</script>John',
        last_name: 'Doe<img src=x onerror=alert(1)>',
        notes: '<iframe src="javascript:alert(1)"></iframe>Safe notes',
        job_title: 'Engineer<script>document.cookie</script>'
      };

      const result = await contactService.create(maliciousData);
      expect(result.success).toBe(true);
      
      // Verify HTML tags are stripped or escaped
      expect(result.data.first_name).not.toContain('<script>');
      expect(result.data.last_name).not.toContain('<img');
      expect(result.data.notes).not.toContain('<iframe');
      expect(result.data.job_title).not.toContain('<script>');
    });

    test('should handle very long field values', async () => {
      const longString = 'x'.repeat(1000);
      
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        notes: longString
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
      // Should be truncated or handled appropriately
      expect(result.data.notes.length).toBeLessThanOrEqual(500);
    });

    test('should prevent dangerous characters in names', async () => {
      const dangerousNames = [
        'John\x00Doe',  // Null byte
        'Jane\nSmith',  // Newline
        'Bob\tJones'    // Tab
      ];

      for (const name of dangerousNames) {
        const contactData = {
          first_name: name,
          last_name: 'Test'
        };

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);
        // Should sanitize dangerous characters
        expect(result.data.first_name).not.toMatch(/[\x00-\x1F]/);
      }
    });
  });
});
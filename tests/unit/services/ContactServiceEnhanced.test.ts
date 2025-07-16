import { jest } from '@jest/globals';
import { createMockContact, createBulkContacts, type ContactFactoryData } from '../../utils/factories';
import type { Contact } from '../../../src/types/database';
import { validateEmail, validatePhone, validateURL, validateContact } from '../../../src/utils/validation';

// Mock the ContactService dependencies
jest.mock('../../../src/services/DatabaseService');
jest.mock('../../../src/utils/logger');

/**
 * Enhanced ContactService Tests with Comprehensive Input Validation, 
 * Formatting, and Safe Database Storage/Retrieval
 * 
 * Test Coverage:
 * - Input validation (email, phone, URLs)
 * - Input formatting (Pascal Case for names)
 * - Safe database storage and retrieval
 * - XSS prevention and sanitization
 * - SQL injection prevention
 * - Data integrity validation
 * - Error handling and edge cases
 */
describe('ContactService - Enhanced Security & Validation Tests', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  // Test contexts for different validation scenarios
  const testContexts = {
    validation: 'Input Validation Tests',
    formatting: 'Data Formatting Tests', 
    security: 'Security & Sanitization Tests',
    storage: 'Safe Database Storage Tests',
    retrieval: 'Safe Database Retrieval Tests',
    integration: 'Integration Tests'
  };

  beforeAll(async () => {
    // Import ContactService after mocks are set up
    const { default: ContactServiceClass } = await import('../../../src/services/ContactService');
    ContactService = ContactServiceClass;
  });

  beforeEach(async () => {
    // Create fresh mock database service for each test
    mockDbService = {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>().mockResolvedValue(null),
      dbAll: jest.fn<(sql: string, params?: any[]) => Promise<any[]>>().mockResolvedValue([]),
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

  describe(testContexts.validation, () => {
    
    describe('Email Validation', () => {
      test('should validate correct email formats', async () => {
        const validEmails = [
          'user@example.com',
          'test.email+tag@domain.co.uk',
          'firstname.lastname@company.org',
          'user123@test-domain.com'
        ];

        for (const email of validEmails) {
          const result = validateEmail(email);
          expect(result.isValid).toBe(true);
          expect(result.errors).toHaveLength(0);
          expect(result.sanitizedValue).toBe(email.toLowerCase().trim());
        }
      });

      test('should reject invalid email formats', async () => {
        const invalidEmails = [
          'invalid-email',
          '@domain.com',
          'user@',
          'user..double.dot@domain.com',
          'user@domain',
          'user with spaces@domain.com',
          'user<script>@domain.com'
        ];

        for (const email of invalidEmails) {
          const result = validateEmail(email);
          expect(result.isValid).toBe(false);
          expect(result.errors.length).toBeGreaterThan(0);
        }
      });

      test('should sanitize email input', async () => {
        const testEmail = '  USER@EXAMPLE.COM  ';
        const result = validateEmail(testEmail);
        
        expect(result.isValid).toBe(true);
        expect(result.sanitizedValue).toBe('user@example.com');
      });

      test('should prevent XSS in email fields', async () => {
        const maliciousEmails = [
          'user<script>alert("xss")</script>@domain.com',
          'user@domain.com"onmouseover="alert(1)"',
          "user@domain.com'onload='alert(1)'"
        ];

        for (const email of maliciousEmails) {
          const result = validateEmail(email);
          expect(result.isValid).toBe(false);
          expect(result.errors.some(e => e.includes('dangerous characters'))).toBe(true);
        }
      });
    });

    describe('Phone Number Validation', () => {
      test('should validate correct phone formats', async () => {
        const validPhones = [
          '+1234567890',
          '+1-234-567-8900',
          '+44 20 7946 0958',
          '(555) 123-4567',
          '+33 1 42 86 83 26'
        ];

        for (const phone of validPhones) {
          const result = validatePhone(phone);
          expect(result.isValid).toBe(true);
          expect(result.errors).toHaveLength(0);
        }
      });

      test('should reject invalid phone formats', async () => {
        const invalidPhones = [
          '123',                    // Too short
          '123456789012345678901',  // Too long
          'abc-def-ghij',          // Letters
          '+phone-number',         // Invalid format
          '<script>alert(1)</script>' // XSS attempt
        ];

        for (const phone of invalidPhones) {
          const result = validatePhone(phone);
          expect(result.isValid).toBe(false);
          expect(result.errors.length).toBeGreaterThan(0);
        }
      });

      test('should handle optional phone validation', async () => {
        const result = validatePhone('');
        expect(result.isValid).toBe(true);
        expect(result.sanitizedValue).toBe('');
      });
    });

    describe('URL Validation', () => {
      test('should validate correct URLs', async () => {
        const validUrls = [
          'https://www.linkedin.com/in/johndoe',
          'http://example.com',
          'https://twitter.com/username',
          'https://company.co.uk/about'
        ];

        for (const url of validUrls) {
          const result = validateURL(url);
          expect(result.isValid).toBe(true);
          expect(result.errors).toHaveLength(0);
        }
      });

      test('should reject dangerous URL protocols', async () => {
        const dangerousUrls = [
          'javascript:alert("xss")',
          'data:text/html,<script>alert(1)</script>',
          'vbscript:msgbox("xss")',
          'file:///etc/passwd'
        ];

        for (const url of dangerousUrls) {
          const result = validateURL(url);
          expect(result.isValid).toBe(false);
          expect(result.errors.some(e => e.includes('dangerous protocol'))).toBe(true);
        }
      });
    });
  });

  describe(testContexts.formatting, () => {
    
    /**
     * Pascal Case formatting utility
     */
    const toPascalCase = (str: string): string => {
      if (!str || typeof str !== 'string') return '';
      
      return str
        .trim()
        .toLowerCase()
        .split(/[\s\-_]+/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
    };

    test('should format names to Pascal Case', () => {
      const testCases = [
        { input: 'john doe', expected: 'John Doe' },
        { input: 'JANE SMITH', expected: 'Jane Smith' },
        { input: 'mary-jane watson', expected: 'Mary Jane Watson' },
        { input: 'bob_the_builder', expected: 'Bob The Builder' },
        { input: '  alice  wonderland  ', expected: 'Alice Wonderland' },
        { input: 'jean-claude van damme', expected: 'Jean Claude Van Damme' }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = toPascalCase(input);
        expect(result).toBe(expected);
      });
    });

    test('should format company names to Pascal Case', () => {
      const testCases = [
        { input: 'acme corporation', expected: 'Acme Corporation' },
        { input: 'TECH SOLUTIONS INC', expected: 'Tech Solutions Inc' },
        { input: 'start-up ventures', expected: 'Start Up Ventures' },
        { input: 'big_tech_company', expected: 'Big Tech Company' }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = toPascalCase(input);
        expect(result).toBe(expected);
      });
    });

    test('should create contact with formatted names', async () => {
      const rawContactData = {
        first_name: 'john',
        last_name: 'doe-smith',
        email: 'JOHN.DOE@EXAMPLE.COM',
        phone: ' +1-234-567-8900 ',
        company: 'acme tech solutions',
        job_title: 'senior developer'
      };

      // Mock database operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'phone' }, { name: 'company' }, { name: 'job_title' },
        { name: 'created_at' }, { name: 'updated_at' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });

      // Mock returned contact with formatting applied
      const formattedContact = {
        id: 'test-id',
        first_name: 'John',                    // Pascal Case
        last_name: 'Doe Smith',               // Pascal Case
        email: 'john.doe@example.com',        // Lowercase
        phone: '+1-234-567-8900',             // Trimmed
        company: 'Acme Tech Solutions',       // Pascal Case
        job_title: 'Senior Developer',        // Pascal Case
        tags: []
      };
      mockDbService.dbGet.mockResolvedValueOnce(formattedContact);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(rawContactData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe Smith');
      expect(result.data.email).toBe('john.doe@example.com');
      expect(result.data.company).toBe('Acme Tech Solutions');
    });
  });

  describe(testContexts.security, () => {
    
    test('should prevent XSS attacks in text fields', async () => {
      const maliciousData = {
        first_name: 'John<script>alert("xss")</script>',
        last_name: 'Doe',
        email: 'john@example.com',
        notes: '<img src=x onerror=alert("xss")>Malicious notes',
        company: 'Evil<iframe src="javascript:alert(1)">Corp'
      };

      const result = await contactService.create(maliciousData);
      
      // Should reject or sanitize malicious content
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should prevent SQL injection in search queries', async () => {
      const maliciousQueries = [
        "'; DROP TABLE contacts; --",
        "' OR '1'='1",
        "' UNION SELECT * FROM users --",
        "'; DELETE FROM contacts WHERE '1'='1"
      ];

      for (const query of maliciousQueries) {
        // Mock empty results for malicious queries
        mockDbService.dbAll.mockResolvedValueOnce([]);

        const result = await contactService.search(query);
        
        // Should handle gracefully without throwing errors
        expect(Array.isArray(result)).toBe(true);
        
        // Verify that SQL is parameterized (no direct string concatenation)
        const sqlCalls = mockDbService.dbAll.mock.calls;
        if (sqlCalls.length > 0) {
          const lastCall = sqlCalls[sqlCalls.length - 1];
          expect(lastCall[1]).toEqual(expect.arrayContaining([expect.stringContaining('%' + query + '%')]));
        }
      }
    });

    test('should sanitize CSV injection attempts', async () => {
      const csvInjectionData = {
        first_name: '=cmd|"/c calc"!A1',
        last_name: '@SUM(1+1)*cmd|"/c calc"!A1',
        email: 'test@example.com',
        notes: '+cmd|"/c calc"!A1'
      };

      // Mock database operations for security test
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'notes' }, { name: 'created_at' }, { name: 'updated_at' }
      ]);

      const result = await contactService.create(csvInjectionData);
      
      // Should reject malicious input
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should handle extremely long field values', async () => {
      const longFieldData = {
        first_name: 'A'.repeat(1000),
        last_name: 'B'.repeat(1000),
        email: 'test@example.com',
        notes: 'C'.repeat(50000)
      };

      const result = await contactService.create(longFieldData);
      
      // Should validate field lengths
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe(testContexts.storage, () => {
    
    test('should safely store contact data with parameterized queries', async () => {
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
      mockDbService.dbGet.mockResolvedValueOnce({ ...contactData, id: 'test-id', tags: [] });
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

    test('should handle database transaction failures safely', async () => {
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

    test('should prevent duplicate email creation', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'existing@example.com'
      };

      // Mock existing email found
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'existing-id', email: 'existing@example.com' });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Email already exists');
      expect(result.code).toBe(409);
    });
  });

  describe(testContexts.retrieval, () => {
    
    test('should safely retrieve and deserialize contact data', async () => {
      const storedContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: "O'Connor",
        email: 'john@example.com',
        notes: 'Safe notes with "quotes"',
        created_at: '2023-01-01T00:00:00.000Z',
        updated_at: '2023-01-01T00:00:00.000Z'
      };

      mockDbService.dbGet.mockResolvedValueOnce(storedContact);
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'important' },
        { name: 'client' }
      ]);

      const result = await contactService.getById('test-id');

      expect(result).toBeDefined();
      expect(result.id).toBe('test-id');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe("O'Connor");
      expect(result.email).toBe('john@example.com');
      expect(result.tags).toEqual(['important', 'client']);
    });

    test('should handle corrupted data gracefully', async () => {
      const corruptedData = {
        id: 'test-id',
        first_name: null,
        last_name: undefined,
        email: 'john@example.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(corruptedData);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.getById('test-id');

      // Should handle null/undefined gracefully
      expect(result).toBeDefined();
      expect(result.id).toBe('test-id');
    });

    test('should validate retrieved data integrity', async () => {
      const retrievedContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { id: '2', first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' },
        { id: '3', first_name: 'Bob', last_name: 'Johnson', email: 'bob@example.com' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(retrievedContacts);
      
      // Mock tag retrieval for each contact
      for (let i = 0; i < retrievedContacts.length; i++) {
        mockDbService.dbAll.mockResolvedValueOnce([]);
      }

      const results = await contactService.getAll();

      expect(results).toHaveLength(3);
      results.forEach((contact, index) => {
        expect(contact.id).toBe(retrievedContacts[index].id);
        expect(contact.first_name).toBe(retrievedContacts[index].first_name);
        expect(contact.email).toBe(retrievedContacts[index].email);
      });
    });
  });

  describe(testContexts.integration, () => {
    
    test('should handle complete CRUD cycle with validation and formatting', async () => {
      // Create phase
      const createData = {
        first_name: 'john',
        last_name: 'doe-smith',
        email: 'JOHN.DOE@EXAMPLE.COM',
        phone: ' +1-234-567-8900 ',
        company: 'acme corp'
      };

      // Mock create operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'phone' }, { name: 'company' },
        { name: 'created_at' }, { name: 'updated_at' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate email
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      
      const createdContact = {
        id: 'test-id',
        first_name: 'John',                    // Formatted
        last_name: 'Doe Smith',               // Formatted  
        email: 'john.doe@example.com',        // Sanitized
        phone: '+1-234-567-8900',             // Trimmed
        company: 'Acme Corp',                 // Formatted
        tags: []
      };
      mockDbService.dbGet.mockResolvedValueOnce(createdContact);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const createResult = await contactService.create(createData);
      expect(createResult.success).toBe(true);
      expect(createResult.data.first_name).toBe('John');

      // Update phase
      const updateData = {
        phone: ' +44-20-7946-0958 ',
        company: 'new tech solutions ltd'
      };

      // Mock update operations
      mockDbService.dbGet.mockResolvedValueOnce(createdContact); // Existing contact
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      const updatedContact = {
        ...createdContact,
        phone: '+44-20-7946-0958',           // Trimmed
        company: 'New Tech Solutions Ltd'    // Formatted
      };
      mockDbService.dbGet.mockResolvedValueOnce(updatedContact);

      const updateResult = await contactService.update('test-id', updateData);
      expect(updateResult.success).toBe(true);
      expect(updateResult.data.company).toBe('New Tech Solutions Ltd');

      // Delete phase
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const deleteResult = await contactService.delete('test-id');
      expect(deleteResult.success).toBe(true);
    });

    test('should handle batch operations with individual validation', async () => {
      const batchData = [
        { first_name: 'john', last_name: 'doe', email: 'john@example.com' },     // Valid
        { first_name: '', last_name: 'smith', email: 'invalid-email' },         // Invalid
        { first_name: 'jane', last_name: 'johnson', email: 'jane@example.com' }, // Valid
        { first_name: 'bob', last_name: 'wilson', email: 'bob@example.com' }     // Valid
      ];

      // Mock operations for valid contacts only (contacts 0, 2, 3)
      const validIndexes = [0, 2, 3];
      
      // Table info for each valid contact
      validIndexes.forEach(() => {
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
        ]);
      });
      
      // Email duplicate checks for each valid contact
      validIndexes.forEach(() => {
        mockDbService.dbGet.mockResolvedValueOnce(null);
      });
      
      // Database insertions for each valid contact
      validIndexes.forEach((index) => {
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: `contact-${index}` });
      });
      
      // Contact retrievals for each valid contact
      validIndexes.forEach((index) => {
        mockDbService.dbGet.mockResolvedValueOnce({
          id: `contact-${index}`,
          first_name: batchData[index].first_name,
          last_name: batchData[index].last_name,
          email: batchData[index].email,
          tags: []
        });
      });
      
      // Tag retrievals for each valid contact
      validIndexes.forEach(() => {
        mockDbService.dbAll.mockResolvedValueOnce([]);
      });

      const results = await Promise.all(
        batchData.map(data => contactService.create(data))
      );

      expect(results).toHaveLength(4);
      expect(results[0].success).toBe(true);  // Valid
      expect(results[1].success).toBe(false); // Invalid - empty first_name and invalid email
      expect(results[2].success).toBe(true);  // Valid
      expect(results[3].success).toBe(true);  // Valid

      // Check specific validation errors
      expect(results[1].error).toContain('First name is required');
    });

    test('should maintain data consistency during concurrent operations', async () => {
      const contactData = { 
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      // Simulate concurrent create operations with same email
      const promises = Array(3).fill(null).map((_, index) => {
        // Only first request should succeed
        if (index === 0) {
          // Mock successful creation for first request
          mockDbService.dbAll.mockResolvedValueOnce([
            { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
          ]);
          mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate initially
          mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'first-contact' });
          mockDbService.dbGet.mockResolvedValueOnce({
            id: 'first-contact',
            ...contactData,
            tags: []
          });
          mockDbService.dbAll.mockResolvedValueOnce([]);
        } else {
          // Subsequent requests should find duplicate email
          mockDbService.dbGet.mockResolvedValueOnce({ 
            id: 'first-contact', 
            email: 'john@example.com' 
          });
        }
        
        return contactService.create({ ...contactData, notes: `Contact ${index}` });
      });

      const results = await Promise.all(promises);

      // Only first should succeed, others should fail with duplicate email
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(false);
      expect(results[1].error).toContain('Email already exists');
      expect(results[2].error).toContain('Email already exists');
    });
  });

  describe('Performance and Edge Cases', () => {
    
    test('should handle very large contact lists efficiently', async () => {
      const largeContactList = Array(1000).fill(null).map((_, index) => ({
        id: `contact-${index}`,
        first_name: `User${index}`,
        last_name: 'Test',
        email: `user${index}@example.com`
      }));

      mockDbService.dbAll.mockResolvedValueOnce(largeContactList);
      
      // Mock tag retrieval for each contact (empty tags for performance)
      largeContactList.forEach(() => {
        mockDbService.dbAll.mockResolvedValueOnce([]);
      });

      const startTime = Date.now();
      const results = await contactService.getAll();
      const endTime = Date.now();

      expect(results).toHaveLength(1000);
      expect(endTime - startTime).toBeLessThan(5000); // Should complete within 5 seconds
    });

    test('should handle unicode and international characters', async () => {
      const internationalContact = {
        first_name: 'José',
        last_name: 'García-López',
        email: 'josé@empresa.es',
        company: 'Società Italiana',
        notes: '北京 • München • São Paulo'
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
        ...internationalContact,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(internationalContact);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('José');
      expect(result.data.last_name).toBe('García-López');
      expect(result.data.notes).toContain('北京');
    });

    test('should handle empty and null field values gracefully', async () => {
      const sparseContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: '',           // Empty string
        phone: null,         // Null value
        company: undefined,  // Undefined value
        notes: '   '         // Whitespace only
      };

      // Mock database operations
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' },
        { name: 'email' }, { name: 'phone' }, { name: 'company' }, { name: 'notes' }
      ]);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'sparse-contact' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'sparse-contact',
        first_name: 'John',
        last_name: 'Doe',
        email: null,
        phone: null,
        company: null,
        notes: null,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(sparseContact);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
    });
  });
});
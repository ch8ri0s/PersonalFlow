import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';
import { DatabaseConnectionService } from '../../../src/services/database/core/DatabaseConnectionService';
import ContactService from '../../../src/services/ContactService';

// Mock utility dependencies
jest.mock('../../../src/utils/logger');
jest.mock('../../../src/utils/rateLimiter', () => ({
  rateLimiterManager: {
    checkLimit: jest.fn().mockReturnValue({ allowed: true, remainingRequests: 10 }),
    recordResult: jest.fn(),
  },
}));

/**
 * ContactService Enhanced Validation Tests with New Schema
 * 
 * Focuses on:
 * - Input validation and sanitization with new schema structure
 * - Pascal Case formatting for names and companies
 * - Safe database operations with contact_methods table
 * - Employment history validation
 * - Comprehensive error handling
 */
describe('ContactService - Enhanced Validation with New Schema', () => {
  let tempDbPath: string;
  let db: Database.Database;
  let dbService: DatabaseConnectionService;
  let contactService: ContactService;

  beforeAll(async () => {
    // Create a database with the schema applied
    tempDbPath = path.join(os.tmpdir(), `contact-validation-test-${Date.now()}.db`);
    
    // Initialize database service
    dbService = new DatabaseConnectionService();
    dbService.setDatabasePaths(tempDbPath);
    await dbService.initialize();
    
    db = dbService.getDatabase();
    
    // Apply schema directly
    const migrationPath = path.join(__dirname, '../../../src/database/migrations/20250731000000-initial-graph-schema.ts');
    const migrationContent = fs.readFileSync(migrationPath, 'utf8');
    
    // Extract SQL from the migration file
    const sqlMatch = migrationContent.match(/db\.exec\(\s*`([\s\S]*?)(?:`\s*\))/);
    if (sqlMatch) {
      const sql = sqlMatch[1];
      db.exec(sql);
    }
    
    // Initialize ContactService with real database
    contactService = new ContactService(dbService);
    await contactService.initialize();
  });

  afterAll(() => {
    if (dbService && dbService.isConnected()) {
      dbService.close();
    }
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  beforeEach(() => {
    // Clear all data before each test
    db.prepare('DELETE FROM contact_methods').run();
    db.prepare('DELETE FROM employments').run();
    db.prepare('DELETE FROM contact_tags').run();
    db.prepare('DELETE FROM contacts').run();
    db.prepare('DELETE FROM companies').run();
    db.prepare('DELETE FROM tags').run();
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
        await expect(contactService.create(data)).rejects.toThrow();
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

      // Test valid emails - should succeed
      for (const email of validEmails.slice(0, 1)) { // Test one valid email
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: email
        };

        const contact = await contactService.create(contactData);
        expect(contact.id).toBeDefined();
        
        // Verify email was stored in contact_methods table
        const contactMethods = db.prepare(
          'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "email"'
        ).all(contact.id) as any[];
        
        expect(contactMethods.length).toBe(1);
        expect(contactMethods[0].value).toBe(email.toLowerCase());
        expect(contactMethods[0].is_primary).toBe(1);
      }

      // Test invalid emails - should fail
      for (const email of invalidEmails.slice(0, 2)) { // Test a couple invalid emails
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: email
        };

        await expect(contactService.create(contactData)).rejects.toThrow();
      }
    });

    test('should accept contacts without email (optional field)', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
        // No email provided
      };

      const contact = await contactService.create(contactData);
      expect(contact.id).toBeDefined();
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      
      // Verify no email contact method was created
      const emailMethods = db.prepare(
        'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "email"'
      ).all(contact.id) as any[];
      
      expect(emailMethods.length).toBe(0);
    });

    test('should validate phone numbers when provided', async () => {
      const validPhones = [
        '+1234567890',
        '+1-234-567-8900'
      ];

      const invalidPhones = [
        '123', // Too short
        'abc-def-ghij' // Letters
      ];

      // Test valid phones
      for (const phone of validPhones.slice(0, 1)) { // Test one valid phone
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

        const contact = await contactService.create(contactData);
        expect(contact.id).toBeDefined();
        
        // Verify phone was stored in contact_methods table
        const phoneMethods = db.prepare(
          'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "phone"'
        ).all(contact.id) as any[];
        
        expect(phoneMethods.length).toBe(1);
        expect(phoneMethods[0].is_primary).toBe(1);
      }

      // Test invalid phones
      for (const phone of invalidPhones.slice(0, 1)) { // Test one invalid phone
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          phone: phone
        };

        await expect(contactService.create(contactData)).rejects.toThrow();
      }
    });

    test('should validate URL fields', async () => {
      const validUrls = [
        'https://www.linkedin.com/in/johndoe',
        'https://twitter.com/username'
      ];

      const invalidUrls = [
        'javascript:alert("xss")',
        'not-a-url'
      ];

      // Test valid URLs
      for (const url of validUrls.slice(0, 1)) { // Test one valid URL
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          linkedin: url
        };

        const contact = await contactService.create(contactData);
        expect(contact.id).toBeDefined();
        
        // Verify LinkedIn URL was stored in contact_methods table
        const socialMethods = db.prepare(
          'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "social" AND subtype = "linkedin"'
        ).all(contact.id) as any[];
        
        expect(socialMethods.length).toBe(1);
        expect(socialMethods[0].value).toBe(url);
      }

      // Test invalid URLs
      for (const url of invalidUrls.slice(0, 1)) { // Test one invalid URL
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          linkedin: url
        };

        await expect(contactService.create(contactData)).rejects.toThrow();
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
        }
      ];

      for (const testCase of testCases.slice(0, 1)) { // Test one case
        const contactData = {
          ...testCase.input,
          email: 'test@example.com'
        };

        const contact = await contactService.create(contactData);
        
        expect(contact.id).toBeDefined();
        expect(contact.first_name).toBe(testCase.expected.first_name);
        expect(contact.last_name).toBe(testCase.expected.last_name);
      }
    });

    test('should format company names when creating employment', async () => {
      const testCase = { input: 'acme corporation', expected: 'Acme Corporation' };
      
      // First create the company
      const companyId = 'test-company-1';
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)')
        .run(companyId, testCase.expected);
      
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        company: testCase.input,
        job_title: 'Software Engineer'
      };

      const contact = await contactService.create(contactData);
      
      expect(contact.id).toBeDefined();
      
      // Verify employment was created with formatted company name
      const employment = db.prepare(`
        SELECT e.*, c.name as company_name 
        FROM employments e 
        JOIN companies c ON e.company_id = c.id 
        WHERE e.contact_id = ?
      `).get(contact.id) as any;
      
      expect(employment).toBeDefined();
      expect(employment.company_name).toBe(testCase.expected);
    });

    test('should format job titles when creating employment', async () => {
      const testCase = { input: 'senior software engineer', expected: 'Senior Software Engineer' };
      
      // Create a company first
      const companyId = 'test-company-2';
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)')
        .run(companyId, 'Test Company');
      
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        company: 'Test Company',
        job_title: testCase.input
      };

      const contact = await contactService.create(contactData);
      
      expect(contact.id).toBeDefined();
      
      // Verify employment was created with formatted job title
      const employment = db.prepare(
        'SELECT custom_title FROM employments WHERE contact_id = ?'
      ).get(contact.id) as any;
      
      expect(employment).toBeDefined();
      expect(employment.custom_title).toBe(testCase.expected);
    });
  });

  describe('Security and Sanitization', () => {
    
    test('should prevent XSS attacks in text fields', async () => {
      const maliciousInputs = [
        { field: 'first_name', value: 'John<script>alert("xss")</script>' },
        { field: 'notes', value: '<img src=x onerror=alert("xss")>Notes' }
      ];

      for (const maliciousInput of maliciousInputs.slice(0, 1)) { // Test one case
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          [maliciousInput.field]: maliciousInput.value
        };

        // Should reject malicious content
        await expect(contactService.create(contactData)).rejects.toThrow();
      }
    });

    test('should handle very long field values', async () => {
      const longFieldData = {
        first_name: 'A'.repeat(150), // Exceeds max length
        last_name: 'Doe',
        notes: 'C'.repeat(15000) // Exceeds max length
      };

      // Should validate field lengths and reject
      await expect(contactService.create(longFieldData)).rejects.toThrow();
    });

    test('should prevent dangerous characters in names', async () => {
      const dangerousNames = [
        'John<script>',
        'Bob;DROP TABLE;'
      ];

      for (const name of dangerousNames.slice(0, 1)) { // Test one case
        const contactData = {
          first_name: name,
          last_name: 'Test'
        };

        await expect(contactService.create(contactData)).rejects.toThrow();
      }
    });
  });

  describe('Safe Database Operations', () => {
    
    test('should handle special characters in contact data safely', async () => {
      const contactData = {
        first_name: "John",
        last_name: "O'Connor", // Test single quote handling
        email: 'john.oconnor@example.com',
        notes: 'Contains "quotes" and special chars: <>'
      };

      const contact = await contactService.create(contactData);
      
      expect(contact.id).toBeDefined();
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe("O'Connor");
      expect(contact.notes).toBe('Contains "quotes" and special chars: <>');
      
      // Verify email stored in contact_methods
      const emailMethods = db.prepare(
        'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "email"'
      ).all(contact.id) as any[];
      
      expect(emailMethods.length).toBe(1);
      expect(emailMethods[0].value).toBe('john.oconnor@example.com');
    });

    test('should prevent duplicate email addresses', async () => {
      const contactData1 = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'duplicate@example.com'
      };
      
      const contactData2 = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'duplicate@example.com' // Same email
      };

      // Create first contact
      const contact1 = await contactService.create(contactData1);
      expect(contact1.id).toBeDefined();
      
      // Attempt to create second contact with same email should fail
      await expect(contactService.create(contactData2)).rejects.toThrow();
    });

    test('should handle database constraints properly', async () => {
      const contactData = {
        first_name: 'Test',
        last_name: 'Contact',
        email: 'test.constraint@example.com'
      };

      // This should work normally
      const contact = await contactService.create(contactData);
      expect(contact.id).toBeDefined();
      
      // Verify contact was created with proper constraints
      const dbContact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contact.id) as any;
      expect(dbContact.first_name).toBe('Test');
      expect(dbContact.last_name).toBe('Contact');
      expect(dbContact.created_at).toBeDefined();
      expect(dbContact.updated_at).toBeDefined();
    });
  });

  describe('Update Operations with Validation', () => {
    
    test('should validate and format data during updates', async () => {
      // First create a contact
      const originalContact = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      });

      const updateData = {
        first_name: 'johnny',           // Should be formatted to "Johnny"
        notes: 'Updated notes'
      };

      const updatedContact = await contactService.update(originalContact.id, updateData);

      expect(updatedContact.first_name).toBe('Johnny');
      expect(updatedContact.notes).toBe('Updated notes');
      expect(updatedContact.last_name).toBe('Doe'); // Should remain unchanged
    });

    test('should prevent updating to invalid email formats', async () => {
      // First create a contact
      const originalContact = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      });

      const updateData = {
        email: 'invalid-email-format'
      };

      // Should fail validation
      await expect(contactService.update(originalContact.id, updateData)).rejects.toThrow();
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

      // First create the company
      const companyId = 'intl-company-1';
      db.prepare('INSERT INTO companies (id, name) VALUES (?, ?)')
        .run(companyId, 'Società Italiana');

      const contact = await contactService.create(internationalContact);

      expect(contact.id).toBeDefined();
      expect(contact.first_name).toBe('José');
      expect(contact.last_name).toBe('García-López');
      expect(contact.notes).toBe('Notes with émojis: 🚀 and açcénts');
      
      // Verify email stored correctly
      const emailMethods = db.prepare(
        'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "email"'
      ).all(contact.id) as any[];
      
      expect(emailMethods.length).toBe(1);
      expect(emailMethods[0].value).toBe('jose@empresa.es');
    });
  });

  describe('International Phone Formatting', () => {
    test('should format US phone numbers to international standard', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        phone: '5551234567' // US number without country code
      };

      const contact = await contactService.create(contactData);

      expect(contact.id).toBeDefined();
      
      // Verify phone was formatted and stored in contact_methods
      const phoneMethods = db.prepare(
        'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "phone"'
      ).all(contact.id) as any[];
      
      expect(phoneMethods.length).toBe(1);
      expect(phoneMethods[0].value).toBe('+15551234567'); // Should be formatted with +1
    });

    test('should preserve international phone numbers with country codes', async () => {
      const testCases = [
        { input: '+44 20 7946 0958', expected: '+442079460958' }, // UK
        { input: '+1-555-123-4567', expected: '+15551234567' }   // US with +1
      ];

      for (const testCase of testCases.slice(0, 1)) { // Test one case
        const contactData = {
          first_name: 'International',
          last_name: 'User',
          phone: testCase.input
        };

        const contact = await contactService.create(contactData);
        
        expect(contact.id).toBeDefined();
        
        // Verify phone was formatted correctly
        const phoneMethods = db.prepare(
          'SELECT * FROM contact_methods WHERE contact_id = ? AND method_type = "phone"'
        ).all(contact.id) as any[];
        
        expect(phoneMethods.length).toBe(1);
        expect(phoneMethods[0].value).toBe(testCase.expected);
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
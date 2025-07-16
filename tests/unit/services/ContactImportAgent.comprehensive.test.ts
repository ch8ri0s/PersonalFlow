/**
 * Comprehensive CSV Contact Import Test Suite
 * Based on Outlook CSV format with real-world scenarios
 * Tests the entire import pipeline: validation, field mapping, storage
 */

import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';

// Mock dependencies
jest.mock('../../../src/services/ContactService.js');
jest.mock('../../../src/services/DatabaseService.js');
jest.mock('../../../src/utils/logger.js');

import ContactImportAgent from '../../../src/services/agents/ContactImportAgent.js';
import { createMockServices } from '../../integration/setup';

describe('ContactImportAgent - Comprehensive CSV Import Tests', () => {
  let importAgent: any;
  let mockServices: any;
  let tempDir: string;

  beforeEach(() => {
    mockServices = createMockServices();
    importAgent = new ContactImportAgent(mockServices.transformersService, mockServices.contactService);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-import-test-'));
  });

  afterEach(() => {
    // Clean up temp files
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    jest.clearAllMocks();
  });

  describe('🎯 Outlook CSV Format - Standard Fields', () => {
    
    test('should import basic Outlook CSV with standard contact fields', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company,Job Title,Business Street,Business City,Business State,Business Postal Code,Business Country,Notes
John,Doe,john.doe@example.com,+1-555-0123,Tech Corp,Software Engineer,123 Main St,San Francisco,CA,94105,USA,Met at tech conference
Jane,Smith,jane.smith@company.com,+1-555-0456,Design Inc,UI Designer,456 Oak Ave,New York,NY,10001,USA,Potential client contact
Bob,Johnson,bob@startup.io,+1-555-0789,StartupXYZ,CEO,789 Pine Rd,Austin,TX,73301,USA,Investor meeting planned`;

      const filePath = path.join(tempDir, 'outlook_contacts.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(3);
      expect(result.failed).toBe(0);
      expect(result.total).toBe(3);

      // Verify contact service was called with proper data
      expect(mockServices.contactService.addContact).toHaveBeenCalledTimes(3);
      
      // Check first contact mapping
      const firstContactCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(firstContactCall).toMatchObject({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-0123',
        company: 'Tech Corp',
        jobTitle: 'Software Engineer',
        notes: 'Met at tech conference'
      });
      expect(firstContactCall.address).toMatchObject({
        street: '123 Main St',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94105',
        country: 'USA'
      });
    });

    test('should handle multiple email addresses from Outlook export', async () => {
      const csvContent = `First Name,Last Name,Email Address,Email 2 Address,Email 3 Address,Business Phone,Company
John,Doe,john.work@company.com,john.personal@gmail.com,j.doe@consulting.com,+1-555-0123,Multi Corp`;

      const filePath = path.join(tempDir, 'multiple_emails.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      const contactCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(contactCall.email).toBe('john.work@company.com'); // Primary email
      // Secondary emails should be handled gracefully (ignored as per requirement)
    });

    test('should handle multiple phone numbers from Outlook export', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Home Phone,Mobile Phone,Company
Jane,Smith,jane@example.com,+1-555-0123,+1-555-0456,+1-555-0789,Phone Corp`;

      const filePath = path.join(tempDir, 'multiple_phones.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      const contactCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(contactCall.phone).toBe('+1-555-0123'); // Business phone takes priority
    });

    test('should handle full name field when first/last name are empty', async () => {
      const csvContent = `First Name,Last Name,Full Name,Email Address,Company
,,John Doe Smith,john@example.com,Name Corp
,Johnson,Bob Johnson,bob@example.com,Partial Corp`;

      const filePath = path.join(tempDir, 'full_names.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      
      const firstCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(firstCall.firstName).toBe('John');
      expect(firstCall.lastName).toBe('Doe Smith');

      const secondCall = mockServices.contactService.addContact.mock.calls[1][0];
      expect(firstCall.firstName).toBe('John'); // Should use existing parsing logic
    });
  });

  describe('🌍 Real-World Scenario Tests', () => {
    
    test('should handle large CSV file with 1000+ contacts', async () => {
      // Generate large CSV content
      const headers = 'First Name,Last Name,Email Address,Business Phone,Company,Job Title';
      const rows = [];
      
      for (let i = 1; i <= 1000; i++) {
        rows.push(`User${i},Test${i},user${i}@example.com,+1-555-${String(i).padStart(4, '0')},Company${i % 100},Developer`);
      }
      
      const csvContent = [headers, ...rows].join('\n');
      const filePath = path.join(tempDir, 'large_import.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(1000);
      expect(result.total).toBe(1000);
    });

    test('should handle international characters and UTF-8 encoding', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company,Notes
José,García,jose@empresa.es,Empresa España,Contacto desde Madrid
Müller,Schmidt,mueller@firma.de,Deutsche Firma,Geschäftskontakt aus Berlin
田中,太郎,tanaka@kaisha.jp,日本会社,東京からの連絡先
François,Dubois,francois@societe.fr,Société France,Contact d'affaires de Paris`;

      const filePath = path.join(tempDir, 'international.csv');
      fs.writeFileSync(filePath, csvContent, 'utf8');

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(4);

      // Verify international characters are preserved
      const calls = mockServices.contactService.addContact.mock.calls;
      expect(calls[0][0].firstName).toBe('José');
      expect(calls[1][0].firstName).toBe('Müller');
      expect(calls[2][0].firstName).toBe('田中');
      expect(calls[3][0].firstName).toBe('François');
    });

    test('should handle special characters and escape sequences in CSV', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company,Notes
"John, Jr.",O'Connor,john@example.com,"Smith & Co.","Notes with ""quotes"" and commas, etc."
Jane,"D'Angelo",jane@test.com,ABC Corp,"Multi-line
notes with breaks"
Bob,Smith-Jones,bob@company.com,"Firm, LLC","Contains, many, commas"`;

      const filePath = path.join(tempDir, 'special_chars.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(3);

      const calls = mockServices.contactService.addContact.mock.calls;
      expect(calls[0][0].firstName).toBe('John, Jr.');
      expect(calls[0][0].lastName).toBe("O'Connor");
      expect(calls[0][0].company).toBe('Smith & Co.');
    });

    test('should handle mixed data quality scenarios', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company,Job Title
John,Doe,john@example.com,555-123-4567,Good Corp,Manager
,Smith,incomplete@test.com,,Partial Data Inc,
Jane,,jane@company.com,+1 (555) 987-6543,,Developer
Bob,Johnson,invalid-email,555.123.4567,Mixed Corp,Sales
,,,,,
Complete,Contact,perfect@example.com,+1-555-0123,Perfect Corp,CEO`;

      const filePath = path.join(tempDir, 'mixed_quality.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBeGreaterThan(0);
      expect(result.failed).toBeGreaterThan(0); // Some should fail validation
    });

    test('should handle duplicate email detection', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company
John,Doe,john@example.com,Company A
Jane,Smith,jane@example.com,Company B
John,Different,john@example.com,Company C
Bob,Johnson,bob@example.com,Company D`;

      const filePath = path.join(tempDir, 'duplicates.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock email duplicate check
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true }) // John first time
        .mockResolvedValueOnce({ success: true }) // Jane
        .mockRejectedValueOnce(new Error('Email already exists')) // John duplicate
        .mockResolvedValueOnce({ success: true }); // Bob

      const result = await importAgent.importFile(filePath);

      expect(result.total).toBe(4);
      expect(result.imported).toBe(3);
      expect(result.failed).toBe(1);
    });
  });

  describe('🚫 Error Handling and Edge Cases', () => {
    
    test('should handle empty CSV file', async () => {
      const filePath = path.join(tempDir, 'empty.csv');
      fs.writeFileSync(filePath, '');

      await expect(importAgent.importFile(filePath)).rejects.toThrow(/empty/i);
    });

    test('should handle CSV with headers only', async () => {
      const csvContent = 'First Name,Last Name,Email Address,Company';
      const filePath = path.join(tempDir, 'headers_only.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(0);
      expect(result.total).toBe(0);
    });

    test('should handle malformed CSV structure', async () => {
      const csvContent = `First Name,Last Name,Email
John,Doe,john@example.com,extra,columns,here
Jane,incomplete
Bob,Johnson,bob@example.com`;

      const filePath = path.join(tempDir, 'malformed.csv');
      fs.writeFileSync(filePath, csvContent);

      // Should handle gracefully without crashing
      const result = await importAgent.importFile(filePath);
      
      expect(result.success).toBe(true);
      expect(result.imported).toBeGreaterThanOrEqual(0);
    });

    test('should handle extremely long field values', async () => {
      const longText = 'A'.repeat(10000);
      const csvContent = `First Name,Last Name,Email Address,Notes
John,Doe,john@example.com,"${longText}"`;

      const filePath = path.join(tempDir, 'long_fields.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);
      
      // Should handle based on validation rules
      expect(result).toHaveProperty('success');
    });

    test('should handle CSV injection attempts', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company,Notes
=cmd|'/c calc'!A0,Malicious,bad@example.com,Evil Corp,@SUM(A1:A2)
+cmd|'/c calc'!A0,Another,bad2@example.com,Bad Corp,-cmd|'/c calc'!A0`;

      const filePath = path.join(tempDir, 'injection_attempt.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      // Should be sanitized by validation
      expect(result.success).toBe(true);
      
      if (result.imported > 0) {
        const calls = mockServices.contactService.addContact.mock.calls;
        // Verify no formula injection
        calls.forEach(call => {
          const contact = call[0];
          Object.values(contact).forEach(value => {
            if (typeof value === 'string') {
              expect(value).not.toMatch(/^[=+\-@]/);
            }
          });
        });
      }
    });

    test('should handle concurrent import attempts', async () => {
      const csvContent = `First Name,Last Name,Email Address
John,Doe,john@example.com`;

      const filePath = path.join(tempDir, 'concurrent.csv');
      fs.writeFileSync(filePath, csvContent);

      // Start first import
      const firstImport = importAgent.importFile(filePath);
      
      // Try to start second import immediately
      await expect(importAgent.importFile(filePath))
        .rejects.toThrow(/already in progress/i);

      // Wait for first to complete
      await firstImport;
    });
  });

  describe('📊 Progress Tracking and Reporting', () => {
    
    test('should track progress during import', async () => {
      const csvContent = Array.from({ length: 100 }, (_, i) => 
        `User${i},Test${i},user${i}@example.com,Company${i}`
      ).join('\n');
      const fullCsv = `First Name,Last Name,Email Address,Company\n${csvContent}`;

      const filePath = path.join(tempDir, 'progress_test.csv');
      fs.writeFileSync(filePath, fullCsv);

      const progressUpdates: Array<{percent: number, message: string}> = [];
      importAgent.setProgressCallback((percent: number, message: string) => {
        progressUpdates.push({ percent, message });
      });

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      expect(progressUpdates.length).toBeGreaterThan(0);
      expect(progressUpdates[0].percent).toBe(0);
      expect(progressUpdates[progressUpdates.length - 1].percent).toBe(100);
    });

    test('should provide detailed error reporting', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company
John,Doe,john@example.com,Good Corp
Jane,Smith,invalid-email,Bad Corp
Bob,Johnson,,No Email Corp
Alice,Wilson,alice@example.com,Another Good Corp`;

      const filePath = path.join(tempDir, 'error_reporting.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock some failures
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true })
        .mockRejectedValueOnce(new Error('Invalid email format'))
        .mockRejectedValueOnce(new Error('Email is required'))
        .mockResolvedValueOnce({ success: true });

      const result = await importAgent.importFile(filePath);

      expect(result.imported).toBe(2);
      expect(result.failed).toBe(2);
      expect(result).toHaveProperty('validationErrors');
      expect(result.validationErrors).toHaveLength(2);
    });
  });

  describe('🔧 Field Mapping and Normalization', () => {
    
    test('should map various Outlook field name variations', async () => {
      const csvContent = `Given Name,Family Name,E-mail Address,Mobile Phone,Organization,Position
John,Doe,john@example.com,555-123-4567,Tech Corp,Software Engineer`;

      const filePath = path.join(tempDir, 'field_variations.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      const contactCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(contactCall.firstName).toBe('John');
      expect(contactCall.lastName).toBe('Doe');
      expect(contactCall.email).toBe('john@example.com');
      expect(contactCall.phone).toBe('555-123-4567');
      expect(contactCall.company).toBe('Tech Corp');
      expect(contactCall.jobTitle).toBe('Software Engineer');
    });

    test('should ignore unmapped Outlook fields gracefully', async () => {
      const csvContent = `First Name,Last Name,Email Address,Birthday,Anniversary,Spouse,Children,Hobby,Categories
John,Doe,john@example.com,1/1/1980,6/15/2010,Jane Doe,2 kids,Photography,Important;Business;Friends`;

      const filePath = path.join(tempDir, 'unmapped_fields.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      
      const contactCall = mockServices.contactService.addContact.mock.calls[0][0];
      expect(contactCall.firstName).toBe('John');
      expect(contactCall.lastName).toBe('Doe');
      expect(contactCall.email).toBe('john@example.com');
      
      // Unmapped fields should not appear in the contact object
      expect(contactCall).not.toHaveProperty('birthday');
      expect(contactCall).not.toHaveProperty('anniversary');
      expect(contactCall).not.toHaveProperty('spouse');
    });

    test('should handle address field combinations', async () => {
      const csvContent = `First Name,Last Name,Email Address,Home Street,Home City,Home State,Home Postal Code,Home Country,Business Street,Business City,Business State,Business Postal Code,Business Country
John,Doe,john@example.com,123 Home St,Home City,HS,12345,USA,456 Business Ave,Business City,BS,67890,USA`;

      const filePath = path.join(tempDir, 'addresses.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      expect(result.success).toBe(true);
      
      const contactCall = mockServices.contactService.addContact.mock.calls[0][0];
      // Should prioritize business address or use mapping logic
      expect(contactCall.address).toBeDefined();
    });
  });

  describe('🛡️ Security and Validation', () => {
    
    test('should validate file size limits', async () => {
      // Create a very large CSV content
      const largeContent = 'First Name,Last Name,Email\n' + 
        Array.from({ length: 50000 }, (_, i) => `User${i},Test${i},user${i}@example.com`).join('\n');
      
      const filePath = path.join(tempDir, 'large_file.csv');
      fs.writeFileSync(filePath, largeContent);

      // Should handle based on file validation rules
      const result = await importAgent.importFile(filePath);
      expect(result).toHaveProperty('success');
    });

    test('should sanitize dangerous content', async () => {
      const csvContent = `First Name,Last Name,Email Address,Notes
<script>alert('xss')</script>,Malicious,bad@example.com,"<img src=x onerror=alert('xss')>"
SELECT * FROM users,SQLInject,sql@example.com,"'; DROP TABLE contacts; --"`;

      const filePath = path.join(tempDir, 'dangerous_content.csv');
      fs.writeFileSync(filePath, csvContent);

      const result = await importAgent.importFile(filePath);

      if (result.imported > 0) {
        const calls = mockServices.contactService.addContact.mock.calls;
        calls.forEach(call => {
          const contact = call[0];
          Object.values(contact).forEach(value => {
            if (typeof value === 'string') {
              expect(value).not.toMatch(/<script/i);
              expect(value).not.toMatch(/DROP TABLE/i);
            }
          });
        });
      }
    });
  });

  describe('ContactImportAgent - Enhanced Validation & Formatting Tests', () => {
    test('should format names to Pascal Case during import', async () => {
      const csvData = `First Name,Last Name,Email Address,Business Phone,Company,Job Title
john,doe-smith,john.doe@example.com,5551234567,acme corp,senior developer
JANE,WATSON,jane@example.com,+1-555-987-6543,TECH SOLUTIONS,project manager
mary-jane,parker_wilson,mary@example.com,555.111.2222,new age media,ui designer`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(3);

      // Verify that names were formatted to Pascal Case
      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // First contact: john -> John, doe-smith -> Doe Smith
      expect(createCalls[0][0].first_name).toBe('John');
      expect(createCalls[0][0].last_name).toBe('Doe Smith');
      expect(createCalls[0][0].company).toBe('Acme Corp');
      expect(createCalls[0][0].job_title).toBe('Senior Developer');
      
      // Second contact: JANE -> Jane, WATSON -> Watson
      expect(createCalls[1][0].first_name).toBe('Jane');
      expect(createCalls[1][0].last_name).toBe('Watson');
      expect(createCalls[1][0].company).toBe('Tech Solutions');
      expect(createCalls[1][0].job_title).toBe('Project Manager');
      
      // Third contact: mary-jane -> Mary Jane, parker_wilson -> Parker Wilson
      expect(createCalls[2][0].first_name).toBe('Mary Jane');
      expect(createCalls[2][0].last_name).toBe('Parker Wilson');
      expect(createCalls[2][0].company).toBe('New Age Media');
      expect(createCalls[2][0].job_title).toBe('Ui Designer');
    });

    test('should format phone numbers to international standard', async () => {
      const csvData = `First Name,Last Name,Email Address,Business Phone
John,Doe,john@example.com,5551234567
Jane,Smith,jane@example.com,(555) 987-6543
Bob,Johnson,bob@example.com,+1-555-111-2222
Alice,Brown,alice@example.com,001-555-333-4444
Charlie,Wilson,charlie@example.com,+44 20 7946 0958`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(5);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // US numbers should be formatted with +1
      expect(createCalls[0][0].phone).toBe('+15551234567');
      expect(createCalls[1][0].phone).toBe('+15559876543');
      expect(createCalls[2][0].phone).toBe('+15551112222');
      expect(createCalls[3][0].phone).toBe('+15553334444'); // 001 -> +1
      
      // UK number should be preserved with +44
      expect(createCalls[4][0].phone).toBe('+442079460958');
    });

    test('should handle international names with special characters', async () => {
      const csvData = `First Name,Last Name,Email Address,Company
josé,garcía-lópez,jose@example.com,española solutions
田中,太郎,tanaka@example.com,日本 tech
andré,müller-schmidt,andre@example.com,deutsche innovations
maría,josé-fernández,maria@example.com,soluciones ibéricas`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(4);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // Names with special characters should be properly capitalized
      expect(createCalls[0][0].first_name).toBe('José');
      expect(createCalls[0][0].last_name).toBe('García López');
      expect(createCalls[0][0].company).toBe('Española Solutions');
      
      // Non-Latin characters should be preserved
      expect(createCalls[1][0].first_name).toBe('田中');
      expect(createCalls[1][0].last_name).toBe('太郎');
      expect(createCalls[1][0].company).toBe('日本 Tech');
      
      // German umlauts should be preserved
      expect(createCalls[2][0].first_name).toBe('André');
      expect(createCalls[2][0].last_name).toBe('Müller Schmidt');
      expect(createCalls[2][0].company).toBe('Deutsche Innovations');
      
      // Spanish accents should be preserved
      expect(createCalls[3][0].first_name).toBe('María');
      expect(createCalls[3][0].last_name).toBe('José Fernández');
      expect(createCalls[3][0].company).toBe('Soluciones Ibéricas');
    });

    test('should handle various Outlook CSV phone formats', async () => {
      const csvData = `First Name,Last Name,Business Phone,Home Phone,Mobile Phone
John,Doe,+1 (555) 123-4567,555-987-6543,555.111.2222
Jane,Smith,001-555-333-4444,+44 20 7946 0958,+33 1 42 86 83 26
Bob,Johnson,(416) 555-7890,+1-604-555-1234,+49 30 12345678`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(3);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // Business Phone should be primary, formatted to international
      expect(createCalls[0][0].phone).toBe('+15551234567');
      expect(createCalls[1][0].phone).toBe('+15553334444'); // 001 prefix converted
      expect(createCalls[2][0].phone).toBe('+14165557890'); // Canadian number
    });

    test('should gracefully handle invalid phone numbers', async () => {
      const csvData = `First Name,Last Name,Email Address,Business Phone
John,Doe,john@example.com,invalid-phone
Jane,Smith,jane@example.com,123
Bob,Johnson,bob@example.com,abc-def-ghij
Alice,Brown,alice@example.com,+1-555-123-4567`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      // Should still import contacts even with invalid phone numbers
      expect(result.success).toBe(true);
      expect(result.imported).toBe(4);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // Invalid phones should be kept as-is or rejected
      expect(createCalls[0][0].phone).toBeDefined(); // Could be original or rejected
      expect(createCalls[3][0].phone).toBe('+15551234567'); // Valid one should be formatted
    });

    test('should add unmapped fields to notes', async () => {
      const csvData = `First Name,Last Name,Email Address,Department,Anniversary,Birthday,Spouse
John,Doe,john@example.com,Engineering,2020-06-15,1985-03-20,Jane Doe
Jane,Smith,jane@example.com,Marketing,2019-08-01,1990-11-12,Bob Smith`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(2);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // Check that unmapped fields are added to notes
      expect(createCalls[0][0].notes).toContain('Department: Engineering');
      expect(createCalls[0][0].notes).toContain('Anniversary: 2020-06-15');
      expect(createCalls[0][0].notes).toContain('Birthday: 1985-03-20');
      expect(createCalls[0][0].notes).toContain('Spouse: Jane Doe');
      
      expect(createCalls[1][0].notes).toContain('Department: Marketing');
      expect(createCalls[1][0].notes).toContain('Anniversary: 2019-08-01');
      expect(createCalls[1][0].notes).toContain('Birthday: 1990-11-12');
      expect(createCalls[1][0].notes).toContain('Spouse: Bob Smith');
    });

    test('should properly detect and format international phone numbers', async () => {
      const csvData = `First Name,Last Name,Phone
John,Doe,+44 20 7946 0958
Jane,Smith,+33 1 42 86 83 26
Bob,Johnson,+49 30 12345678
Alice,Brown,+86 138 0013 8000
Charlie,Wilson,+91 98765 43210
David,Miller,+81 3 1234 5678`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(6);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // International numbers should be preserved with proper formatting
      expect(createCalls[0][0].phone).toBe('+442079460958'); // UK
      expect(createCalls[1][0].phone).toBe('+33142868326');  // France
      expect(createCalls[2][0].phone).toBe('+493012345678'); // Germany
      expect(createCalls[3][0].phone).toBe('+8613800138000'); // China
      expect(createCalls[4][0].phone).toBe('+919876543210');  // India
      expect(createCalls[5][0].phone).toBe('+81312345678');   // Japan
    });

    test('should format job titles and companies consistently', async () => {
      const csvData = `First Name,Last Name,Company,Job Title
john,doe,ACME CORPORATION,senior software engineer
jane,smith,tech solutions llc,PROJECT MANAGER
bob,johnson,new age media group,ui/ux designer
alice,brown,global innovations inc.,chief technology officer`;

      mockServices.transformersService.transform.mockResolvedValue(csvData);
      
      const result = await importAgent.importFile('test.csv');

      expect(result.success).toBe(true);
      expect(result.imported).toBe(4);

      const createCalls = mockServices.contactService.addContact.mock.calls;
      
      // Companies and job titles should be formatted to Pascal Case
      expect(createCalls[0][0].company).toBe('Acme Corporation');
      expect(createCalls[0][0].job_title).toBe('Senior Software Engineer');
      
      expect(createCalls[1][0].company).toBe('Tech Solutions Llc');
      expect(createCalls[1][0].job_title).toBe('Project Manager');
      
      expect(createCalls[2][0].company).toBe('New Age Media Group');
      expect(createCalls[2][0].job_title).toBe('Ui/ux Designer');
      
      expect(createCalls[3][0].company).toBe('Global Innovations Inc.');
      expect(createCalls[3][0].job_title).toBe('Chief Technology Officer');
    });
  });
}); 
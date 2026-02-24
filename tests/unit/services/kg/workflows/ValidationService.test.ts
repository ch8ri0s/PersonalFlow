/**
 * Validation Service Tests
 *
 * Tests for email/phone validation, required fields, and batch validation
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ValidationService } from '../../../../../src/services/kg/workflows/ValidationService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { RepositoryManager } from '../../../../../src/repositories/RepositoryManager';
import type { ContactImportData } from '../../../../../src/types/bulkImport';
import { createMockDatabase } from '../../../../helpers/mockDatabase';
import * as fs from 'fs';

vi.mock('fs');

describe('ValidationService', () => {
  let validationService: ValidationService;
  let mockDb: DatabaseService;
  let mockRepositoryManager: RepositoryManager;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockRepositoryManager = {
      getEntityRepository: vi.fn(),
      getRelationRepository: vi.fn(),
      isInitialized: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
    } as any;

    validationService = new ValidationService(mockDb, mockRepositoryManager);
    await validationService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('validateEmailAddress', () => {
    it('should validate correct email addresses', () => {
      const validEmails = [
        'test@example.com',
        'user.name@company.co.uk',
        'firstname+lastname@domain.com',
        'test123@test-domain.com',
        'user_name@example.org',
      ];

      validEmails.forEach(email => {
        const result = validationService.validateEmailAddress(email);
        expect(result.success).toBe(true);
        expect(result.data?.valid).toBe(true);
        expect(result.data?.normalized).toBeDefined();
      });
    });

    it('should reject invalid email addresses', () => {
      const invalidEmails = [
        'notanemail',
        '@example.com',
        'user@',
        'user@domain',
        'user space@example.com',
        'user@.com',
        'user@@example.com',
      ];

      invalidEmails.forEach(email => {
        const result = validationService.validateEmailAddress(email);
        expect(result.success).toBe(false);
        expect(result.data?.valid).toBe(false);
        expect(result.data?.error).toBeDefined();
      });
    });

    it('should normalize email addresses', () => {
      const result = validationService.validateEmailAddress('USER@Example.COM');

      expect(result.success).toBe(true);
      expect(result.data?.normalized).toBe('user@example.com');
    });

    it('should reject empty email', () => {
      const result = validationService.validateEmailAddress('');

      expect(result.success).toBe(false);
      expect(result.data?.error).toContain('required');
    });

    it('should trim whitespace from email', () => {
      const result = validationService.validateEmailAddress('  test@example.com  ');

      expect(result.success).toBe(true);
      expect(result.data?.normalized).toBe('test@example.com');
    });
  });

  describe('validatePhoneNumber', () => {
    it('should validate US phone numbers', () => {
      const validPhones = [
        '+1 415-555-0123',
        '(415) 555-0123',
        '415.555.0123',
        '4155550123',
        '+14155550123',
      ];

      validPhones.forEach(phone => {
        const result = validationService.validatePhoneNumber(phone, 'US');
        expect(result.success).toBe(true);
        expect(result.data?.valid).toBe(true);
        expect(result.data?.normalized).toBeDefined();
      });
    });

    it('should validate international phone numbers', () => {
      const validPhones = [
        { phone: '+44 20 7946 0958', country: 'GB' },
        { phone: '+33 1 42 86 82 00', country: 'FR' },
        { phone: '+81 3-1234-5678', country: 'JP' },
      ];

      validPhones.forEach(({ phone, country }) => {
        const result = validationService.validatePhoneNumber(phone, country);
        expect(result.success).toBe(true);
        expect(result.data?.valid).toBe(true);
      });
    });

    it('should reject invalid phone numbers', () => {
      const invalidPhones = [
        '123',
        'abc-def-ghij',
        '+1234',
        '000-000-0000',
      ];

      invalidPhones.forEach(phone => {
        const result = validationService.validatePhoneNumber(phone, 'US');
        expect(result.success).toBe(false);
        expect(result.data?.valid).toBe(false);
      });
    });

    it('should normalize phone numbers to E.164 format', () => {
      const result = validationService.validatePhoneNumber('(415) 555-0123', 'US');

      expect(result.success).toBe(true);
      expect(result.data?.normalized).toMatch(/^\+1/);
    });

    it('should reject empty phone number', () => {
      const result = validationService.validatePhoneNumber('', 'US');

      expect(result.success).toBe(false);
      expect(result.data?.error).toContain('required');
    });

    it('should provide display format', () => {
      const result = validationService.validatePhoneNumber('4155550123', 'US');

      expect(result.success).toBe(true);
      expect(result.data?.display).toBeDefined();
    });
  });

  describe('normalizePhoneNumber', () => {
    it('should normalize valid phone to E.164', () => {
      const result = validationService.normalizePhoneNumber('(415) 555-0123', 'US');

      expect(result.success).toBe(true);
      expect(result.data).toMatch(/^\+1\d{10}$/);
    });

    it('should fail for invalid phone', () => {
      const result = validationService.normalizePhoneNumber('invalid', 'US');

      expect(result.success).toBe(false);
      expect(result.data).toBe('invalid'); // Returns original
    });
  });

  describe('validateRequiredFields', () => {
    it('should validate contact with all required fields', () => {
      const data: ContactImportData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const result = validationService.validateRequiredFields(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.errors).toHaveLength(0);
    });

    it('should validate contact with at least one identifier', () => {
      const validCases = [
        { first_name: 'John' },
        { last_name: 'Doe' },
        { email: 'test@example.com' },
      ];

      validCases.forEach(data => {
        const result = validationService.validateRequiredFields(data as ContactImportData);
        expect(result.success).toBe(true);
        expect(result.data?.valid).toBe(true);
      });
    });

    it('should reject contact with no identifiers', () => {
      const data: ContactImportData = {
        phone: '1234567890', // Phone alone not enough
      };

      const result = validationService.validateRequiredFields(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors.length).toBeGreaterThan(0);
    });

    it('should validate email format if provided', () => {
      const data: ContactImportData = {
        first_name: 'John',
        email: 'invalid-email',
      };

      const result = validationService.validateRequiredFields(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors.some(e => e.field === 'email')).toBe(true);
    });

    it('should validate phone format if provided', () => {
      const data: ContactImportData = {
        first_name: 'John',
        phone: 'not-a-phone',
      };

      const result = validationService.validateRequiredFields(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors.some(e => e.field === 'phone')).toBe(true);
    });

    it('should accept valid email and phone together', () => {
      const data: ContactImportData = {
        first_name: 'John',
        email: 'john@example.com',
        phone: '+14155550123',
      };

      const result = validationService.validateRequiredFields(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
    });
  });

  describe('findDuplicatesInCSV', () => {
    it('should find duplicate emails in CSV data', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
        { first_name: 'John2', email: 'john@example.com' }, // Duplicate
      ];

      const result = await validationService.findDuplicatesInCSV(rows);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
      expect(result.data?.[0]?.rows.length).toBe(2); // Two Johns with same email
    });

    it('should normalize emails before duplicate detection', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'JOHN@Example.COM' },
        { first_name: 'John2', email: 'john@example.com' },
      ];

      const result = await validationService.findDuplicatesInCSV(rows);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
    });

    it('should return empty for no duplicates', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
      ];

      const result = await validationService.findDuplicatesInCSV(rows);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should ignore rows without email', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John' }, // No email
        { first_name: 'Jane' }, // No email
      ];

      const result = await validationService.findDuplicatesInCSV(rows);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle empty dataset', async () => {
      const rows: ContactImportData[] = [];

      const result = await validationService.findDuplicatesInCSV(rows);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('validateBatchContacts', () => {
    it('should validate batch of valid contacts', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
        { first_name: 'Bob', email: 'bob@example.com' },
      ];

      const result = await validationService.validateBatchContacts(rows);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(3);
      expect(result.data?.error_count).toBe(0);
      expect(result.data?.errors).toHaveLength(0);
    });

    it('should count invalid contacts', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' }, // Valid
        { phone: '1234567890' }, // Invalid - no name/email
        { first_name: 'Jane', email: 'invalid-email' }, // Invalid email
      ];

      const result = await validationService.validateBatchContacts(rows);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1);
      expect(result.data?.error_count).toBe(2);
      expect(result.data?.errors.length).toBeGreaterThan(0);
    });

    it('should provide detailed error information', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'invalid-email' },
      ];

      const result = await validationService.validateBatchContacts(rows);

      expect(result.success).toBe(true);
      const error = result.data?.errors[0];
      expect(error?.row_number).toBe(1);
      expect(error?.field_name).toBe('email');
      // Service returns 'missing_required' for invalid emails that don't pass validation
      expect(error?.error_type).toBe('missing_required');
      expect(error?.error_message).toBeDefined();
    });

    it('should check for duplicates when requested', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'John2', email: 'john@example.com' }, // Duplicate
      ];

      const result = await validationService.validateBatchContacts(rows, {
        check_duplicates: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicate_count).toBeGreaterThan(0);
    });

    it('should skip duplicate check when not requested', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'John2', email: 'john@example.com' },
      ];

      const result = await validationService.validateBatchContacts(rows, {
        check_duplicates: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicate_count).toBe(0);
    });

    it('should handle large batch efficiently', async () => {
      const rows: ContactImportData[] = Array.from({ length: 1000 }, (_, i) => ({
        first_name: `User${i}`,
        email: `user${i}@example.com`,
      }));

      const startTime = Date.now();
      const result = await validationService.validateBatchContacts(rows);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1000);
      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds
    });

    it('should validate phone numbers in batch', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', phone: '+14155550123' }, // Valid
        { first_name: 'Jane', phone: 'invalid' }, // Invalid
      ];

      const result = await validationService.validateBatchContacts(rows);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1);
      expect(result.data?.error_count).toBe(1);
    });

    it('should include validation timestamp', async () => {
      const rows: ContactImportData[] = [
        { first_name: 'John', email: 'john@example.com' },
      ];

      const result = await validationService.validateBatchContacts(rows);

      expect(result.success).toBe(true);
      expect(result.data?.validated_at).toBeDefined();
      expect(new Date(result.data!.validated_at!).getTime()).toBeGreaterThan(0);
    });
  });

  describe('generateErrorReport', () => {
    it('should generate CSV error report', async () => {
      const validationResult = {
        session_id: 'test-session',
        valid_count: 1,
        error_count: 2,
        duplicate_count: 0,
        errors: [
          {
            row_number: 2,
            field_name: 'email',
            error_type: 'invalid_format',
            error_message: 'Invalid email format',
          },
          {
            row_number: 3,
            field_name: 'phone',
            error_type: 'invalid_format',
            error_message: 'Invalid phone number',
          },
        ],
        validated_at: new Date().toISOString(),
      };

      const outputPath = '/tmp/error-report.csv';
      vi.mocked(fs.writeFileSync).mockReturnValue(undefined);

      const result = await validationService.generateErrorReport(
        validationResult,
        outputPath
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe(outputPath);
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        outputPath,
        expect.stringContaining('Row Number,Field Name,Error Type,Error Message'),
        'utf-8'
      );
    });

    it('should escape CSV values properly', async () => {
      const validationResult = {
        session_id: 'test-session',
        valid_count: 0,
        error_count: 1,
        duplicate_count: 0,
        errors: [
          {
            row_number: 1,
            field_name: 'notes',
            error_type: 'invalid',
            error_message: 'Contains, comma and "quotes"',
          },
        ],
        validated_at: new Date().toISOString(),
      };

      const outputPath = '/tmp/error-report.csv';
      vi.mocked(fs.writeFileSync).mockReturnValue(undefined);

      const result = await validationService.generateErrorReport(
        validationResult,
        outputPath
      );

      expect(result.success).toBe(true);
      expect(fs.writeFileSync).toHaveBeenCalled();

      const csvContent = vi.mocked(fs.writeFileSync).mock.calls[0][1] as string;
      expect(csvContent).toContain('"Contains, comma and ""quotes"""');
    });

    it('should handle empty errors list', async () => {
      const validationResult = {
        session_id: 'test-session',
        valid_count: 10,
        error_count: 0,
        duplicate_count: 0,
        errors: [],
        validated_at: new Date().toISOString(),
      };

      const outputPath = '/tmp/error-report.csv';
      vi.mocked(fs.writeFileSync).mockReturnValue(undefined);

      const result = await validationService.generateErrorReport(
        validationResult,
        outputPath
      );

      expect(result.success).toBe(true);
      expect(fs.writeFileSync).toHaveBeenCalled();
    });

    it('should handle file write errors', async () => {
      const validationResult = {
        session_id: 'test-session',
        valid_count: 0,
        error_count: 1,
        duplicate_count: 0,
        errors: [
          {
            row_number: 1,
            field_name: 'email',
            error_type: 'invalid',
            error_message: 'Invalid',
          },
        ],
        validated_at: new Date().toISOString(),
      };

      vi.mocked(fs.writeFileSync).mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const result = await validationService.generateErrorReport(
        validationResult,
        '/readonly/error-report.csv'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Permission denied');
    });
  });

  describe('validateContact', () => {
    it('should validate single contact', async () => {
      const data: ContactImportData = {
        first_name: 'John',
        email: 'john@example.com',
      };

      const result = await validationService.validateContact(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1);
    });

    it('should reject invalid single contact', async () => {
      const data: ContactImportData = {
        email: 'invalid-email',
      };

      const result = await validationService.validateContact(data);

      expect(result.success).toBe(true);
      expect(result.data?.error_count).toBeGreaterThan(0);
    });
  });

  describe('Edge Cases', () => {
    it('should handle contact with all fields populated', async () => {
      const data: ContactImportData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+14155550123',
        company: 'Acme Corp',
        job_title: 'Engineer',
        notes: 'Important contact',
      };

      const result = await validationService.validateBatchContacts([data]);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1);
    });

    it('should handle whitespace-only values', async () => {
      const data: ContactImportData = {
        first_name: '   ',
        email: '  ',
      };

      const result = await validationService.validateBatchContacts([data]);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(0);
    });

    it('should handle special characters in names', async () => {
      const data: ContactImportData = {
        first_name: "O'Brien",
        last_name: 'José-María',
        email: 'test@example.com',
      };

      const result = await validationService.validateBatchContacts([data]);

      expect(result.success).toBe(true);
      expect(result.data?.valid_count).toBe(1);
    });

    it('should handle very long field values', async () => {
      const data: ContactImportData = {
        first_name: 'A'.repeat(1000),
        email: 'test@example.com',
      };

      const result = await validationService.validateBatchContacts([data]);

      expect(result.success).toBe(true);
      // Should still validate (no length limit in validation service)
    });
  });
});

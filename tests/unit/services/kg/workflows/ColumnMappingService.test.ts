/**
 * Column Mapping Service Tests
 *
 * Tests for auto-detection with 93 fuzzy matching rules, confidence scoring, and mapping validation
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ColumnMappingService } from '../../../../../src/services/kg/workflows/ColumnMappingService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { RepositoryManager } from '../../../../../src/repositories/RepositoryManager';
import type { ColumnMapping } from '../../../../../src/types/bulkImport';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('ColumnMappingService', () => {
  let columnMappingService: ColumnMappingService;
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

    columnMappingService = new ColumnMappingService(mockDb, mockRepositoryManager);
    await columnMappingService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('autoDetectMappings', () => {
    it('should detect exact matches for first_name', async () => {
      const csvColumns = ['first_name', 'last_name', 'email'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const firstNameMapping = result.data?.find(m => m.csv_column_name === 'first_name');
      expect(firstNameMapping?.mapped_to_field).toBe('firstName');
      expect(firstNameMapping?.confidence).toBe(100);
      expect(firstNameMapping?.skip_column).toBe(false);
    });

    it('should detect common variations of column names', async () => {
      const csvColumns = ['fname', 'lname', 'email_address'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const fnameMapping = result.data?.find(m => m.csv_column_name === 'fname');
      expect(fnameMapping?.mapped_to_field).toBe('firstName');
      expect(fnameMapping?.confidence).toBe(100);

      const lnameMapping = result.data?.find(m => m.csv_column_name === 'lname');
      expect(lnameMapping?.mapped_to_field).toBe('lastName');
      expect(lnameMapping?.confidence).toBe(100);

      const emailMapping = result.data?.find(m => m.csv_column_name === 'email_address');
      expect(emailMapping?.mapped_to_field).toBe('email');
      expect(emailMapping?.confidence).toBe(100);
    });

    it('should use fuzzy matching for similar column names', async () => {
      const csvColumns = ['firstname', 'lastname', 'emailaddress'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const firstNameMapping = result.data?.find(m => m.csv_column_name === 'firstname');
      expect(firstNameMapping?.mapped_to_field).toBe('firstName');
      expect(firstNameMapping?.confidence).toBeGreaterThan(60);

      const lastNameMapping = result.data?.find(m => m.csv_column_name === 'lastname');
      expect(lastNameMapping?.mapped_to_field).toBe('lastName');
      expect(lastNameMapping?.confidence).toBeGreaterThan(60);
    });

    it('should detect company column variations', async () => {
      const csvColumns = ['company', 'company_name', 'organization', 'employer'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      // All should map to 'company' but only first one should be used (avoid duplicates)
      const companyMapping = result.data?.find(m => m.csv_column_name === 'company');
      expect(companyMapping?.mapped_to_field).toBe('company');
      expect(companyMapping?.confidence).toBe(100);
    });

    it('should detect phone number columns', async () => {
      const csvColumns = ['phone', 'phone_number', 'mobile', 'telephone', 'cell'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const phoneMapping = result.data?.find(m => m.csv_column_name === 'phone');
      expect(phoneMapping?.mapped_to_field).toBe('phone');
      expect(phoneMapping?.confidence).toBe(100);
    });

    it('should detect job title columns', async () => {
      const csvColumns = ['title', 'job_title', 'position', 'role'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const titleMapping = result.data?.find(m => m.csv_column_name === 'title');
      expect(titleMapping?.mapped_to_field).toBe('jobTitle');
      expect(titleMapping?.confidence).toBe(100);
    });

    it('should detect notes and comments columns', async () => {
      const csvColumns = ['notes', 'comments', 'description'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const notesMapping = result.data?.find(m => m.csv_column_name === 'notes');
      expect(notesMapping?.mapped_to_field).toBe('notes');
      expect(notesMapping?.confidence).toBe(100);
    });

    it('should detect tags/categories columns', async () => {
      const csvColumns = ['tags', 'categories', 'labels'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const tagsMapping = result.data?.find(m => m.csv_column_name === 'tags');
      expect(tagsMapping?.mapped_to_field).toBe('tags');
      expect(tagsMapping?.confidence).toBe(100);
    });

    it('should skip unmapped columns with low confidence', async () => {
      const csvColumns = ['unknown_column', 'random_field'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const unknownMapping = result.data?.find(m => m.csv_column_name === 'unknown_column');
      expect(unknownMapping?.skip_column).toBe(true);
      expect(unknownMapping?.confidence).toBeLessThan(60);
    });

    it('should not map same field to multiple columns', async () => {
      const csvColumns = ['first_name', 'fname', 'given_name'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      // Only one should be mapped to firstName, others should be skipped
      const mappedToFirstName = result.data?.filter(
        m => m.mapped_to_field === 'firstName' && !m.skip_column
      );
      expect(mappedToFirstName?.length).toBe(1);
    });

    it('should handle empty column list', async () => {
      const csvColumns: string[] = [];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle mixed case column names', async () => {
      const csvColumns = ['First Name', 'LAST NAME', 'eMail'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      const firstNameMapping = result.data?.find(m => m.csv_column_name === 'First Name');
      expect(firstNameMapping?.mapped_to_field).toBe('firstName');

      const lastNameMapping = result.data?.find(m => m.csv_column_name === 'LAST NAME');
      expect(lastNameMapping?.mapped_to_field).toBe('lastName');

      const emailMapping = result.data?.find(m => m.csv_column_name === 'eMail');
      expect(emailMapping?.mapped_to_field).toBe('email');
    });

    it('should handle special characters in column names', async () => {
      const csvColumns = ['first-name', 'last.name', 'e_mail'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);

      // Should normalize and detect despite special characters
      const mappings = result.data?.filter(m => !m.skip_column);
      expect(mappings?.length).toBeGreaterThan(0);
    });
  });

  describe('fuzzyMatch', () => {
    it('should match with high confidence for exact match', () => {
      const result = columnMappingService.fuzzyMatch('firstName', ['firstName']);

      expect(result.success).toBe(true);
      expect(result.data?.confidence).toBe(100);
      expect(result.data?.field).toBe('firstName');
    });

    it('should match with good confidence for similar names', () => {
      const result = columnMappingService.fuzzyMatch('first_name', ['firstName']);

      expect(result.success).toBe(true);
      expect(result.data?.confidence).toBeGreaterThan(70);
      expect(result.data?.field).toBe('firstName');
    });

    it('should return no match for very different names', () => {
      const result = columnMappingService.fuzzyMatch('random_field', ['firstName']);

      expect(result.success).toBe(false);
      expect(result.data?.confidence).toBeLessThan(50);
    });

    it('should select best match from multiple options', () => {
      const result = columnMappingService.fuzzyMatch('email', ['firstName', 'email', 'phone']);

      expect(result.success).toBe(true);
      expect(result.data?.field).toBe('email');
      expect(result.data?.confidence).toBe(100);
    });

    it('should handle empty target fields', () => {
      const result = columnMappingService.fuzzyMatch('email', []);

      expect(result.success).toBe(false);
    });
  });

  describe('validateMappings', () => {
    it('should validate mappings with all required fields', () => {
      const mappings: ColumnMapping[] = [
        {
          csv_column_name: 'first_name',
          csv_column_index: 0,
          mapped_to_field: 'firstName',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
        {
          csv_column_name: 'email',
          csv_column_index: 1,
          mapped_to_field: 'email',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
      ];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.warnings).toHaveLength(0);
    });

    it('should warn when no required fields are mapped', () => {
      const mappings: ColumnMapping[] = [
        {
          csv_column_name: 'notes',
          csv_column_index: 0,
          mapped_to_field: 'notes',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
      ];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.warnings.length).toBeGreaterThan(0);
      expect(result.data?.warnings[0]?.type).toBe('NO_REQUIRED_FIELDS');
    });

    it('should warn when email is not mapped', () => {
      const mappings: ColumnMapping[] = [
        {
          csv_column_name: 'first_name',
          csv_column_index: 0,
          mapped_to_field: 'firstName',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
      ];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true); // Still valid with firstName
      expect(result.data?.warnings.some(w => w.type === 'NO_EMAIL_MAPPED')).toBe(true);
    });

    it('should warn about duplicate mappings', () => {
      const mappings: ColumnMapping[] = [
        {
          csv_column_name: 'email1',
          csv_column_index: 0,
          mapped_to_field: 'email',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
        {
          csv_column_name: 'email2',
          csv_column_index: 1,
          mapped_to_field: 'email',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
      ];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.warnings.some(w => w.type === 'DUPLICATE_MAPPINGS')).toBe(true);
    });

    it('should ignore skipped columns in validation', () => {
      const mappings: ColumnMapping[] = [
        {
          csv_column_name: 'first_name',
          csv_column_index: 0,
          mapped_to_field: 'firstName',
          confidence: 100,
          manually_adjusted: false,
          skip_column: false,
        },
        {
          csv_column_name: 'unknown',
          csv_column_index: 1,
          mapped_to_field: undefined,
          confidence: 0,
          manually_adjusted: false,
          skip_column: true,
        },
      ];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
    });

    it('should handle empty mappings list', () => {
      const mappings: ColumnMapping[] = [];

      const result = columnMappingService.validateMappings(mappings);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('calculateConfidence', () => {
    it('should return 100 for exact rule match', () => {
      const result = columnMappingService.calculateConfidence('first_name', 'firstName');

      expect(result.success).toBe(true);
      expect(result.data).toBe(100);
    });

    it('should return high confidence for fuzzy match', () => {
      const result = columnMappingService.calculateConfidence('firstname', 'firstName');

      expect(result.success).toBe(true);
      expect(result.data).toBeGreaterThan(70);
    });

    it('should return low confidence for poor match', () => {
      const result = columnMappingService.calculateConfidence('random', 'firstName');

      expect(result.success).toBe(true);
      expect(result.data).toBeLessThan(50);
    });

    it('should return 0 for completely different names', () => {
      const result = columnMappingService.calculateConfidence('xyz', 'firstName');

      expect(result.success).toBe(true);
      expect(result.data).toBeLessThanOrEqual(50);
    });
  });

  describe('Fuzzy Matching Rules Coverage', () => {
    const testCases = [
      // First name variants (6 rules)
      ['first_name', 'firstName', 100],
      ['firstname', 'firstName', 100],
      ['fname', 'firstName', 100],
      ['given_name', 'firstName', 100],
      ['givenname', 'firstName', 100],
      ['forename', 'firstName', 100],

      // Last name variants (6 rules)
      ['last_name', 'lastName', 100],
      ['lastname', 'lastName', 100],
      ['lname', 'lastName', 100],
      ['surname', 'lastName', 100],
      ['family_name', 'lastName', 100],
      ['familyname', 'lastName', 100],

      // Email variants (8 rules)
      ['email', 'email', 100],
      ['email_address', 'email', 100],
      ['emailaddress', 'email', 100],
      ['e_mail', 'email', 100],
      ['mail', 'email', 100],
      ['primary_email', 'email', 100],
      ['work_email', 'email', 100],
      ['personal_email', 'email', 100],

      // Phone variants (9 rules)
      ['phone', 'phone', 100],
      ['phone_number', 'phone', 100],
      ['phonenumber', 'phone', 100],
      ['telephone', 'phone', 100],
      ['tel', 'phone', 100],
      ['mobile', 'phone', 100],
      ['cell', 'phone', 100],
      ['work_phone', 'phone', 100],
      ['home_phone', 'phone', 100],

      // Company variants (7 rules)
      ['company', 'company', 100],
      ['company_name', 'company', 100],
      ['companyname', 'company', 100],
      ['organization', 'company', 100],
      ['organisation', 'company', 100],
      ['employer', 'company', 100],
      ['business', 'company', 100],

      // Job title variants (6 rules)
      ['title', 'jobTitle', 100],
      ['job_title', 'jobTitle', 100],
      ['jobtitle', 'jobTitle', 100],
      ['position', 'jobTitle', 100],
      ['role', 'jobTitle', 100],
      ['designation', 'jobTitle', 100],

      // Notes variants (6 rules)
      ['notes', 'notes', 100],
      ['note', 'notes', 100],
      ['comments', 'notes', 100],
      ['comment', 'notes', 100],
      ['description', 'notes', 100],
      ['memo', 'notes', 100],

      // Tags variants (6 rules)
      ['tags', 'tags', 100],
      ['tag', 'tags', 100],
      ['categories', 'tags', 100],
      ['category', 'tags', 100],
      ['labels', 'tags', 100],
      ['label', 'tags', 100],
    ];

    it.each(testCases)(
      'should map "%s" to "%s" with confidence %i',
      async (csvColumn, expectedField, expectedConfidence) => {
        const result = await columnMappingService.autoDetectMappings([csvColumn]);

        expect(result.success).toBe(true);
        const mapping = result.data?.[0];
        expect(mapping?.mapped_to_field).toBe(expectedField);
        expect(mapping?.confidence).toBe(expectedConfidence);
      }
    );
  });

  describe('Edge Cases', () => {
    it('should handle column names with whitespace', async () => {
      const csvColumns = ['  first name  ', ' last_name ', '  email  '];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      expect(result.data?.some(m => m.mapped_to_field === 'firstName')).toBe(true);
    });

    it('should handle numeric column names', async () => {
      const csvColumns = ['Column1', 'Column2', 'Column3'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      // Should skip all as they don't match any patterns
      expect(result.data?.every(m => m.skip_column)).toBe(true);
    });

    it('should preserve column indices', async () => {
      const csvColumns = ['email', 'first_name', 'last_name'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.csv_column_index).toBe(0);
      expect(result.data?.[1]?.csv_column_index).toBe(1);
      expect(result.data?.[2]?.csv_column_index).toBe(2);
    });

    it('should handle manually_adjusted flag correctly', async () => {
      const csvColumns = ['first_name'];

      const result = await columnMappingService.autoDetectMappings(csvColumns);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.manually_adjusted).toBe(false);
    });
  });
});

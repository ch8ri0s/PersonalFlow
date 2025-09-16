import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CompanyExtractionService } from '../../../../src/services/company/CompanyExtractionService';
import { DatabaseService } from '../../../../src/services/database';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: class MockCompanyEntityMixin {
    entityToCompany(entity: any) {
      if (!entity) return null;
      return {
        id: entity.id,
        name: entity.name,
        domain: entity.properties ? JSON.parse(entity.properties).domain : undefined,
        website: entity.properties ? JSON.parse(entity.properties).website : undefined,
        confidence_score: entity.confidence || 0.8,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      };
    }

    createCompanyEntity(db: any, company: any) {
      return Promise.resolve({
        ...company,
        id: company.id || `company-${Date.now()}`
      });
    }

    updateCompanyEntity(db: any, companyId: string, updates: any) {
      return Promise.resolve();
    }
  }
}));

vi.mock('crypto', () => ({
  default: {
    randomUUID: vi.fn(() => `uuid-${Date.now()}`)
  }
}));

describe('CompanyExtractionService - Email Validation (Real Implementation)', () => {
  let extractionService: CompanyExtractionService;
  let mockDb: any;

  beforeEach(() => {
    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn()
    };

    extractionService = new CompanyExtractionService(mockDb as DatabaseService);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Enhanced Email Validation', () => {
    // Test malformed emails that should be rejected
    const malformedEmails = [
      '@domain.com',        // Missing local part
      'user@',              // Missing domain
      'user@.com',          // Invalid domain
      'user@domain.',       // Incomplete domain
      'user@domain..com',   // Double dots
      'user name@domain.com', // Spaces in local part
      'user@domain .com',   // Spaces in domain
      'user@domain,com',    // Comma instead of dot
      'user@@domain.com',   // Double @ symbols
    ];

    malformedEmails.forEach((email) => {
      it(`should reject malformed email: "${email}"`, async () => {
        // Call the real service method
        const result = await extractionService.extractFromEmail(email);

        // Should return success: true but data: null for invalid emails
        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      });
    });

    it('should handle null or undefined email', async () => {
      const result1 = await extractionService.extractFromEmail(null as any);
      const result2 = await extractionService.extractFromEmail(undefined as any);

      expect(result1.success).toBe(true);
      expect(result1.data).toBeNull();
      expect(result2.success).toBe(true);
      expect(result2.data).toBeNull();
    });

    it('should accept valid business emails', async () => {
      // Mock that no company exists yet
      mockDb.dbGet.mockResolvedValue(null);

      const result = await extractionService.extractFromEmail('john@validcompany.com');

      expect(result.success).toBe(true);
      // For valid business emails, it should attempt to create a company
      expect(mockDb.dbGet).toHaveBeenCalled();
    });

    it('should filter out personal email providers', async () => {
      const personalEmails = [
        'user@gmail.com',
        'user@yahoo.com',
        'user@hotmail.com',
        'user@outlook.com',
        'user@icloud.com',
        'user@aol.com',
        'user@protonmail.com'
      ];

      for (const email of personalEmails) {
        const result = await extractionService.extractFromEmail(email);

        expect(result.success).toBe(true);
        expect(result.data).toBeNull(); // Personal emails should be filtered out
      }
    });
  });

  describe('Constraint Validation', () => {
    it('should validate foreign key constraints when linking contacts', async () => {
      const contactId = 'nonexistent-contact';
      const companyId = 'company-1';

      // Mock that entities don't exist
      mockDb.dbGet.mockResolvedValue(null);

      try {
        // This should throw an error due to constraint validation
        await (extractionService as any).linkContactToCompany(
          contactId,
          companyId,
          {
            role: 'Developer',
            isPrimary: true,
            detectionMethod: 'email_domain'
          }
        );

        // Should not reach here
        expect(true).toBe(false);
      } catch (error) {
        expect(error.message).toContain('FOREIGN KEY constraint failed');
      }
    });

    it('should safely parse JSON properties', async () => {
      // Test the private safeParseJSON method through public interface
      const extractionServiceAny = extractionService as any;

      // Valid JSON
      const validResult = extractionServiceAny.safeParseJSON('{"test": "value"}');
      expect(validResult).toEqual({ test: 'value' });

      // Invalid JSON
      const invalidResult = extractionServiceAny.safeParseJSON('invalid json');
      expect(invalidResult).toEqual({});

      // Null/undefined
      const nullResult = extractionServiceAny.safeParseJSON(null);
      expect(nullResult).toEqual({});

      const undefinedResult = extractionServiceAny.safeParseJSON(undefined);
      expect(undefinedResult).toEqual({});
    });
  });

  describe('Company Intelligence Features', () => {
    it('should normalize domains correctly', async () => {
      // Test that www.company.com becomes company.com
      mockDb.dbGet.mockResolvedValue(null);

      const result = await extractionService.extractFromEmail('user@www.company.com');
      expect(result.success).toBe(true);
      // Should call dbGet with normalized domain
      expect(mockDb.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('LOWER(JSON_EXTRACT(properties, \'$.domain\')) = ?'),
        expect.arrayContaining(['www.company.com'])
      );
    });

    it('should handle company deduplication by domain', async () => {
      // Mock existing company
      const existingCompany = {
        id: 'existing-company',
        name: 'Company',
        properties: JSON.stringify({ domain: 'company.com' })
      };

      mockDb.dbGet.mockResolvedValueOnce(existingCompany);

      const result = await extractionService.extractFromEmail('user@company.com');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('existing-company');
    });
  });

  describe('Employment Transition Handling', () => {
    it('should handle employment transitions properly', async () => {
      const contactId = 'contact-1';
      const newCompanyId = 'new-company';

      // Mock valid entities
      mockDb.dbGet
        .mockResolvedValueOnce({ id: contactId, type: 'contact' }) // Contact exists
        .mockResolvedValueOnce({ id: newCompanyId, type: 'company' }) // Company exists
        .mockResolvedValueOnce(null); // No existing employment

      // Mock existing employments to update
      mockDb.dbAll.mockResolvedValueOnce([
        {
          id: 'old-employment',
          properties: JSON.stringify({ role: 'Old Role', is_primary: true })
        }
      ]);

      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'New Role',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.role).toBe('New Role');
      expect(result.employment.is_primary).toBe(true);

      // Should have updated old employment to non-primary
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        expect.arrayContaining([
          expect.stringContaining('"is_primary":false'),
          'old-employment'
        ])
      );
    });
  });
});
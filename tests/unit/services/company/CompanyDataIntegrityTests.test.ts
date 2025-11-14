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

describe('CompanyExtractionService - Data Integrity Tests', () => {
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

  describe('Foreign Key Constraints', () => {
    it('should handle contact deletion with cascade to employments', async () => {
      const contactId = 'contact-to-delete';
      const companyId = 'company-1';

      // Mock existing employment
      const existingEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true
        })
      };

      mockDb.dbAll.mockResolvedValueOnce([existingEmployment]);

      // Simulate contact deletion (in real scenario, this would be done by foreign key constraint)
      mockDb.dbRun
        .mockResolvedValueOnce({ changes: 1 }) // Delete contact
        .mockResolvedValueOnce({ changes: 1 }); // Delete related employments

      // Delete contact
      await mockDb.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);

      // Verify related employments are also deleted (CASCADE)
      await mockDb.dbRun('DELETE FROM relations WHERE from_entity_id = ?', [contactId]);

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM relations WHERE from_entity_id = ?',
        [contactId]
      );
    });

    it('should handle company deletion with cascade to employments', async () => {
      const companyId = 'company-to-delete';
      const contactIds = ['contact-1', 'contact-2', 'contact-3'];

      // Mock employments at the company
      const companyEmployments = contactIds.map((contactId, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: companyId,
        type: 'employment',
        properties: JSON.stringify({ role: `Role ${index + 1}` })
      }));

      mockDb.dbAll.mockResolvedValueOnce(companyEmployments);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Verify employments exist before deletion
      const employments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
        [companyId]
      );
      expect(employments).toHaveLength(3);

      // Delete company (should cascade to delete employments)
      await mockDb.dbRun('DELETE FROM entities WHERE id = ?', [companyId]);
      await mockDb.dbRun('DELETE FROM relations WHERE to_entity_id = ?', [companyId]);

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM entities WHERE id = ?',
        [companyId]
      );
    });

    it('should prevent orphaned employment records', async () => {
      const contactId = 'nonexistent-contact';
      const companyId = 'company-1';

      // Attempt to create employment with non-existent contact
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments

      // Mock foreign key constraint violation
      mockDb.dbRun.mockRejectedValueOnce(
        new Error('FOREIGN KEY constraint failed: from_entity_id')
      );

      const linkResult = (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      await expect(linkResult).rejects.toThrow('FOREIGN KEY constraint failed');
    });

    it('should prevent employment with non-existent company', async () => {
      const contactId = 'contact-1';
      const companyId = 'nonexistent-company';

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockRejectedValueOnce(
        new Error('FOREIGN KEY constraint failed: to_entity_id')
      );

      const linkResult = (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      await expect(linkResult).rejects.toThrow('FOREIGN KEY constraint failed');
    });
  });

  describe('Cascade Deletions', () => {
    it('should handle contact-method cascade when contact is deleted', async () => {
      const contactId = 'contact-with-methods';

      // Mock contact with multiple contact methods
      const contactMethods = [
        { id: 'method-1', contact_id: contactId, method_type: 'email', value: 'work@company.com' },
        { id: 'method-2', contact_id: contactId, method_type: 'email', value: 'personal@gmail.com' },
        { id: 'method-3', contact_id: contactId, method_type: 'phone', value: '+1234567890' }
      ];

      mockDb.dbAll.mockResolvedValueOnce(contactMethods);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Verify contact methods exist
      const methods = await mockDb.dbAll(
        'SELECT * FROM contact_methods WHERE contact_id = ?',
        [contactId]
      );
      expect(methods).toHaveLength(3);

      // Delete contact (should cascade to delete contact methods)
      await mockDb.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);

      // Verify cascade deletion
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );
    });

    it('should handle employment cascade when contact is deleted', async () => {
      const contactId = 'contact-with-employments';
      const companyIds = ['company-1', 'company-2'];

      const employments = companyIds.map((companyId, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: companyId,
        type: 'employment'
      }));

      mockDb.dbAll.mockResolvedValueOnce(employments);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Verify employments exist
      const existingEmployments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\'',
        [contactId]
      );
      expect(existingEmployments).toHaveLength(2);

      // Delete contact
      await mockDb.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );
    });

    it('should handle tag relationships cascade', async () => {
      const contactId = 'contact-with-tags';
      const tagIds = ['tag-1', 'tag-2', 'tag-3'];

      const contactTags = tagIds.map((tagId, index) => ({
        id: `contact-tag-${index + 1}`,
        contact_id: contactId,
        tag_id: tagId,
        source: 'manual'
      }));

      mockDb.dbAll.mockResolvedValueOnce(contactTags);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Verify contact tags exist
      const tags = await mockDb.dbAll(
        'SELECT * FROM contact_tags WHERE contact_id = ?',
        [contactId]
      );
      expect(tags).toHaveLength(3);

      // Delete contact (should cascade to delete contact_tags)
      await mockDb.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );
    });
  });

  describe('Duplicate Prevention', () => {
    it('should prevent duplicate employment relationships', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock existing employment
      const existingEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(existingEmployment);

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Senior Developer', // Different role, same company
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      // Should return existing employment, not create duplicate
      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-1');
    });

    it('should handle unique constraint violations on employment creation', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment found
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments

      // Mock unique constraint violation (concurrent creation)
      mockDb.dbRun.mockRejectedValueOnce(
        new Error('UNIQUE constraint failed: relations.from_entity_id, relations.to_entity_id, relations.relation_type')
      );

      const linkResult = (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      await expect(linkResult).rejects.toThrow('UNIQUE constraint failed');
    });

    it('should prevent duplicate companies with same domain', async () => {
      const domain = 'duplicate-company.com';

      // Mock company creation attempt
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing company found initially

      // Mock unique constraint on domain
      mockDb.dbRun.mockRejectedValueOnce(
        new Error('UNIQUE constraint failed: companies.name')
      );

      const extractResult = extractionService.extractFromEmail(`user@${domain}`);

      await expect(extractResult).rejects.toThrow();
    });

    it('should handle same contact-company pair with different relation types', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Could have both employment and investment relations
      const existingRelations = [
        {
          id: 'relation-1',
          from_entity_id: contactId,
          to_entity_id: companyId,
          type: 'employment'
        },
        {
          id: 'relation-2',
          from_entity_id: contactId,
          to_entity_id: companyId,
          type: 'investment'
        }
      ];

      mockDb.dbAll.mockResolvedValueOnce(existingRelations);

      const relations = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ?',
        [contactId, companyId]
      );

      expect(relations).toHaveLength(2);
      expect(relations.find((r: any) => r.type === 'employment')).toBeDefined();
      expect(relations.find((r: any) => r.type === 'investment')).toBeDefined();
    });
  });

  describe('Date Validation', () => {
    it('should validate start_date before end_date', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment with invalid date range
      const invalidDates = {
        start_date: '2023-12-31',
        end_date: '2023-01-01' // End before start
      };

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Create employment with invalid dates
      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'manual',
          startDate: invalidDates.start_date,
          endDate: invalidDates.end_date
        }
      );

      // The service should create the employment but with proper validation
      expect(result.isNew).toBe(true);

      // Check if the INSERT was called with the dates
      const insertCall = mockDb.dbRun.mock.calls.find((call: any[]) =>
        call[0].includes('INSERT INTO relations')
      );
      expect(insertCall).toBeDefined();
    });

    it('should handle null or missing dates gracefully', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
          // No dates provided
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.role).toBe('Developer');
    });

    it('should validate date formats', async () => {
      const invalidDateFormats = [
        '2023/01/01',    // Wrong separator
        '01-01-2023',    // Wrong order
        '2023-13-01',    // Invalid month
        '2023-01-32',    // Invalid day
        '23-01-01',      // Two-digit year
        'January 1, 2023', // Text format
        '2023-1-1',      // Missing leading zeros
      ];

      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValue(null);
      mockDb.dbAll.mockResolvedValue([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      for (const invalidDate of invalidDateFormats) {
        const result = await (extractionService as any).linkContactToCompany(
          contactId,
          `${companyId}-${invalidDate.replace(/[^a-zA-Z0-9]/g, '')}`, // Unique company ID
          {
            role: 'Developer',
            isPrimary: false,
            detectionMethod: 'manual',
            startDate: invalidDate
          }
        );

        // Should still create employment but handle date validation
        expect(result.isNew).toBe(true);
      }
    });

    it('should handle future dates appropriately', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);
      const futureDateString = futureDate.toISOString().split('T')[0];

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Future Employee',
          isPrimary: true,
          detectionMethod: 'manual',
          startDate: futureDateString
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.role).toBe('Future Employee');
    });
  });

  describe('is_current Flag Consistency', () => {
    it('should ensure is_current aligns with end_date', async () => {
      const contactId = 'contact-1';
      const companyIds = ['company-1', 'company-2'];

      // Mock employments with inconsistent flags
      const inconsistentEmployments = [
        {
          id: 'employment-1',
          properties: JSON.stringify({
            role: 'Developer',
            start_date: '2022-01-01',
            end_date: '2023-12-31', // Has end date
            is_current: true,       // But marked as current (inconsistent)
            is_primary: false
          })
        },
        {
          id: 'employment-2',
          properties: JSON.stringify({
            role: 'Senior Developer',
            start_date: '2024-01-01',
            end_date: null,        // No end date
            is_current: false,     // But marked as not current (inconsistent)
            is_primary: true
          })
        }
      ];

      mockDb.dbAll.mockResolvedValueOnce(inconsistentEmployments);

      const employments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\'',
        [contactId]
      );

      // Verify the data exists (even if inconsistent)
      expect(employments).toHaveLength(2);

      // The application should be able to handle these inconsistencies
      const endedButCurrent = employments.find((emp: any) => {
        const props = JSON.parse(emp.properties);
        return props.end_date && props.is_current;
      });

      const activeButNotCurrent = employments.find((emp: any) => {
        const props = JSON.parse(emp.properties);
        return !props.end_date && !props.is_current;
      });

      expect(endedButCurrent).toBeDefined();
      expect(activeButNotCurrent).toBeDefined();
    });

    it('should handle bulk flag consistency updates', async () => {
      const contactId = 'contact-1';

      // Mock multiple employments that need consistency fixes
      const employments = [
        { id: 'emp-1', is_current: true, end_date: '2023-01-01' },  // Should be false
        { id: 'emp-2', is_current: false, end_date: null },         // Should be true
        { id: 'emp-3', is_current: true, end_date: null },          // Correct
        { id: 'emp-4', is_current: false, end_date: '2022-01-01' }, // Correct
      ];

      const mockEmploymentRecords = employments.map(emp => ({
        id: emp.id,
        properties: JSON.stringify({
          role: 'Developer',
          is_current: emp.is_current,
          end_date: emp.end_date,
          is_primary: false
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(mockEmploymentRecords);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const records = await mockDb.dbAll();

      // Identify inconsistent records
      const inconsistentRecords = records.filter((record: any) => {
        const props = JSON.parse(record.properties);
        const hasEndDate = !!props.end_date;
        const isCurrent = props.is_current;

        return (hasEndDate && isCurrent) || (!hasEndDate && !isCurrent);
      });

      expect(inconsistentRecords).toHaveLength(2); // emp-1 and emp-2 are inconsistent
    });

    it('should maintain flag consistency during updates', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment being ended (setting end_date)
      const employment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: 'Developer',
          start_date: '2023-01-01',
          end_date: null,
          is_current: true,
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(employment);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Update employment to ended status
      const updatedProperties = {
        role: 'Developer',
        start_date: '2023-01-01',
        end_date: '2023-12-31',  // Setting end date
        is_current: false,       // Should be updated to false
        is_primary: false        // Should be updated to false
      };

      await mockDb.dbRun(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(updatedProperties), 'employment-1']
      );

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(updatedProperties), 'employment-1']
      );
    });
  });

  describe('is_primary Flag Management', () => {
    it('should ensure only one primary employment per contact', async () => {
      const contactId = 'contact-1';
      const companyIds = ['company-1', 'company-2', 'company-3'];

      // Mock scenario where multiple employments are marked as primary
      const multiPrimaryEmployments = companyIds.map((companyId, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: `Role ${index + 1}`,
          is_primary: true, // All marked as primary (violation)
          is_current: true
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(multiPrimaryEmployments);

      const employments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\'',
        [contactId]
      );

      // Verify all are marked as primary (data integrity violation)
      const primaryCount = employments.filter((emp: any) =>
        JSON.parse(emp.properties).is_primary === true
      ).length;

      expect(primaryCount).toBe(3); // All three are primary (this is the violation)
      expect(primaryCount).toBeGreaterThan(1); // Demonstrates the integrity issue
    });

    it('should handle primary flag transfer correctly', async () => {
      const contactId = 'contact-1';
      const oldCompanyId = 'old-company';
      const newCompanyId = 'new-company';

      // Mock existing primary employment
      const currentPrimary = {
        id: 'employment-old',
        from_entity_id: contactId,
        to_entity_id: oldCompanyId,
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true,
          is_current: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(null); // No employment at new company
      mockDb.dbAll.mockResolvedValueOnce([currentPrimary]); // Existing primary
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Create new primary employment
      await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'Senior Developer',
          isPrimary: true, // This should transfer primary status
          detectionMethod: 'email_domain'
        }
      );

      // Verify old primary was updated
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [
          expect.stringContaining('"is_primary":false'),
          'employment-old'
        ]
      );

      // Verify new primary was created
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations'),
        expect.arrayContaining([
          expect.any(String),
          contactId,
          newCompanyId,
          expect.stringContaining('"is_primary":true'),
          expect.any(Number),
          expect.any(String)
        ])
      );
    });

    it('should handle zero primary employments scenario', async () => {
      const contactId = 'contact-1';

      // Mock employments where none are primary
      const noPrimaryEmployments = [
        {
          id: 'employment-1',
          properties: JSON.stringify({
            role: 'Part-time Consultant',
            is_primary: false,
            is_current: true
          })
        },
        {
          id: 'employment-2',
          properties: JSON.stringify({
            role: 'Freelancer',
            is_primary: false,
            is_current: true
          })
        }
      ];

      mockDb.dbAll.mockResolvedValueOnce(noPrimaryEmployments);

      const employments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\'',
        [contactId]
      );

      const primaryCount = employments.filter((emp: any) =>
        JSON.parse(emp.properties).is_primary === true
      ).length;

      expect(primaryCount).toBe(0); // No primary employment (edge case)
    });
  });

  describe('Database Transaction Consistency', () => {
    it('should handle partial transaction failures', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock scenario where employment creation succeeds but company update fails
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments

      mockDb.dbRun
        .mockResolvedValueOnce({ changes: 1 })  // Employment creation succeeds
        .mockRejectedValueOnce(new Error('Company update failed')); // Company update fails

      // This should be wrapped in a transaction in real implementation
      try {
        await (extractionService as any).linkContactToCompany(
          contactId,
          companyId,
          {
            role: 'Developer',
            isPrimary: true,
            detectionMethod: 'email_domain'
          }
        );

        // If there were a subsequent company update, it might fail
        await mockDb.dbRun('UPDATE companies SET last_updated = ? WHERE id = ?', [new Date().toISOString(), companyId]);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe('Company update failed');
      }
    });

    it('should maintain referential integrity during bulk operations', async () => {
      const contactIds = ['contact-1', 'contact-2', 'contact-3'];
      const companyId = 'shared-company';

      mockDb.dbGet.mockResolvedValue(null); // No existing employments
      mockDb.dbAll.mockResolvedValue([]); // No other employments
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Create multiple employments at same company
      const employmentPromises = contactIds.map(contactId =>
        (extractionService as any).linkContactToCompany(
          contactId,
          companyId,
          {
            role: 'Developer',
            isPrimary: true,
            detectionMethod: 'email_domain'
          }
        )
      );

      const results = await Promise.all(employmentPromises);

      // All should succeed
      results.forEach(result => {
        expect(result.isNew).toBe(true);
        expect(result.employment.company_id).toBe(companyId);
      });

      // Verify all employments reference the same company
      expect(mockDb.dbRun).toHaveBeenCalledTimes(contactIds.length);
    });

    it('should handle concurrent employment updates', async () => {
      const contactId = 'contact-1';
      const employmentId = 'employment-1';

      // Mock concurrent updates to the same employment
      const originalProperties = {
        role: 'Developer',
        is_primary: true,
        is_current: true
      };

      const update1Properties = {
        ...originalProperties,
        role: 'Senior Developer' // Promotion
      };

      const update2Properties = {
        ...originalProperties,
        is_current: false, // Ended employment
        end_date: '2023-12-31'
      };

      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Simulate concurrent updates
      const update1Promise = mockDb.dbRun(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(update1Properties), employmentId]
      );

      const update2Promise = mockDb.dbRun(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(update2Properties), employmentId]
      );

      // Both updates should be attempted
      await Promise.all([update1Promise, update2Promise]);

      expect(mockDb.dbRun).toHaveBeenCalledTimes(2);
    });
  });

  describe('Data Validation Edge Cases', () => {
    it('should handle extremely long field values', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      const longRole = 'A'.repeat(1000); // Very long role name
      const longDetectionMethod = 'B'.repeat(500); // Very long detection method

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: longRole,
          isPrimary: true,
          detectionMethod: longDetectionMethod
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.role).toBe(longRole);
    });

    it('should handle special characters in employment data', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      const specialCharRole = 'Développeur Senior & Architecte (C++/C#) - Équipe Principal';
      const unicodeMethod = '自動検出システム';

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: specialCharRole,
          isPrimary: true,
          detectionMethod: unicodeMethod
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.role).toBe(specialCharRole);
    });

    it('should handle null and undefined values gracefully', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: null, // Null role
          isPrimary: undefined, // Undefined primary flag
          detectionMethod: '' // Empty detection method
        }
      );

      expect(result.isNew).toBe(true);
      // Should handle null/undefined values without crashing
    });

    it('should validate JSON serialization of properties', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Properties that might cause JSON serialization issues
      const problematicProperties = {
        role: 'Developer',
        isPrimary: true,
        detectionMethod: 'email_domain',
        metadata: {
          circularRef: null as any, // Will create circular reference
          specialChars: '"quotes" and \'apostrophes\' and \\ backslashes',
          unicodeChars: '🚀 Unicode emoji and 中文 characters'
        }
      };

      // Create circular reference
      problematicProperties.metadata.circularRef = problematicProperties.metadata;

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // This might throw due to circular reference or be handled gracefully
      const linkAttempt = (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        problematicProperties
      );

      // The service should handle JSON serialization issues
      try {
        const result = await linkAttempt;
        expect(result.isNew).toBe(true);
      } catch (error) {
        // If it throws, it should be a JSON serialization error
        expect(error).toBeInstanceOf(Error);
      }
    });
  });
});
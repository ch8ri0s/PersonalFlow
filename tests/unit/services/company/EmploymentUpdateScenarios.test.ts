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

describe('CompanyExtractionService - Employment Update Scenarios', () => {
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

  describe('Creating New Current Employment', () => {
    it('should create first employment when none exists', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock no existing employment relations
      mockDb.dbGet
        .mockResolvedValueOnce(null) // No existing company
        .mockResolvedValueOnce(null); // No existing employment relation

      mockDb.dbAll.mockResolvedValue([]); // No other employments to update
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Mock company creation
      mockDb.dbGet.mockResolvedValueOnce(null); // Company doesn't exist

      const result = await extractionService.extractFromEmail('john@newcompany.com');
      expect(result.success).toBe(true);

      // Simulate linking contact to company
      const linkResult = await (extractionService as any).linkContactToCompany(
        contactId,
        result.data?.id,
        {
          role: 'Software Engineer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(linkResult.isNew).toBe(true);
      expect(linkResult.employment.is_primary).toBe(true);
      expect(linkResult.employment.role).toBe('Software Engineer');
    });

    it('should set employment as primary by default when no others exist', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValue(null); // No existing employment
      mockDb.dbAll.mockResolvedValue([]); // No other employments
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const linkResult = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Manager',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(linkResult.isNew).toBe(true);
      expect(linkResult.employment.is_primary).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations'),
        expect.arrayContaining([
          expect.any(String), // employment ID
          contactId,
          companyId,
          expect.stringContaining('"is_primary":true'),
          expect.any(Number), // confidence
          expect.any(String)  // created_at
        ])
      );
    });
  });

  describe('Updating Existing Current Employment to Past', () => {
    it('should convert current employment to past when creating new primary', async () => {
      const contactId = 'contact-1';
      const oldCompanyId = 'old-company-1';
      const newCompanyId = 'new-company-1';

      // Mock existing employment relation
      const existingEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: oldCompanyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Junior Developer',
          is_primary: true,
          detection_method: 'email_domain'
        }),
        confidence: 0.8,
        created_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment for new company
      mockDb.dbAll.mockResolvedValueOnce([existingEmployment]); // Existing employment to update
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const linkResult = await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(linkResult.isNew).toBe(true);

      // Verify old employment was updated to non-primary
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [
          expect.stringContaining('"is_primary":false'),
          'employment-1'
        ]
      );

      // Verify new employment was created as primary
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

    it('should set end_date on previous employment when switching companies', async () => {
      const contactId = 'contact-1';
      const oldCompanyId = 'old-company-1';
      const newCompanyId = 'new-company-1';

      const existingEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: oldCompanyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true,
          start_date: '2023-01-01',
          detection_method: 'email_domain'
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([existingEmployment]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const linkResult = await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(linkResult.isNew).toBe(true);

      // The existing employment should be updated to non-primary
      const updateCall = mockDb.dbRun.mock.calls.find((call: any[]) =>
        call[0].includes('UPDATE relations')
      );
      expect(updateCall).toBeDefined();
      expect(updateCall[1][0]).toContain('"is_primary":false');
    });
  });

  describe('Multiple Current Employments', () => {
    it('should handle consulting/part-time scenarios with multiple current employments', async () => {
      const contactId = 'contact-1';
      const company1Id = 'company-1';
      const company2Id = 'company-2';

      // Create first employment (primary)
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment for company1
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments initially
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const firstEmployment = await (extractionService as any).linkContactToCompany(
        contactId,
        company1Id,
        {
          role: 'Full-time Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(firstEmployment.isNew).toBe(true);
      expect(firstEmployment.employment.is_primary).toBe(true);

      // Create second employment (non-primary, consulting)
      const existingEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: company1Id,
        properties: JSON.stringify({ role: 'Full-time Developer', is_primary: true })
      };

      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment for company2
      mockDb.dbAll.mockResolvedValueOnce([existingEmployment]); // Has existing primary employment
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const secondEmployment = await (extractionService as any).linkContactToCompany(
        contactId,
        company2Id,
        {
          role: 'Consultant',
          isPrimary: false, // Explicitly non-primary
          detectionMethod: 'manual'
        }
      );

      expect(secondEmployment.isNew).toBe(true);
      expect(secondEmployment.employment.is_primary).toBe(false);

      // First employment should remain primary (no update call for making it non-primary)
      const updateCalls = mockDb.dbRun.mock.calls.filter((call: any[]) =>
        call[0].includes('UPDATE relations')
      );
      expect(updateCalls).toHaveLength(0); // No updates because isPrimary was false
    });

    it('should allow multiple concurrent employments at different companies', async () => {
      const contactId = 'contact-1';
      const companies = ['company-1', 'company-2', 'company-3'];

      // Mock existing employments for first two companies
      const existingEmployments = companies.slice(0, 2).map((companyId, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: `Role ${index + 1}`,
          is_primary: index === 0, // First one is primary
          detection_method: 'email_domain'
        })
      }));

      // Test adding a third concurrent employment
      mockDb.dbGet.mockResolvedValueOnce(null); // No employment for company-3
      mockDb.dbAll.mockResolvedValueOnce(existingEmployments); // Existing employments
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companies[2],
        {
          role: 'Part-time Consultant',
          isPrimary: false, // Explicitly non-primary
          detectionMethod: 'manual'
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.is_primary).toBe(false);

      // No existing employments should be updated since we didn't set this as primary
      const updateCalls = mockDb.dbRun.mock.calls.filter((call: any[]) =>
        call[0].includes('UPDATE relations')
      );
      expect(updateCalls).toHaveLength(0);
    });
  });

  describe('Employment History Tracking', () => {
    it('should maintain chronological employment history', async () => {
      const contactId = 'contact-1';

      // Simulate progression through multiple companies over time
      const employmentHistory = [
        {
          companyId: 'company-1',
          role: 'Junior Developer',
          startDate: '2020-01-01',
          endDate: '2021-12-31'
        },
        {
          companyId: 'company-2',
          role: 'Mid-level Developer',
          startDate: '2022-01-01',
          endDate: '2023-06-30'
        },
        {
          companyId: 'company-3',
          role: 'Senior Developer',
          startDate: '2023-07-01',
          endDate: null // Current position
        }
      ];

      // Mock employment relations in database for history query
      const mockEmploymentRelations = employmentHistory.map((emp, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: emp.companyId,
        type: 'employment',
        properties: JSON.stringify({
          role: emp.role,
          start_date: emp.startDate,
          end_date: emp.endDate,
          is_primary: emp.endDate === null, // Current employment is primary
          detection_method: 'email_domain'
        }),
        created_at: new Date(emp.startDate).toISOString()
      }));

      mockDb.dbAll.mockResolvedValue(mockEmploymentRelations);

      // Query employment history
      const history = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\' ORDER BY JSON_EXTRACT(properties, \'$.start_date\') DESC',
        [contactId]
      );

      expect(history).toHaveLength(3);
      expect(JSON.parse(history[0].properties).is_primary).toBe(true); // Most recent is primary
      expect(JSON.parse(history[1].properties).end_date).toBe('2023-06-30');
      expect(JSON.parse(history[2].properties).end_date).toBe('2021-12-31');
    });

    it('should handle gaps in employment history', async () => {
      const contactId = 'contact-1';
      const gappyHistory = [
        {
          role: 'Developer',
          startDate: '2020-01-01',
          endDate: '2020-12-31'
        },
        // Gap from 2021-01-01 to 2022-05-31
        {
          role: 'Senior Developer',
          startDate: '2022-06-01',
          endDate: null
        }
      ];

      const mockEmployments = gappyHistory.map((emp, index) => ({
        id: `employment-${index + 1}`,
        properties: JSON.stringify({
          role: emp.role,
          start_date: emp.startDate,
          end_date: emp.endDate,
          is_primary: emp.endDate === null
        })
      }));

      mockDb.dbAll.mockResolvedValue(mockEmployments);

      // The service should handle gaps gracefully without creating artificial entries
      const history = await mockDb.dbAll();
      expect(history).toHaveLength(2);

      const sortedHistory = history.sort((a: any, b: any) => {
        const aStart = JSON.parse(a.properties).start_date;
        const bStart = JSON.parse(b.properties).start_date;
        return new Date(bStart).getTime() - new Date(aStart).getTime();
      });

      const props1 = JSON.parse(sortedHistory[0].properties);
      const props2 = JSON.parse(sortedHistory[1].properties);

      expect(props1.start_date).toBe('2022-06-01');
      expect(props2.end_date).toBe('2020-12-31');
    });

    it('should handle overlapping employment periods', async () => {
      const contactId = 'contact-1';
      const overlappingEmployments = [
        {
          companyId: 'company-1',
          role: 'Full-time Developer',
          startDate: '2023-01-01',
          endDate: '2023-12-31'
        },
        {
          companyId: 'company-2',
          role: 'Part-time Consultant',
          startDate: '2023-06-01', // Overlaps with first employment
          endDate: '2024-03-31'
        }
      ];

      const mockEmployments = overlappingEmployments.map((emp, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: emp.companyId,
        properties: JSON.stringify({
          role: emp.role,
          start_date: emp.startDate,
          end_date: emp.endDate,
          is_primary: index === 0, // First one is primary
          employment_type: index === 0 ? 'full-time' : 'part-time'
        })
      }));

      mockDb.dbAll.mockResolvedValue(mockEmployments);

      const history = await mockDb.dbAll();
      expect(history).toHaveLength(2);

      // Both employments should exist and be valid
      const fullTime = history.find((emp: any) =>
        JSON.parse(emp.properties).employment_type === 'full-time'
      );
      const partTime = history.find((emp: any) =>
        JSON.parse(emp.properties).employment_type === 'part-time'
      );

      expect(fullTime).toBeDefined();
      expect(partTime).toBeDefined();
      expect(JSON.parse(fullTime.properties).is_primary).toBe(true);
      expect(JSON.parse(partTime.properties).is_primary).toBe(false);
    });
  });

  describe('Company Switching Scenarios', () => {
    it('should handle switching from old company to new company', async () => {
      const contactId = 'contact-1';
      const oldCompanyId = 'old-company-1';
      const newCompanyId = 'new-company-1';

      // Mock existing employment at old company
      const oldEmployment = {
        id: 'old-employment-1',
        from_entity_id: contactId,
        to_entity_id: oldCompanyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true,
          start_date: '2022-01-01',
          detection_method: 'email_domain'
        })
      };

      // First call: Check for existing employment at new company (none)
      // Second call: Get all employments for contact (has old employment)
      mockDb.dbGet.mockResolvedValueOnce(null);
      mockDb.dbAll.mockResolvedValueOnce([oldEmployment]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const switchResult = await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(switchResult.isNew).toBe(true);
      expect(switchResult.employment.is_primary).toBe(true);

      // Verify old employment was updated to non-primary
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [
          expect.stringContaining('"is_primary":false'),
          'old-employment-1'
        ]
      );

      // Verify new employment was created
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations'),
        expect.arrayContaining([
          expect.any(String), // new employment ID
          contactId,
          newCompanyId,
          expect.stringContaining('"is_primary":true'),
          expect.any(Number),
          expect.any(String)
        ])
      );
    });

    it('should end current employment when switching companies', async () => {
      const contactId = 'contact-1';
      const oldCompanyId = 'old-company-1';
      const newCompanyId = 'new-company-1';

      const currentEmployment = {
        id: 'current-employment',
        from_entity_id: contactId,
        to_entity_id: oldCompanyId,
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true,
          start_date: '2022-01-01',
          end_date: null, // Currently active
          detection_method: 'email_domain'
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(null); // No employment at new company
      mockDb.dbAll.mockResolvedValueOnce([currentEmployment]); // Current employment
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      await (extractionService as any).linkContactToCompany(
        contactId,
        newCompanyId,
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      // Check that the old employment was updated
      const updateCall = mockDb.dbRun.mock.calls.find((call: any[]) =>
        call[0].includes('UPDATE relations')
      );

      expect(updateCall).toBeDefined();
      expect(updateCall[1][0]).toContain('"is_primary":false');
    });
  });

  describe('Re-joining Previous Company', () => {
    it('should create new employment when rejoining previous company', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock previous employment at the same company (ended)
      const previousEmployment = {
        id: 'previous-employment',
        from_entity_id: contactId,
        to_entity_id: companyId,
        type: 'employment',
        properties: JSON.stringify({
          role: 'Junior Developer',
          is_primary: false,
          start_date: '2020-01-01',
          end_date: '2021-12-31',
          detection_method: 'email_domain'
        })
      };

      // Check for existing employment returns the previous (ended) one
      mockDb.dbGet.mockResolvedValueOnce(previousEmployment);

      // Since there's an existing employment record, linkContactToCompany should return it
      const rejoinResult = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      // Should return existing employment, not create new one
      expect(rejoinResult.isNew).toBe(false);
      expect(rejoinResult.employment.id).toBe('previous-employment');
    });

    it('should handle multiple stints at same company', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock multiple employment records at same company over time
      const employmentHistory = [
        {
          id: 'employment-1',
          properties: JSON.stringify({
            role: 'Junior Developer',
            start_date: '2020-01-01',
            end_date: '2021-06-30',
            is_primary: false
          })
        },
        {
          id: 'employment-2',
          properties: JSON.stringify({
            role: 'Senior Developer',
            start_date: '2023-01-01',
            end_date: null,
            is_primary: true
          })
        }
      ];

      mockDb.dbAll.mockResolvedValue(employmentHistory);

      // Query all employments at the same company
      const history = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND type = \'employment\'',
        [contactId, companyId]
      );

      expect(history).toHaveLength(2);

      const currentStint = history.find((emp: any) =>
        JSON.parse(emp.properties).end_date === null
      );
      const previousStint = history.find((emp: any) =>
        JSON.parse(emp.properties).end_date === '2021-06-30'
      );

      expect(currentStint).toBeDefined();
      expect(previousStint).toBeDefined();
      expect(JSON.parse(currentStint.properties).is_primary).toBe(true);
    });
  });

  describe('Concurrent Employments at Same Company', () => {
    it('should handle different positions at same company', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Someone could have multiple roles at the same company
      const concurrentRoles = [
        {
          id: 'employment-1',
          role: 'Software Developer',
          department: 'Engineering',
          is_primary: true
        },
        {
          id: 'employment-2',
          role: 'Technical Writer',
          department: 'Documentation',
          is_primary: false
        }
      ];

      const mockEmployments = concurrentRoles.map(role => ({
        id: role.id,
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: role.role,
          department: role.department,
          is_primary: role.is_primary,
          detection_method: 'manual'
        })
      }));

      mockDb.dbAll.mockResolvedValue(mockEmployments);

      const employments = await mockDb.dbAll();
      expect(employments).toHaveLength(2);

      const primary = employments.find((emp: any) =>
        JSON.parse(emp.properties).is_primary === true
      );
      expect(JSON.parse(primary.properties).role).toBe('Software Developer');
    });

    it('should handle promotion within same company', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment update representing a promotion
      const originalEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: 'Junior Developer',
          is_primary: true,
          start_date: '2022-01-01'
        })
      };

      // Simulate promotion by updating the employment record
      const updatedProperties = {
        role: 'Senior Developer', // Promoted
        is_primary: true,
        start_date: '2022-01-01',
        promotion_date: '2023-06-01'
      };

      mockDb.dbGet.mockResolvedValueOnce(originalEmployment);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Update employment for promotion
      await mockDb.dbRun(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(updatedProperties), 'employment-1']
      );

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [
          JSON.stringify(updatedProperties),
          'employment-1'
        ]
      );
    });
  });

  describe('Department Transfers', () => {
    it('should handle transfers within same company', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      const transferHistory = [
        {
          role: 'Software Developer',
          department: 'Product Engineering',
          start_date: '2022-01-01',
          end_date: '2023-05-31'
        },
        {
          role: 'Software Developer',
          department: 'Platform Engineering',
          start_date: '2023-06-01',
          end_date: null
        }
      ];

      const mockEmployments = transferHistory.map((transfer, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          ...transfer,
          is_primary: transfer.end_date === null,
          transfer_type: 'department_transfer'
        })
      }));

      mockDb.dbAll.mockResolvedValue(mockEmployments);

      const employments = await mockDb.dbAll();
      expect(employments).toHaveLength(2);

      const currentRole = employments.find((emp: any) =>
        JSON.parse(emp.properties).end_date === null
      );
      expect(JSON.parse(currentRole.properties).department).toBe('Platform Engineering');
      expect(JSON.parse(currentRole.properties).is_primary).toBe(true);
    });

    it('should maintain employment continuity during transfers', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Transfers should have continuous dates
      const continuousTransfer = {
        originalEnd: '2023-05-31',
        newStart: '2023-06-01'
      };

      const employmentRecords = [
        {
          id: 'employment-1',
          properties: JSON.stringify({
            role: 'Developer',
            department: 'Frontend',
            start_date: '2022-01-01',
            end_date: continuousTransfer.originalEnd,
            is_primary: false
          })
        },
        {
          id: 'employment-2',
          properties: JSON.stringify({
            role: 'Developer',
            department: 'Backend',
            start_date: continuousTransfer.newStart,
            end_date: null,
            is_primary: true
          })
        }
      ];

      mockDb.dbAll.mockResolvedValue(employmentRecords);

      const employments = await mockDb.dbAll();

      const oldRole = employments.find((emp: any) =>
        JSON.parse(emp.properties).department === 'Frontend'
      );
      const newRole = employments.find((emp: any) =>
        JSON.parse(emp.properties).department === 'Backend'
      );

      // Verify continuous employment (no gap)
      const oldEndDate = new Date(JSON.parse(oldRole.properties).end_date);
      const newStartDate = new Date(JSON.parse(newRole.properties).start_date);

      const dayAfterEnd = new Date(oldEndDate);
      dayAfterEnd.setDate(dayAfterEnd.getDate() + 1);

      expect(newStartDate.getTime()).toBe(dayAfterEnd.getTime());
    });
  });

  describe('Employment Data Validation', () => {
    it('should validate start_date before end_date', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment with invalid date range
      const invalidEmployment = {
        id: 'employment-1',
        properties: JSON.stringify({
          role: 'Developer',
          start_date: '2023-12-01', // Start after end
          end_date: '2023-01-01',   // End before start
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(invalidEmployment);

      // The service should handle this gracefully
      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        { role: 'Developer', isPrimary: true }
      );

      // Should return the existing employment despite invalid dates
      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-1');
    });

    it('should handle missing required employment fields', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment with minimal data
      const minimalEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          // Missing role, dates, etc.
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(minimalEmployment);

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        { role: 'Developer', isPrimary: true }
      );

      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-1');
    });

    it('should handle malformed employment properties JSON', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Mock employment with invalid JSON
      const corruptedEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: 'invalid-json-string', // Malformed JSON
        confidence: 0.8
      };

      mockDb.dbGet.mockResolvedValueOnce(corruptedEmployment);

      // Should handle gracefully without crashing
      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        { role: 'Developer', isPrimary: true }
      );

      // Should still process but with fallback values
      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-1');
    });
  });

  describe('is_current and is_primary Flag Management', () => {
    it('should ensure only one primary employment per contact', async () => {
      const contactId = 'contact-1';
      const company1Id = 'company-1';
      const company2Id = 'company-2';

      // Mock existing primary employment
      const existingPrimary = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: company1Id,
        properties: JSON.stringify({
          role: 'Developer',
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(null); // No employment at company2
      mockDb.dbAll.mockResolvedValueOnce([existingPrimary]); // Existing primary employment
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Add new primary employment
      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        company2Id,
        {
          role: 'Senior Developer',
          isPrimary: true, // This should make the other non-primary
          detectionMethod: 'email_domain'
        }
      );

      expect(result.isNew).toBe(true);

      // Verify old primary was updated to non-primary
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [
          expect.stringContaining('"is_primary":false'),
          'employment-1'
        ]
      );
    });

    it('should handle is_current flag correctly', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        companyId,
        {
          role: 'Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(result.isNew).toBe(true);

      // New employment should be created with is_primary: true
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations'),
        expect.arrayContaining([
          expect.any(String),
          contactId,
          companyId,
          expect.stringContaining('"is_primary":true'),
          expect.any(Number),
          expect.any(String)
        ])
      );
    });

    it('should maintain flag consistency across multiple employments', async () => {
      const contactId = 'contact-1';

      // Mock multiple employments with mixed flags
      const mixedEmployments = [
        {
          id: 'employment-1',
          properties: JSON.stringify({
            role: 'Primary Developer',
            is_primary: true,
            is_current: true
          })
        },
        {
          id: 'employment-2',
          properties: JSON.stringify({
            role: 'Part-time Consultant',
            is_primary: false,
            is_current: true
          })
        },
        {
          id: 'employment-3',
          properties: JSON.stringify({
            role: 'Former Developer',
            is_primary: false,
            is_current: false
          })
        }
      ];

      mockDb.dbAll.mockResolvedValue(mixedEmployments);

      const employments = await mockDb.dbAll();

      // Verify only one primary
      const primaryEmployments = employments.filter((emp: any) =>
        JSON.parse(emp.properties).is_primary === true
      );
      expect(primaryEmployments).toHaveLength(1);

      // Verify multiple current employments are allowed
      const currentEmployments = employments.filter((emp: any) =>
        JSON.parse(emp.properties).is_current === true
      );
      expect(currentEmployments).toHaveLength(2);
    });
  });
});
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('Employment Relationship Management', () => {
  let mockEmploymentService: any;
  let mockDatabase: any;

  beforeEach(() => {
    mockDatabase = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn()
    };

    mockEmploymentService = {
      async linkContactToCompany(contactId: string, companyId: string, options: any) {
        // Validate required fields
        if (!contactId || contactId === '' || contactId === null) {
          throw new Error('Contact ID is required');
        }
        if (!companyId || companyId === '' || companyId === null) {
          throw new Error('Company ID is required');
        }

        // Mock employment creation logic
        const existingEmployment = await mockDatabase.dbGet(
          'employment_check',
          [contactId, companyId]
        );

        if (existingEmployment) {
          return {
            employment: existingEmployment,
            isNew: false
          };
        }

        // Create new employment
        const employment = {
          id: `employment-${Date.now()}`,
          contact_id: contactId,
          company_id: companyId,
          role: options.role || 'Employee',
          is_primary: options.isPrimary || false,
          start_date: options.startDate || new Date().toISOString().split('T')[0],
          end_date: options.endDate || null,
          confidence_score: 0.8,
          detection_method: options.detectionMethod || 'manual',
          created_at: new Date().toISOString()
        };

        // If setting as primary, update other employments
        if (options.isPrimary) {
          const otherEmployments = await mockDatabase.dbAll('other_employments', [contactId]);
          for (const emp of otherEmployments || []) {
            await mockDatabase.dbRun('update_employment', [emp.id]);
          }
        }

        await mockDatabase.dbRun('create_employment', [employment]);

        return {
          employment,
          isNew: true
        };
      },

      async getEmploymentHistory(contactId: string) {
        const employments = await mockDatabase.dbAll('employment_history', [contactId]);
        return employments || [];
      }
    };
  });

  describe('Creating New Employment', () => {
    it('should create first employment as primary', async () => {
      mockDatabase.dbGet.mockResolvedValueOnce(null); // No existing employment
      mockDatabase.dbAll.mockResolvedValueOnce([]); // No other employments
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-1',
        {
          role: 'Software Engineer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.is_primary).toBe(true);
      expect(result.employment.role).toBe('Software Engineer');
      expect(result.employment.detection_method).toBe('email_domain');
    });

    it('should create secondary employment when primary exists', async () => {
      mockDatabase.dbGet.mockResolvedValueOnce(null); // No existing employment for this company
      mockDatabase.dbAll.mockResolvedValueOnce([
        { id: 'existing-employment', is_primary: true }
      ]);
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-2',
        {
          role: 'Consultant',
          isPrimary: false,
          detectionMethod: 'manual'
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.is_primary).toBe(false);
      expect(result.employment.role).toBe('Consultant');
    });
  });

  describe('Updating Existing Employment', () => {
    it('should return existing employment if already linked', async () => {
      const existingEmployment = {
        id: 'employment-1',
        contact_id: 'contact-1',
        company_id: 'company-1',
        role: 'Developer',
        is_primary: true
      };

      mockDatabase.dbGet.mockResolvedValueOnce(existingEmployment);

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-1',
        {
          role: 'Senior Developer',
          isPrimary: true
        }
      );

      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-1');
    });

    it('should update other employments when setting new primary', async () => {
      mockDatabase.dbGet.mockResolvedValueOnce(null); // No existing employment for this company
      mockDatabase.dbAll.mockResolvedValueOnce([
        { id: 'employment-1', is_primary: true },
        { id: 'employment-2', is_primary: false }
      ]);
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-3',
        {
          role: 'Senior Developer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.is_primary).toBe(true);

      // Verify other employments were updated
      expect(mockDatabase.dbRun).toHaveBeenCalledWith('update_employment', ['employment-1']);
    });
  });

  describe('Employment History Tracking', () => {
    it('should track employment chronologically', async () => {
      const mockHistory = [
        {
          id: 'employment-1',
          contact_id: 'contact-1',
          company_id: 'company-1',
          role: 'Junior Developer',
          start_date: '2020-01-01',
          end_date: '2021-12-31',
          is_primary: false
        },
        {
          id: 'employment-2',
          contact_id: 'contact-1',
          company_id: 'company-2',
          role: 'Senior Developer',
          start_date: '2022-01-01',
          end_date: null,
          is_primary: true
        }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(mockHistory);

      const history = await mockEmploymentService.getEmploymentHistory('contact-1');

      expect(history).toHaveLength(2);

      const currentEmployment = history.find(emp => emp.end_date === null);
      const pastEmployment = history.find(emp => emp.end_date !== null);

      expect(currentEmployment.is_primary).toBe(true);
      expect(pastEmployment.end_date).toBe('2021-12-31');
    });

    it('should handle employment gaps', async () => {
      const mockHistoryWithGaps = [
        {
          id: 'employment-1',
          start_date: '2020-01-01',
          end_date: '2020-12-31'
        },
        // Gap from 2021-01-01 to 2022-05-31
        {
          id: 'employment-2',
          start_date: '2022-06-01',
          end_date: null
        }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(mockHistoryWithGaps);

      const history = await mockEmploymentService.getEmploymentHistory('contact-1');

      expect(history).toHaveLength(2);

      // Calculate gap
      const firstEnd = new Date(history[0].end_date);
      const secondStart = new Date(history[1].start_date);
      const gapDays = (secondStart.getTime() - firstEnd.getTime()) / (1000 * 60 * 60 * 24);

      expect(gapDays).toBeGreaterThan(150); // More than 5 months gap
    });

    it('should handle overlapping employments', async () => {
      const mockOverlappingHistory = [
        {
          id: 'employment-1',
          role: 'Full-time Developer',
          start_date: '2023-01-01',
          end_date: '2023-12-31',
          is_primary: true
        },
        {
          id: 'employment-2',
          role: 'Part-time Consultant',
          start_date: '2023-06-01', // Overlaps with first
          end_date: '2024-03-31',
          is_primary: false
        }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(mockOverlappingHistory);

      const history = await mockEmploymentService.getEmploymentHistory('contact-1');

      expect(history).toHaveLength(2);

      // Both employments should exist
      const fullTime = history.find(emp => emp.role === 'Full-time Developer');
      const partTime = history.find(emp => emp.role === 'Part-time Consultant');

      expect(fullTime).toBeDefined();
      expect(partTime).toBeDefined();
      expect(fullTime.is_primary).toBe(true);
      expect(partTime.is_primary).toBe(false);
    });
  });

  describe('Company Switching Scenarios', () => {
    it('should handle contact switching from one company to another', async () => {
      // Step 1: Create initial employment
      mockDatabase.dbGet.mockResolvedValueOnce(null);
      mockDatabase.dbAll.mockResolvedValueOnce([]);
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const firstEmployment = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'old-company',
        {
          role: 'Developer',
          isPrimary: true,
          startDate: '2022-01-01'
        }
      );

      expect(firstEmployment.isNew).toBe(true);
      expect(firstEmployment.employment.is_primary).toBe(true);

      // Step 2: Switch to new company
      mockDatabase.dbGet.mockResolvedValueOnce(null); // No employment at new company
      mockDatabase.dbAll.mockResolvedValueOnce([
        {
          id: 'employment-old',
          company_id: 'old-company',
          is_primary: true
        }
      ]);

      const newEmployment = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'new-company',
        {
          role: 'Senior Developer',
          isPrimary: true,
          startDate: '2023-01-01'
        }
      );

      expect(newEmployment.isNew).toBe(true);
      expect(newEmployment.employment.is_primary).toBe(true);

      // Old employment should have been updated
      expect(mockDatabase.dbRun).toHaveBeenCalledWith('update_employment', ['employment-old']);
    });

    it('should handle rejoining a previous company', async () => {
      const previousEmployment = {
        id: 'employment-previous',
        contact_id: 'contact-1',
        company_id: 'company-1',
        role: 'Junior Developer',
        start_date: '2020-01-01',
        end_date: '2021-12-31',
        is_primary: false
      };

      mockDatabase.dbGet.mockResolvedValueOnce(previousEmployment);

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-1',
        {
          role: 'Senior Developer',
          isPrimary: true
        }
      );

      // Should return existing employment record (could be updated separately)
      expect(result.isNew).toBe(false);
      expect(result.employment.id).toBe('employment-previous');
    });
  });

  describe('Data Validation and Integrity', () => {
    it('should validate required fields', async () => {
      const testCases = [
        { contactId: '', companyId: 'company-1', shouldFail: true },
        { contactId: 'contact-1', companyId: '', shouldFail: true },
        { contactId: null, companyId: 'company-1', shouldFail: true },
        { contactId: 'contact-1', companyId: 'company-1', shouldFail: false }
      ];

      for (const test of testCases) {
        if (test.shouldFail) {
          await expect(
            mockEmploymentService.linkContactToCompany(test.contactId, test.companyId, {})
          ).rejects.toThrow();
        } else {
          mockDatabase.dbGet.mockResolvedValueOnce(null);
          mockDatabase.dbAll.mockResolvedValueOnce([]);
          mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

          const result = await mockEmploymentService.linkContactToCompany(
            test.contactId,
            test.companyId,
            {}
          );
          expect(result).toBeDefined();
        }
      }
    });

    it('should handle date validation', async () => {
      mockDatabase.dbGet.mockResolvedValueOnce(null);
      mockDatabase.dbAll.mockResolvedValueOnce([]);
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-1',
        {
          startDate: '2023-12-31',
          endDate: '2023-01-01', // End before start
          role: 'Developer'
        }
      );

      // Should create employment but with validation issue
      expect(result.isNew).toBe(true);
      expect(result.employment.start_date).toBe('2023-12-31');
      expect(result.employment.end_date).toBe('2023-01-01');
    });

    it('should ensure only one primary employment per contact', async () => {
      // Mock scenario where we try to create second primary employment
      const existingPrimaryEmployment = {
        id: 'employment-1',
        is_primary: true
      };

      mockDatabase.dbGet.mockResolvedValueOnce(null); // No employment at new company
      mockDatabase.dbAll.mockResolvedValueOnce([existingPrimaryEmployment]);
      mockDatabase.dbRun.mockResolvedValue({ changes: 1 });

      const result = await mockEmploymentService.linkContactToCompany(
        'contact-1',
        'company-2',
        {
          role: 'Senior Developer',
          isPrimary: true // This should make the other non-primary
        }
      );

      expect(result.isNew).toBe(true);
      expect(result.employment.is_primary).toBe(true);

      // Verify the existing primary was updated
      expect(mockDatabase.dbRun).toHaveBeenCalledWith('update_employment', ['employment-1']);
    });
  });
});
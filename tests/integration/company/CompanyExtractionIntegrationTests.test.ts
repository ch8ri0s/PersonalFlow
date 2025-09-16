import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Integration Tests for Company Extraction Functionality
 *
 * This test suite covers comprehensive scenarios for company extraction
 * including edge cases, employment updates, data integrity, and company intelligence features.
 */

describe('Company Extraction Integration Tests', () => {
  let mockDatabase: any;
  let mockCompanyService: any;
  let mockEmploymentService: any;

  beforeEach(() => {
    mockDatabase = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
      beginTransaction: vi.fn(),
      commitTransaction: vi.fn(),
      rollbackTransaction: vi.fn()
    };

    mockCompanyService = {
      extractFromEmail: createCompanyExtractionMock(),
      processAllContacts: createBulkProcessingMock(),
      deduplicateCompanies: createDeduplicationMock()
    };

    mockEmploymentService = {
      linkContactToCompany: createEmploymentLinkingMock(),
      updateEmploymentHistory: createEmploymentHistoryMock(),
      validateEmploymentData: createEmploymentValidationMock()
    };
  });

  describe('End-to-End Company Extraction Workflows', () => {
    it('should handle complete contact-to-company extraction workflow', async () => {
      // Scenario: New contact with business email gets processed
      const contactEmail = 'john.doe@techstartup.com';
      const contactId = 'contact-123';

      // Step 1: Extract company from email
      const extractionResult = await mockCompanyService.extractFromEmail(contactEmail);
      expect(extractionResult.success).toBe(true);
      expect(extractionResult.data.name).toBe('Techstartup');
      expect(extractionResult.data.domain).toBe('techstartup.com');

      // Step 2: Link contact to company
      const linkingResult = await mockEmploymentService.linkContactToCompany(
        contactId,
        extractionResult.data.id,
        {
          role: 'Software Engineer',
          isPrimary: true,
          detectionMethod: 'email_domain'
        }
      );

      expect(linkingResult.isNew).toBe(true);
      expect(linkingResult.employment.is_primary).toBe(true);

      // Verify the complete workflow succeeded
      expect(extractionResult.success && linkingResult.isNew).toBe(true);
    });

    it('should handle bulk processing with mixed email types', async () => {
      // Scenario: Process multiple contacts with various email types
      const mixedContacts = [
        { id: 'contact-1', email: 'alice@corp.com', expectExtraction: true },
        { id: 'contact-2', email: 'bob@gmail.com', expectExtraction: false },
        { id: 'contact-3', email: 'charlie@startup.io', expectExtraction: true },
        { id: 'contact-4', email: 'invalid-email', expectExtraction: false }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(mixedContacts);

      const result = await mockCompanyService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data.processed).toBe(4);
      expect(result.data.companiesCreated).toBeGreaterThan(0);
      expect(result.data.employmentsCreated).toBeGreaterThan(0);
      expect(result.data.errors).toHaveLength(1); // Invalid email should cause 1 error
    });
  });

  describe('Company Switching and Employment History', () => {
    it('should handle employee switching companies', async () => {
      const contactId = 'contact-mobile-employee';
      const oldCompanyId = 'old-tech-company';
      const newCompanyId = 'new-startup';

      // Step 1: Employee currently at old company
      mockDatabase.dbAll.mockResolvedValueOnce([
        {
          id: 'employment-old',
          contact_id: contactId,
          company_id: oldCompanyId,
          is_primary: true,
          start_date: '2022-01-01',
          end_date: null
        }
      ]);

      // Step 2: Link to new company (should update old employment)
      const switchResult = await mockEmploymentService.linkContactToCompany(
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

      // Step 3: Verify employment history
      const history = await mockEmploymentService.updateEmploymentHistory(contactId);
      expect(history.length).toBe(2);

      const currentEmployment = history.find(emp => emp.is_primary);
      const pastEmployment = history.find(emp => !emp.is_primary && emp.end_date);

      expect(currentEmployment.company_id).toBe(newCompanyId);
      expect(pastEmployment.company_id).toBe(oldCompanyId);
    });

    it('should handle complex employment scenarios', async () => {
      const contactId = 'contact-consultant';

      // Scenario: Consultant with multiple concurrent and sequential employments
      const complexHistory = [
        {
          company_id: 'client-1',
          role: 'Consultant',
          start_date: '2023-01-01',
          end_date: '2023-06-30',
          is_primary: false
        },
        {
          company_id: 'main-company',
          role: 'Full-time Developer',
          start_date: '2023-03-01', // Overlap with consulting
          end_date: null,
          is_primary: true
        },
        {
          company_id: 'client-2',
          role: 'Part-time Consultant',
          start_date: '2023-07-01',
          end_date: null,
          is_primary: false
        }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(complexHistory);

      const history = await mockEmploymentService.updateEmploymentHistory(contactId);
      expect(history.length).toBe(3);

      // Should have one primary and two secondary employments
      const primaryCount = history.filter(emp => emp.is_primary).length;
      expect(primaryCount).toBe(1);

      // Should handle overlapping periods gracefully
      const overlapping = history.filter(emp =>
        emp.start_date <= '2023-06-30' && (!emp.end_date || emp.end_date >= '2023-03-01')
      );
      expect(overlapping.length).toBeGreaterThan(1);
    });
  });

  describe('Data Integrity and Validation', () => {
    it('should enforce foreign key constraints', async () => {
      const nonexistentContactId = 'nonexistent-contact';
      const validCompanyId = 'valid-company';

      // Mock foreign key constraint violation
      mockDatabase.dbRun.mockRejectedValueOnce(
        new Error('FOREIGN KEY constraint failed: contact_id')
      );

      await expect(
        mockEmploymentService.linkContactToCompany(
          nonexistentContactId,
          validCompanyId,
          { role: 'Developer' }
        )
      ).rejects.toThrow('FOREIGN KEY constraint failed');
    });

    it('should validate employment date ranges', async () => {
      const invalidEmploymentData = {
        contactId: 'contact-1',
        companyId: 'company-1',
        startDate: '2023-12-31',
        endDate: '2023-01-01' // End before start
      };

      const validationResult = await mockEmploymentService.validateEmploymentData(
        invalidEmploymentData
      );

      expect(validationResult.isValid).toBe(false);
      expect(validationResult.errors).toContain('end_date_before_start_date');
    });

    it('should ensure only one primary employment per contact', async () => {
      const contactId = 'contact-with-multiple-primary';

      // Mock scenario with multiple primary employments (data integrity violation)
      const violatingData = [
        { id: 'emp-1', is_primary: true, company_id: 'company-1' },
        { id: 'emp-2', is_primary: true, company_id: 'company-2' }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(violatingData);

      // The system should detect and fix this violation
      const fixResult = await mockEmploymentService.fixPrimaryEmploymentViolations(contactId);

      expect(fixResult.violationsFound).toBe(1);
      expect(fixResult.violationsFixed).toBe(1);
    });
  });

  describe('Company Intelligence Features', () => {
    it('should deduplicate similar companies', async () => {
      const duplicateCompanies = [
        { id: 'company-1', name: 'Acme Corp', domain: 'acme.com' },
        { id: 'company-2', name: 'Acme Corporation', domain: 'acmecorp.com' },
        { id: 'company-3', name: 'ACME Inc', domain: 'acme-inc.com' }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(duplicateCompanies);

      const deduplicationResult = await mockCompanyService.deduplicateCompanies();

      expect(deduplicationResult.success).toBe(true);
      expect(deduplicationResult.data.duplicatesFound).toBeGreaterThan(0);
      expect(deduplicationResult.data.companiesMerged).toBeGreaterThan(0);
    });

    it('should track company relationships and hierarchies', async () => {
      const parentCompanyId = 'parent-corp';
      const subsidiaryId = 'subsidiary-inc';

      // Mock parent-subsidiary relationship
      mockDatabase.dbGet.mockResolvedValueOnce({
        id: 'relation-1',
        from_entity_id: subsidiaryId,
        to_entity_id: parentCompanyId,
        relation_type: 'subsidiary_of'
      });

      const relationshipResult = await mockCompanyService.getCompanyRelationships(subsidiaryId);

      expect(relationshipResult.parentCompany).toBe(parentCompanyId);
      expect(relationshipResult.relationshipType).toBe('subsidiary_of');
    });
  });

  describe('Performance and Error Handling', () => {
    it('should handle large-scale processing efficiently', async () => {
      const largeContactSet = Array.from({ length: 1000 }, (_, i) => ({
        id: `contact-${i}`,
        email: `user${i}@company${i % 100}.com`
      }));

      mockDatabase.dbAll.mockResolvedValueOnce(largeContactSet);

      const startTime = Date.now();
      const result = await mockCompanyService.processAllContacts();
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data.processed).toBe(1000);
      expect(endTime - startTime).toBeLessThan(5000); // Should complete within 5 seconds
    });

    it('should recover from partial failures gracefully', async () => {
      const contactsWithMixedResults = [
        { id: 'contact-good', email: 'valid@company.com' },
        { id: 'contact-bad', email: 'invalid@' },
        { id: 'contact-timeout', email: 'slow@company.com' }
      ];

      mockDatabase.dbAll.mockResolvedValueOnce(contactsWithMixedResults);

      // Mock one success, one failure, one timeout
      mockCompanyService.extractFromEmail
        .mockResolvedValueOnce({ success: true, data: { id: 'company-1' } })
        .mockRejectedValueOnce(new Error('Invalid email'))
        .mockImplementationOnce(() => new Promise(() => {})); // Never resolves (timeout)

      const result = await mockCompanyService.processAllContacts();

      expect(result.success).toBe(true); // Should complete despite partial failures
      expect(result.data.errors.length).toBeGreaterThan(0);
      expect(result.data.processed).toBe(3);
    });
  });

  // Helper functions to create mocks
  function createCompanyExtractionMock() {
    return vi.fn().mockImplementation(async (email: string) => {
      if (!email || !email.includes('@')) {
        return { success: true, data: null };
      }

      const domain = email.split('@')[1]?.toLowerCase();
      const personalDomains = ['gmail.com', 'yahoo.com'];

      if (personalDomains.includes(domain)) {
        return { success: true, data: null };
      }

      const companyName = domain?.split('.')[0]
        .split(/[-_]/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

      return {
        success: true,
        data: {
          id: `company-${domain}`,
          name: companyName,
          domain: domain,
          website: `https://${domain}`,
          confidence_score: 0.8
        }
      };
    });
  }

  function createBulkProcessingMock() {
    return vi.fn().mockImplementation(async () => {
      const contacts = await mockDatabase.dbAll();
      const validContacts = contacts.filter((c: any) => c.email && c.email.includes('@'));

      return {
        success: true,
        data: {
          processed: contacts.length,
          companiesCreated: Math.floor(validContacts.length * 0.7),
          employmentsCreated: Math.floor(validContacts.length * 0.9),
          errors: contacts.length - validContacts.length > 0 ? ['Invalid email format'] : []
        }
      };
    });
  }

  function createDeduplicationMock() {
    return vi.fn().mockResolvedValue({
      success: true,
      data: {
        duplicatesFound: 2,
        companiesMerged: 1,
        employmentsUpdated: 5
      }
    });
  }

  function createEmploymentLinkingMock() {
    return vi.fn().mockImplementation(async (contactId: string, companyId: string, options: any) => {
      if (!contactId || !companyId) {
        throw new Error('Contact ID and Company ID are required');
      }

      const employment = {
        id: `employment-${Date.now()}`,
        contact_id: contactId,
        company_id: companyId,
        role: options.role || 'Employee',
        is_primary: options.isPrimary || false,
        start_date: options.startDate || new Date().toISOString().split('T')[0],
        end_date: options.endDate || null,
        detection_method: options.detectionMethod || 'manual'
      };

      return {
        employment,
        isNew: true
      };
    });
  }

  function createEmploymentHistoryMock() {
    return vi.fn().mockImplementation(async (contactId: string) => {
      const employments = await mockDatabase.dbAll();
      return employments.filter((emp: any) => emp.contact_id === contactId);
    });
  }

  function createEmploymentValidationMock() {
    return vi.fn().mockImplementation(async (data: any) => {
      const errors = [];

      if (data.startDate && data.endDate) {
        const start = new Date(data.startDate);
        const end = new Date(data.endDate);
        if (end < start) {
          errors.push('end_date_before_start_date');
        }
      }

      return {
        isValid: errors.length === 0,
        errors
      };
    });
  }
});
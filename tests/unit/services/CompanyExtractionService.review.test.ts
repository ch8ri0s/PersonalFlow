import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CompanyExtractionService } from '../../../src/services/company/CompanyExtractionService';
import DatabaseService from '../../../src/services/database';
import { ServiceResult } from '../../../src/types/services';

// Mock dependencies
vi.mock('../../../src/utils/logger');
vi.mock('../../../src/services/database');

describe('CompanyExtractionService - extractCompaniesForReview', () => {
  let service: CompanyExtractionService;
  let mockDb: Partial<DatabaseService>;

  beforeEach(() => {
    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
    };

    service = new CompanyExtractionService(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('extractCompaniesForReview', () => {
    it('should extract companies for review without creating them', async () => {
      // Mock contacts with emails
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@testcompany.com',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@anothercompany.com',
          created_at: '2024-01-02T00:00:00Z',
        },
      ];

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      // Mock extractFromEmail to return company data
      const mockCompany1 = {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'testcompany.com',
        website: 'https://testcompany.com',
        confidence_score: 0.85,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const mockCompany2 = {
        id: 'comp-2',
        name: 'Another Company',
        domain: 'anothercompany.com',
        website: 'https://anothercompany.com',
        confidence_score: 0.75,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      // Mock the private extractFromEmail method
      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      extractFromEmailSpy
        .mockResolvedValueOnce({ success: true, data: mockCompany1 })
        .mockResolvedValueOnce({ success: true, data: mockCompany2 });

      // Mock findCompanyByDomain to return null (no existing companies)
      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue(null);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.potentialCompanies).toHaveLength(2);
      expect(result.data!.summary.processed).toBe(2);
      expect(result.data!.summary.extracted).toBe(2);
      expect(result.data!.summary.errors).toHaveLength(0);

      // Verify company data structure
      const firstCompany = result.data!.potentialCompanies[0];
      expect(firstCompany.name).toBe('Test Company');
      expect(firstCompany.domain).toBe('testcompany.com');
      expect(firstCompany.source).toBe('john@testcompany.com');
      expect(firstCompany.sourceContact.name).toBe('John Doe');
      expect(firstCompany.isNew).toBe(true);
    });

    it('should skip existing companies', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@existingcompany.com',
          created_at: '2024-01-01T00:00:00Z',
        },
      ];

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      const mockCompany = {
        id: 'comp-1',
        name: 'Existing Company',
        domain: 'existingcompany.com',
        confidence_score: 0.85,
      };

      // Mock extractFromEmail to return company
      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      extractFromEmailSpy.mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      // Mock findCompanyByDomain to return existing company
      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue({
        id: 'existing-1',
        name: 'Existing Company',
      });

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies).toHaveLength(0);
      expect(result.data!.summary.processed).toBe(1);
      expect(result.data!.summary.extracted).toBe(0);
    });

    it('should handle extraction failures gracefully', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@testcompany.com',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@failcompany.com',
          created_at: '2024-01-02T00:00:00Z',
        },
      ];

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      const mockCompany = {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'testcompany.com',
        confidence_score: 0.85,
      };

      // Mock extractFromEmail - first succeeds, second fails
      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      extractFromEmailSpy
        .mockResolvedValueOnce({ success: true, data: mockCompany })
        .mockRejectedValueOnce(new Error('Extraction failed'));

      // Mock findCompanyByDomain
      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue(null);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies).toHaveLength(1);
      expect(result.data!.summary.processed).toBe(2);
      expect(result.data!.summary.extracted).toBe(1);
      expect(result.data!.summary.errors).toHaveLength(1);
      expect(result.data!.summary.errors[0]).toContain('contact-2');
    });

    it('should process contacts in batches', async () => {
      // Create more than 10 contacts to test batching
      const mockContacts = Array.from({ length: 25 }, (_, i) => ({
        id: `contact-${i + 1}`,
        first_name: `User${i + 1}`,
        last_name: 'Test',
        email: `user${i + 1}@company${i + 1}.com`,
        created_at: '2024-01-01T00:00:00Z',
      }));

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      // Mock extractFromEmail to succeed for all
      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      mockContacts.forEach((_, i) => {
        extractFromEmailSpy.mockResolvedValueOnce({
          success: true,
          data: {
            id: `comp-${i + 1}`,
            name: `Company ${i + 1}`,
            domain: `company${i + 1}.com`,
            confidence_score: 0.8,
          },
        });
      });

      // Mock findCompanyByDomain to return null for all
      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue(null);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies).toHaveLength(25);
      expect(result.data!.summary.processed).toBe(25);
      expect(result.data!.summary.extracted).toBe(25);
      expect(extractFromEmailSpy).toHaveBeenCalledTimes(25);
    });

    it('should handle database query failure', async () => {
      mockDb.dbAll!.mockRejectedValue(new Error('Database connection failed'));

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });

    it('should handle empty contact list', async () => {
      mockDb.dbAll!.mockResolvedValue([]);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies).toHaveLength(0);
      expect(result.data!.summary.processed).toBe(0);
      expect(result.data!.summary.extracted).toBe(0);
      expect(result.data!.summary.errors).toHaveLength(0);
    });

    it('should format source contact names correctly', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@testcompany.com',
          created_at: '2024-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: '',
          email: 'jane@anothercompany.com',
          created_at: '2024-01-02T00:00:00Z',
        },
        {
          id: 'contact-3',
          first_name: '',
          last_name: 'Smith',
          email: 'smith@thirdcompany.com',
          created_at: '2024-01-03T00:00:00Z',
        },
      ];

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      // Mock extractFromEmail for all contacts
      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      mockContacts.forEach((_, i) => {
        extractFromEmailSpy.mockResolvedValueOnce({
          success: true,
          data: {
            id: `comp-${i + 1}`,
            name: `Company ${i + 1}`,
            domain: `company${i + 1}.com`,
            confidence_score: 0.8,
          },
        });
      });

      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue(null);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies[0].sourceContact.name).toBe(
        'John Doe'
      );
      expect(result.data!.potentialCompanies[1].sourceContact.name).toBe(
        'Jane'
      );
      expect(result.data!.potentialCompanies[2].sourceContact.name).toBe(
        'Smith'
      );
    });

    it('should handle companies with missing optional fields', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@minimal.com',
          created_at: '2024-01-01T00:00:00Z',
        },
      ];

      mockDb.dbAll!.mockResolvedValue(mockContacts);

      // Mock company with minimal data
      const mockCompany = {
        id: 'comp-1',
        name: 'Minimal Company',
        // Missing domain, website, confidence_score
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const extractFromEmailSpy = vi.spyOn(service as any, 'extractFromEmail');
      extractFromEmailSpy.mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      const findCompanyByDomainSpy = vi.spyOn(
        service as any,
        'findCompanyByDomain'
      );
      findCompanyByDomainSpy.mockResolvedValue(null);

      const result = await service.extractCompaniesForReview();

      expect(result.success).toBe(true);
      expect(result.data!.potentialCompanies).toHaveLength(1);

      const company = result.data!.potentialCompanies[0];
      expect(company.name).toBe('Minimal Company');
      expect(company.domain).toBeUndefined();
      expect(company.website).toBeUndefined();
      expect(company.confidence_score).toBeUndefined();
    });
  });
});

import { jest } from '@jest/globals';
import type { Company } from '../../../src/services/company/types';

// Mock dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

describe('CompanyService', () => {
  let CompanyService: any;
  let companyService: any;
  let mockDbService: any;

  beforeAll(async () => {
    const { CompanyService: CompanyServiceClass } = await import('../../../src/services/company/CompanyService');
    CompanyService = CompanyServiceClass;
  });

  beforeEach(async () => {
    // Create mock database service
    const mockStatement = {
      run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 'company-123' }),
      get: jest.fn().mockReturnValue(null),
      all: jest.fn().mockReturnValue([]),
      finalize: jest.fn()
    };

    mockDbService = {
      isConnected: jest.fn().mockReturnValue(true),
      initialize: jest.fn().mockResolvedValue(undefined),
      dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'company-123' }),
      dbGet: jest.fn().mockResolvedValue(null),
      dbAll: jest.fn().mockResolvedValue([]),
      prepare: jest.fn().mockReturnValue(mockStatement),
      beginTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
    };

    companyService = new CompanyService(mockDbService);
    await companyService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialization', () => {
    test('should initialize with database service', async () => {
      expect(companyService).toBeDefined();
      expect(mockDbService.initialize).toHaveBeenCalled();
    });

    test('should throw error when initialized without database', () => {
      expect(() => new CompanyService(null)).toThrow('Database service is required');
    });
  });

  describe('CRUD operations', () => {
    test('should create a company', async () => {
      const companyData = {
        name: 'Test Company',
        domain: 'test.com',
        industry: 'Technology',
        sector: 'Software',
        size: '100-500',
        location: 'San Francisco, CA'
      };

      // Mock the database response for getById
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'company-123',
        ...companyData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await companyService.create(companyData);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.name).toBe(companyData.name);
      expect(result.data.domain).toBe(companyData.domain);
    });

    test('should validate required fields on create', async () => {
      const invalidData = {
        domain: 'test.com',
        industry: 'Technology'
        // Missing required 'name' field
      };

      const result = await companyService.create(invalidData);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('name');
    });

    test('should get company by ID', async () => {
      const mockCompany = {
        id: 'company-123',
        name: 'Test Company',
        domain: 'test.com',
        industry: 'Technology',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockCompany);

      const result = await companyService.getById('company-123');
      
      expect(result).toEqual(mockCompany);
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM companies WHERE id = ?'),
        ['company-123']
      );
    });

    test('should return null for non-existent company', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await companyService.getById('non-existent');
      
      expect(result).toBeNull();
    });

    test('should update company', async () => {
      const updateData = {
        name: 'Updated Company Name',
        industry: 'Updated Industry'
      };

      const updatedCompany = {
        id: 'company-123',
        name: updateData.name,
        industry: updateData.industry,
        domain: 'test.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      mockDbService.dbGet.mockResolvedValueOnce(updatedCompany);

      const result = await companyService.update('company-123', updateData);
      
      expect(result.success).toBe(true);
      expect(result.data.name).toBe(updateData.name);
      expect(result.data.industry).toBe(updateData.industry);
    });

    test('should delete company', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await companyService.delete('company-123');
      
      expect(result).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM companies WHERE id = ?'),
        ['company-123']
      );
    });

    test('should return false when deleting non-existent company', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const result = await companyService.delete('non-existent');
      
      expect(result).toBe(false);
    });
  });

  describe('search and filtering', () => {
    test('should search companies by name', async () => {
      const mockCompanies = [
        { id: '1', name: 'Test Company A', domain: 'testa.com' },
        { id: '2', name: 'Test Company B', domain: 'testb.com' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockCompanies);

      const result = await companyService.search('Test Company');
      
      expect(result).toEqual(mockCompanies);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE name LIKE ?'),
        expect.arrayContaining(['%Test Company%'])
      );
    });

    test('should filter companies by industry', async () => {
      const filters = {
        industry: ['Technology', 'Healthcare']
      };

      const mockCompanies = [
        { id: '1', name: 'Tech Company', industry: 'Technology' },
        { id: '2', name: 'Health Company', industry: 'Healthcare' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockCompanies);

      const result = await companyService.getByFilters(filters);
      
      expect(result).toEqual(mockCompanies);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('industry IN'),
        expect.anything()
      );
    });

    test('should get companies by domain', async () => {
      const mockCompany = {
        id: 'company-123',
        name: 'Test Company',
        domain: 'test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockCompany);

      const result = await companyService.getByDomain('test.com');
      
      expect(result).toEqual(mockCompany);
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('WHERE domain = ?'),
        ['test.com']
      );
    });
  });

  describe('bulk operations', () => {
    test('should create multiple companies', async () => {
      const companiesData = [
        { name: 'Company A', domain: 'a.com', industry: 'Tech' },
        { name: 'Company B', domain: 'b.com', industry: 'Finance' }
      ];

      mockDbService.dbGet
        .mockResolvedValueOnce({ id: '1', ...companiesData[0] })
        .mockResolvedValueOnce({ id: '2', ...companiesData[1] });

      const result = await companyService.createBulk(companiesData);
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].name).toBe(companiesData[0].name);
      expect(result.data[1].name).toBe(companiesData[1].name);
    });

    test('should handle partial failures in bulk create', async () => {
      const companiesData = [
        { name: 'Valid Company', domain: 'valid.com' },
        { /* missing name - invalid */ domain: 'invalid.com' }
      ];

      const result = await companyService.createBulk(companiesData);
      
      expect(result.success).toBe(true);
      expect(result.data.successful).toHaveLength(1);
      expect(result.data.failed).toHaveLength(1);
      expect(result.data.failed[0].error).toContain('name');
    });
  });

  describe('data enrichment', () => {
    test('should enrich company data', async () => {
      const companyId = 'company-123';
      const enrichmentData = {
        employees: 500,
        revenue: '$10M',
        ceo: 'John Doe',
        founded: 2010
      };

      mockDbService.dbGet.mockResolvedValueOnce({
        id: companyId,
        name: 'Test Company',
        ...enrichmentData
      });

      const result = await companyService.enrich(companyId, enrichmentData);
      
      expect(result.success).toBe(true);
      expect(result.data.employees).toBe(enrichmentData.employees);
      expect(result.data.revenue).toBe(enrichmentData.revenue);
    });

    test('should extract company from email signature', async () => {
      const emailSignature = `
        John Doe
        Senior Developer
        Acme Corporation
        john.doe@acme.com
        www.acme.com
      `;

      const result = await companyService.extractFromSignature(emailSignature);
      
      expect(result.success).toBe(true);
      expect(result.data.name).toContain('Acme');
      expect(result.data.domain).toBe('acme.com');
      expect(result.data.website).toBe('www.acme.com');
    });
  });

  describe('validation and data quality', () => {
    test('should validate company data', async () => {
      const validData = {
        name: 'Valid Company',
        domain: 'valid.com',
        industry: 'Technology',
        website: 'https://valid.com'
      };

      const result = await companyService.validate(validData);
      
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    test('should detect invalid data', async () => {
      const invalidData = {
        name: '', // Empty name
        domain: 'invalid-domain', // Invalid domain format
        website: 'not-a-url' // Invalid URL
      };

      const result = await companyService.validate(invalidData);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors.some(e => e.includes('name'))).toBe(true);
      expect(result.errors.some(e => e.includes('domain'))).toBe(true);
    });

    test('should generate data quality report', async () => {
      const companies = [
        { id: '1', name: 'Complete Co', domain: 'complete.com', industry: 'Tech', employees: 100 },
        { id: '2', name: 'Incomplete Co', domain: 'incomplete.com' } // Missing industry, employees
      ];

      mockDbService.dbAll.mockResolvedValueOnce(companies);

      const result = await companyService.getDataQualityReport();
      
      expect(result.totalCompanies).toBe(2);
      expect(result.completenessScore).toBeLessThan(100);
      expect(result.missingFields.industry).toBe(1);
      expect(result.missingFields.employees).toBe(1);
    });
  });

  describe('analytics and insights', () => {
    test('should get industry distribution', async () => {
      const mockData = [
        { industry: 'Technology', count: 50 },
        { industry: 'Finance', count: 30 },
        { industry: 'Healthcare', count: 20 }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockData);

      const result = await companyService.getIndustryDistribution();
      
      expect(result).toEqual(mockData);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('GROUP BY industry'),
        expect.anything()
      );
    });

    test('should analyze portfolio composition', async () => {
      const result = await companyService.analyzePortfolio();
      
      expect(result).toBeDefined();
      expect(result.industryDistribution).toBeDefined();
      expect(result.sizeDistribution).toBeDefined();
      expect(result.locationDistribution).toBeDefined();
      expect(result.insights).toBeDefined();
    });

    test('should get company growth insights', async () => {
      const companyId = 'company-123';
      
      const result = await companyService.getGrowthInsights(companyId);
      
      expect(result).toBeDefined();
      expect(result.trends).toBeDefined();
      expect(result.milestones).toBeDefined();
      expect(result.predictions).toBeDefined();
    });
  });

  describe('error handling', () => {
    test('should handle database connection errors', async () => {
      mockDbService.dbGet.mockRejectedValueOnce(new Error('Database connection failed'));

      const result = await companyService.getById('company-123');
      
      expect(result).toBeNull();
    });

    test('should handle transaction rollback on create error', async () => {
      const companyData = { name: 'Test Company' };
      
      mockDbService.prepare.mockReturnValueOnce({
        run: jest.fn().mockImplementation(() => {
          throw new Error('Database error');
        }),
        finalize: jest.fn()
      });

      const result = await companyService.create(companyData);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockDbService.rollbackTransaction).toHaveBeenCalled();
    });

    test('should handle invalid input gracefully', async () => {
      const result = await companyService.create(null);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid input');
    });
  });
});
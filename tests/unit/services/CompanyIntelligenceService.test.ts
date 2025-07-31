import { jest } from '@jest/globals';

// Mock dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

describe('CompanyIntelligenceService', () => {
  let CompanyIntelligenceService: any;
  let intelligenceService: any;
  let mockDbService: any;

  beforeAll(async () => {
    const { CompanyIntelligenceService: ServiceClass } = await import('../../../src/services/company/CompanyIntelligenceService');
    CompanyIntelligenceService = ServiceClass;
  });

  beforeEach(async () => {
    const mockStatement = {
      run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 'test-id' }),
      get: jest.fn().mockReturnValue(null),
      all: jest.fn().mockReturnValue([]),
      finalize: jest.fn()
    };

    mockDbService = {
      isConnected: jest.fn().mockReturnValue(true),
      initialize: jest.fn().mockResolvedValue(undefined),
      dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'test-id' }),
      dbGet: jest.fn().mockResolvedValue(null),
      dbAll: jest.fn().mockResolvedValue([]),
      prepare: jest.fn().mockReturnValue(mockStatement),
      beginTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
    };

    intelligenceService = new CompanyIntelligenceService(mockDbService);
    await intelligenceService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('duplicate detection', () => {
    test('should detect potential duplicates by name similarity', async () => {
      const testCompany = {
        id: 'company-1',
        name: 'Acme Corporation',
        domain: 'acme.com'
      };

      const mockDuplicates = [
        { id: 'company-2', name: 'ACME Corp', domain: 'acme-corp.com', similarity: 0.85 },
        { id: 'company-3', name: 'Acme Inc', domain: 'acme-inc.com', similarity: 0.80 }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockDuplicates);

      const result = await intelligenceService.findDuplicates(testCompany);
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].similarity).toBeGreaterThan(0.8);
      expect(result.data[0].reasons).toContain('name_similarity');
    });

    test('should detect duplicates by domain similarity', async () => {
      const testCompany = {
        id: 'company-1',
        name: 'Test Company',
        domain: 'testcompany.com'
      };

      const mockDuplicates = [
        { id: 'company-2', name: 'Different Name', domain: 'test-company.com', similarity: 0.90 }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockDuplicates);

      const result = await intelligenceService.findDuplicates(testCompany);
      
      expect(result.success).toBe(true);
      expect(result.data[0].reasons).toContain('domain_similarity');
    });

    test('should exclude exact matches from duplicates', async () => {
      const testCompany = {
        id: 'company-1',
        name: 'Exact Company',
        domain: 'exact.com'
      };

      // Mock would return the same company - should be filtered out
      mockDbService.dbAll.mockResolvedValueOnce([testCompany]);

      const result = await intelligenceService.findDuplicates(testCompany);
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    test('should batch process duplicate detection', async () => {
      const companies = [
        { id: '1', name: 'Company A', domain: 'a.com' },
        { id: '2', name: 'Company B', domain: 'b.com' }
      ];

      mockDbService.dbAll.mockResolvedValue([]);

      const result = await intelligenceService.findDuplicatesBatch(companies);
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].companyId).toBe('1');
      expect(result.data[1].companyId).toBe('2');
    });
  });

  describe('company merging', () => {
    test('should preview merge between two companies', async () => {
      const primaryCompany = {
        id: 'primary-1',
        name: 'Acme Corp',
        domain: 'acme.com',
        industry: 'Technology',
        employees: 100
      };

      const duplicateCompany = {
        id: 'duplicate-1',
        name: 'Acme Corporation',
        domain: 'acme-corp.com',
        industry: 'Tech',
        employees: 120,
        revenue: '$10M'
      };

      mockDbService.dbGet
        .mockResolvedValueOnce(primaryCompany)
        .mockResolvedValueOnce(duplicateCompany);

      const result = await intelligenceService.previewMerge('primary-1', 'duplicate-1');
      
      expect(result.success).toBe(true);
      expect(result.data.primaryCompany).toEqual(primaryCompany);
      expect(result.data.duplicateCompany).toEqual(duplicateCompany);
      expect(result.data.proposedMerge.name).toBe('Acme Corporation'); // Longer name preferred
      expect(result.data.proposedMerge.employees).toBe(120); // Higher value preferred
      expect(result.data.proposedMerge.revenue).toBe('$10M'); // Take missing field
    });

    test('should execute company merge', async () => {
      const mergeOptions = {
        primaryId: 'primary-1',
        duplicateId: 'duplicate-1',
        mergedData: {
          name: 'Acme Corporation',
          domain: 'acme.com',
          industry: 'Technology',
          employees: 120
        },
        transferRelations: true,
        deleteOriginal: true
      };

      mockDbService.dbAll.mockResolvedValueOnce([]); // No related contacts

      const result = await intelligenceService.executeMerge(mergeOptions);
      
      expect(result.success).toBe(true);
      expect(result.data.mergedCompanyId).toBe('primary-1');
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE companies SET'),
        expect.anything()
      );
    });

    test('should transfer employee relationships during merge', async () => {
      const mergeOptions = {
        primaryId: 'primary-1',
        duplicateId: 'duplicate-1',
        mergedData: { name: 'Merged Company' },
        transferRelations: true,
        deleteOriginal: true
      };

      // Mock contacts associated with duplicate company
      const mockContacts = [
        { id: 'contact-1', company_id: 'duplicate-1', name: 'John Doe' },
        { id: 'contact-2', company_id: 'duplicate-1', name: 'Jane Smith' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);

      const result = await intelligenceService.executeMerge(mergeOptions);
      
      expect(result.success).toBe(true);
      expect(result.data.transferredContacts).toBe(2);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET company_id = ?'),
        ['primary-1', 'duplicate-1']
      );
    });

    test('should handle merge conflicts', async () => {
      const conflictingData = {
        primaryId: 'primary-1',
        duplicateId: 'duplicate-1',
        mergedData: {
          name: 'New Name',
          industry: 'Conflicting Industry'
        }
      };

      const result = await intelligenceService.executeMerge(conflictingData);
      
      expect(result.success).toBe(true);
      expect(result.data.conflicts).toBeDefined();
      expect(result.data.conflicts.length).toBeGreaterThan(0);
    });
  });

  describe('relationship intelligence', () => {
    test('should identify parent-subsidiary relationships', async () => {
      const parentCompany = {
        id: 'parent-1',
        name: 'Google Inc',
        domain: 'google.com'
      };

      mockDbService.dbAll.mockResolvedValueOnce([
        { id: 'sub-1', name: 'YouTube', domain: 'youtube.com' },
        { id: 'sub-2', name: 'Android', domain: 'android.com' }
      ]);

      const result = await intelligenceService.findRelationships('parent-1');
      
      expect(result.success).toBe(true);
      expect(result.data.subsidiaries).toHaveLength(2);
      expect(result.data.subsidiaries[0].relationshipType).toBe('subsidiary');
    });

    test('should detect competitor relationships', async () => {
      const company = { id: 'comp-1', name: 'Apple Inc', industry: 'Technology' };

      mockDbService.dbAll.mockResolvedValueOnce([
        { id: 'comp-2', name: 'Samsung', industry: 'Technology', similarity: 0.75 },
        { id: 'comp-3', name: 'Microsoft', industry: 'Technology', similarity: 0.70 }
      ]);

      const result = await intelligenceService.findCompetitors('comp-1');
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].relationshipType).toBe('competitor');
      expect(result.data[0].confidence).toBeGreaterThan(0.7);
    });

    test('should identify supply chain relationships', async () => {
      const company = { id: 'comp-1', name: 'Tesla Inc' };

      const mockSuppliers = [
        { id: 'sup-1', name: 'Panasonic', relationshipType: 'supplier', confidence: 0.85 }
      ];

      const mockCustomers = [
        { id: 'cust-1', name: 'SpaceX', relationshipType: 'customer', confidence: 0.90 }
      ];

      mockDbService.dbAll
        .mockResolvedValueOnce(mockSuppliers)
        .mockResolvedValueOnce(mockCustomers);

      const result = await intelligenceService.analyzeSupplyChain('comp-1');
      
      expect(result.success).toBe(true);
      expect(result.data.suppliers).toHaveLength(1);
      expect(result.data.customers).toHaveLength(1);
    });
  });

  describe('industry classification', () => {
    test('should classify company by business description', async () => {
      const companyData = {
        name: 'TechStartup Inc',
        description: 'We build machine learning platforms for enterprise customers',
        website: 'https://techstartup.com'
      };

      const result = await intelligenceService.classifyIndustry(companyData);
      
      expect(result.success).toBe(true);
      expect(result.data.industry).toBe('Technology');
      expect(result.data.sector).toBe('Software');
      expect(result.data.subIndustry).toBe('Artificial Intelligence');
      expect(result.data.confidence).toBeGreaterThan(0.8);
    });

    test('should classify by domain analysis', async () => {
      const companyData = {
        name: 'MedTech Solutions',
        domain: 'medtech-solutions.com',
        description: 'Healthcare technology solutions'
      };

      const result = await intelligenceService.classifyIndustry(companyData);
      
      expect(result.success).toBe(true);
      expect(result.data.industry).toBe('Healthcare');
      expect(result.data.sector).toBe('Medical Technology');
    });

    test('should handle ambiguous classifications', async () => {
      const companyData = {
        name: 'Multi Corp',
        description: 'We do consulting and also sell products'
      };

      const result = await intelligenceService.classifyIndustry(companyData);
      
      expect(result.success).toBe(true);
      expect(result.data.alternativeClassifications).toBeDefined();
      expect(result.data.alternativeClassifications.length).toBeGreaterThan(0);
    });
  });

  describe('market intelligence', () => {
    test('should analyze market position', async () => {
      const companyId = 'comp-1';

      const result = await intelligenceService.analyzeMarketPosition(companyId);
      
      expect(result.success).toBe(true);
      expect(result.data.marketShare).toBeDefined();
      expect(result.data.competitivePosition).toBeDefined();
      expect(result.data.marketTrends).toBeDefined();
      expect(result.data.opportunities).toBeDefined();
    });

    test('should generate competitive analysis', async () => {
      const companyId = 'comp-1';

      mockDbService.dbAll.mockResolvedValueOnce([
        { id: 'comp-2', name: 'Competitor A', market_share: 25 },
        { id: 'comp-3', name: 'Competitor B', market_share: 15 }
      ]);

      const result = await intelligenceService.generateCompetitiveAnalysis(companyId);
      
      expect(result.success).toBe(true);
      expect(result.data.competitors).toHaveLength(2);
      expect(result.data.strengths).toBeDefined();
      expect(result.data.weaknesses).toBeDefined();
      expect(result.data.recommendations).toBeDefined();
    });

    test('should predict market trends', async () => {
      const industry = 'Technology';

      const result = await intelligenceService.predictMarketTrends(industry);
      
      expect(result.success).toBe(true);
      expect(result.data.trends).toBeDefined();
      expect(result.data.predictions).toBeDefined();
      expect(result.data.timeframe).toBeDefined();
      expect(result.data.confidence).toBeGreaterThan(0);
    });
  });

  describe('data enrichment recommendations', () => {
    test('should suggest missing data fields', async () => {
      const incompleteCompany = {
        id: 'comp-1',
        name: 'Incomplete Corp',
        domain: 'incomplete.com'
        // Missing: industry, employees, revenue, etc.
      };

      const result = await intelligenceService.suggestEnrichments(incompleteCompany);
      
      expect(result.success).toBe(true);
      expect(result.data.missingFields).toContain('industry');
      expect(result.data.missingFields).toContain('employees');
      expect(result.data.enrichmentSources).toBeDefined();
      expect(result.data.priority).toBeDefined();
    });

    test('should recommend data validation', async () => {
      const suspiciousCompany = {
        id: 'comp-1',
        name: 'Tech Corp',
        industry: 'Technology',
        employees: 1000000, // Suspiciously high
        founded: 2030 // Future date
      };

      const result = await intelligenceService.validateDataQuality(suspiciousCompany);
      
      expect(result.success).toBe(true);
      expect(result.data.issues).toBeDefined();
      expect(result.data.issues.length).toBeGreaterThan(0);
      expect(result.data.suggestions).toBeDefined();
    });
  });

  describe('error handling and edge cases', () => {
    test('should handle missing company data gracefully', async () => {
      const result = await intelligenceService.findDuplicates(null);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid company data');
    });

    test('should handle database errors during duplicate detection', async () => {
      mockDbService.dbAll.mockRejectedValueOnce(new Error('Database error'));

      const company = { id: '1', name: 'Test', domain: 'test.com' };
      const result = await intelligenceService.findDuplicates(company);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should validate merge options', async () => {
      const invalidOptions = {
        primaryId: '',
        duplicateId: 'dup-1',
        mergedData: {}
      };

      const result = await intelligenceService.executeMerge(invalidOptions);
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('primary');
    });
  });
});
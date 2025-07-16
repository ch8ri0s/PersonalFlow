import crypto from 'crypto';
import { CompanyTrackingService, Company, CompanyEmployment, CompanyTrackingResult, SectorClusteringResult } from '../../../src/services/CompanyTrackingService';

// Mock crypto
jest.mock('crypto', () => ({
  randomUUID: jest.fn(() => 'test-uuid-123'),
}));

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Create mock services
const mockDatabaseService = {
  dbAll: jest.fn(),
  dbGet: jest.fn(),
  dbRun: jest.fn(),
  isConnected: jest.fn(() => true),
};

const mockAIService = {
  initialize: jest.fn(),
  generateOutreachTemplate: jest.fn(),
};

const mockTransformersService = {
  initialize: jest.fn(),
  generateText: jest.fn(),
};

describe('CompanyTrackingService - Comprehensive Test Suite', () => {
  let companyTrackingService: CompanyTrackingService;
  const mockCrypto = crypto as jest.Mocked<typeof crypto>;
  
  const mockCompany: Company = {
    id: 'company-1',
    name: 'Test Company',
    domain: 'test.com',
    website: 'https://test.com',
    industry: 'Technology',
    sector: 'Software',
    size: '50-100',
    location: 'San Francisco',
    description: 'A test company',
    logo_url: 'https://test.com/logo.png',
    confidence_score: 0.9,
    created_at: '2023-01-01T00:00:00.000Z',
    updated_at: '2023-01-01T00:00:00.000Z',
  };

  const mockEmployment: CompanyEmployment = {
    id: 'employment-1',
    contact_id: 'contact-1',
    company_id: 'company-1',
    role: 'Software Engineer',
    start_date: '2023-01-01',
    end_date: undefined,
    is_primary: true,
    confidence_score: 0.8,
    detection_method: 'email_domain',
    created_at: '2023-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Setup default mock returns
    mockDatabaseService.dbAll.mockResolvedValue([]);
    mockDatabaseService.dbGet.mockResolvedValue(null);
    mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 'test-id' });
    mockAIService.initialize.mockResolvedValue(undefined);
    mockTransformersService.initialize.mockResolvedValue(undefined);
    mockCrypto.randomUUID.mockReturnValue('test-uuid-123');
    
    // Create fresh service instance
    companyTrackingService = new CompanyTrackingService(
      mockDatabaseService as any,
      mockAIService as any,
      mockTransformersService as any
    );
  });

  describe('Initialization', () => {
    it('should initialize successfully with all services', async () => {
      await companyTrackingService.initialize();
      
      expect(mockAIService.initialize).toHaveBeenCalled();
      expect(mockTransformersService.initialize).toHaveBeenCalled();
      expect((companyTrackingService as any).initialized).toBe(true);
    });

    it('should initialize without optional AI services', async () => {
      const serviceWithoutAI = new CompanyTrackingService(mockDatabaseService as any);
      
      await serviceWithoutAI.initialize();
      
      expect((serviceWithoutAI as any).initialized).toBe(true);
    });

    it('should throw error without database service', () => {
      expect(() => new CompanyTrackingService()).toThrow('DatabaseService is required for CompanyTrackingService');
    });

    it('should handle AI service initialization errors gracefully', async () => {
      mockAIService.initialize.mockRejectedValue(new Error('AI service error'));
      
      await expect(companyTrackingService.initialize()).rejects.toThrow('AI service error');
    });

    it('should not initialize twice', async () => {
      await companyTrackingService.initialize();
      await companyTrackingService.initialize(); // Second call
      
      expect(mockAIService.initialize).toHaveBeenCalledTimes(1);
    });

    it('should shutdown gracefully', async () => {
      await companyTrackingService.initialize();
      await companyTrackingService.shutdown();
      
      expect((companyTrackingService as any).initialized).toBe(false);
    });
  });

  describe('Domain Tracking', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
      jest.clearAllMocks();
    });

    describe('trackByDomain', () => {
      it('should track company by valid business domain', async () => {
        const email = 'john@acme-corp.com';
        mockDatabaseService.dbGet.mockResolvedValue(null); // No existing company
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 'company-new' });
        
        const result = await companyTrackingService.trackByDomain(email);
        
        expect(result).toBeDefined();
        expect(result?.company.name).toBe('Acme Corp');
        expect(result?.company.domain).toBe('acme-corp.com');
        expect(result?.isNewCompany).toBe(true);
        expect(result?.confidence).toBeGreaterThan(0);
      });

      it('should return null for personal email domains', async () => {
        const personalEmails = [
          'user@gmail.com',
          'user@yahoo.com',
          'user@hotmail.com',
          'user@outlook.com'
        ];
        
        for (const email of personalEmails) {
          const result = await companyTrackingService.trackByDomain(email);
          expect(result).toBeNull();
        }
      });

      it('should return null for invalid email formats', async () => {
        const invalidEmails = [
          'invalid-email',
          'no-at-symbol',
          '',
          undefined,
          null
        ];
        
        for (const email of invalidEmails) {
          const result = await companyTrackingService.trackByDomain(email as any);
          expect(result).toBeNull();
        }
      });

      it('should find existing company by domain', async () => {
        const email = 'john@test.com';
        mockDatabaseService.dbGet.mockResolvedValue(mockCompany);
        
        const result = await companyTrackingService.trackByDomain(email);
        
        expect(result).toBeDefined();
        expect(result?.company).toEqual(mockCompany);
        expect(result?.isNewCompany).toBe(false);
      });

      it('should find existing company by known domain mapping', async () => {
        const email = 'john@apple.com';
        mockDatabaseService.dbGet
          .mockResolvedValueOnce(null) // No domain match
          .mockResolvedValueOnce({ ...mockCompany, name: 'Apple Inc.' }); // Name match
        
        const result = await companyTrackingService.trackByDomain(email);
        
        expect(result).toBeDefined();
        expect(result?.company.name).toBe('Apple Inc.');
        expect(result?.isNewCompany).toBe(false);
      });

      it('should trigger AI sector clustering for new companies', async () => {
        const email = 'john@newcompany.com';
        mockDatabaseService.dbGet.mockResolvedValue(null);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 'company-new' });
        
        // Mock successful AI clustering
        const clusteringSpy = jest.spyOn(companyTrackingService, 'clusterCompanySector').mockResolvedValue({
          company_id: 'company-new',
          industry: 'Technology',
          sector: 'Software',
          confidence: 0.8,
          reasoning: 'AI classification'
        });
        
        const result = await companyTrackingService.trackByDomain(email);
        
        expect(result?.isNewCompany).toBe(true);
        expect(clusteringSpy).toHaveBeenCalledWith('test-uuid-123');
      });

      it('should handle sector clustering errors gracefully', async () => {
        const email = 'john@errorcompany.com';
        mockDatabaseService.dbGet.mockResolvedValue(null);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 'company-new' });
        
        const clusteringSpy = jest.spyOn(companyTrackingService, 'clusterCompanySector')
          .mockRejectedValue(new Error('AI clustering failed'));
        
        const result = await companyTrackingService.trackByDomain(email);
        
        expect(result).toBeDefined(); // Should still return company result
        expect(clusteringSpy).toHaveBeenCalled();
      });
    });

    describe('Domain confidence scoring', () => {
      it('should assign high confidence to known company domains', () => {
        const confidence = (companyTrackingService as any).calculateDomainConfidence('apple.com');
        expect(confidence).toBe(0.95);
      });

      it('should assign medium confidence to business-like domains', () => {
        const confidence1 = (companyTrackingService as any).calculateDomainConfidence('company.co');
        const confidence2 = (companyTrackingService as any).calculateDomainConfidence('business.corp');
        const confidence3 = (companyTrackingService as any).calculateDomainConfidence('firm.inc');
        
        expect(confidence1).toBe(0.8);
        expect(confidence2).toBe(0.8);
        expect(confidence3).toBe(0.8);
      });

      it('should assign lower confidence to generic domains', () => {
        const confidence1 = (companyTrackingService as any).calculateDomainConfidence('test.com');
        const confidence2 = (companyTrackingService as any).calculateDomainConfidence('example.net');
        const confidence3 = (companyTrackingService as any).calculateDomainConfidence('sample.org');
        
        expect(confidence1).toBe(0.6);
        expect(confidence2).toBe(0.6);
        expect(confidence3).toBe(0.6);
      });

      it('should assign default confidence to unknown domains', () => {
        const confidence = (companyTrackingService as any).calculateDomainConfidence('unknown.xyz');
        expect(confidence).toBe(0.5);
      });
    });

    describe('Company name inference', () => {
      it('should infer company names from domains', () => {
        const testCases = [
          { domain: 'acme-corp.com', expected: 'Acme Corp' },
          { domain: 'big_company.com', expected: 'Big Company' },
          { domain: 'single.com', expected: 'Single' },
          { domain: 'multi-word-company.com', expected: 'Multi Word Company' }
        ];
        
        testCases.forEach(({ domain, expected }) => {
          const name = (companyTrackingService as any).inferCompanyName(domain);
          expect(name).toBe(expected);
        });
      });

      it('should use known mappings for well-known domains', () => {
        const name = (companyTrackingService as any).inferCompanyName('google.com');
        expect(name).toBe('Google');
      });
    });
  });

  describe('Employment Management', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
      jest.clearAllMocks();
    });

    describe('linkContactToCompany', () => {
      it('should create new employment relationship', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null); // No existing employment
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 'employment-1' });
        
        const result = await companyTrackingService.linkContactToCompany(
          'contact-1',
          'company-1',
          {
            role: 'Software Engineer',
            startDate: '2023-01-01',
            isPrimary: true,
            detectionMethod: 'manual'
          }
        );
        
        expect(result.contact_id).toBe('contact-1');
        expect(result.company_id).toBe('company-1');
        expect(result.role).toBe('Software Engineer');
        expect(result.is_primary).toBe(true);
        expect(result.detection_method).toBe('manual');
      });

      it('should return existing employment if already exists', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockEmployment);
        
        const result = await companyTrackingService.linkContactToCompany(
          'contact-1',
          'company-1'
        );
        
        expect(result).toEqual(expect.objectContaining({
          contact_id: 'contact-1',
          company_id: 'company-1'
        }));
      });

      it('should unset other primary employments when setting new primary', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        await companyTrackingService.linkContactToCompany(
          'contact-1',
          'company-1',
          { isPrimary: true }
        );
        
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          'UPDATE people_companies SET is_primary = 0 WHERE contact_id = ?',
          ['contact-1']
        );
      });

      it('should handle database errors', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        const error = new Error('Database error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        await expect(companyTrackingService.linkContactToCompany('contact-1', 'company-1'))
          .rejects.toThrow('Database error');
      });
    });

    describe('getContactCompanyHistory', () => {
      it('should return contact employment history', async () => {
        const mockHistory = [
          {
            ...mockEmployment,
            company_id: 'company-1',
            company_name: 'Current Company',
            company_domain: 'current.com',
            company_industry: 'Technology',
            company_sector: 'Software'
          },
          {
            ...mockEmployment,
            id: 'employment-2',
            company_id: 'company-2',
            company_name: 'Previous Company',
            company_domain: 'previous.com',
            is_primary: false
          }
        ];
        
        mockDatabaseService.dbAll.mockResolvedValue(mockHistory);
        
        const result = await companyTrackingService.getContactCompanyHistory('contact-1');
        
        expect(result).toHaveLength(2);
        expect(result[0].company.name).toBe('Current Company');
        expect(result[0].employment.is_primary).toBe(true);
        expect(result[1].company.name).toBe('Previous Company');
        expect(result[1].employment.is_primary).toBe(false);
      });

      it('should handle contacts with no employment history', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([]);
        
        const result = await companyTrackingService.getContactCompanyHistory('contact-no-history');
        
        expect(result).toHaveLength(0);
      });

      it('should handle database errors', async () => {
        const error = new Error('Database query failed');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(companyTrackingService.getContactCompanyHistory('contact-1'))
          .rejects.toThrow('Database query failed');
      });
    });
  });

  describe('Bulk Processing', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
      jest.clearAllMocks();
    });

    describe('processAllContacts', () => {
      it('should process contacts and create companies', async () => {
        const mockContacts = [
          { id: 'contact-1', email: 'john@acme.com', job_title: 'Engineer' },
          { id: 'contact-2', email: 'jane@acme.com', job_title: 'Designer' },
          { id: 'contact-3', email: 'bob@gmail.com', job_title: 'Freelancer' } // Personal email
        ];
        
        mockDatabaseService.dbAll.mockResolvedValue(mockContacts);
        
        // Mock trackByDomain to return company for business emails
        const trackSpy = jest.spyOn(companyTrackingService, 'trackByDomain')
          .mockImplementation(async (email: string) => {
            if (email.includes('acme.com')) {
              return {
                company: { ...mockCompany, name: 'Acme Corp', domain: 'acme.com' },
                employment: { ...mockEmployment },
                isNewCompany: email === 'john@acme.com', // First one creates company
                isNewEmployment: true,
                confidence: 0.8
              } as CompanyTrackingResult;
            }
            return null;
          });
        
        // Mock linkContactToCompany
        const linkSpy = jest.spyOn(companyTrackingService, 'linkContactToCompany')
          .mockResolvedValue(mockEmployment);
        
        const result = await companyTrackingService.processAllContacts();
        
        expect(result.processed).toBe(3);
        expect(result.companiesCreated).toBe(1); // Only john@acme.com creates new company
        expect(result.employmentsCreated).toBe(2); // john and jane
        expect(result.errors).toHaveLength(0);
        
        expect(trackSpy).toHaveBeenCalledTimes(3);
        expect(linkSpy).toHaveBeenCalledTimes(2);
      });

      it('should handle processing errors gracefully', async () => {
        const mockContacts = [
          { id: 'contact-1', email: 'john@valid.com' },
          { id: 'contact-2', email: 'jane@error.com' }
        ];
        
        mockDatabaseService.dbAll.mockResolvedValue(mockContacts);
        
        const trackSpy = jest.spyOn(companyTrackingService, 'trackByDomain')
          .mockImplementation(async (email: string) => {
            if (email.includes('error.com')) {
              throw new Error('Processing error');
            }
            return {
              company: mockCompany,
              employment: mockEmployment,
              isNewCompany: true,
              isNewEmployment: true,
              confidence: 0.8
            } as CompanyTrackingResult;
          });
        
        const linkSpy = jest.spyOn(companyTrackingService, 'linkContactToCompany')
          .mockResolvedValue(mockEmployment);
        
        const result = await companyTrackingService.processAllContacts();
        
        expect(result.processed).toBe(2);
        expect(result.companiesCreated).toBe(1);
        expect(result.employmentsCreated).toBe(1);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain('contact-2: Processing error');
      });

      it('should handle database query errors', async () => {
        const error = new Error('Database connection failed');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(companyTrackingService.processAllContacts())
          .rejects.toThrow('Database connection failed');
      });
    });
  });

  describe('AI Sector Clustering', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
      jest.clearAllMocks();
    });

    describe('clusterCompanySector', () => {
      it('should classify company sector using AI service', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockCompany);
        mockAIService.generateOutreachTemplate.mockResolvedValue(
          '```json\n{"industry":"Technology","sector":"Software","confidence":0.85,"reasoning":"AI analysis"}\n```'
        );
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await companyTrackingService.clusterCompanySector('company-1');
        
        expect(result).toEqual({
          company_id: 'company-1',
          industry: 'Technology',
          sector: 'Software',
          confidence: 0.85,
          reasoning: 'AI analysis'
        });
        
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          'UPDATE companies SET industry = ?, sector = ?, updated_at = ? WHERE id = ?',
          ['Technology', 'Software', expect.any(String), 'company-1']
        );
      });

      it('should use transformers service as fallback', async () => {
        const serviceWithoutAI = new CompanyTrackingService(
          mockDatabaseService as any,
          undefined,
          mockTransformersService as any
        );
        await serviceWithoutAI.initialize();
        
        mockDatabaseService.dbGet.mockResolvedValue(mockCompany);
        mockTransformersService.generateText.mockResolvedValue('Technology');
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await serviceWithoutAI.clusterCompanySector('company-1');
        
        expect(result).toEqual({
          company_id: 'company-1',
          industry: 'Technology',
          sector: 'Software',
          confidence: 0.7,
          reasoning: 'Classified using local transformer model'
        });
      });

      it('should fall back to rule-based classification', async () => {
        const serviceWithoutAI = new CompanyTrackingService(mockDatabaseService as any);
        await serviceWithoutAI.initialize();
        
        const techCompany = { ...mockCompany, name: 'TechSoft Solutions', domain: 'techsoft.com' };
        mockDatabaseService.dbGet.mockResolvedValue(techCompany);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await serviceWithoutAI.clusterCompanySector('company-1');
        
        expect(result).toEqual({
          company_id: 'company-1',
          industry: 'Technology',
          sector: 'Software',
          confidence: 0.3,
          reasoning: 'Rule-based classification using company name and domain patterns'
        });
      });

      it('should handle company not found', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        
        await expect(companyTrackingService.clusterCompanySector('non-existent'))
          .rejects.toThrow('Company not found: non-existent');
      });

      it('should handle AI service errors gracefully', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockCompany);
        mockAIService.generateOutreachTemplate.mockRejectedValue(new Error('AI service error'));
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await companyTrackingService.clusterCompanySector('company-1');
        
        // Should fall back to rule-based classification
        expect(result?.industry).toBe('Technology');
        expect(result?.confidence).toBe(0.3);
      });
    });

    describe('batchClusterSectors', () => {
      it('should batch process companies for sector clustering', async () => {
        const mockCompanies = [
          { id: 'company-1', name: 'TechCorp', industry: null },
          { id: 'company-2', name: 'HealthCare Inc', industry: 'Other' },
          { id: 'company-3', name: 'Already Classified', industry: 'Finance' } // Should be included due to "Other" filter
        ];
        
        mockDatabaseService.dbAll.mockResolvedValue(mockCompanies.slice(0, 2)); // Only first 2 need clustering
        
        const clusterSpy = jest.spyOn(companyTrackingService, 'clusterCompanySector')
          .mockImplementation(async (companyId: string) => ({
            company_id: companyId,
            industry: 'Technology',
            sector: 'Software',
            confidence: 0.8,
            reasoning: 'Test classification'
          }));
        
        const result = await companyTrackingService.batchClusterSectors();
        
        expect(result.processed).toBe(2);
        expect(result.clustered).toBe(2);
        expect(result.errors).toHaveLength(0);
        expect(clusterSpy).toHaveBeenCalledTimes(2);
      });

      it('should handle clustering errors in batch', async () => {
        const mockCompanies = [
          { id: 'company-1', name: 'GoodCorp', industry: null },
          { id: 'company-2', name: 'ErrorCorp', industry: null }
        ];
        
        mockDatabaseService.dbAll.mockResolvedValue(mockCompanies);
        
        const clusterSpy = jest.spyOn(companyTrackingService, 'clusterCompanySector')
          .mockImplementation(async (companyId: string) => {
            if (companyId === 'company-2') {
              throw new Error('Clustering failed');
            }
            return {
              company_id: companyId,
              industry: 'Technology',
              sector: 'Software',
              confidence: 0.8,
              reasoning: 'Test classification'
            };
          });
        
        const result = await companyTrackingService.batchClusterSectors();
        
        expect(result.processed).toBe(2);
        expect(result.clustered).toBe(1);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain('company-2: Clustering failed');
      });
    });

    describe('Rule-based classification', () => {
      it('should classify technology companies', () => {
        const techCompanies = [
          { name: 'TechSoft', domain: 'techsoft.com' },
          { name: 'Software Solutions', domain: 'solutions.com' },
          { name: 'AI Company', domain: 'ai.app' },
          { name: 'DataTech', domain: 'datatech.dev' }
        ];
        
        techCompanies.forEach(company => {
          const result = (companyTrackingService as any).classifyCompanySector({
            id: 'test',
            ...company
          });
          
          expect(result.industry).toBe('Technology');
          expect(result.sector).toBe('Software');
        });
      });

      it('should classify healthcare companies', () => {
        const healthCompanies = [
          { name: 'HealthCare Corp', domain: 'healthcare.com' },
          { name: 'Medical Solutions', domain: 'medical.com' },
          { name: 'BioPharma', domain: 'biopharma.com' },
          { name: 'City Hospital', domain: 'hospital.org' }
        ];
        
        healthCompanies.forEach(company => {
          const result = (companyTrackingService as any).classifyCompanySector({
            id: 'test',
            ...company
          });
          
          expect(result.industry).toBe('Healthcare');
          expect(result.sector).toBe('Medical Services');
        });
      });

      it('should classify financial companies', () => {
        const financeCompanies = [
          { name: 'Investment Bank', domain: 'bank.com' },
          { name: 'Finance Corp', domain: 'finance.com' },
          { name: 'Capital Partners', domain: 'capital.com' },
          { name: 'Insurance Group', domain: 'insurance.com' }
        ];
        
        financeCompanies.forEach(company => {
          const result = (companyTrackingService as any).classifyCompanySector({
            id: 'test',
            ...company
          });
          
          expect(result.industry).toBe('Finance');
          expect(result.sector).toBe('Financial Services');
        });
      });

      it('should default to Other for unrecognized companies', () => {
        const unknownCompany = { name: 'Random Corp', domain: 'random.xyz' };
        
        const result = (companyTrackingService as any).classifyCompanySector({
          id: 'test',
          ...unknownCompany
        });
        
        expect(result.industry).toBe('Other');
        expect(result.sector).toBe('General');
        expect(result.confidence).toBe(0.3);
      });
    });
  });

  describe('Data Mapping and Utilities', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
    });

    it('should correctly extract domain from email', () => {
      const testCases = [
        { email: 'user@domain.com', expected: 'domain.com' },
        { email: 'USER@DOMAIN.COM', expected: 'domain.com' },
        { email: 'user@sub.domain.com', expected: 'sub.domain.com' },
        { email: 'invalid-email', expected: '' },
        { email: '@domain.com', expected: 'domain.com' }
      ];
      
      testCases.forEach(({ email, expected }) => {
        const domain = (companyTrackingService as any).extractDomain(email);
        expect(domain).toBe(expected);
      });
    });

    it('should identify non-company domains', () => {
      const personalDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'];
      const businessDomains = ['apple.com', 'microsoft.com', 'custom-business.com'];
      
      personalDomains.forEach(domain => {
        expect((companyTrackingService as any).NON_COMPANY_DOMAINS.has(domain)).toBe(true);
      });
      
      businessDomains.forEach(domain => {
        expect((companyTrackingService as any).NON_COMPANY_DOMAINS.has(domain)).toBe(false);
      });
    });

    it('should map database rows to Company objects', () => {
      const dbRow = {
        id: 'company-1',
        name: 'Test Company',
        domain: 'test.com',
        industry: 'Technology',
        sector: 'Software',
        size: '10-50',
        location: 'SF',
        website: 'https://test.com',
        linkedin: 'https://linkedin.com/company/test',
        description: 'A test company',
        logo_url: 'https://test.com/logo.png',
        confidence_score: 0.9,
        created_at: '2023-01-01T00:00:00.000Z',
        updated_at: '2023-01-01T00:00:00.000Z'
      };
      
      const company = (companyTrackingService as any).mapToCompany(dbRow);
      
      expect(company).toEqual(dbRow);
    });

    it('should map database rows to CompanyEmployment objects', () => {
      const dbRow = {
        id: 'employment-1',
        contact_id: 'contact-1',
        company_id: 'company-1',
        role: 'Engineer',
        start_date: '2023-01-01',
        end_date: null,
        is_primary: 1,
        confidence_score: 0.8,
        detection_method: 'email_domain',
        created_at: '2023-01-01T00:00:00.000Z'
      };
      
      const employment = (companyTrackingService as any).mapToCompanyEmployment(dbRow);
      
      expect(employment.is_primary).toBe(true); // Should convert 1 to boolean
      expect(employment.detection_method).toBe('email_domain');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(async () => {
      await companyTrackingService.initialize();
      jest.clearAllMocks();
    });

    it('should handle database connection errors', async () => {
      const error = new Error('Database connection failed');
      mockDatabaseService.dbGet.mockRejectedValue(error);
      
      await expect(companyTrackingService.trackByDomain('test@example.com'))
        .rejects.toThrow('Database connection failed');
    });

    it('should ensure initialization before operations', async () => {
      const uninitializedService = new CompanyTrackingService(mockDatabaseService as any);
      
      // Should auto-initialize
      await uninitializedService.trackByDomain('test@example.com');
      
      expect((uninitializedService as any).initialized).toBe(true);
    });

    it('should handle malformed AI responses', async () => {
      mockDatabaseService.dbGet.mockResolvedValue(mockCompany);
      mockAIService.generateOutreachTemplate.mockResolvedValue('Invalid JSON response');
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await companyTrackingService.clusterCompanySector('company-1');
      
      // Should fall back to rule-based classification
      expect(result?.reasoning).toContain('Rule-based classification');
    });

    it('should handle empty contact lists gracefully', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      
      const result = await companyTrackingService.processAllContacts();
      
      expect(result.processed).toBe(0);
      expect(result.companiesCreated).toBe(0);
      expect(result.employmentsCreated).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('should handle null/undefined employment fields', async () => {
      const employment = {
        ...mockEmployment,
        role: null,
        start_date: undefined,
        end_date: null
      };
      
      const mapped = (companyTrackingService as any).mapToCompanyEmployment(employment);
      
      expect(mapped.role).toBeNull();
      expect(mapped.start_date).toBeUndefined();
      expect(mapped.end_date).toBeNull();
    });
  });
});
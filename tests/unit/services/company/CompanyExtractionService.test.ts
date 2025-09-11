import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CompanyExtractionService, ExtractionResult, EmailSignatureData } from '../../../../src/services/company/CompanyExtractionService';
import { Company } from '../../../../src/services/company/CompanyService';

// Mock the dependencies
vi.mock('../../../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: class MockCompanyEntityMixin {
    entityToCompany(entity: any) {
      if (!entity) return null;
      return {
        id: entity.id,
        name: entity.name,
        domain: entity.properties ? JSON.parse(entity.properties).domain : undefined,
        website: entity.properties ? JSON.parse(entity.properties).website : undefined,
        industry: entity.properties ? JSON.parse(entity.properties).industry : undefined,
        location: entity.properties ? JSON.parse(entity.properties).location : undefined,
        confidence_score: entity.confidence || 0.8,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      } as Company;
    }

    createCompanyEntity(db: any, company: Company) {
      return {
        ...company,
        id: company.id || 'new-company-id'
      };
    }

    updateCompanyEntity(db: any, companyId: string, updates: Partial<Company>) {
      return Promise.resolve();
    }
  }
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('crypto', () => ({
  default: {
    randomUUID: vi.fn(() => 'test-uuid-123')
  }
}));

describe('CompanyExtractionService', () => {
  let mockDb: any;
  let extractionService: CompanyExtractionService;

  const sampleCompany: Company = {
    id: 'company-1',
    name: 'Apple Inc.',
    domain: 'apple.com',
    website: 'https://apple.com',
    industry: 'Technology',
    confidence_score: 0.95,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z'
  };

  beforeEach(() => {
    // Mock database service
    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn()
    };

    // Mock Date.now for consistent timestamps
    vi.spyOn(Date, 'now').mockReturnValue(1640995200000); // 2022-01-01

    extractionService = new CompanyExtractionService(mockDb);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Basic Email Extraction', () => {
    it('should extract company from business email domain', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing company
      
      const result = await extractionService.extractFromEmail('john@apple.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.name).toBe('Apple Inc.');
      expect(result.data?.domain).toBe('apple.com');
      expect(result.data?.website).toBe('https://apple.com');
    });

    it('should skip personal email domains', async () => {
      const result = await extractionService.extractFromEmail('john@gmail.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle invalid email addresses', async () => {
      const result = await extractionService.extractFromEmail('invalid-email');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle empty or null email addresses', async () => {
      const result1 = await extractionService.extractFromEmail('');
      const result2 = await extractionService.extractFromEmail(null as any);

      expect(result1.success).toBe(true);
      expect(result1.data).toBeNull();
      expect(result2.success).toBe(true);
      expect(result2.data).toBeNull();
    });

    it('should return existing company if found', async () => {
      // Mock existing company
      mockDb.dbGet.mockResolvedValueOnce({
        id: 'existing-company',
        name: 'Apple Inc.',
        type: 'company',
        properties: JSON.stringify({
          domain: 'apple.com',
          website: 'https://apple.com'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      });

      const result = await extractionService.extractFromEmail('john@apple.com');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('existing-company');
    });
  });

  describe('Domain Analysis', () => {
    it('should correctly identify international domains', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@company.co.uk');

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Company');
      expect(result.data?.domain).toBe('company.co.uk');
    });

    it('should handle subdomain scenarios', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@sales.company.com');

      expect(result.success).toBe(true);
      expect(result.data?.domain).toBe('sales.company.com');
    });

    it('should identify business indicators in domains', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@acme-corp.com');

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Acme Corp');
    });

    it('should handle complex domain structures', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const tests = [
        { email: 'john@tech-solutions.co.uk', expectedName: 'Tech Solutions' },
        { email: 'mary@consulting-inc.ca', expectedName: 'Consulting Inc' },
        { email: 'bob@enterprise-systems.de', expectedName: 'Enterprise Systems' }
      ];

      for (const test of tests) {
        const result = await extractionService.extractFromEmail(test.email);
        expect(result.success).toBe(true);
        expect(result.data?.name).toBe(test.expectedName);
      }
    });
  });

  describe('Confidence Scoring', () => {
    it('should assign high confidence to known company domains', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@google.com');

      expect(result.success).toBe(true);
      expect(result.data?.confidence_score).toBeGreaterThan(0.9);
      expect(result.data?.name).toBe('Google');
    });

    it('should assign medium confidence to business-like domains', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@acme-technologies.com');

      expect(result.success).toBe(true);
      expect(result.data?.confidence_score).toBeGreaterThan(0.6);
      expect(result.data?.confidence_score).toBeLessThan(0.9);
    });

    it('should handle edge case domains with appropriate confidence', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@unknowncompany123.com');

      expect(result.success).toBe(true);
      expect(result.data?.confidence_score).toBeGreaterThan(0.5);
      expect(result.data?.confidence_score).toBeLessThan(0.8);
    });
  });

  describe('Email Signature Extraction', () => {
    const sampleSignature = `
John Smith
Senior Software Engineer
Apple Inc.
1 Infinite Loop
Cupertino, CA 95014
Phone: (408) 996-1010
www.apple.com
    `.trim();

    it('should extract company information from email signature', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmailSignature(sampleSignature, 'john@apple.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data) {
        expect(result.data.company.name).toBe('Apple Inc.');
        expect(result.data.signatureData?.companyName).toBe('Apple Inc.');
        expect(result.data.signatureData?.jobTitle).toBe('Senior Software Engineer');
        expect(result.data.signatureData?.address).toContain('Cupertino');
        expect(result.data.signatureData?.phone).toBe('(408) 996-1010');
        expect(result.data.signatureData?.website).toBe('https://www.apple.com');
        expect(result.data.extractionMethod).toBe('signature');
      }
    });

    it('should handle signatures without company name', async () => {
      const signatureWithoutCompany = `
John Smith
Software Engineer
Phone: (555) 123-4567
      `.trim();

      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmailSignature(signatureWithoutCompany, 'john@techcorp.com');

      expect(result.success).toBe(true);
      expect(result.data?.extractionMethod).toBe('domain');
    });

    it('should skip signatures from personal email domains', async () => {
      const result = await extractionService.extractFromEmailSignature(sampleSignature, 'john@gmail.com');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should calculate enhanced confidence for signature data', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const richSignature = `
Jane Doe
VP of Engineering
Microsoft Corporation
1 Microsoft Way
Redmond, WA 98052
Phone: (425) 882-8080
Website: https://microsoft.com
      `.trim();

      const result = await extractionService.extractFromEmailSignature(richSignature, 'jane@microsoft.com');

      expect(result.success).toBe(true);
      expect(result.data?.confidence).toBeGreaterThan(0.9); // High confidence with rich signature data
    });

    it('should parse various signature formats', async () => {
      const signatures = [
        {
          signature: 'John Smith | CEO | Apple Inc. | john@apple.com | +1 408 996 1010',
          expectedCompany: 'Apple Inc.',
          expectedTitle: 'CEO'
        },
        {
          signature: 'Mary Johnson\nDirector of Sales\nTech Solutions LLC\n555-123-4567',
          expectedCompany: 'Tech Solutions LLC',
          expectedTitle: 'Director of Sales'
        }
      ];

      mockDb.dbGet.mockResolvedValue(null);

      for (const test of signatures) {
        const result = await extractionService.extractFromEmailSignature(test.signature, 'test@company.com');
        expect(result.success).toBe(true);
        expect(result.data?.signatureData?.companyName).toContain(test.expectedCompany);
      }
    });
  });

  describe('Bulk Contact Processing', () => {
    beforeEach(() => {
      // Mock contacts with emails
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer', created_at: '2023-01-01T00:00:00Z' },
        { id: 'contact-2', email: 'mary@microsoft.com', job_title: 'Manager', created_at: '2023-01-02T00:00:00Z' },
        { id: 'contact-3', email: 'bob@gmail.com', job_title: 'Freelancer', created_at: '2023-01-03T00:00:00Z' }
      ]);

      // Mock company extraction results
      mockDb.dbGet
        .mockResolvedValueOnce(null) // No existing company for apple.com
        .mockResolvedValueOnce(null) // No existing company for microsoft.com
        .mockResolvedValueOnce(null); // For gmail.com (will be skipped)

      // Mock employment relation checks
      mockDb.dbGet
        .mockResolvedValueOnce(null) // No existing employment for contact-1
        .mockResolvedValueOnce(null); // No existing employment for contact-2

      // Mock relation updates (for setting other employments to non-primary)
      mockDb.dbAll.mockResolvedValue([]);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });
    });

    it('should process all contacts and create companies from business emails', async () => {
      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(3);
      expect(result.data?.companiesCreated).toBe(2); // Apple and Microsoft
      expect(result.data?.employmentsCreated).toBe(2);
      expect(result.data?.errors).toHaveLength(0);
    });

    it('should handle processing errors gracefully', async () => {
      // Mock an error during processing
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-error', email: 'invalid@domain', created_at: '2023-01-01T00:00:00Z' }
      ]);

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
    });

    it('should process in batches to prevent system overload', async () => {
      // Mock large number of contacts
      const largeContactList = Array.from({ length: 25 }, (_, i) => ({
        id: `contact-${i}`,
        email: `user${i}@company${i}.com`,
        created_at: '2023-01-01T00:00:00Z'
      }));

      mockDb.dbAll.mockResolvedValueOnce(largeContactList);
      mockDb.dbGet.mockResolvedValue(null); // No existing companies
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(25);
    });

    it('should link contacts to existing companies when found', async () => {
      // Mock existing company
      mockDb.dbGet
        .mockResolvedValueOnce({
          id: 'existing-apple',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({ domain: 'apple.com' }),
          created_at: '2022-01-01T00:00:00Z', // Older than threshold
          updated_at: '2022-01-01T00:00:00Z'
        });

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.companiesCreated).toBe(1); // Only Microsoft is new
      expect(result.data?.employmentsCreated).toBe(2); // Both contacts linked
    });
  });

  describe('Company Creation and Updates', () => {
    it('should create company with proper metadata', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@newcompany.com');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('test-uuid-123');
      expect(result.data?.name).toBe('Newcompany');
      expect(result.data?.domain).toBe('newcompany.com');
      expect(result.data?.website).toBe('https://newcompany.com');
      expect(result.data?.created_at).toBeDefined();
      expect(result.data?.updated_at).toBeDefined();
    });

    it('should handle company creation failures', async () => {
      // Mock entity helper to throw error
      const mockEntityMixin = (extractionService as any).companyEntityHelper;
      const originalCreate = mockEntityMixin.createCompanyEntity;
      mockEntityMixin.createCompanyEntity = vi.fn().mockRejectedValue(new Error('Database error'));

      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@failcompany.com');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');

      // Restore original method
      mockEntityMixin.createCompanyEntity = originalCreate;
    });

    it('should update company with signature data when available', async () => {
      const existingCompany = {
        id: 'existing-company',
        name: 'Apple Inc.',
        type: 'company',
        properties: JSON.stringify({ domain: 'apple.com' }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbGet.mockResolvedValueOnce(existingCompany);
      
      const signatureWithAddress = `
John Smith
Apple Inc.
1 Infinite Loop
Cupertino, CA 95014
Website: https://apple.com
      `.trim();

      const result = await extractionService.extractFromEmailSignature(signatureWithAddress, 'john@apple.com');

      expect(result.success).toBe(true);
      expect(result.data?.company.id).toBe('existing-company');
    });
  });

  describe('Employment Relationship Management', () => {
    beforeEach(() => {
      // Mock successful database operations
      mockDb.dbGet.mockResolvedValue(null); // No existing employment
      mockDb.dbAll.mockResolvedValue([]); // No other employments to update
      mockDb.dbRun.mockResolvedValue({ changes: 1 });
    });

    it('should create primary employment relationship', async () => {
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer', created_at: '2023-01-01T00:00:00Z' }
      ]);

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.employmentsCreated).toBe(1);
    });

    it('should handle existing employment relationships', async () => {
      mockDb.dbGet
        .mockResolvedValueOnce(null) // No existing company
        .mockResolvedValueOnce({ // Existing employment
          id: 'employment-1',
          from_entity_id: 'contact-1',
          to_entity_id: 'company-1',
          type: 'employment',
          properties: JSON.stringify({
            role: 'Engineer',
            is_primary: true,
            detection_method: 'email_domain'
          }),
          created_at: '2023-01-01T00:00:00Z'
        });

      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer', created_at: '2023-01-01T00:00:00Z' }
      ]);

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.employmentsCreated).toBe(0); // No new employment created
    });

    it('should set employment as primary and update other employments', async () => {
      // Mock existing other employments
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer', created_at: '2023-01-01T00:00:00Z' }
      ]).mockResolvedValueOnce([ // Other employments for this contact
        {
          id: 'employment-old',
          properties: JSON.stringify({ is_primary: true })
        }
      ]);

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE relations SET properties'),
        expect.arrayContaining([
          expect.stringContaining('"is_primary":false'),
          'employment-old'
        ])
      );
    });
  });

  describe('Performance and Edge Cases', () => {
    it('should handle concurrent company creation requests', async () => {
      mockDb.dbGet.mockResolvedValue(null);
      
      const emails = [
        'user1@concurrentcompany.com',
        'user2@concurrentcompany.com',
        'user3@concurrentcompany.com'
      ];

      const promises = emails.map(email => 
        extractionService.extractFromEmail(email)
      );

      const results = await Promise.all(promises);

      results.forEach(result => {
        expect(result.success).toBe(true);
        expect(result.data?.domain).toBe('concurrentcompany.com');
      });
    });

    it('should handle memory efficiently with large datasets', async () => {
      // Create large mock dataset
      const largeContactSet = Array.from({ length: 1000 }, (_, i) => ({
        id: `contact-${i}`,
        email: `user${i}@company${Math.floor(i/100)}.com`,
        created_at: '2023-01-01T00:00:00Z'
      }));

      mockDb.dbAll.mockResolvedValueOnce(largeContactSet);
      mockDb.dbGet.mockResolvedValue(null);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(1000);
    });

    it('should handle malformed signature data gracefully', async () => {
      const malformedSignature = `
!@#$%^&*()
Random text without structure
123456789
      `.trim();

      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmailSignature(malformedSignature, 'john@company.com');

      expect(result.success).toBe(true);
      expect(result.data?.extractionMethod).toBe('domain');
    });

    it('should handle database connection issues', async () => {
      mockDb.dbGet.mockRejectedValueOnce(new Error('Database connection failed'));
      
      const result = await extractionService.extractFromEmail('john@company.com');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });
  });

  describe('Integration with Company Entity System', () => {
    it('should properly transform between entity and company formats', async () => {
      const mockEntity = {
        id: 'company-1',
        name: 'Test Company',
        type: 'company',
        properties: JSON.stringify({
          domain: 'test.com',
          website: 'https://test.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbGet.mockResolvedValueOnce(mockEntity);
      
      const result = await extractionService.extractFromEmail('john@test.com');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('company-1');
      expect(result.data?.name).toBe('Test Company');
      expect(result.data?.domain).toBe('test.com');
      expect(result.data?.website).toBe('https://test.com');
      expect(result.data?.industry).toBe('Technology');
    });

    it('should handle entity conversion failures', async () => {
      mockDb.dbGet.mockResolvedValueOnce({
        id: 'malformed-entity',
        name: 'Test',
        type: 'company',
        properties: 'invalid-json', // Malformed JSON
        created_at: '2023-01-01T00:00:00Z'
      });

      // Mock entity helper to return null for malformed data
      const mockEntityMixin = (extractionService as any).companyEntityHelper;
      mockEntityMixin.entityToCompany = vi.fn().mockReturnValue(null);
      
      const result = await extractionService.extractFromEmail('john@test.com');

      // Should create new company instead
      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('test-uuid-123');
    });
  });

  describe('Validation and Data Quality', () => {
    it('should validate extracted company data before creation', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@valid-company.com');

      expect(result.success).toBe(true);
      expect(result.data?.name).toBeTruthy();
      expect(result.data?.domain).toBeTruthy();
      expect(result.data?.confidence_score).toBeGreaterThan(0);
      expect(result.data?.confidence_score).toBeLessThanOrEqual(1);
    });

    it('should sanitize and normalize company names', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@acme-corp-inc.com');

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Acme Corp Inc');
    });

    it('should handle unicode and international characters', async () => {
      mockDb.dbGet.mockResolvedValueOnce(null);
      
      const result = await extractionService.extractFromEmail('john@société-française.fr');

      expect(result.success).toBe(true);
      expect(result.data?.domain).toBe('société-française.fr');
    });
  });
});
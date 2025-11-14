import { vi } from 'vitest';
import { Company } from '../../../../src/services/company/CompanyService';
import { EnrichmentJob } from '../../../../src/services/company/CompanyEnrichmentQueue';

/**
 * Test utilities for company service testing
 */

// ==================== Mock Data Factories ====================

export const createMockCompany = (overrides: Partial<Company> = {}): Company => {
  return {
    id: 'test-company-id',
    name: 'Test Company Inc.',
    domain: 'testcompany.com',
    website: 'https://testcompany.com',
    industry: 'Technology',
    location: 'San Francisco, CA',
    confidence_score: 0.8,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    ...overrides
  };
};

export const createMockCompanyList = (count: number): Company[] => {
  return Array.from({ length: count }, (_, i) => 
    createMockCompany({
      id: `company-${i + 1}`,
      name: `Company ${i + 1}`,
      domain: `company${i + 1}.com`,
      website: `https://company${i + 1}.com`
    })
  );
};

export const createMockEnrichmentJob = (overrides: Partial<EnrichmentJob> = {}): EnrichmentJob => {
  return {
    id: 'test-job-id',
    job_type: 'bulk_enrichment',
    payload: {
      companyIds: ['company-1', 'company-2'],
      batchSize: 5,
      includeDeduplication: false
    },
    priority: 5,
    status: 'queued',
    total_items: 2,
    processed_items: 0,
    failed_items: 0,
    retry_count: 0,
    max_retries: 3,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    ...overrides
  };
};

export const createMockEntity = (company: Company) => {
  return {
    id: company.id,
    name: company.name,
    type: 'company',
    properties: JSON.stringify({
      domain: company.domain,
      website: company.website,
      industry: company.industry,
      location: company.location
    }),
    created_at: company.created_at,
    updated_at: company.updated_at
  };
};

// ==================== Mock Service Builders ====================

export const createMockDatabaseService = () => {
  const mockDb = {
    dbAll: vi.fn(),
    dbGet: vi.fn(),
    dbRun: vi.fn()
  };

  // Default implementations
  mockDb.dbAll.mockResolvedValue([]);
  mockDb.dbGet.mockResolvedValue(null);
  mockDb.dbRun.mockResolvedValue({ changes: 1 });

  return mockDb;
};

export const createMockTransformersService = () => {
  return {
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi.fn().mockImplementation((text: string) => {
      // Generate consistent embeddings based on text content for testing
      const hash = text.split('').reduce((a, b) => {
        a = ((a << 5) - a) + b.charCodeAt(0);
        return a & a;
      }, 0);
      
      const embedding = new Float32Array(384); // Standard embedding size
      for (let i = 0; i < embedding.length; i++) {
        embedding[i] = Math.sin(hash + i) * 0.5 + 0.5; // Normalize to 0-1
      }
      return Promise.resolve(embedding);
    }),
    calculateSimilarity: vi.fn().mockImplementation((emb1: Float32Array, emb2: Float32Array) => {
      // Simple mock similarity calculation
      let similarity = 0;
      for (let i = 0; i < Math.min(emb1.length, emb2.length); i++) {
        similarity += emb1[i] * emb2[i];
      }
      return Math.max(0, Math.min(1, similarity / 384));
    })
  };
};

export const createMockCompanyEntityMixin = () => {
  return {
    entityToCompany: vi.fn().mockImplementation((entity: any) => {
      if (!entity) return null;
      
      const properties = entity.properties ? JSON.parse(entity.properties) : {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        website: properties.website,
        industry: properties.industry,
        location: properties.location,
        confidence_score: entity.confidence || 0.8,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      } as Company;
    }),
    
    createCompanyEntity: vi.fn().mockImplementation((db: any, company: Company) => {
      return Promise.resolve({
        ...company,
        id: company.id || `new-company-${Date.now()}`
      });
    }),
    
    updateCompanyEntity: vi.fn().mockResolvedValue(undefined)
  };
};

// ==================== Test Scenario Builders ====================

export const setupDatabaseForCompanyExtraction = (mockDb: any, companies: Company[] = []) => {
  // Mock contact queries
  mockDb.dbAll.mockImplementation((query: string) => {
    if (query.includes('SELECT DISTINCT c.*, cm.value as email FROM contacts')) {
      return Promise.resolve([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer', created_at: '2023-01-01T00:00:00Z' },
        { id: 'contact-2', email: 'mary@microsoft.com', job_title: 'Manager', created_at: '2023-01-02T00:00:00Z' },
        { id: 'contact-3', email: 'bob@gmail.com', job_title: 'Freelancer', created_at: '2023-01-03T00:00:00Z' }
      ]);
    }
    if (query.includes('SELECT * FROM relations WHERE from_entity_id')) {
      return Promise.resolve([]); // No existing employments
    }
    return Promise.resolve([]);
  });

  // Mock company existence checks
  mockDb.dbGet.mockImplementation((query: string, params: any[]) => {
    if (query.includes('SELECT * FROM entities WHERE type = \'company\'')) {
      const searchDomain = params.find((p: any) => typeof p === 'string' && p.includes('.com'));
      if (searchDomain) {
        const existingCompany = companies.find(c => c.domain === searchDomain);
        return Promise.resolve(existingCompany ? createMockEntity(existingCompany) : null);
      }
    }
    if (query.includes('SELECT * FROM relations WHERE from_entity_id')) {
      return Promise.resolve(null); // No existing employment
    }
    return Promise.resolve(null);
  });

  return mockDb;
};

export const setupDatabaseForDeduplication = (mockDb: any, companies: Company[] = []) => {
  mockDb.dbAll.mockImplementation((query: string, params?: any[]) => {
    if (query.includes('SELECT * FROM entities WHERE type = \'company\'')) {
      const excludeId = params?.[0];
      const filteredCompanies = excludeId 
        ? companies.filter(c => c.id !== excludeId)
        : companies;
      
      return Promise.resolve(filteredCompanies.map(createMockEntity));
    }
    return Promise.resolve([]);
  });

  mockDb.dbGet.mockImplementation((query: string, params: any[]) => {
    if (query.includes('SELECT * FROM entities WHERE id = ?')) {
      const companyId = params[0];
      const company = companies.find(c => c.id === companyId);
      return Promise.resolve(company ? createMockEntity(company) : null);
    }
    return Promise.resolve(null);
  });

  return mockDb;
};

export const setupDatabaseForEnrichmentQueue = (mockDb: any, jobs: EnrichmentJob[] = []) => {
  let jobStorage = [...jobs];

  mockDb.dbRun.mockImplementation((query: string, params: any[]) => {
    if (query.includes('INSERT INTO enrichment_queue')) {
      const job = createMockEnrichmentJob({
        id: params[0],
        job_type: params[1] as any,
        payload: JSON.parse(params[2]),
        priority: params[3],
        status: params[4] as any,
        total_items: params[5],
        processed_items: params[6],
        failed_items: params[7],
        retry_count: params[8],
        max_retries: params[9],
        created_at: params[12],
        updated_at: params[13]
      });
      jobStorage.push(job);
      return Promise.resolve({ changes: 1 });
    }
    if (query.includes('UPDATE enrichment_queue')) {
      return Promise.resolve({ changes: 1 });
    }
    return Promise.resolve({ changes: 0 });
  });

  mockDb.dbGet.mockImplementation((query: string, params?: any[]) => {
    if (query.includes('SELECT * FROM enrichment_queue WHERE id = ?')) {
      const jobId = params?.[0];
      return Promise.resolve(jobStorage.find(job => job.id === jobId) || null);
    }
    if (query.includes('SELECT * FROM enrichment_queue') && query.includes('status = \'queued\'')) {
      return Promise.resolve(jobStorage.find(job => job.status === 'queued') || null);
    }
    return Promise.resolve(null);
  });

  mockDb.dbAll.mockImplementation((query: string) => {
    if (query.includes('SELECT * FROM enrichment_queue') && query.includes('status IN')) {
      return Promise.resolve(jobStorage.filter(job => 
        job.status === 'queued' || job.status === 'processing'
      ));
    }
    if (query.includes('SELECT id FROM entities WHERE type = \'company\'')) {
      return Promise.resolve([
        { id: 'company-1' },
        { id: 'company-2' },
        { id: 'company-3' }
      ]);
    }
    return Promise.resolve([]);
  });

  return { mockDb, jobStorage };
};

// ==================== Performance Test Utilities ====================

export const createLargeCompanyDataset = (size: number): Company[] => {
  return Array.from({ length: size }, (_, i) => 
    createMockCompany({
      id: `large-company-${i}`,
      name: `Large Company ${i}`,
      domain: `largecompany${i}.com`,
      industry: i % 2 === 0 ? 'Technology' : 'Finance'
    })
  );
};

export const createLargeContactDataset = (size: number) => {
  return Array.from({ length: size }, (_, i) => ({
    id: `contact-${i}`,
    email: `user${i}@company${Math.floor(i / 10)}.com`,
    job_title: `Employee ${i}`,
    created_at: '2023-01-01T00:00:00Z'
  }));
};

export const measureExecutionTime = async (fn: () => Promise<any>): Promise<{ result: any; duration: number }> => {
  const startTime = performance.now();
  const result = await fn();
  const duration = performance.now() - startTime;
  return { result, duration };
};

// ==================== Assertion Helpers ====================

export const expectValidCompany = (company: Company | null | undefined) => {
  expect(company).toBeDefined();
  expect(company).not.toBeNull();
  expect(company?.id).toBeTruthy();
  expect(company?.name).toBeTruthy();
  expect(company?.confidence_score).toBeGreaterThanOrEqual(0);
  expect(company?.confidence_score).toBeLessThanOrEqual(1);
  expect(company?.created_at).toBeTruthy();
  expect(company?.updated_at).toBeTruthy();
};

export const expectValidServiceResult = (result: any) => {
  expect(result).toBeDefined();
  expect(result).toHaveProperty('success');
  expect(typeof result.success).toBe('boolean');
  
  if (result.success) {
    expect(result).toHaveProperty('data');
  } else {
    expect(result).toHaveProperty('error');
    expect(typeof result.error).toBe('string');
  }
};

export const expectValidEnrichmentJob = (job: EnrichmentJob | null | undefined) => {
  expect(job).toBeDefined();
  expect(job).not.toBeNull();
  expect(job?.id).toBeTruthy();
  expect(job?.job_type).toBeTruthy();
  expect(['bulk_enrichment', 'single_company', 'deduplication_scan', 'company_extraction']).toContain(job?.job_type);
  expect(['queued', 'processing', 'completed', 'failed', 'cancelled']).toContain(job?.status);
  expect(job?.payload).toBeDefined();
  expect(job?.priority).toBeGreaterThanOrEqual(1);
  expect(job?.priority).toBeLessThanOrEqual(10);
  expect(job?.total_items).toBeGreaterThanOrEqual(0);
  expect(job?.processed_items).toBeGreaterThanOrEqual(0);
  expect(job?.failed_items).toBeGreaterThanOrEqual(0);
  expect(job?.retry_count).toBeGreaterThanOrEqual(0);
  expect(job?.max_retries).toBeGreaterThan(0);
};

// ==================== Email and Domain Test Data ====================

export const mockEmailDomains = {
  business: [
    'apple.com',
    'microsoft.com',
    'google.com',
    'amazon.com',
    'tesla.com',
    'netflix.com',
    'spotify.com'
  ],
  personal: [
    'gmail.com',
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'icloud.com',
    'aol.com'
  ],
  international: [
    'company.co.uk',
    'business.de',
    'enterprise.fr',
    'corp.jp',
    'ltd.au',
    'inc.ca'
  ]
};

export const mockEmailSignatures = {
  simple: `
John Smith
Software Engineer
Apple Inc.
john@apple.com
  `.trim(),
  
  detailed: `
Jane Doe
VP of Engineering
Microsoft Corporation
1 Microsoft Way
Redmond, WA 98052
Phone: (425) 882-8080
Website: https://microsoft.com
jane@microsoft.com
  `.trim(),
  
  international: `
Pierre Dubois
Directeur Technique
Société Française SARL
123 Rue de la Paix
75001 Paris, France
Tél: +33 1 23 45 67 89
www.societe.fr
  `.trim(),
  
  malformed: `
Random text without structure
!@#$%^&*()
Some company name maybe???
email@somewhere.com
  `.trim()
};

// ==================== Confidence Scoring Test Data ====================

export const confidenceScenarios = {
  highConfidence: [
    { domain: 'apple.com', expectedRange: [0.9, 1.0] },
    { domain: 'google.com', expectedRange: [0.9, 1.0] },
    { domain: 'microsoft.com', expectedRange: [0.9, 1.0] }
  ],
  mediumConfidence: [
    { domain: 'acme-technologies.com', expectedRange: [0.6, 0.9] },
    { domain: 'consulting-inc.co.uk', expectedRange: [0.6, 0.9] },
    { domain: 'tech-solutions.de', expectedRange: [0.6, 0.9] }
  ],
  lowConfidence: [
    { domain: 'randomcompany123.com', expectedRange: [0.3, 0.6] },
    { domain: 'unknowndomain.info', expectedRange: [0.3, 0.6] },
    { domain: 'test123.org', expectedRange: [0.3, 0.6] }
  ]
};

// ==================== Deduplication Test Scenarios ====================

export const deduplicationScenarios = {
  exactMatches: [
    { 
      company1: createMockCompany({ name: 'Apple Inc.', domain: 'apple.com' }),
      company2: createMockCompany({ name: 'Apple Inc.', domain: 'apple.com' }),
      expectedConfidence: [0.95, 1.0],
      expectedRecommendation: 'auto'
    }
  ],
  
  businessSuffixVariations: [
    {
      company1: createMockCompany({ name: 'Acme Corporation', domain: 'acme.com' }),
      company2: createMockCompany({ name: 'Acme Corp', domain: 'acme.com' }),
      expectedConfidence: [0.8, 0.95],
      expectedRecommendation: 'auto'
    },
    {
      company1: createMockCompany({ name: 'Tech Solutions LLC', domain: 'techsolutions.com' }),
      company2: createMockCompany({ name: 'Tech Solutions Limited', domain: 'techsolutions.com' }),
      expectedConfidence: [0.8, 0.95],
      expectedRecommendation: 'auto'
    }
  ],
  
  similarButDistinct: [
    {
      company1: createMockCompany({ name: 'Apple Inc.', domain: 'apple.com' }),
      company2: createMockCompany({ name: 'Apple Computer', domain: 'apple-computer.com' }),
      expectedConfidence: [0.6, 0.8],
      expectedRecommendation: 'manual'
    }
  ],
  
  lowSimilarity: [
    {
      company1: createMockCompany({ name: 'Apple Inc.', domain: 'apple.com' }),
      company2: createMockCompany({ name: 'Orange Corp', domain: 'orange.com' }),
      expectedConfidence: [0.0, 0.4],
      expectedRecommendation: 'skip'
    }
  ]
};

export default {
  createMockCompany,
  createMockCompanyList,
  createMockEnrichmentJob,
  createMockEntity,
  createMockDatabaseService,
  createMockTransformersService,
  createMockCompanyEntityMixin,
  setupDatabaseForCompanyExtraction,
  setupDatabaseForDeduplication,
  setupDatabaseForEnrichmentQueue,
  createLargeCompanyDataset,
  createLargeContactDataset,
  measureExecutionTime,
  expectValidCompany,
  expectValidServiceResult,
  expectValidEnrichmentJob,
  mockEmailDomains,
  mockEmailSignatures,
  confidenceScenarios,
  deduplicationScenarios
};
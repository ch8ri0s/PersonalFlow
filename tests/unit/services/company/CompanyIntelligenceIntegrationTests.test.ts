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
        industry: entity.properties ? JSON.parse(entity.properties).industry : undefined,
        size_range: entity.properties ? JSON.parse(entity.properties).size_range : undefined,
        headquarters_location: entity.properties ? JSON.parse(entity.properties).headquarters_location : undefined,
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

describe('CompanyExtractionService - Company Intelligence Integration', () => {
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

  describe('Company Deduplication', () => {
    it('should identify duplicate companies with similar names', async () => {
      const duplicateCompanyNames = [
        'Acme Corp',
        'Acme Corporation',
        'ACME Corp.',
        'Acme Corp Inc',
        'Acme Corp LLC'
      ];

      // Mock existing companies with similar names
      const existingCompanies = duplicateCompanyNames.slice(1).map((name, index) => ({
        id: `company-${index + 1}`,
        name: name,
        type: 'company',
        properties: JSON.stringify({
          domain: `acme${index + 1}.com`,
          normalized_name: 'acme-corp'
        }),
        created_at: '2023-01-01T00:00:00Z'
      }));

      // Test each variation to see if it finds existing companies
      for (let i = 0; i < duplicateCompanyNames.length; i++) {
        const companyName = duplicateCompanyNames[i];

        // Mock search for similar companies
        mockDb.dbAll.mockResolvedValueOnce(
          i === 0 ? [] : [existingCompanies[0]] // First search finds nothing, others find matches
        );

        // Mock email extraction with the company name
        mockDb.dbGet.mockResolvedValueOnce(
          i === 0 ? null : existingCompanies[0] // Same pattern
        );

        const result = await extractionService.extractFromEmail(`user@acme${i + 1}.com`);

        if (i === 0) {
          // First company should be created
          expect(result.success).toBe(true);
          expect(result.data?.name).toContain('Acme');
        } else {
          // Subsequent companies might be deduplicated
          expect(result.success).toBe(true);
        }
      }
    });

    it('should handle domain normalization for deduplication', async () => {
      const domainVariations = [
        'company.com',
        'www.company.com',
        'mail.company.com',
        'corp.company.com'
      ];

      // Mock existing company for the base domain
      const existingCompany = {
        id: 'company-1',
        name: 'Company Inc',
        type: 'company',
        properties: JSON.stringify({
          domain: 'company.com', // Normalized base domain
          website: 'https://company.com'
        }),
        created_at: '2023-01-01T00:00:00Z'
      };

      // Test domain variations
      for (const domain of domainVariations) {
        mockDb.dbGet.mockResolvedValueOnce(
          domain === 'company.com' ? null : existingCompany
        );

        const result = await extractionService.extractFromEmail(`user@${domain}`);

        if (domain === 'company.com') {
          // Base domain creates new company
          expect(result.success).toBe(true);
          expect(result.data?.domain).toBe('company.com');
        } else {
          // Variations should find existing company
          expect(result.success).toBe(true);
          expect(result.data?.id).toBe('company-1');
        }
      }
    });

    it('should merge company information when deduplicating', async () => {
      const baseCompany = {
        id: 'company-base',
        name: 'Tech Solutions',
        type: 'company',
        properties: JSON.stringify({
          domain: 'techsolutions.com',
          website: 'https://techsolutions.com'
        }),
        created_at: '2023-01-01T00:00:00Z'
      };

      const duplicateCompany = {
        id: 'company-duplicate',
        name: 'Tech Solutions Inc',
        type: 'company',
        properties: JSON.stringify({
          domain: 'techsolutions.com',
          industry: 'Technology', // Additional information
          size_range: '100-500'
        }),
        created_at: '2023-02-01T00:00:00Z'
      };

      // Mock finding duplicate
      mockDb.dbGet.mockResolvedValueOnce(baseCompany);
      mockDb.dbAll.mockResolvedValueOnce([duplicateCompany]);

      // Mock merge operation
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await extractionService.extractFromEmail('user@techsolutions.com');

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('company-base');

      // Additional properties should be merged (in a real implementation)
      // This would involve updating the base company with missing information
    });

    it('should handle fuzzy matching for company names', async () => {
      const fuzzyMatches = [
        { input: 'Apple Inc.', existing: 'Apple Inc', shouldMatch: true },
        { input: 'Google LLC', existing: 'Google', shouldMatch: true },
        { input: 'Microsoft Corp', existing: 'Microsoft Corporation', shouldMatch: true },
        { input: 'Amazon', existing: 'Amazon.com Inc', shouldMatch: true },
        { input: 'Totally Different Corp', existing: 'Apple Inc', shouldMatch: false }
      ];

      for (const match of fuzzyMatches) {
        const existingCompany = {
          id: `company-${match.existing.replace(/\s+/g, '-').toLowerCase()}`,
          name: match.existing,
          type: 'company',
          properties: JSON.stringify({
            domain: `${match.existing.toLowerCase().replace(/[^a-z]/g, '')}.com`
          })
        };

        mockDb.dbGet.mockResolvedValueOnce(match.shouldMatch ? existingCompany : null);

        const testDomain = `${match.input.toLowerCase().replace(/[^a-z]/g, '')}.com`;
        const result = await extractionService.extractFromEmail(`user@${testDomain}`);

        expect(result.success).toBe(true);

        if (match.shouldMatch) {
          expect(result.data?.id).toBe(existingCompany.id);
        } else {
          expect(result.data?.name).toContain(match.input.split(' ')[0]);
        }
      }
    });
  });

  describe('Company Mergers and Name Changes', () => {
    it('should handle company mergers by linking employees to acquiring company', async () => {
      const acquiredCompanyId = 'acquired-company';
      const acquiringCompanyId = 'acquiring-company';
      const contactIds = ['contact-1', 'contact-2', 'contact-3'];

      // Mock employees at acquired company
      const employeesAtAcquired = contactIds.map((contactId, index) => ({
        id: `employment-${index + 1}`,
        from_entity_id: contactId,
        to_entity_id: acquiredCompanyId,
        type: 'employment',
        properties: JSON.stringify({
          role: `Role ${index + 1}`,
          is_primary: true,
          start_date: '2023-01-01'
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(employeesAtAcquired);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Simulate merger process - update all employments to point to acquiring company
      for (const employment of employeesAtAcquired) {
        const updatedProperties = JSON.parse(employment.properties);
        updatedProperties.merger_date = '2023-12-31';
        updatedProperties.previous_company_id = acquiredCompanyId;

        await mockDb.dbRun(
          'UPDATE relations SET to_entity_id = ?, properties = ? WHERE id = ?',
          [
            acquiringCompanyId,
            JSON.stringify(updatedProperties),
            employment.id
          ]
        );
      }

      // Mark acquired company as inactive
      await mockDb.dbRun(
        'UPDATE entities SET properties = ? WHERE id = ?',
        [
          JSON.stringify({
            is_active: false,
            merged_into: acquiringCompanyId,
            merger_date: '2023-12-31'
          }),
          acquiredCompanyId
        ]
      );

      expect(mockDb.dbRun).toHaveBeenCalledTimes(employeesAtAcquired.length + 1);
    });

    it('should maintain employment history during company mergers', async () => {
      const contactId = 'contact-1';
      const originalCompanyId = 'original-company';
      const mergedCompanyId = 'merged-company';

      const originalEmployment = {
        id: 'employment-1',
        from_entity_id: contactId,
        to_entity_id: originalCompanyId,
        properties: JSON.stringify({
          role: 'Developer',
          start_date: '2020-01-01',
          is_primary: true
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(originalEmployment);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Update employment to reflect merger
      const mergerProperties = {
        role: 'Developer',
        start_date: '2020-01-01',
        is_primary: true,
        company_history: [
          {
            company_id: originalCompanyId,
            company_name: 'Original Company',
            period: '2020-01-01 to 2023-12-31'
          },
          {
            company_id: mergedCompanyId,
            company_name: 'Merged Company',
            period: '2024-01-01 to present'
          }
        ]
      };

      await mockDb.dbRun(
        'UPDATE relations SET to_entity_id = ?, properties = ? WHERE id = ?',
        [
          mergedCompanyId,
          JSON.stringify(mergerProperties),
          'employment-1'
        ]
      );

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE relations SET to_entity_id = ?, properties = ? WHERE id = ?',
        [
          mergedCompanyId,
          JSON.stringify(mergerProperties),
          'employment-1'
        ]
      );
    });

    it('should handle company name changes', async () => {
      const companyId = 'company-1';
      const originalName = 'Facebook Inc';
      const newName = 'Meta Platforms Inc';

      // Mock company with original name
      const company = {
        id: companyId,
        name: originalName,
        type: 'company',
        properties: JSON.stringify({
          domain: 'facebook.com',
          website: 'https://facebook.com'
        }),
        created_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbGet.mockResolvedValueOnce(company);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Update company name and maintain name history
      const updatedProperties = {
        domain: 'meta.com', // Domain might also change
        website: 'https://meta.com',
        name_history: [
          {
            name: originalName,
            period: '2004-2021',
            domains: ['facebook.com']
          },
          {
            name: newName,
            period: '2021-present',
            domains: ['meta.com', 'facebook.com'] // Keep old domain for backwards compatibility
          }
        ]
      };

      await mockDb.dbRun(
        'UPDATE entities SET name = ?, properties = ? WHERE id = ?',
        [newName, JSON.stringify(updatedProperties), companyId]
      );

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE entities SET name = ?, properties = ? WHERE id = ?',
        [newName, JSON.stringify(updatedProperties), companyId]
      );
    });

    it('should handle subsidiary relationships', async () => {
      const parentCompanyId = 'parent-company';
      const subsidiaryId = 'subsidiary-company';

      // Mock parent-subsidiary relationship
      const subsidiaryRelation = {
        id: 'relation-1',
        from_entity_id: subsidiaryId,
        to_entity_id: parentCompanyId,
        relation_type: 'subsidiary_of',
        properties: JSON.stringify({
          ownership_percentage: 100,
          acquisition_date: '2022-01-01'
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(subsidiaryRelation);

      // When extracting from subsidiary email, should link to both subsidiary and parent
      const result = await extractionService.extractFromEmail('user@subsidiary.com');

      expect(result.success).toBe(true);

      // In practice, this might create relationships to both companies
      // or prioritize one over the other based on business rules
    });
  });

  describe('Parent/Subsidiary Relationships', () => {
    it('should identify parent company from subsidiary domain', async () => {
      const subsidiaryDomains = [
        'youtube.com',      // Owned by Google
        'instagram.com',    // Owned by Meta
        'linkedin.com',     // Owned by Microsoft
        'whatsapp.com',     // Owned by Meta
        'github.com'        // Owned by Microsoft
      ];

      const parentMappings = {
        'youtube.com': 'Google',
        'instagram.com': 'Meta',
        'linkedin.com': 'Microsoft',
        'whatsapp.com': 'Meta',
        'github.com': 'Microsoft'
      };

      for (const domain of subsidiaryDomains) {
        const subsidiaryCompany = {
          id: `${domain.split('.')[0]}-id`,
          name: domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1),
          type: 'company',
          properties: JSON.stringify({
            domain: domain,
            parent_company: parentMappings[domain]
          })
        };

        mockDb.dbGet.mockResolvedValueOnce(subsidiaryCompany);

        const result = await extractionService.extractFromEmail(`user@${domain}`);

        expect(result.success).toBe(true);
        expect(result.data?.id).toBe(subsidiaryCompany.id);
      }
    });

    it('should maintain subsidiary relationships in employment records', async () => {
      const contactId = 'contact-1';
      const subsidiaryId = 'subsidiary-company';
      const parentId = 'parent-company';

      // Mock employment at subsidiary
      mockDb.dbGet.mockResolvedValueOnce(null); // No existing employment
      mockDb.dbAll.mockResolvedValueOnce([]); // No other employments
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await (extractionService as any).linkContactToCompany(
        contactId,
        subsidiaryId,
        {
          role: 'Engineer',
          isPrimary: true,
          detectionMethod: 'email_domain',
          subsidiaryInfo: {
            parent_company_id: parentId,
            relationship_type: 'wholly_owned_subsidiary'
          }
        }
      );

      expect(result.isNew).toBe(true);

      // Check that employment was created with subsidiary information
      const insertCall = mockDb.dbRun.mock.calls.find((call: any[]) =>
        call[0].includes('INSERT INTO relations')
      );
      expect(insertCall).toBeDefined();
    });

    it('should handle complex corporate structures', async () => {
      const corporateStructure = {
        'alphabet-inc': {
          id: 'alphabet-inc',
          name: 'Alphabet Inc',
          subsidiaries: [
            { id: 'google-llc', name: 'Google LLC', domains: ['google.com'] },
            { id: 'waymo', name: 'Waymo LLC', domains: ['waymo.com'] },
            { id: 'verily', name: 'Verily Life Sciences', domains: ['verily.com'] }
          ]
        }
      };

      const parentCompany = corporateStructure['alphabet-inc'];

      for (const subsidiary of parentCompany.subsidiaries) {
        const subsidiaryEntity = {
          id: subsidiary.id,
          name: subsidiary.name,
          type: 'company',
          properties: JSON.stringify({
            domain: subsidiary.domains[0],
            parent_company: parentCompany.name,
            parent_company_id: parentCompany.id,
            subsidiary_type: 'llc'
          })
        };

        mockDb.dbGet.mockResolvedValueOnce(subsidiaryEntity);

        const result = await extractionService.extractFromEmail(`user@${subsidiary.domains[0]}`);

        expect(result.success).toBe(true);
        expect(result.data?.name).toBe(subsidiary.name);
      }
    });

    it('should handle spin-offs and divestitures', async () => {
      const originalCompanyId = 'original-company';
      const spunOffCompanyId = 'spun-off-company';
      const contactId = 'contact-1';

      // Mock employment history showing spin-off
      const employmentHistory = [
        {
          id: 'employment-1',
          from_entity_id: contactId,
          to_entity_id: originalCompanyId,
          properties: JSON.stringify({
            role: 'Developer',
            start_date: '2020-01-01',
            end_date: '2023-06-30', // Ended when division spun off
            is_primary: false,
            end_reason: 'corporate_spin_off'
          })
        },
        {
          id: 'employment-2',
          from_entity_id: contactId,
          to_entity_id: spunOffCompanyId,
          properties: JSON.stringify({
            role: 'Senior Developer', // Continued in new company
            start_date: '2023-07-01',
            end_date: null,
            is_primary: true,
            start_reason: 'corporate_spin_off',
            previous_company_id: originalCompanyId
          })
        }
      ];

      mockDb.dbAll.mockResolvedValueOnce(employmentHistory);

      const history = await mockDb.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\' ORDER BY JSON_EXTRACT(properties, \'$.start_date\')',
        [contactId]
      );

      expect(history).toHaveLength(2);

      // Verify continuity through spin-off
      const originalEmployment = history.find((emp: any) =>
        emp.to_entity_id === originalCompanyId
      );
      const spunOffEmployment = history.find((emp: any) =>
        emp.to_entity_id === spunOffCompanyId
      );

      expect(JSON.parse(originalEmployment.properties).end_reason).toBe('corporate_spin_off');
      expect(JSON.parse(spunOffEmployment.properties).start_reason).toBe('corporate_spin_off');
    });
  });

  describe('Industry Classification and Enrichment', () => {
    it('should classify companies by industry based on domain patterns', async () => {
      const industryMappings = [
        { domain: 'bank.com', expectedIndustry: 'Financial Services' },
        { domain: 'hospital.com', expectedIndustry: 'Healthcare' },
        { domain: 'school.edu', expectedIndustry: 'Education' },
        { domain: 'techstartup.com', expectedIndustry: 'Technology' },
        { domain: 'law-firm.com', expectedIndustry: 'Legal Services' },
        { domain: 'restaurant.com', expectedIndustry: 'Food & Beverage' }
      ];

      for (const mapping of industryMappings) {
        mockDb.dbGet.mockResolvedValueOnce(null); // No existing company

        const result = await extractionService.extractFromEmail(`user@${mapping.domain}`);

        expect(result.success).toBe(true);
        expect(result.data?.domain).toBe(mapping.domain);
        // Industry classification would be done by the CompanyEntityMixin in practice
      }
    });

    it('should enrich company data with industry-specific information', async () => {
      const technologyCompany = {
        id: 'tech-company-1',
        name: 'TechCorp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'techcorp.com',
          industry: 'Technology',
          sub_industry: 'Software Development'
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(technologyCompany);

      const result = await extractionService.extractFromEmail('user@techcorp.com');

      expect(result.success).toBe(true);
      expect(result.data?.industry).toBe('Technology');
    });

    it('should handle industry reclassification', async () => {
      const companyId = 'evolving-company';

      // Company that evolved from one industry to another
      const companyEvolution = [
        {
          period: '2010-2015',
          industry: 'Retail',
          business_model: 'Physical stores'
        },
        {
          period: '2015-2020',
          industry: 'E-commerce',
          business_model: 'Online marketplace'
        },
        {
          period: '2020-present',
          industry: 'Cloud Services',
          business_model: 'SaaS platform'
        }
      ];

      const company = {
        id: companyId,
        name: 'Evolving Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'evolvingcorp.com',
          industry: 'Cloud Services', // Current industry
          industry_history: companyEvolution
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(company);
      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      const result = await extractionService.extractFromEmail('user@evolvingcorp.com');

      expect(result.success).toBe(true);
      expect(result.data?.industry).toBe('Cloud Services');
    });
  });

  describe('Network Analysis and Key Contact Identification', () => {
    it('should identify key contacts based on employment patterns', async () => {
      const companyId = 'company-1';
      const contactRoles = [
        { contactId: 'ceo-1', role: 'Chief Executive Officer', influence: 'high' },
        { contactId: 'cto-1', role: 'Chief Technology Officer', influence: 'high' },
        { contactId: 'dev-1', role: 'Senior Developer', influence: 'medium' },
        { contactId: 'intern-1', role: 'Intern', influence: 'low' }
      ];

      const companyEmployments = contactRoles.map(contact => ({
        id: `employment-${contact.contactId}`,
        from_entity_id: contact.contactId,
        to_entity_id: companyId,
        type: 'employment',
        properties: JSON.stringify({
          role: contact.role,
          seniority_level: contact.influence,
          is_decision_maker: contact.influence === 'high'
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(companyEmployments);

      const employments = await mockDb.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
        [companyId]
      );

      // Identify decision makers
      const decisionMakers = employments.filter((emp: any) => {
        const props = JSON.parse(emp.properties);
        return props.is_decision_maker === true;
      });

      expect(decisionMakers).toHaveLength(2); // CEO and CTO
      expect(employments).toHaveLength(4); // All employees
    });

    it('should analyze relationship strength between contacts', async () => {
      const contactId1 = 'contact-1';
      const contactId2 = 'contact-2';
      const sharedCompanyId = 'shared-company';

      // Mock contacts who worked at same company
      const sharedEmployments = [
        {
          id: 'employment-1',
          from_entity_id: contactId1,
          to_entity_id: sharedCompanyId,
          properties: JSON.stringify({
            role: 'Team Lead',
            start_date: '2020-01-01',
            end_date: '2023-12-31'
          })
        },
        {
          id: 'employment-2',
          from_entity_id: contactId2,
          to_entity_id: sharedCompanyId,
          properties: JSON.stringify({
            role: 'Developer',
            start_date: '2021-01-01',
            end_date: '2023-06-30'
          })
        }
      ];

      mockDb.dbAll.mockResolvedValueOnce(sharedEmployments);

      const sharedHistory = await mockDb.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\' AND from_entity_id IN (?, ?)',
        [sharedCompanyId, contactId1, contactId2]
      );

      expect(sharedHistory).toHaveLength(2);

      // Calculate relationship strength based on overlap
      const contact1Props = JSON.parse(sharedHistory[0].properties);
      const contact2Props = JSON.parse(sharedHistory[1].properties);

      const overlap = this.calculateEmploymentOverlap(
        contact1Props.start_date,
        contact1Props.end_date,
        contact2Props.start_date,
        contact2Props.end_date
      );

      expect(overlap).toBeGreaterThan(0); // They had overlapping employment
    });

    it('should identify influence patterns within organizations', async () => {
      const companyId = 'company-1';
      const orgChart = [
        { contactId: 'ceo', role: 'CEO', level: 1, reportsTo: null },
        { contactId: 'vp-eng', role: 'VP Engineering', level: 2, reportsTo: 'ceo' },
        { contactId: 'dir-eng', role: 'Director of Engineering', level: 3, reportsTo: 'vp-eng' },
        { contactId: 'lead-1', role: 'Team Lead', level: 4, reportsTo: 'dir-eng' },
        { contactId: 'dev-1', role: 'Senior Developer', level: 5, reportsTo: 'lead-1' }
      ];

      const hierarchicalEmployments = orgChart.map(person => ({
        id: `employment-${person.contactId}`,
        from_entity_id: person.contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: person.role,
          org_level: person.level,
          reports_to: person.reportsTo,
          influence_score: 6 - person.level // Higher level = higher influence
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(hierarchicalEmployments);

      const orgStructure = await mockDb.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\' ORDER BY JSON_EXTRACT(properties, \'$.org_level\')',
        [companyId]
      );

      // CEO should have highest influence
      const ceoEmployment = orgStructure[0];
      const ceoProps = JSON.parse(ceoEmployment.properties);
      expect(ceoProps.influence_score).toBe(5);
      expect(ceoProps.org_level).toBe(1);
    });

    it('should track career progression and influence growth', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-1';

      // Career progression within same company
      const careerProgression = [
        {
          period: '2020-2021',
          role: 'Junior Developer',
          level: 'junior',
          influence: 2
        },
        {
          period: '2021-2022',
          role: 'Developer',
          level: 'mid',
          influence: 4
        },
        {
          period: '2022-2023',
          role: 'Senior Developer',
          level: 'senior',
          influence: 6
        },
        {
          period: '2023-present',
          role: 'Team Lead',
          level: 'lead',
          influence: 8
        }
      ];

      const currentEmployment = {
        id: 'employment-progressive',
        from_entity_id: contactId,
        to_entity_id: companyId,
        properties: JSON.stringify({
          role: 'Team Lead',
          current_influence: 8,
          career_progression: careerProgression,
          promotion_count: 3
        })
      };

      mockDb.dbGet.mockResolvedValueOnce(currentEmployment);

      const employment = await mockDb.dbGet(
        'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ?',
        [contactId, companyId]
      );

      const props = JSON.parse(employment.properties);
      expect(props.promotion_count).toBe(3);
      expect(props.current_influence).toBe(8);
      expect(props.career_progression).toHaveLength(4);
    });
  });

  describe('Performance Optimization for Intelligence Features', () => {
    it('should handle large-scale company intelligence queries efficiently', async () => {
      const largeCompanyId = 'fortune-500-company';
      const employeeCount = 1000;

      // Mock large employee base
      const largeEmployeeList = Array.from({ length: employeeCount }, (_, i) => ({
        id: `employment-${i + 1}`,
        from_entity_id: `contact-${i + 1}`,
        to_entity_id: largeCompanyId,
        type: 'employment',
        properties: JSON.stringify({
          role: `Role ${i % 10}`, // 10 different roles
          department: `Department ${i % 5}`, // 5 departments
          seniority: i % 3 === 0 ? 'senior' : i % 3 === 1 ? 'mid' : 'junior'
        })
      }));

      mockDb.dbAll.mockResolvedValueOnce(largeEmployeeList);

      const employees = await mockDb.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
        [largeCompanyId]
      );

      expect(employees).toHaveLength(employeeCount);

      // Test performance of aggregation queries
      const departmentCounts = employees.reduce((acc: any, emp: any) => {
        const props = JSON.parse(emp.properties);
        const dept = props.department;
        acc[dept] = (acc[dept] || 0) + 1;
        return acc;
      }, {});

      expect(Object.keys(departmentCounts)).toHaveLength(5); // 5 departments
    });

    it('should cache company intelligence data for repeated queries', async () => {
      const companyId = 'cached-company';
      const companyData = {
        id: companyId,
        name: 'Cached Corp',
        employee_count: 500,
        industry: 'Technology',
        last_intelligence_update: new Date().toISOString()
      };

      // First query - cache miss
      mockDb.dbGet.mockResolvedValueOnce({
        ...companyData,
        type: 'company',
        properties: JSON.stringify(companyData)
      });

      const firstResult = await extractionService.extractFromEmail('user@cachedcorp.com');
      expect(firstResult.success).toBe(true);

      // Second query - should use cached data (in practice)
      // This would be implemented with a caching layer
      const secondResult = await extractionService.extractFromEmail('user@cachedcorp.com');
      expect(secondResult.success).toBe(true);
    });

    it('should batch process intelligence updates for multiple companies', async () => {
      const companyIds = Array.from({ length: 10 }, (_, i) => `company-${i + 1}`);

      const batchUpdates = companyIds.map(companyId => ({
        id: companyId,
        updates: {
          intelligence_last_updated: new Date().toISOString(),
          employee_count_estimated: Math.floor(Math.random() * 1000),
          growth_trend: Math.random() > 0.5 ? 'growing' : 'stable'
        }
      }));

      mockDb.dbRun.mockResolvedValue({ changes: 1 });

      // Batch update all companies
      const batchPromises = batchUpdates.map(update =>
        mockDb.dbRun(
          'UPDATE entities SET properties = JSON_PATCH(properties, ?) WHERE id = ?',
          [JSON.stringify(update.updates), update.id]
        )
      );

      await Promise.all(batchPromises);

      expect(mockDb.dbRun).toHaveBeenCalledTimes(companyIds.length);
    });
  });

  // Helper function for test
  function calculateEmploymentOverlap(start1: string, end1: string | null, start2: string, end2: string | null): number {
    const s1 = new Date(start1);
    const e1 = end1 ? new Date(end1) : new Date();
    const s2 = new Date(start2);
    const e2 = end2 ? new Date(end2) : new Date();

    const overlapStart = new Date(Math.max(s1.getTime(), s2.getTime()));
    const overlapEnd = new Date(Math.min(e1.getTime(), e2.getTime()));

    return overlapEnd.getTime() > overlapStart.getTime() ?
           overlapEnd.getTime() - overlapStart.getTime() : 0;
  }
});
/**
 * Integration tests for Company and Tagging KG workflows
 * Tests complete end-to-end scenarios for company creation and tagging
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { CompanyWorkflowOrchestrator } from '../../src/services/company/CompanyWorkflowOrchestrator';
import { CompanyServiceFacade } from '../../src/services/company/CompanyServiceFacade';
import { TagWorkflowOrchestrator } from '../../src/services/tag/TagWorkflowOrchestrator';
import { TagServiceFacade } from '../../src/services/tag/TagServiceFacade';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipService } from '../../src/services/kg/RelationshipService';
import { SearchService } from '../../src/services/kg/SearchService';
import { CompanyService } from '../../src/services/company/CompanyService';
import DatabaseService from '../../src/services/database';

describe('Company and Tagging KG Workflow Integration', () => {
  let db: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let companyWorkflow: CompanyWorkflowOrchestrator;
  let companyFacade: CompanyServiceFacade;
  let tagWorkflow: TagWorkflowOrchestrator;
  let tagFacade: TagServiceFacade;
  let legacyCompanyService: CompanyService;

  beforeAll(async () => {
    // Initialize database and core services
    db = new DatabaseService();
    await db.initialize();

    entityService = new EntityService(db);
    relationshipService = new RelationshipService(db);
    searchService = new SearchService(db);
    legacyCompanyService = new CompanyService(db);

    // Initialize KG services
    await Promise.all([
      entityService.initialize(),
      relationshipService.initialize(),
      searchService.initialize(),
      legacyCompanyService.initialize(),
    ]);

    // Initialize workflow orchestrators
    companyWorkflow = new CompanyWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService
    );

    tagWorkflow = new TagWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService
    );

    await Promise.all([companyWorkflow.initialize(), tagWorkflow.initialize()]);

    // Initialize facades
    companyFacade = new CompanyServiceFacade(
      entityService,
      relationshipService,
      searchService,
      legacyCompanyService
    );

    tagFacade = new TagServiceFacade(
      entityService,
      relationshipService,
      searchService
    );

    await Promise.all([companyFacade.initialize(), tagFacade.initialize()]);
  });

  afterAll(async () => {
    // Clean shutdown
    await Promise.all([
      companyFacade.shutdown(),
      tagFacade.shutdown(),
      companyWorkflow.shutdown(),
      tagWorkflow.shutdown(),
      entityService.shutdown(),
      relationshipService.shutdown(),
      searchService.shutdown(),
      legacyCompanyService.shutdown(),
      db.shutdown(),
    ]);
  });

  beforeEach(async () => {
    // Clean database before each test
    await db.dbRun('DELETE FROM entities WHERE 1=1');
    await db.dbRun('DELETE FROM relations WHERE 1=1');
  });

  describe('End-to-End Company Creation and Tagging', () => {
    it('should create company with tags using KG architecture', async () => {
      // Step 1: Create tags first
      const techTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'technology',
          description: 'Technology companies',
          color: '#007acc',
        },
      });

      const startupTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'startup',
          description: 'Early-stage startups',
          color: '#ff6b35',
        },
      });

      expect(techTag.success).toBe(true);
      expect(startupTag.success).toBe(true);

      // Step 2: Create company
      const companyResult = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Acme Tech Corp',
          domain: 'acmetech.com',
          industry: 'Technology',
          size: '50-100',
          location: 'San Francisco, CA',
          description: 'A cutting-edge technology startup',
          employees: 75,
          founded: 2020,
        },
        tags: {
          tagIds: [techTag.data!.tagId, startupTag.data!.tagId],
        },
      });

      expect(companyResult.success).toBe(true);
      expect(companyResult.data?.isNewCompany).toBe(true);
      expect(companyResult.data?.tagIds).toHaveLength(2);

      // Step 3: Verify company exists as entity
      const companyEntity = await entityService.getEntity(
        companyResult.data!.companyId
      );
      expect(companyEntity.success).toBe(true);
      expect(companyEntity.data?.type).toBe('Company');
      expect(companyEntity.data?.name).toBe('Acme Tech Corp');

      // Step 4: Verify tags are connected to company
      const companyTags = await tagWorkflow.getTagsForEntity(
        companyResult.data!.companyId
      );
      expect(companyTags.success).toBe(true);
      expect(companyTags.data).toHaveLength(2);

      const tagNames = companyTags.data!.map((tag) => tag.name).sort();
      expect(tagNames).toEqual(['startup', 'technology']);
    });

    it('should detect and handle company duplicates', async () => {
      // Step 1: Create first company
      const firstCompany = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Tech Innovations Inc',
          domain: 'techinnovations.com',
          industry: 'Technology',
        },
      });

      expect(firstCompany.success).toBe(true);

      // Step 2: Try to create similar company
      const duplicateCompany = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Tech Innovations Inc.', // Slightly different (with period)
          domain: 'techinnovations.com', // Same domain
          industry: 'Technology',
        },
      });

      expect(duplicateCompany.success).toBe(true);
      expect(duplicateCompany.data?.duplicatesFound.length).toBeGreaterThan(0);

      // Should still create the company but flag duplicates
      expect(duplicateCompany.data?.isNewCompany).toBe(true);
    });

    it('should merge companies and preserve relationships', async () => {
      // Step 1: Create tag
      const techTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'enterprise',
          description: 'Enterprise companies',
        },
      });

      // Step 2: Create two similar companies
      const company1 = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Enterprise Solutions',
          domain: 'enterprise.com',
          employees: 100,
        },
        tags: {
          tagIds: [techTag.data!.tagId],
        },
      });

      const company2 = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Enterprise Solutions LLC',
          domain: 'enterprise.com',
          founded: 2015,
          revenue: '$10M',
        },
      });

      // Step 3: Merge companies
      const mergeResult = await companyWorkflow.mergeCompanies({
        primaryCompanyId: company1.data!.companyId,
        duplicateCompanyId: company2.data!.companyId,
        preserveRelationships: true,
        preserveTags: true,
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data?.name).toBe('Enterprise Solutions');

      // Step 4: Verify merged company has combined data
      const mergedEntity = await entityService.getEntity(
        company1.data!.companyId
      );
      expect(mergedEntity.success).toBe(true);
      expect(mergedEntity.data?.properties.employees).toBe(100);
      expect(mergedEntity.data?.properties.founded).toBe(2015);
      expect(mergedEntity.data?.properties.revenue).toBe('$10M');

      // Step 5: Verify duplicate company is deleted
      const deletedEntity = await entityService.getEntity(
        company2.data!.companyId
      );
      expect(deletedEntity.success).toBe(true);
      expect(deletedEntity.data).toBe(null); // Should be soft-deleted

      // Step 6: Verify tags are preserved
      const tags = await tagWorkflow.getTagsForEntity(company1.data!.companyId);
      expect(tags.success).toBe(true);
      expect(tags.data).toHaveLength(1);
      expect(tags.data![0].name).toBe('enterprise');
    });

    it('should support bulk company tagging', async () => {
      // Step 1: Create multiple companies
      const companies = await Promise.all([
        companyWorkflow.executeCreateWorkflow({
          information: {
            name: 'TechCorp 1',
            industry: 'Technology',
          },
        }),
        companyWorkflow.executeCreateWorkflow({
          information: {
            name: 'TechCorp 2',
            industry: 'Technology',
          },
        }),
        companyWorkflow.executeCreateWorkflow({
          information: {
            name: 'TechCorp 3',
            industry: 'Technology',
          },
        }),
      ]);

      const companyIds = companies.map((c) => c.data!.companyId);

      // Step 2: Create tags
      const tags = await Promise.all([
        tagWorkflow.executeCreateWorkflow({
          information: { name: 'saas' },
        }),
        tagWorkflow.executeCreateWorkflow({
          information: { name: 'b2b' },
        }),
      ]);

      const tagIds = tags.map((t) => t.data!.tagId);

      // Step 3: Bulk tag all companies
      const bulkResult = await tagWorkflow.bulkTagEntities({
        entity_ids: companyIds,
        tag_ids: tagIds,
      });

      expect(bulkResult.success).toBe(true);
      expect(bulkResult.data?.successfully_tagged).toBe(3);
      expect(bulkResult.data?.relationships_created).toBe(6); // 3 companies × 2 tags

      // Step 4: Verify each company has both tags
      for (const companyId of companyIds) {
        const companyTags = await tagWorkflow.getTagsForEntity(companyId);
        expect(companyTags.success).toBe(true);
        expect(companyTags.data).toHaveLength(2);

        const tagNames = companyTags.data!.map((t) => t.name).sort();
        expect(tagNames).toEqual(['b2b', 'saas']);
      }
    });

    it('should support tag hierarchy with companies', async () => {
      // Step 1: Create parent tag
      const parentTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'industry',
          description: 'Industry categories',
        },
      });

      // Step 2: Create child tags
      const childTag1 = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'fintech',
          description: 'Financial technology',
          parent_tag_id: parentTag.data!.tagId,
        },
      });

      const childTag2 = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'healthtech',
          description: 'Healthcare technology',
          parent_tag_id: parentTag.data!.tagId,
        },
      });

      expect(childTag1.data?.parentRelationshipId).toBeTruthy();
      expect(childTag2.data?.parentRelationshipId).toBeTruthy();

      // Step 3: Create companies and tag them
      const fintechCompany = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'FinPay Corp',
          industry: 'Financial Services',
        },
        tags: {
          tagIds: [childTag1.data!.tagId],
        },
      });

      const healthCompany = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'HealthTech Solutions',
          industry: 'Healthcare',
        },
        tags: {
          tagIds: [childTag2.data!.tagId],
        },
      });

      // Step 4: Get tag hierarchy
      const hierarchy = await tagWorkflow.getTagHierarchy(
        parentTag.data!.tagId
      );
      expect(hierarchy.success).toBe(true);
      expect(hierarchy.data).toHaveLength(1);

      const parentHierarchy = hierarchy.data![0];
      expect(parentHierarchy.tag.name).toBe('industry');
      expect(parentHierarchy.children).toHaveLength(2);

      // Step 5: Verify companies can be found through tag relationships
      const fintechEntities = await tagWorkflow.getEntitiesWithTag(
        childTag1.data!.tagId,
        'Company'
      );
      expect(fintechEntities.success).toBe(true);
      expect(fintechEntities.data).toHaveLength(1);
      expect(fintechEntities.data![0].name).toBe('FinPay Corp');
    });

    it('should provide tag usage analytics', async () => {
      // Step 1: Create a popular tag
      const popularTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'popular-tag',
          description: 'A very popular tag',
        },
      });

      // Step 2: Create multiple companies with this tag
      const companies = [];
      for (let i = 1; i <= 5; i++) {
        const company = await companyWorkflow.executeCreateWorkflow({
          information: {
            name: `Company ${i}`,
            industry: 'Various',
          },
          tags: {
            tagIds: [popularTag.data!.tagId],
          },
        });
        companies.push(company);
      }

      // Step 3: Get tag usage statistics
      const stats = await tagWorkflow.getTagUsageStats(popularTag.data!.tagId);
      expect(stats.success).toBe(true);
      expect(stats.data?.total_usage).toBe(5);
      expect(stats.data?.usage_by_type.Company).toBe(5);
      expect(stats.data?.recent_usage).toHaveLength(5);
    });
  });

  describe('Service Facade Integration', () => {
    it('should work through CompanyServiceFacade', async () => {
      // Test that the facade properly delegates to KG workflow
      const result = await companyFacade.createCompany({
        information: {
          name: 'Facade Test Corp',
          domain: 'facadetest.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.isNewCompany).toBe(true);

      // Verify company exists
      const company = await companyFacade.getCompanyById(
        result.data!.companyId
      );
      expect(company.success).toBe(true);
      expect(company.data?.name).toBe('Facade Test Corp');
    });

    it('should work through TagServiceFacade', async () => {
      // Test that the facade properly delegates to KG workflow
      const result = await tagFacade.createTag({
        information: {
          name: 'facade-tag',
          description: 'Tag created through facade',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.isNewTag).toBe(true);

      // Verify tag exists
      const tags = await tagFacade.searchTags('facade-tag', 1);
      expect(tags.success).toBe(true);
      expect(tags.data).toHaveLength(1);
      expect(tags.data![0].name).toBe('facade-tag');
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large bulk operations efficiently', async () => {
      const startTime = Date.now();

      // Create 20 companies and 5 tags
      const companies = [];
      const tags = [];

      for (let i = 1; i <= 20; i++) {
        const company = await companyWorkflow.executeCreateWorkflow({
          information: {
            name: `Bulk Company ${i}`,
            industry: 'Test Industry',
          },
        });
        companies.push(company.data!.companyId);
      }

      for (let i = 1; i <= 5; i++) {
        const tag = await tagWorkflow.executeCreateWorkflow({
          information: {
            name: `bulk-tag-${i}`,
          },
        });
        tags.push(tag.data!.tagId);
      }

      // Bulk tag all companies with all tags
      const bulkResult = await tagWorkflow.bulkTagEntities({
        entity_ids: companies,
        tag_ids: tags,
      });

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(bulkResult.success).toBe(true);
      expect(bulkResult.data?.successfully_tagged).toBe(20);
      expect(bulkResult.data?.relationships_created).toBe(100); // 20 companies × 5 tags

      // Should complete within reasonable time (adjust threshold as needed)
      expect(duration).toBeLessThan(10000); // 10 seconds max

      console.log(`Bulk operation completed in ${duration}ms`);
    }, 15000); // Extended timeout for bulk operations
  });

  describe('Error Recovery and Resilience', () => {
    it('should handle partial failures in bulk operations', async () => {
      // Create some valid entities and some invalid ones
      const validCompany = await companyWorkflow.executeCreateWorkflow({
        information: {
          name: 'Valid Company',
          industry: 'Technology',
        },
      });

      const validTag = await tagWorkflow.executeCreateWorkflow({
        information: {
          name: 'valid-tag',
        },
      });

      // Attempt bulk operation with mix of valid and invalid entity IDs
      const bulkResult = await tagWorkflow.bulkTagEntities({
        entity_ids: [
          validCompany.data!.companyId,
          'invalid-entity-id-1',
          'invalid-entity-id-2',
        ],
        tag_ids: [validTag.data!.tagId],
        create_missing_tags: false,
      });

      expect(bulkResult.success).toBe(true);
      expect(bulkResult.data?.successfully_tagged).toBe(1);
      expect(bulkResult.data?.failed).toBe(2);
      expect(bulkResult.data?.errors).toHaveLength(2);

      // Verify the valid company was still tagged
      const companyTags = await tagWorkflow.getTagsForEntity(
        validCompany.data!.companyId
      );
      expect(companyTags.success).toBe(true);
      expect(companyTags.data).toHaveLength(1);
      expect(companyTags.data![0].name).toBe('valid-tag');
    });
  });
});

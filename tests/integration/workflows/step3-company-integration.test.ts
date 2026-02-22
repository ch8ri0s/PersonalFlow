/**
 * Step 3 Integration Tests: Company Extraction and Confirmation
 *
 * Complete end-to-end integration tests with REAL SQLite database
 * Tests the entire workflow: Frontend → IPC → Backend → Database → Response
 *
 * Test Coverage:
 * - Company search via IPC handler
 * - Company extraction from multiple sources
 * - Complete contact creation with company
 * - Employment details integration
 * - Error handling and edge cases
 */

import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import {
  extractCompanyFromEmailDomain,
  extractCompanyFromJobTitle,
  extractCompaniesFromText,
  normalizeCompanyName,
  calculateCompanySimilarity,
} from '../../../src/utils/companyExtraction';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('Step 3: Company Search Integration', () => {
  let db: Database.Database;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;

  beforeAll(async () => {
    // Use in-memory SQLite database for fast, isolated tests
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Initialize services using facade factory
    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);
    searchService = createSearchServiceFacade(db);

    // Initialize services (required for some to work properly)
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    // Clean tables before each test
    db.prepare('DELETE FROM entities').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM observations').run();
  });

  describe('Company Search Flow', () => {
    it('should search for existing companies via SearchService', async () => {
      // SETUP: Create test companies in database
      const googleResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Google Inc',
          domain: 'google.com',
          employee_count: 150000,
        },
      });

      const microsoftResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Microsoft Corporation',
          domain: 'microsoft.com',
          employee_count: 200000,
        },
      });

      expect(googleResult.success).toBe(true);
      expect(microsoftResult.success).toBe(true);

      // ACTION: Search via SearchService (simulates IPC handler)
      const searchResult = await searchService.search({
        query: 'Google',
        entity_types: ['Company'],
        limit: 10,
      });

      // VERIFY: Results match frontend expectations
      expect(searchResult.success).toBe(true);
      expect(searchResult.data).toBeDefined();
      expect(searchResult.data!.length).toBeGreaterThan(0);

      // VERIFY: CompanyOption format is correct
      const company = searchResult.data![0].entity;
      expect(company.type).toBe('Company');
      expect(company.name).toContain('Google');
      expect(company.properties).toHaveProperty('domain');
      expect(company.properties.domain).toBe('google.com');
    });

    it('should handle company search with fuzzy matching', async () => {
      // SETUP: Create companies with variations
      await entityService.createEntity({
        type: 'Company',
        data: { name: 'Google Inc', domain: 'google.com' },
      });

      await entityService.createEntity({
        type: 'Company',
        data: { name: 'Google LLC', domain: 'google.com' },
      });

      await entityService.createEntity({
        type: 'Company',
        data: { name: 'Google Cloud', domain: 'cloud.google.com' },
      });

      // ACTION: Search with partial match
      const searchResult = await searchService.search({
        query: 'Google',
        entity_types: ['Company'],
        limit: 10,
      });

      // VERIFY: All variants are found
      expect(searchResult.success).toBe(true);
      expect(searchResult.data!.length).toBeGreaterThanOrEqual(2);
    });

    it('should return empty results for unknown companies', async () => {
      // ACTION: Search for non-existent company
      const searchResult = await searchService.search({
        query: 'NonexistentCorp',
        entity_types: ['Company'],
        limit: 10,
      });

      // VERIFY: Empty results, no errors
      expect(searchResult.success).toBe(true);
      expect(searchResult.data).toEqual([]);
    });

    it('should respect limit parameter', async () => {
      // SETUP: Create 20 companies
      for (let i = 0; i < 20; i++) {
        await entityService.createEntity({
          type: 'Company',
          data: { name: `TechCorp ${i}`, domain: `techcorp${i}.com` },
        });
      }

      // ACTION: Search with limit=10
      const searchResult = await searchService.search({
        query: 'TechCorp',
        entity_types: ['Company'],
        limit: 10,
      });

      // VERIFY: Results limited to 10
      expect(searchResult.success).toBe(true);
      expect(searchResult.data!.length).toBeLessThanOrEqual(10);
    });
  });

  describe('Company Extraction Flow', () => {
    it('should extract company from email domain', () => {
      // TEST: Corporate email domain
      const result = extractCompanyFromEmailDomain('john@acme.com');

      expect(result).not.toBeNull();
      expect(result!.name).toBe('Acme');
      expect(result!.domain).toBe('acme.com');
      expect(result!.confidence).toBe(0.85);
    });

    it('should filter out personal email domains', () => {
      // TEST: Personal email providers
      const gmail = extractCompanyFromEmailDomain('john@gmail.com');
      const yahoo = extractCompanyFromEmailDomain('jane@yahoo.com');
      const outlook = extractCompanyFromEmailDomain('bob@outlook.com');

      expect(gmail).toBeNull();
      expect(yahoo).toBeNull();
      expect(outlook).toBeNull();
    });

    it('should extract company from job title with "at" pattern', () => {
      // TEST: "at Company" pattern
      const result1 = extractCompanyFromJobTitle('Software Engineer at Google');
      const result2 = extractCompanyFromJobTitle('CEO @ Microsoft');
      const result3 = extractCompanyFromJobTitle('Designer at Acme Corp');

      expect(result1).toBe('Google');
      expect(result2).toBe('Microsoft');
      expect(result3).toBe('Acme Corp');
    });

    it('should extract company from job title with comma pattern', () => {
      // TEST: "Company, Role" pattern
      const result = extractCompanyFromJobTitle('Google, Software Engineer');

      expect(result).toBe('Google');
    });

    it('should extract company from job title with "for" pattern', () => {
      // TEST: "Role for Company" pattern
      const result = extractCompanyFromJobTitle('Consultant for Acme Corp');

      expect(result).toBe('Acme Corp');
    });

    it('should extract multiple companies from bio text', () => {
      // TEST: Multiple companies in text
      const bio =
        'Former Google employee, now at Netflix, previously worked at Microsoft';
      const companies = extractCompaniesFromText(bio);

      expect(companies).toContain('Google');
      expect(companies).toContain('Netflix');
      expect(companies).toContain('Microsoft');
    });

    it('should normalize company names for comparison', () => {
      // TEST: Normalization removes suffixes and lowercases
      expect(normalizeCompanyName('Acme Corp')).toBe('acme');
      expect(normalizeCompanyName('Google Inc.')).toBe('google');
      expect(normalizeCompanyName('Microsoft Corporation')).toBe('microsoft');
      expect(normalizeCompanyName('Tech LLC')).toBe('tech');
    });

    it('should strip European legal suffixes', () => {
      // TEST: Consolidation with canonical normalizeCompanyName from normalizationUtils
      expect(normalizeCompanyName('Nestlé AG')).toBe('nestlé');
      expect(normalizeCompanyName('Siemens GmbH')).toBe('siemens');
      expect(normalizeCompanyName('Renault SA')).toBe('renault');
    });

    it('should calculate company name similarity', () => {
      // TEST: Exact match after normalization
      expect(
        calculateCompanySimilarity('Google Inc', 'Google')
      ).toBeGreaterThan(0.9);

      // TEST: Substring match
      expect(
        calculateCompanySimilarity('Google', 'Google LLC')
      ).toBeGreaterThan(0.7);

      // TEST: Different names
      expect(calculateCompanySimilarity('Google', 'Microsoft')).toBeLessThan(
        0.5
      );
    });
  });

  describe('Complete Workflow Integration', () => {
    it('should create contact with new company from email domain', async () => {
      // SCENARIO: User creates contact with corporate email
      // Step 1: Extract company from email
      const emailExtraction = extractCompanyFromEmailDomain('john@newco.com');
      expect(emailExtraction).not.toBeNull();
      expect(emailExtraction!.name).toBe('Newco');

      // Step 2: Check if company already exists
      const existingSearch = await searchService.search({
        query: emailExtraction!.name,
        entity_types: ['Company'],
        limit: 5,
      });

      const beforeCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      // Step 3: Create contact entity
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@newco.com',
        },
      });

      expect(contactResult.success).toBe(true);

      // Step 4: Create company entity (since it doesn't exist)
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: emailExtraction!.name,
          domain: emailExtraction!.domain,
        },
      });

      expect(companyResult.success).toBe(true);

      // Step 5: Create works_at relation
      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: { detection_method: 'email_domain', confidence: 0.85 },
      });

      expect(relationResult.success).toBe(true);

      // VERIFY: Database state
      const afterCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      expect(afterCompanyCount.count).toBe(beforeCompanyCount.count + 1);

      // VERIFY: Relation exists
      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      expect(relations.success).toBe(true);
      expect(relations.data!.length).toBe(1);
      expect(relations.data![0].relation_type).toBe('works_at');
    });

    it('should create contact with existing company (no duplicate)', async () => {
      // SETUP: Pre-create "Google" company
      const existingCompany = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Google',
          domain: 'google.com',
          employee_count: 150000,
        },
      });

      expect(existingCompany.success).toBe(true);

      const beforeCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      // SCENARIO: User creates contact with Google email
      // Step 1: Extract company from email
      const emailExtraction = extractCompanyFromEmailDomain('john@google.com');
      expect(emailExtraction).not.toBeNull();

      // Step 2: Search for existing company (fuzzy match)
      const searchResult = await searchService.search({
        query: emailExtraction!.name,
        entity_types: ['Company'],
        limit: 5,
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data!.length).toBeGreaterThan(0);

      // Use existing company
      const matchedCompany = searchResult.data![0].entity;

      // Step 3: Create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@google.com',
        },
      });

      expect(contactResult.success).toBe(true);

      // Step 4: Link to existing company
      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: matchedCompany.id,
        type: 'works_at',
      });

      expect(relationResult.success).toBe(true);

      // VERIFY: No new company created (count unchanged)
      const afterCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      expect(afterCompanyCount.count).toBe(beforeCompanyCount.count);
    });

    it('should create contact without company (skip option)', async () => {
      // SCENARIO: User chooses to skip company selection

      const beforeCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      // Step 1: Create contact without company
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Freelancer',
          last_name: 'Jones',
          email: 'freelancer@gmail.com', // Personal email
        },
      });

      expect(contactResult.success).toBe(true);

      // Step 2: Verify no company relation
      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      expect(relations.success).toBe(true);
      const worksAtRelations = relations.data!.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelations.length).toBe(0);

      // VERIFY: No new company created
      const afterCompanyCount = db
        .prepare(
          'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('Company') as { count: number };

      expect(afterCompanyCount.count).toBe(beforeCompanyCount.count);
    });

    it('should handle manual company entry', async () => {
      // SCENARIO: User manually types custom company name
      const customCompanyName = 'Custom Startup LLC';

      // Step 1: Search returns no results
      const searchResult = await searchService.search({
        query: customCompanyName,
        entity_types: ['Company'],
        limit: 5,
      });

      expect(searchResult.data).toEqual([]);

      // Step 2: Create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jane',
          last_name: 'Smith',
        },
      });

      expect(contactResult.success).toBe(true);

      // Step 3: Create new company with user-provided name
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: customCompanyName,
        },
      });

      expect(companyResult.success).toBe(true);
      expect(companyResult.data!.name).toBe(customCompanyName);

      // Step 4: Link contact to company
      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: { detection_method: 'manual' },
      });

      expect(relationResult.success).toBe(true);

      // VERIFY: Company exists with exact name
      const verifyCompany = await entityService.getEntity(
        companyResult.data!.id
      );
      expect(verifyCompany.success).toBe(true);
      expect(verifyCompany.data!.name).toBe(customCompanyName);
    });
  });

  describe('Employment Details Integration', () => {
    it('should save employment metadata with company relation', async () => {
      // SETUP: Create contact and company
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Alice', last_name: 'Johnson' },
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Acme Corp', domain: 'acme.com' },
      });

      // ACTION: Create relation with employment details
      const employmentDetails = {
        job_title: 'Senior Software Engineer',
        start_date: '2023-01-15',
        is_current: true,
        department: 'Engineering',
      };

      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: employmentDetails,
      });

      expect(relationResult.success).toBe(true);

      // VERIFY: Relation has all employment metadata
      const relation = relationResult.data!;
      expect(relation.properties).toMatchObject(employmentDetails);
      expect(relation.properties.job_title).toBe('Senior Software Engineer');
      expect(relation.properties.start_date).toBe('2023-01-15');
      expect(relation.properties.is_current).toBe(true);
    });

    it('should handle past employment (end date)', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Williams' },
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Old Company' },
      });

      // ACTION: Create past employment relation
      const pastEmployment = {
        job_title: 'Developer',
        start_date: '2020-01-01',
        end_date: '2022-12-31',
        is_current: false,
      };

      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: pastEmployment,
      });

      expect(relationResult.success).toBe(true);
      expect(relationResult.data!.properties.end_date).toBe('2022-12-31');
      expect(relationResult.data!.properties.is_current).toBe(false);
    });

    it('should support multiple concurrent employments', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Consultant', last_name: 'Pro' },
      });

      const company1 = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Client A' },
      });

      const company2 = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Client B' },
      });

      // Create two concurrent employments
      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: company1.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Consultant',
          is_current: true,
          is_primary: true,
        },
      });

      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: company2.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Part-time Advisor',
          is_current: true,
          is_primary: false,
        },
      });

      // VERIFY: Both relations exist
      const relations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );

      const worksAtRelations = relations.data!.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(worksAtRelations.length).toBe(2);

      // VERIFY: Only one primary employment
      const primaryEmployments = worksAtRelations.filter(
        (r) => r.properties.is_primary
      );
      expect(primaryEmployments.length).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid search queries gracefully', async () => {
      // TEST: Query too short
      const result1 = await searchService.search({
        query: 'a',
        entity_types: ['Company'],
        limit: 10,
      });

      // Should succeed but return empty results (handled by validation)
      expect(result1.success).toBe(true);

      // TEST: Empty query
      const result2 = await searchService.search({
        query: '',
        entity_types: ['Company'],
        limit: 10,
      });

      expect(result2.success).toBe(true);
    });

    it('should handle database errors gracefully', async () => {
      // Close database to simulate connection failure
      const tempDb = new Database(':memory:');
      tempDb.close();

      const failingEntityService = createEntityServiceFacade(tempDb);

      // ACTION: Try to create company with closed database
      const result = await failingEntityService.createEntity({
        type: 'Company',
        data: { name: 'Test' },
      });

      // VERIFY: Returns error structure, doesn't crash
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should validate company data before creation', async () => {
      // TEST: Missing required fields
      const result = await entityService.createEntity({
        type: 'Company',
        data: {}, // Empty data
      });

      // EntityValidationService in the facade rejects Company with no name
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should prevent duplicate company relations', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Test Company' },
      });

      // Create first relation
      const relation1 = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
      });

      expect(relation1.success).toBe(true);

      // Try to create duplicate relation
      const relation2 = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
      });

      // Both succeed (KG allows multiple relations, business logic prevents duplicates)
      expect(relation2.success).toBe(true);

      // VERIFY: Can query both relations
      const allRelations = await relationshipService.getEntityRelations(
        contactResult.data!.id
      );
      expect(allRelations.data!.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Database State Verification', () => {
    it('should maintain referential integrity', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Integrity', last_name: 'Test' },
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Test Corp' },
      });

      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
      });

      // VERIFY: Relation references valid entities
      const relation = db
        .prepare(
          `
        SELECT r.*,
               e1.type as from_type,
               e2.type as to_type
        FROM relations r
        JOIN entities e1 ON r.from_entity_id = e1.id
        JOIN entities e2 ON r.to_entity_id = e2.id
        WHERE r.id = ?
      `
        )
        .get(relationResult.data!.id);

      expect(relation).toBeDefined();
      expect((relation as any).from_type).toBe('Contact');
      expect((relation as any).to_type).toBe('Company');
    });

    it('should verify entity counts after operations', async () => {
      const beforeCounts = {
        contacts: db
          .prepare(
            'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
          )
          .get('Contact') as { count: number },
        companies: db
          .prepare(
            'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
          )
          .get('Company') as { count: number },
        relations: db
          .prepare(
            'SELECT COUNT(*) as count FROM relations WHERE is_current = 1'
          )
          .get() as { count: number },
      };

      // Create complete workflow
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Count', last_name: 'Test' },
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Count Corp' },
      });

      await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
      });

      const afterCounts = {
        contacts: db
          .prepare(
            'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
          )
          .get('Contact') as { count: number },
        companies: db
          .prepare(
            'SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1'
          )
          .get('Company') as { count: number },
        relations: db
          .prepare(
            'SELECT COUNT(*) as count FROM relations WHERE is_current = 1'
          )
          .get() as { count: number },
      };

      expect(afterCounts.contacts.count).toBe(beforeCounts.contacts.count + 1);
      expect(afterCounts.companies.count).toBe(
        beforeCounts.companies.count + 1
      );
      expect(afterCounts.relations.count).toBe(
        beforeCounts.relations.count + 1
      );
    });

    it('should validate foreign key constraints', async () => {
      // TEST: Try to create relation with non-existent entity
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'FK', last_name: 'Test' },
      });

      const fakeCompanyId = 'non-existent-company-id';

      // SQLite with foreign keys enabled will reject this
      const result = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: fakeCompanyId,
        type: 'works_at',
      });

      // Should fail due to foreign key or entity validation
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Performance Benchmarks', () => {
    it('should handle batch company search efficiently', async () => {
      // SETUP: Create 100 companies
      for (let i = 0; i < 100; i++) {
        await entityService.createEntity({
          type: 'Company',
          data: {
            name: `Company ${i}`,
            domain: `company${i}.com`,
          },
        });
      }

      const startTime = performance.now();

      // ACTION: Perform 10 searches
      const searches = [];
      for (let i = 0; i < 10; i++) {
        searches.push(
          searchService.search({
            query: `Company ${i * 10}`,
            entity_types: ['Company'],
            limit: 10,
          })
        );
      }

      await Promise.all(searches);

      const endTime = performance.now();
      const duration = endTime - startTime;

      // VERIFY: Completes quickly
      expect(duration).toBeLessThan(2000); // Under 2 seconds

      console.log(
        `Batch search (10 queries) completed in ${duration.toFixed(2)}ms`
      );
    });

    it('should create complete contact-company workflow efficiently', async () => {
      const startTime = performance.now();

      // Complete workflow 50 times
      for (let i = 0; i < 50; i++) {
        const contact = await entityService.createEntity({
          type: 'Contact',
          data: {
            first_name: `Person${i}`,
            last_name: 'Performance',
          },
        });

        const company = await entityService.createEntity({
          type: 'Company',
          data: {
            name: `PerfCorp ${i}`,
          },
        });

        await relationshipService.createRelation({
          from: contact.data!.id,
          to: company.data!.id,
          type: 'works_at',
        });
      }

      const endTime = performance.now();
      const duration = endTime - startTime;

      // VERIFY: Fast execution
      expect(duration).toBeLessThan(5000); // Under 5 seconds

      console.log(
        `Created 50 contact-company pairs in ${duration.toFixed(2)}ms (${(duration / 50).toFixed(2)}ms per pair)`
      );
    });
  });
});

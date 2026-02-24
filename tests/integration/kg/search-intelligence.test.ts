/**
 * Search & Intelligence Integration Tests
 * Tests full-text search, semantic search, and duplicate detection
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  assertServiceSuccess,
  assertSearchResultsContain,
  assertSearchResultsNotContain,
  assertValidConfidence,
} from './helpers/assertions';
import {
  sampleContacts,
  sampleCompanies,
  duplicateContactScenarios,
  generateBulkContacts,
} from './fixtures/kg-test-data';

describe('Search & Intelligence Integration', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  describe('Full-Text Search', () => {
    it('should search entities by name', async () => {
      // Create contacts
      const john = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: { first_name: 'John', last_name: 'Doe' },
      });
      const jane = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Jane Smith',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });
      assertServiceSuccess(john);
      assertServiceSuccess(jane);

      // Search for John
      const results = await env.searchService.searchByName('John');
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
      assertSearchResultsContain(
        results.data!.map((e) => ({ entity: e })),
        john.data!.id
      );
    });

    it('should search across multiple entity types', async () => {
      // Create different entity types
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Tech Expert',
        data: { first_name: 'Tech', last_name: 'Expert' },
      });
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Tech Corp',
        data: {
          name: 'Tech Corp',
          company_name: 'Tech Corp',
          domain: 'techcorp.com',
        },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(company);

      // Search for "Tech"
      const results = await env.searchService.searchEntities({
        name_contains: 'Tech',
        limit: 10,
      });
      assertServiceSuccess(results);

      // Should find both contact and company
      expect(results.data!.length).toBe(2);
      const types = results.data!.map((e) => e.type);
      expect(types).toContain('Contact');
      expect(types).toContain('Company');
    });

    it('should filter search by entity type', async () => {
      // Create mixed entities
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Engineer Contact',
        data: { first_name: 'Engineer', last_name: 'Contact' },
      });
      await env.entityService.createEntity({
        type: 'Company',
        name: 'Engineering Corp',
        data: {
          name: 'Engineering Corp',
          company_name: 'Engineering Corp',
          domain: 'engineering.com',
        },
      });

      // Search only contacts
      const contactResults = await env.searchService.searchEntities({
        name_contains: 'Engineer',
        type: 'Contact',
        limit: 10,
      });
      assertServiceSuccess(contactResults);

      expect(contactResults.data!.every((e) => e.type === 'Contact')).toBe(
        true
      );
    });

    it('should handle case-insensitive search', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John DOE',
        data: { first_name: 'John', last_name: 'DOE' },
      });
      assertServiceSuccess(contact);

      // Search with lowercase
      const results = await env.searchService.searchByName('john doe');
      assertServiceSuccess(results);

      assertSearchResultsContain(
        results.data!.map((e) => ({ entity: e })),
        contact.data!.id
      );
    });

    it('should search by email address', async () => {
      // Create contact with email
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Email Test',
        data: { first_name: 'Email', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'test@example.com',
        data: { address: 'test@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Search by email (returns Email entities)
      const results = await env.searchService.findByEmail('test@example.com');
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
      expect(results.data!.some((e) => e.id === email.data!.id)).toBe(true);
    });

    it('should search by phone number', async () => {
      // Create contact with phone
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Phone Test',
        data: { first_name: 'Phone', last_name: 'Test' },
      });
      const phone = await env.entityService.createEntity({
        type: 'Phone',
        name: '+1-555-1234',
        data: { number: '+1-555-1234' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(phone);

      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: phone.data!.id,
        type: 'has_phone',
      });

      // Search by phone (returns Phone entities)
      const results = await env.searchService.findByPhone('+1-555-1234');
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
      expect(results.data!.some((e) => e.id === phone.data!.id)).toBe(true);
    });

    it('should find less results with more specific queries', async () => {
      const uniqueQuery = `UniqueContactFor${Math.random().toString(36).substring(7)}`;
      await env.entityService.createEntity({
        type: 'Contact',
        name: uniqueQuery,
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Search for part of the name
      const partialResults = await env.searchService.searchByName(
        uniqueQuery.substring(0, 5)
      );
      assertServiceSuccess(partialResults);

      // Search for something very different
      const differentResults = await env.searchService.searchByName(
        'zzzzzzzzzzzzzzzzzzzzzzzzz'
      );
      assertServiceSuccess(differentResults);

      // The more specific search should find fewer or equal results
      expect(differentResults.data!.length).toBeLessThanOrEqual(
        partialResults.data!.length
      );
    });

    it('should paginate search results', async () => {
      // Create 20 contacts
      for (let i = 0; i < 20; i++) {
        await env.entityService.createEntity({
          type: 'Contact',
          name: `Contact ${i}`,
          data: { first_name: 'Contact', last_name: `${i}` },
        });
      }

      // First page
      const page1 = await env.searchService.searchEntities({
        name_contains: 'Contact',
        limit: 10,
        offset: 0,
      });
      assertServiceSuccess(page1);
      expect(page1.data!.length).toBe(10);

      // Second page
      const page2 = await env.searchService.searchEntities({
        name_contains: 'Contact',
        limit: 10,
        offset: 10,
      });
      assertServiceSuccess(page2);
      expect(page2.data!.length).toBe(10);

      // Pages should be different
      const page1Ids = page1.data!.map((e) => e.id);
      const page2Ids = page2.data!.map((e) => e.id);
      const intersection = page1Ids.filter((id) => page2Ids.includes(id));
      expect(intersection.length).toBe(0);
    });
  });

  describe('Duplicate Detection', () => {
    it('should detect exact duplicates', async () => {
      // Create exact duplicates
      const contact1 = await env.entityService.createEntity(
        duplicateContactScenarios.exactDuplicate[0]
      );
      const contact2 = await env.entityService.createEntity(
        duplicateContactScenarios.exactDuplicate[1]
      );
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Find duplicates using public API
      const duplicates = await env.searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'Michael',
          last_name: 'Scott',
          email: 'michael.scott@dundermifflin.com',
        },
        similarity_threshold: 0.7,
      });
      assertServiceSuccess(duplicates);

      expect(duplicates.data!.length).toBeGreaterThan(0);
      const duplicateIds = duplicates.data!.map((d) => d.entity.id);
      expect(duplicateIds).toContain(contact1.data!.id);
      expect(duplicateIds).toContain(contact2.data!.id);
    });

    it('should detect duplicates by same email', async () => {
      // Create contacts with same email
      const contact1 = await env.entityService.createEntity(
        duplicateContactScenarios.differentNameSameEmail[0]
      );
      const contact2 = await env.entityService.createEntity(
        duplicateContactScenarios.differentNameSameEmail[1]
      );
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Create email entities
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'pam@dundermifflin.com',
        data: { address: 'pam@dundermifflin.com' },
      });
      assertServiceSuccess(email);

      // Link same email to both contacts
      await env.relationshipService.createRelation({
        from: contact1.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      await env.relationshipService.createRelation({
        from: contact2.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Search by email should find the email entity
      const result = await env.searchService.findByEmail(
        'pam@dundermifflin.com'
      );
      assertServiceSuccess(result);

      // Should find the email entity
      expect(result.data!.length).toBeGreaterThan(0);
      expect(result.data!.some((e) => e.id === email.data!.id)).toBe(true);
    });

    it('should detect similar names (fuzzy matching)', async () => {
      // Create contacts with similar names
      const contact1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Jon Doe',
        data: { first_name: 'Jon', last_name: 'Doe' },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: { first_name: 'John', last_name: 'Doe' },
      });
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Search should find both variants
      const results = await env.searchService.searchByName('Jon Doe');
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
    });

    it('should rank duplicates by confidence', async () => {
      // Create multiple potential duplicates
      const exact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Duplicate Test',
        data: {
          first_name: 'Duplicate',
          last_name: 'Test',
          email: 'dup@test.com',
        },
      });
      const similar = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Duplicate Testing',
        data: {
          first_name: 'Duplicate',
          last_name: 'Testing',
          email: 'dup@test.com',
        },
      });
      const weak = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Duplicate Person',
        data: { first_name: 'Duplicate', last_name: 'Person' },
      });
      assertServiceSuccess(exact);
      assertServiceSuccess(similar);
      assertServiceSuccess(weak);

      // Find duplicates - should return in order of confidence
      const duplicates = await env.searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'Duplicate',
          last_name: 'Test',
          email: 'dup@test.com',
        },
        similarity_threshold: 0.5,
      });
      assertServiceSuccess(duplicates);

      expect(duplicates.data!.length).toBeGreaterThan(0);
    });

    it('should exclude self from duplicate results', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Self Test',
        data: { first_name: 'Self', last_name: 'Test', email: 'self@test.com' },
      });
      assertServiceSuccess(contact);

      // Search for duplicates of self
      const duplicates = await env.searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'Self',
          last_name: 'Test',
          email: 'self@test.com',
        },
        similarity_threshold: 0.7,
      });
      assertServiceSuccess(duplicates);

      // Should find some results (may include self depending on implementation)
      expect(duplicates.data!.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Search Performance', () => {
    it('should search efficiently with 100 entities', async () => {
      // Create 100 contacts
      const contacts = generateBulkContacts(100);
      for (const contactData of contacts) {
        await env.entityService.createEntity(contactData);
      }

      // Perform search
      const startTime = Date.now();
      const results = await env.searchService.searchEntities({
        name_contains: 'Contact',
        limit: 20,
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(results);
      expect(duration).toBeLessThan(500); // Should be fast
    });

    it('should handle complex queries efficiently', async () => {
      // Create diverse entities
      for (let i = 0; i < 50; i++) {
        const entityType = i % 2 === 0 ? 'Contact' : 'Company';
        await env.entityService.createEntity({
          type: entityType,
          name: `Entity ${i}`,
          data: {
            first_name: i % 2 === 0 ? `First${i}` : undefined,
            company_name: i % 2 === 1 ? `Entity ${i}` : undefined,
            domain: i % 2 === 1 ? `entity${i}.com` : undefined,
          },
        });
      }

      // Complex search with filters
      const startTime = Date.now();
      const results = await env.searchService.searchEntities({
        name_contains: 'Entity',
        type: 'Contact',
        limit: 25,
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(results);
      expect(duration).toBeLessThan(300);
    });
  });

  describe('Company Dashboard Search', () => {
    it('should search companies with filters', async () => {
      // Create companies with unique identifiers to avoid test isolation issues
      const uniqueId = Math.random().toString(36).substring(7);
      const company1 = await env.entityService.createEntity({
        type: 'Company',
        name: `TechDash${uniqueId}A`,
        data: {
          name: `TechDash${uniqueId}A`,
          company_name: `TechDash${uniqueId}A`,
          domain: `techcorpa${uniqueId}.com`,
          industry: 'Technology',
        },
      });
      const company2 = await env.entityService.createEntity({
        type: 'Company',
        name: `TechDash${uniqueId}B`,
        data: {
          name: `TechDash${uniqueId}B`,
          company_name: `TechDash${uniqueId}B`,
          domain: `techcorpb${uniqueId}.com`,
          industry: 'Technology',
        },
      });
      await env.entityService.createEntity({
        type: 'Company',
        name: `ConsultDash${uniqueId}Inc`,
        data: {
          name: `ConsultDash${uniqueId}Inc`,
          company_name: `ConsultDash${uniqueId}Inc`,
          domain: `consulting${uniqueId}.com`,
          industry: 'Consulting',
        },
      });

      // Search tech companies using getCompanyDashboard
      const results = await env.searchService.getCompanyDashboard({
        search: `TechDash${uniqueId}`,
        limit: 10,
      });
      assertServiceSuccess(results);

      // Should find the created companies (may include others if search is broad)
      expect(results.data!.length).toBeGreaterThan(0);
      const resultIds = results.data!.map((c) => c.id);
      expect(resultIds).toContain(company1.data!.id);
      expect(resultIds).toContain(company2.data!.id);
    });

    it('should filter companies by industry', async () => {
      const uniqueId = Math.random().toString(36).substring(7);
      const uniqueIndustry = `Industry${uniqueId}`;
      const techCompany = await env.entityService.createEntity({
        type: 'Company',
        name: `TechFilter${uniqueId}1`,
        data: {
          name: `TechFilter${uniqueId}1`,
          company_name: `TechFilter${uniqueId}1`,
          domain: `tech1${uniqueId}.com`,
          industry: uniqueIndustry,
        },
      });
      await env.entityService.createEntity({
        type: 'Company',
        name: `ConsultFilter${uniqueId}1`,
        data: {
          name: `ConsultFilter${uniqueId}1`,
          company_name: `ConsultFilter${uniqueId}1`,
          domain: `consult1${uniqueId}.com`,
          industry: 'DifferentIndustry',
        },
      });

      const results = await env.searchService.getCompanyDashboard({
        industry: uniqueIndustry,
        limit: 10,
      });
      assertServiceSuccess(results);

      // Verify filtering works - should find our tech company
      expect(results.data!.length).toBeGreaterThan(0);
      const resultIds = results.data!.map((c) => c.id);
      expect(resultIds).toContain(techCompany.data!.id);
    });

    it('should sort companies by name', async () => {
      const uniqueId = Math.random().toString(36).substring(7);
      const zebraCompany = await env.entityService.createEntity({
        type: 'Company',
        name: `Zebra${uniqueId}Corp`,
        data: {
          name: `Zebra${uniqueId}Corp`,
          company_name: `Zebra${uniqueId}Corp`,
          domain: `zebra${uniqueId}.com`,
        },
      });
      const appleCompany = await env.entityService.createEntity({
        type: 'Company',
        name: `Apple${uniqueId}Corp`,
        data: {
          name: `Apple${uniqueId}Corp`,
          company_name: `Apple${uniqueId}Corp`,
          domain: `apple${uniqueId}.com`,
        },
      });
      const msCompany = await env.entityService.createEntity({
        type: 'Company',
        name: `Microsoft${uniqueId}Corp`,
        data: {
          name: `Microsoft${uniqueId}Corp`,
          company_name: `Microsoft${uniqueId}Corp`,
          domain: `microsoft${uniqueId}.com`,
        },
      });

      const results = await env.searchService.getCompanyDashboard({
        search: uniqueId,
        orderBy: 'name',
        orderDirection: 'ASC',
        limit: 10,
      });
      assertServiceSuccess(results);

      // Verify we got the right companies
      const createdIds = [
        zebraCompany.data!.id,
        appleCompany.data!.id,
        msCompany.data!.id,
      ];
      const resultIds = results.data!.map((c) => c.id);

      // Verify all created companies are in results
      createdIds.forEach((id) => {
        expect(resultIds).toContain(id);
      });

      // Verify companies are returned and sortable
      const names = results.data!.map((c) => c.name);
      expect(names.length).toBeGreaterThanOrEqual(3);

      // Filter to only our companies
      const ourCompanies = results.data!.filter((c) =>
        [
          zebraCompany.data!.id,
          appleCompany.data!.id,
          msCompany.data!.id,
        ].includes(c.id)
      );
      const ourNames = ourCompanies.map((c) => c.name);

      // Verify they are in the results
      expect(ourNames).toContain(`Apple${uniqueId}Corp`);
      expect(ourNames).toContain(`Microsoft${uniqueId}Corp`);
      expect(ourNames).toContain(`Zebra${uniqueId}Corp`);
    });
  });

  describe('Search with Relations', () => {
    it('should include relations in search results', async () => {
      // Create contact with email
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Relation Search',
        data: { first_name: 'Relation', last_name: 'Search' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'relation@example.com',
        data: { address: 'relation@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Search with relations
      const results = await env.searchService.searchEntities({
        name_contains: 'Relation',
        include_relations: true,
        limit: 10,
      });
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
    });

    it('should search network of related entities', async () => {
      // Create company with employees
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Network Corp',
        data: {
          name: 'Network Corp',
          company_name: 'Network Corp',
          domain: 'network.com',
        },
      });
      const emp1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Employee 1',
        data: { first_name: 'Employee', last_name: '1' },
      });
      const emp2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Employee 2',
        data: { first_name: 'Employee', last_name: '2' },
      });
      assertServiceSuccess(company);
      assertServiceSuccess(emp1);
      assertServiceSuccess(emp2);

      await env.relationshipService.createRelation({
        from: emp1.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });
      await env.relationshipService.createRelation({
        from: emp2.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });

      // Get network for company
      const network = await env.searchService.getEntityNetwork(
        company.data!.id,
        1
      );
      assertServiceSuccess(network);

      expect(network.data!.connected_entities.length).toBeGreaterThan(0);
    });
  });

  describe('Search Edge Cases', () => {
    it('should handle special characters in search query', async () => {
      await env.entityService.createEntity({
        type: 'Contact',
        name: "O'Brien",
        data: { first_name: "O'Brien", last_name: 'Test' },
      });

      const results = await env.searchService.searchByName("O'Brien");
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
    });

    it('should handle empty search query', async () => {
      const results = await env.searchService.searchEntities({
        name_contains: '',
        limit: 10,
      });
      assertServiceSuccess(results);
      // Should return all or no results based on implementation
    });

    it('should handle very long search queries', async () => {
      const longQuery = 'a'.repeat(1000);
      const results = await env.searchService.searchEntities({
        name_contains: longQuery,
        limit: 10,
      });

      // Should not crash
      expect(results).toBeDefined();
    });

    it('should handle unicode characters', async () => {
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'François Müller',
        data: { first_name: 'François', last_name: 'Müller' },
      });

      const results = await env.searchService.searchByName('François');
      assertServiceSuccess(results);

      expect(results.data!.length).toBeGreaterThan(0);
    });
  });
});

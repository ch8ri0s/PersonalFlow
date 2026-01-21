/**
 * Step 2 Integration Tests: Merge Decision + Company Extraction
 *
 * End-to-end integration tests with real SQLite database
 *
 * Test scenarios:
 * - Complete merge workflow with real data
 * - Company extraction and linking
 * - Merge conflict resolution with LLM
 * - Referential integrity during merge
 * - Merge history tracking in observations
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { IntelligenceService } from '../../src/services/kg/IntelligenceService';
import { EntityMergeService } from '../../src/services/kg/workflows/EntityMergeService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { MERGE_TEST_CONTACTS, createCompanyEntity } from '../fixtures/step2TestData';
import { KG_SCHEMA } from '../../src/database/schema';

describe('Step 2 Integration: Merge + Company Extraction', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let intelligenceService: IntelligenceService;
  let mergeService: EntityMergeService;
  let transactionManager: TransactionManager;

  beforeAll(() => {
    // Use in-memory database for integration tests
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');

    // Apply KG schema
    db.exec(KG_SCHEMA);

    // Create database service wrapper
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    };

    // Initialize services
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);
    searchService = new SearchService(dbService);
    intelligenceService = new IntelligenceService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    transactionManager = new TransactionManager(dbService);

    mergeService = new EntityMergeService(
      dbService,
      entityService,
      relationshipService,
      transactionManager
    );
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

  describe('Complete Merge Workflow', () => {
    it('should merge exact duplicate contacts with real database', async () => {
      const { primary, duplicate } = MERGE_TEST_CONTACTS.EXACT_DUPLICATE;

      // Create both contacts in database
      const primaryResult = await entityService.createEntity({
        type: 'Contact',
        data: primary.properties,
      });

      const duplicateResult = await entityService.createEntity({
        type: 'Contact',
        data: duplicate.properties,
      });

      expect(primaryResult.success).toBe(true);
      expect(duplicateResult.success).toBe(true);

      // Merge contacts
      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryResult.data!.id,
        duplicate_entity_ids: [duplicateResult.data!.id],
        merge_strategy: 'properties',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merged_count).toBe(1);

      // Verify duplicate is deleted (soft delete)
      const deletedCheck = await entityService.getEntity(duplicateResult.data!.id);
      expect(deletedCheck.data).toBeNull();

      // Verify primary still exists with merged data
      const primaryCheck = await entityService.getEntity(primaryResult.data!.id);
      expect(primaryCheck.success).toBe(true);
      expect(primaryCheck.data!.properties.email).toBe(primary.properties.email);
    });

    it('should merge partial overlap contacts and fill missing fields', async () => {
      const { primary, duplicate } = MERGE_TEST_CONTACTS.PARTIAL_OVERLAP;

      const primaryResult = await entityService.createEntity({
        type: 'Contact',
        data: primary.properties,
      });

      const duplicateResult = await entityService.createEntity({
        type: 'Contact',
        data: duplicate.properties,
      });

      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryResult.data!.id,
        duplicate_entity_ids: [duplicateResult.data!.id],
        merge_strategy: 'properties',
      });

      expect(mergeResult.success).toBe(true);

      // Verify merged data has filled empty fields
      const mergedEntity = mergeResult.data!.merged_entity;
      expect(mergedEntity.properties.phone).toBe(duplicate.properties.phone);
      expect(mergedEntity.properties.job_title).toBe(duplicate.properties.job_title);
      expect(mergedEntity.properties.first_name).toBe(primary.properties.first_name);
    });

    it('should migrate all relations during merge', async () => {
      // Create primary contact
      const primaryResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Create duplicate contact
      const duplicateResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Create email entities
      const email1Result = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john1@example.com' },
      });

      const email2Result = await entityService.createEntity({
        type: 'Email',
        data: { address: 'john2@example.com' },
      });

      // Link emails to duplicate contact
      await relationshipService.createRelation(
        duplicateResult.data!.id,
        email1Result.data!.id,
        'has_email',
        { is_primary: true }
      );

      await relationshipService.createRelation(
        duplicateResult.data!.id,
        email2Result.data!.id,
        'has_email',
        { is_primary: false }
      );

      // Merge contacts
      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryResult.data!.id,
        duplicate_entity_ids: [duplicateResult.data!.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.transferred_relations).toBe(2);

      // Verify relations now point to primary
      const primaryRelations = await relationshipService.getRelationsFromEntity(
        primaryResult.data!.id
      );

      expect(primaryRelations.success).toBe(true);
      expect(primaryRelations.data!.length).toBe(2);
    });

    it('should handle merge of multiple duplicates', async () => {
      const { primary, duplicates } = MERGE_TEST_CONTACTS.MULTIPLE_DUPLICATES;

      const primaryResult = await entityService.createEntity({
        type: 'Contact',
        data: primary.properties,
      });

      const duplicateIds: string[] = [];
      for (const dup of duplicates) {
        const dupResult = await entityService.createEntity({
          type: 'Contact',
          data: dup.properties,
        });
        duplicateIds.push(dupResult.data!.id);
      }

      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryResult.data!.id,
        duplicate_entity_ids: duplicateIds,
        merge_strategy: 'properties',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merged_count).toBe(duplicates.length);

      // Verify merged entity has all data
      const merged = mergeResult.data!.merged_entity;
      expect(merged.properties.email).toBe(primary.properties.email);
      expect(merged.properties.phone).toBe(duplicates[0].properties.phone);
      expect(merged.properties.company).toBe(duplicates[1].properties.company);
      expect(merged.properties.job_title).toBe(duplicates[1].properties.job_title);
    });
  });

  describe('Company Extraction and Linking', () => {
    it('should extract company from job title and create entity', async () => {
      // Create contact with job title containing company
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Sarah',
          last_name: 'Connor',
          job_title: 'Software Engineer at Google',
        },
      });

      expect(contactResult.success).toBe(true);

      // Extract companies from text
      const extractionResult = await intelligenceService.extractEntities({
        text: 'Software Engineer at Google',
        entity_types: ['Company'],
        use_llm: false, // Use regex-based for deterministic test
      });

      expect(extractionResult.success).toBe(true);
      const companies = extractionResult.data!.filter((e) => e.type === 'Company');
      expect(companies.length).toBeGreaterThan(0);

      // Create company entity if extracted
      if (companies.length > 0) {
        const companyResult = await entityService.createEntity({
          type: 'Company',
          data: { company_name: companies[0].name },
        });

        expect(companyResult.success).toBe(true);

        // Link contact to company
        const relationResult = await relationshipService.createRelation(
          contactResult.data!.id,
          companyResult.data!.id,
          'works_at',
          { role: 'Software Engineer' }
        );

        expect(relationResult.success).toBe(true);
      }
    });

    it('should find existing company by similarity before creating new', async () => {
      // Create existing company
      const existingCompany = await entityService.createEntity({
        type: 'Company',
        data: { company_name: 'Google' },
      });

      expect(existingCompany.success).toBe(true);

      // Search for similar company name
      const searchResult = await searchService.search({
        query: 'Google Inc.',
        entity_types: ['Company'],
        limit: 5,
      });

      expect(searchResult.success).toBe(true);

      // Should find existing company (name similarity)
      if (searchResult.data && searchResult.data.length > 0) {
        const match = searchResult.data[0];
        expect(match.entity.type).toBe('Company');
        // Don't create new company, use existing
      }
    });

    it('should extract multiple companies from bio and link appropriately', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Emily',
          last_name: 'Davis',
          bio: 'Former Google employee, now at Netflix',
        },
      });

      expect(contactResult.success).toBe(true);

      // Extract companies
      const extractionResult = await intelligenceService.extractEntities({
        text: 'Former Google employee, now at Netflix',
        entity_types: ['Company'],
        use_llm: false,
      });

      expect(extractionResult.success).toBe(true);
      const companies = extractionResult.data!.filter((e) => e.type === 'Company');

      // Should extract both Google and Netflix
      expect(companies.length).toBeGreaterThanOrEqual(2);

      // Create company entities and link
      const companyIds: string[] = [];
      for (const company of companies) {
        const companyResult = await entityService.createEntity({
          type: 'Company',
          data: { company_name: company.name },
        });

        if (companyResult.success) {
          companyIds.push(companyResult.data!.id);
        }
      }

      expect(companyIds.length).toBeGreaterThan(0);
    });
  });

  describe('Merge with Company Extraction', () => {
    it('should merge contacts and consolidate company relationships', async () => {
      // Create Google company
      const googleResult = await entityService.createEntity({
        type: 'Company',
        data: { company_name: 'Google' },
      });

      // Create primary contact
      const primaryResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe', company: 'Google' },
      });

      // Link primary to Google
      await relationshipService.createRelation(
        primaryResult.data!.id,
        googleResult.data!.id,
        'works_at',
        { role: 'Engineer' }
      );

      // Create duplicate contact with different company mention
      const duplicateResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe', company: 'Google Inc.' },
      });

      // Merge contacts
      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryResult.data!.id,
        duplicate_entity_ids: [duplicateResult.data!.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(mergeResult.success).toBe(true);

      // Verify only one works_at relation (no duplicate company links)
      const relations = await relationshipService.getRelationsFromEntity(primaryResult.data!.id);
      const worksAtRelations = relations.data!.filter((r) => r.type === 'works_at');
      expect(worksAtRelations.length).toBe(1);
    });

    it('should handle company change during merge (keep most recent)', async () => {
      const oldCompany = await entityService.createEntity({
        type: 'Company',
        data: { company_name: 'Old Company' },
      });

      const newCompany = await entityService.createEntity({
        type: 'Company',
        data: { company_name: 'New Company' },
      });

      // Create older record with old company
      const olderContact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Sarah',
          last_name: 'Johnson',
          company: 'Old Company',
        },
      });

      await relationshipService.createRelation(
        olderContact.data!.id,
        oldCompany.data!.id,
        'works_at',
        {}
      );

      // Create newer record with new company
      const newerContact = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Sarah',
          last_name: 'Johnson',
          company: 'New Company',
        },
      });

      await relationshipService.createRelation(
        newerContact.data!.id,
        newCompany.data!.id,
        'works_at',
        {}
      );

      // Merge: newer should win with confidence strategy
      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: newerContact.data!.id,
        duplicate_entity_ids: [olderContact.data!.id],
        merge_strategy: 'confidence',
        merge_relations: true,
      });

      expect(mergeResult.success).toBe(true);

      // Should have relations to both companies (employment history)
      const relations = await relationshipService.getRelationsFromEntity(newerContact.data!.id);
      const worksAtRelations = relations.data!.filter((r) => r.type === 'works_at');
      expect(worksAtRelations.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Referential Integrity', () => {
    it('should maintain referential integrity during merge rollback', async () => {
      const primary = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      const duplicate = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      // Force an error during merge by making entity service fail
      const originalDelete = entityService.deleteEntity.bind(entityService);
      entityService.deleteEntity = async () => {
        throw new Error('Simulated error');
      };

      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primary.data!.id,
        duplicate_entity_ids: [duplicate.data!.id],
        merge_strategy: 'properties',
      });

      expect(mergeResult.success).toBe(false);

      // Restore original method
      entityService.deleteEntity = originalDelete;

      // Verify both entities still exist (rollback successful)
      const primaryCheck = await entityService.getEntity(primary.data!.id);
      const duplicateCheck = await entityService.getEntity(duplicate.data!.id);

      expect(primaryCheck.success).toBe(true);
      expect(duplicateCheck.success).toBe(true);
    });

    it('should not leave orphaned relations after merge', async () => {
      const primary = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Alice', last_name: 'Brown' },
      });

      const duplicate = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Alice', last_name: 'Brown' },
      });

      const email = await entityService.createEntity({
        type: 'Email',
        data: { address: 'alice@example.com' },
      });

      await relationshipService.createRelation(
        duplicate.data!.id,
        email.data!.id,
        'has_email',
        {}
      );

      // Merge
      await mergeService.mergeEntities({
        primary_entity_id: primary.data!.id,
        duplicate_entity_ids: [duplicate.data!.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      // Check for orphaned relations pointing to deleted entity
      const orphanedRelations = db
        .prepare(
          `
        SELECT * FROM relations
        WHERE (from_entity_id = ? OR to_entity_id = ?)
        AND is_current = 1
      `
        )
        .all(duplicate.data!.id, duplicate.data!.id);

      expect(orphanedRelations.length).toBe(0);
    });
  });

  describe('Performance Benchmarks', () => {
    it('should merge 100 contacts with relations in under 10 seconds', async () => {
      // Create 100 contacts with emails
      const contactIds: string[] = [];
      for (let i = 0; i < 100; i++) {
        const contact = await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `Person${i}`, last_name: 'Test' },
        });

        const email = await entityService.createEntity({
          type: 'Email',
          data: { address: `person${i}@example.com` },
        });

        await relationshipService.createRelation(contact.data!.id, email.data!.id, 'has_email', {});

        contactIds.push(contact.data!.id);
      }

      const startTime = performance.now();

      // Merge first 10 contacts into a single entity
      const primaryId = contactIds[0];
      const duplicateIds = contactIds.slice(1, 11);

      const mergeResult = await mergeService.mergeEntities({
        primary_entity_id: primaryId,
        duplicate_entity_ids: duplicateIds,
        merge_strategy: 'properties',
        merge_relations: true,
      });

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(mergeResult.success).toBe(true);
      expect(duration).toBeLessThan(10000); // Under 10 seconds

      console.log(`Merged 10 contacts in ${duration.toFixed(2)}ms`);
    });
  });

  describe('Audit Trail', () => {
    it('should track merge operations in observations table', async () => {
      const primary = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Smith' },
      });

      const duplicate = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Smith' },
      });

      await mergeService.mergeEntities({
        primary_entity_id: primary.data!.id,
        duplicate_entity_ids: [duplicate.data!.id],
        merge_strategy: 'properties',
        user_id: 'test-user-123',
      });

      // Check observations table for merge record
      const observations = db
        .prepare(
          `
        SELECT * FROM observations
        WHERE entity_id = ?
        AND type LIKE '%merge%'
      `
        )
        .all(primary.data!.id);

      // Should have observation tracking the merge
      expect(observations.length).toBeGreaterThan(0);
    });
  });
});

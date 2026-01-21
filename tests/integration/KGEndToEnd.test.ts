import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { WorkflowService } from '../../src/services/kg/WorkflowService';
import { ValidationService } from '../../src/services/kg/ValidationService';

// Mock database for integration tests
const createMockDatabase = () => {
  const data = {
    entities: new Map(),
    relations: new Map(),
    counter: 0,
  };

  const db = {
    db: {
      prepare: (sql: string) => ({
        run: (...params: any[]) => {
          const id = `id-${++data.counter}`;

          if (sql.includes('INSERT INTO entities')) {
            const [entityId, type, name, properties, confidence, source] =
              params;
            data.entities.set(entityId, {
              id: entityId,
              type,
              name,
              properties: JSON.parse(properties),
              confidence,
              source,
              is_current: 1,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
            return { changes: 1 };
          }

          if (sql.includes('INSERT INTO relations')) {
            const [relationId, fromId, toId, relationType, properties] = params;
            data.relations.set(relationId, {
              id: relationId,
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: relationType,
              properties: JSON.parse(properties || '{}'),
              is_current: 1,
              created_at: new Date().toISOString(),
            });
            return { changes: 1 };
          }

          if (sql.includes('UPDATE entities')) {
            const entity = data.entities.get(params[params.length - 1]);
            if (entity) {
              entity.name = params[0];
              entity.properties = JSON.parse(params[1]);
              entity.updated_at = new Date().toISOString();
            }
            return { changes: entity ? 1 : 0 };
          }

          return { changes: 0 };
        },

        get: (id: string) => {
          if (sql.includes('entities') && sql.includes('WHERE id = ?')) {
            const entity = data.entities.get(id);
            return entity
              ? {
                  ...entity,
                  properties: JSON.stringify(entity.properties),
                }
              : null;
          }

          if (sql.includes('relations') && sql.includes('WHERE id = ?')) {
            const relation = data.relations.get(id);
            return relation
              ? {
                  ...relation,
                  properties: JSON.stringify(relation.properties),
                }
              : null;
          }

          return null;
        },

        all: (...params: any[]) => {
          if (sql.includes('SELECT * FROM entities')) {
            const entities = Array.from(data.entities.values());

            // Apply filters
            let filtered = entities.filter((e) => e.is_current === 1);

            if (sql.includes('type = ?')) {
              const typeIndex = params.findIndex((p, i) =>
                sql.split('?')[i + 1]?.includes('type')
              );
              if (typeIndex >= 0) {
                filtered = filtered.filter((e) => e.type === params[typeIndex]);
              }
            }

            if (sql.includes('name LIKE ?')) {
              const nameParam = params.find(
                (p) => typeof p === 'string' && p.includes('%')
              );
              if (nameParam) {
                const searchTerm = nameParam.replace(/%/g, '');
                filtered = filtered.filter((e) =>
                  e.name.toLowerCase().includes(searchTerm.toLowerCase())
                );
              }
            }

            return filtered.map((e) => ({
              ...e,
              properties: JSON.stringify(e.properties),
              score: 10,
            }));
          }

          if (sql.includes('SELECT * FROM relations')) {
            const relations = Array.from(data.relations.values());

            let filtered = relations.filter((r) => r.is_current === 1);

            if (sql.includes('from_entity_id = ?')) {
              const fromParam = params[0];
              filtered = filtered.filter((r) => r.from_entity_id === fromParam);
            }

            if (sql.includes('to_entity_id = ?')) {
              const toParam = params[1] || params[0];
              filtered = filtered.filter((r) => r.to_entity_id === toParam);
            }

            return filtered.map((r) => ({
              ...r,
              properties: JSON.stringify(r.properties),
            }));
          }

          return [];
        },
      }),

      exec: () => {
        // Mock table creation and other DDL operations
      },

      transaction: (fn: Function) => fn(),
    },
    isConnected: () => true,
    initialize: async () => {},
  };

  return { db, data };
};

describe('Knowledge Graph End-to-End Integration Tests', () => {
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let workflowService: WorkflowService;
  let validationService: ValidationService;
  let mockDb: any;
  let testData: any;

  beforeAll(async () => {
    const { db, data } = createMockDatabase();
    mockDb = db;
    testData = data;

    // Initialize services
    entityService = new EntityService(mockDb);
    relationshipService = new RelationshipService(mockDb);
    searchService = new SearchService(mockDb);
    validationService = new ValidationService();

    // Mock intelligence service for workflow service
    const mockIntelligenceService = {
      extractEntities: async () => ({ success: true, data: [] }),
      inferRelationships: async () => ({ success: true, data: [] }),
    };

    workflowService = new WorkflowService(
      mockDb,
      entityService,
      relationshipService,
      searchService,
      mockIntelligenceService
    );

    // Initialize services
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
    await workflowService.initialize();
  });

  beforeEach(() => {
    // Clear test data between tests
    testData.entities.clear();
    testData.relations.clear();
    testData.counter = 0;
  });

  describe('Complete Contact Management Workflow', () => {
    it('should create a complete contact with relationships', async () => {
      // Step 1: Create a contact using workflow service
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
        company: 'Acme Corp',
        title: 'Software Engineer',
      };

      const createResult = await workflowService.createContact({
        contact_data: contactData,
        create_relations: true,
        auto_deduplicate: true,
        user_id: 'test-user',
      });

      expect(createResult.success).toBe(true);
      expect(createResult.data?.contact.name).toBe('John Doe');
      expect(createResult.data?.contact.properties.first_name).toBe('John');
      expect(createResult.data?.created_relations.length).toBeGreaterThan(0);

      const contactId = createResult.data!.contact.id;

      // Step 2: Verify contact exists in database
      const contactResult = await entityService.getEntity(contactId);
      expect(contactResult.success).toBe(true);
      expect(contactResult.data?.name).toBe('John Doe');

      // Step 3: Verify relationships were created
      const relationsResult =
        await relationshipService.getEntityRelations(contactId);
      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data?.length).toBeGreaterThan(0);

      // Should have email, phone, and company relationships
      const relationTypes =
        relationsResult.data?.map((r) => r.relation_type) || [];
      expect(relationTypes).toContain('has_email');
      expect(relationTypes).toContain('has_phone');
      expect(relationTypes).toContain('works_at');

      // Step 4: Search for the contact
      const searchResult = await searchService.search({
        query: 'John Doe',
        entity_types: ['Contact'],
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBeGreaterThanOrEqual(1);
      expect(searchResult.data?.[0].entity.id).toBe(contactId);
    });

    it('should handle duplicate detection and merging', async () => {
      // Step 1: Create first contact
      const contact1Data = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
      };

      const firstResult = await workflowService.createContact({
        contact_data: contact1Data,
        create_relations: true,
      });

      expect(firstResult.success).toBe(true);
      const firstContactId = firstResult.data!.contact.id;

      // Step 2: Create very similar contact (potential duplicate)
      const contact2Data = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        phone: '+1987654321', // Additional info
      };

      const secondResult = await workflowService.createContact({
        contact_data: contact2Data,
        auto_deduplicate: true,
        create_relations: true,
      });

      expect(secondResult.success).toBe(true);

      // Should find the duplicate
      expect(secondResult.data?.duplicates_found.length).toBeGreaterThan(0);
      expect(secondResult.data?.duplicates_found[0].id).toBe(firstContactId);

      // Step 3: Manually merge the contacts
      const mergeResult = await workflowService.mergeEntities({
        primary_entity_id: firstContactId,
        duplicate_entity_ids: [secondResult.data!.contact.id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data?.merged_entity.properties.phone).toBe(
        '+1987654321'
      );

      // Step 4: Verify merged contact has all information
      const mergedContactResult = await entityService.getEntity(firstContactId);
      expect(mergedContactResult.success).toBe(true);
      expect(mergedContactResult.data?.properties.phone).toBe('+1987654321');
    });

    it('should search contacts by email and phone', async () => {
      // Step 1: Create contact with email and phone
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Bob',
          last_name: 'Johnson',
          email: 'bob@test.com',
          phone: '+1111111111',
        },
      });

      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Create separate email and phone entities
      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'bob@test.com' },
      });

      const phoneResult = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+1111111111' },
      });

      // Create relationships
      await relationshipService.createRelation({
        from: contactId,
        to: emailResult.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      await relationshipService.createRelation({
        from: contactId,
        to: phoneResult.data!.id,
        type: 'has_phone',
        properties: { phone_type: 'mobile' },
      });

      // Step 2: Search by email
      const emailSearchResult = await searchService.findByEmail('bob@test.com');
      expect(emailSearchResult.success).toBe(true);
      expect(emailSearchResult.data?.some((e) => e.id === contactId)).toBe(
        true
      );

      // Step 3: Search by phone
      const phoneSearchResult = await searchService.findByPhone('+1111111111');
      expect(phoneSearchResult.success).toBe(true);
      expect(phoneSearchResult.data?.some((e) => e.id === contactId)).toBe(
        true
      );
    });
  });

  describe('Company and Contact Relationships', () => {
    it('should create company-contact relationships', async () => {
      // Step 1: Create company
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Tech Solutions Inc',
          industry: 'Technology',
          website: 'https://techsolutions.com',
          size: 'medium',
        },
      });

      expect(companyResult.success).toBe(true);
      const companyId = companyResult.data!.id;

      // Step 2: Create multiple contacts at the company
      const employees = [
        { first_name: 'Alice', last_name: 'Green', title: 'CEO' },
        { first_name: 'Charlie', last_name: 'Brown', title: 'CTO' },
        { first_name: 'Diana', last_name: 'White', title: 'Developer' },
      ];

      const contactIds: string[] = [];

      for (const employee of employees) {
        const contactResult = await entityService.createEntity({
          type: 'Contact',
          data: employee,
        });

        expect(contactResult.success).toBe(true);
        const contactId = contactResult.data!.id;
        contactIds.push(contactId);

        // Link contact to company
        const relationResult = await relationshipService.linkContactToCompany(
          contactId,
          companyId,
          employee.title
        );

        expect(relationResult.success).toBe(true);
      }

      // Step 3: Get company network
      const networkResult = await searchService.getEntityNetwork(companyId, 1);
      expect(networkResult.success).toBe(true);
      expect(networkResult.data?.connected_entities.length).toBe(3);

      // Step 4: Query all employees at the company
      const companyRelationsResult =
        await relationshipService.getEntityRelations(companyId, 'incoming');
      expect(companyRelationsResult.success).toBe(true);
      expect(companyRelationsResult.data?.length).toBe(3);

      // All relations should be 'works_at'
      const workRelations = companyRelationsResult.data?.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(workRelations?.length).toBe(3);
    });

    it('should handle complex entity networks', async () => {
      // Create a more complex network: Company -> Contacts -> Emails/Phones
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Network Corp' },
      });

      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Network', last_name: 'Person' },
      });

      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'network@corp.com' },
      });

      const phoneResult = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+1222222222' },
      });

      const tagResult = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'VIP', color: 'gold' },
      });

      // Create relationships
      await relationshipService.linkContactToCompany(
        contactResult.data!.id,
        companyResult.data!.id,
        'Manager'
      );

      await relationshipService.addEmailToContact(
        contactResult.data!.id,
        emailResult.data!.id,
        true
      );

      await relationshipService.addPhoneToContact(
        contactResult.data!.id,
        phoneResult.data!.id,
        'work'
      );

      await relationshipService.tagEntity(
        contactResult.data!.id,
        tagResult.data!.id
      );

      // Test network traversal from contact (should reach all entities)
      const contactNetworkResult = await searchService.getEntityNetwork(
        contactResult.data!.id,
        2
      );

      expect(contactNetworkResult.success).toBe(true);
      expect(contactNetworkResult.data?.connected_entities.length).toBe(4); // Company, Email, Phone, Tag

      // Test network traversal from company (should reach contact and its connections)
      const companyNetworkResult = await searchService.getEntityNetwork(
        companyResult.data!.id,
        2
      );

      expect(companyNetworkResult.success).toBe(true);
      expect(
        companyNetworkResult.data?.connected_entities.length
      ).toBeGreaterThan(1);
    });
  });

  describe('Bulk Operations', () => {
    it('should handle bulk import with relationships', async () => {
      const bulkData = [
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'Bulk',
            last_name: 'Contact1',
            email: 'bulk1@example.com',
            company: 'Bulk Corp',
          },
        },
        {
          entity_type: 'Contact' as const,
          properties: {
            first_name: 'Bulk',
            last_name: 'Contact2',
            email: 'bulk2@example.com',
            company: 'Bulk Corp',
          },
        },
        {
          entity_type: 'Company' as const,
          properties: {
            name: 'Direct Company',
            industry: 'Direct Import',
          },
        },
      ];

      const importResult = await workflowService.bulkImport({
        data: bulkData,
        batch_size: 10,
        create_relations: true,
        auto_deduplicate: true,
        user_id: 'bulk-user',
      });

      expect(importResult.success).toBe(true);
      expect(importResult.data?.total_processed).toBe(3);
      expect(importResult.data?.created.length).toBeGreaterThan(0);
      expect(importResult.data?.errors.length).toBe(0);

      // Verify contacts were created with company relationships
      const searchResult = await searchService.search({
        query: 'Bulk Corp',
        entity_types: ['Company'],
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBeGreaterThan(0);
    });

    it('should batch create entities efficiently', async () => {
      const contacts = Array.from({ length: 10 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `Contact${i}`,
          last_name: 'BatchTest',
          email: `contact${i}@batch.com`,
        },
      }));

      const batchResult = await entityService.batchCreate(contacts);
      expect(batchResult.success).toBe(true);
      expect(batchResult.data?.length).toBe(10);

      // Verify all contacts exist
      for (const contact of batchResult.data || []) {
        const getResult = await entityService.getEntity(contact.id);
        expect(getResult.success).toBe(true);
        expect(getResult.data?.type).toBe('Contact');
      }

      // Search should find all batch contacts
      const searchResult = await searchService.search({
        query: 'BatchTest',
        entity_types: ['Contact'],
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBe(10);
    });
  });

  describe('Data Integrity and Validation', () => {
    it('should maintain referential integrity', async () => {
      // Create entities
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Integrity', last_name: 'Test' },
      });

      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'integrity@test.com' },
      });

      // Create relationship
      const relationResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: emailResult.data!.id,
        type: 'has_email',
      });

      expect(relationResult.success).toBe(true);

      // Delete contact (soft delete)
      const deleteResult = await entityService.deleteEntity(
        contactResult.data!.id,
        'test-user'
      );

      expect(deleteResult.success).toBe(true);

      // Contact should not appear in search
      const searchResult = await searchService.search({
        query: 'Integrity Test',
        entity_types: ['Contact'],
      });

      expect(searchResult.success).toBe(true);
      expect(
        searchResult.data?.some((r) => r.entity.id === contactResult.data!.id)
      ).toBe(false);

      // But email should still exist
      const emailSearchResult = await entityService.getEntity(
        emailResult.data!.id
      );
      expect(emailSearchResult.success).toBe(true);
    });

    it('should validate entity data correctly', async () => {
      // Test valid contact
      const validResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Valid',
          last_name: 'Contact',
          email: 'valid@example.com',
        },
      });

      expect(validResult.success).toBe(true);

      // Test invalid email format should be caught by validation service
      const validationResult = await validationService.validateEntity(
        'Contact',
        {
          first_name: 'Invalid',
          last_name: 'Contact',
          email: 'invalid-email',
        }
      );

      expect(validationResult.success).toBe(false);
    });

    it('should handle entity history and temporal queries', async () => {
      // Create entity
      const createResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'History', last_name: 'Test' },
      });

      expect(createResult.success).toBe(true);
      const entityId = createResult.data!.id;

      // Update entity multiple times
      await entityService.updateEntity({
        id: entityId,
        data: { first_name: 'History', last_name: 'Updated1' },
      });

      await entityService.updateEntity({
        id: entityId,
        data: { first_name: 'History', last_name: 'Updated2' },
      });

      // Get entity history
      const historyResult = await entityService.getEntityHistory(entityId);
      expect(historyResult.success).toBe(true);
      // Should have multiple versions
      expect(historyResult.data?.length).toBeGreaterThanOrEqual(1);

      // Current entity should have latest data
      const currentResult = await entityService.getEntity(entityId);
      expect(currentResult.success).toBe(true);
      expect(currentResult.data?.properties.last_name).toBe('Updated2');
    });
  });

  describe('Search and Discovery', () => {
    it('should support full-text search across entity types', async () => {
      // Create diverse entities with searchable content
      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Software',
          last_name: 'Engineer',
          bio: 'Full-stack developer specializing in React and Node.js',
        },
      });

      await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Software Solutions Ltd',
          description: 'Leading software development company',
          industry: 'Technology',
        },
      });

      await entityService.createEntity({
        type: 'Note',
        data: {
          title: 'Software Architecture Meeting',
          content: 'Discussed microservices and software patterns',
        },
      });

      // Search across all entity types
      const searchResult = await searchService.search({
        query: 'software',
        limit: 10,
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBe(3);

      // Verify different entity types in results
      const entityTypes = searchResult.data?.map((r) => r.entity.type);
      expect(entityTypes).toContain('Contact');
      expect(entityTypes).toContain('Company');
      expect(entityTypes).toContain('Note');
    });

    it('should find similar entities for deduplication', async () => {
      // Create similar contacts
      const contact1 = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'j.doe@example.com',
        },
      });

      const contact2 = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jon',
          last_name: 'Doe',
          email: 'john.doe@example.com',
        },
      });

      // Find duplicates
      const duplicateResult = await searchService.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        similarity_threshold: 0.6,
      });

      expect(duplicateResult.success).toBe(true);
      expect(duplicateResult.data?.length).toBe(2);

      // Both contacts should be found as potential duplicates
      const foundIds = duplicateResult.data?.map((d) => d.entity.id);
      expect(foundIds).toContain(contact1.data!.id);
      expect(foundIds).toContain(contact2.data!.id);

      // Results should include similarity scores
      expect(duplicateResult.data?.[0].similarity).toBeGreaterThan(0);
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large datasets efficiently', async () => {
      const startTime = Date.now();

      // Create 100 entities
      const entities = Array.from({ length: 100 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `Performance${i}`,
          last_name: 'Test',
          email: `perf${i}@test.com`,
        },
      }));

      const batchResult = await entityService.batchCreate(entities);
      expect(batchResult.success).toBe(true);
      expect(batchResult.data?.length).toBe(100);

      const creationTime = Date.now() - startTime;

      // Should complete within reasonable time (adjust based on performance requirements)
      expect(creationTime).toBeLessThan(10000); // 10 seconds

      // Test search performance
      const searchStartTime = Date.now();
      const searchResult = await searchService.search({
        query: 'Performance',
        limit: 50,
      });

      const searchTime = Date.now() - searchStartTime;

      expect(searchResult.success).toBe(true);
      expect(searchResult.data?.length).toBe(50); // Limited by limit parameter
      expect(searchTime).toBeLessThan(1000); // 1 second
    });

    it('should support pagination for large result sets', async () => {
      // Create more entities for pagination test
      const entities = Array.from({ length: 25 }, (_, i) => ({
        type: 'Contact' as const,
        data: {
          first_name: `Page${i}`,
          last_name: 'Test',
        },
      }));

      await entityService.batchCreate(entities);

      // Test pagination
      const page1Result = await entityService.queryEntities({
        type: 'Contact',
        limit: 10,
        offset: 0,
      });

      const page2Result = await entityService.queryEntities({
        type: 'Contact',
        limit: 10,
        offset: 10,
      });

      expect(page1Result.success).toBe(true);
      expect(page2Result.success).toBe(true);
      expect(page1Result.data?.length).toBe(10);
      expect(page2Result.data?.length).toBe(10);

      // Pages should have different entities
      const page1Ids = page1Result.data?.map((e) => e.id);
      const page2Ids = page2Result.data?.map((e) => e.id);
      const intersection = page1Ids?.filter((id) => page2Ids?.includes(id));
      expect(intersection?.length).toBe(0);
    });
  });
});

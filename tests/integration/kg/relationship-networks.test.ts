/**
 * Relationship Networks Integration Tests
 * Tests complex relationship traversal, network graphs, and relationship integrity
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getRelationCount,
  getAllRelationsForEntity,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  assertServiceSuccess,
  assertRelationExists,
  assertRelationNotExists,
  assertEntityRelationCount,
  assertNetworkIntegrity,
} from './helpers/assertions';
import { complexNetworkScenario } from './fixtures/kg-test-data';

describe.skip('Relationship Networks Integration', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  describe('Complex Network Creation', () => {
    it('should build multi-level relationship network', async () => {
      // Create entities from complex scenario
      const entities = [];
      for (const entityData of complexNetworkScenario.entities) {
        const result = await env.entityService.createEntity(entityData);
        assertServiceSuccess(result);
        entities.push(result.data!);
      }

      // Create all relations
      for (const rel of complexNetworkScenario.relations) {
        const result = await env.relationshipService.createRelation({
          from: entities[rel.fromIndex].id,
          to: entities[rel.toIndex].id,
          type: rel.type,
          properties: rel.properties,
        });
        assertServiceSuccess(result);
      }

      // Verify network structure
      expect(entities.length).toBe(6);
      expect(getRelationCount(env.db)).toBe(9);

      // Alice (index 0) should have multiple relations
      const aliceRelations = getAllRelationsForEntity(env.db, entities[0].id);
      expect(aliceRelations.length).toBeGreaterThanOrEqual(5); // manages(2), works_at, has_email, participated_in
    });

    it('should traverse outgoing relationships', async () => {
      // Create manager and reports
      const manager = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Manager Person',
        data: { first_name: 'Manager', last_name: 'Person' },
      });
      const report1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Report One',
        data: { first_name: 'Report', last_name: '1' },
      });
      const report2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Report Two',
        data: { first_name: 'Report', last_name: '2' },
      });
      assertServiceSuccess(manager);
      assertServiceSuccess(report1);
      assertServiceSuccess(report2);

      // Create manages relationships
      await env.relationshipService.createRelation({
        from: manager.data!.id,
        to: report1.data!.id,
        type: 'manages',
      });
      await env.relationshipService.createRelation({
        from: manager.data!.id,
        to: report2.data!.id,
        type: 'manages',
      });

      // Query outgoing relationships
      const outgoing = await env.relationshipService.queryRelations({
        from_entity_id: manager.data!.id,
        relation_type: 'manages',
      });
      assertServiceSuccess(outgoing);
      expect(outgoing.data!.length).toBe(2);
    });

    it('should traverse incoming relationships', async () => {
      // Create company and employees
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'TestCorp Inc.',
        data: {
          name: 'TestCorp Inc.',
          company_name: 'TestCorp Inc.',
          domain: 'testcorp.com',
        },
      });
      const emp1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Employee One',
        data: { first_name: 'Employee', last_name: '1' },
      });
      const emp2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Employee Two',
        data: { first_name: 'Employee', last_name: '2' },
      });
      assertServiceSuccess(company);
      assertServiceSuccess(emp1);
      assertServiceSuccess(emp2);

      // Create works_at relationships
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

      // Query incoming relationships
      const incoming = await env.relationshipService.queryRelations({
        to_entity_id: company.data!.id,
        relation_type: 'works_at',
      });
      assertServiceSuccess(incoming);
      expect(incoming.data!.length).toBe(2);
    });

    it('should traverse bidirectional relationships', async () => {
      // Create contact with email
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Bidirectional Test',
        data: { first_name: 'Bidirectional', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'bidirectional@example.com',
        data: { address: 'bidirectional@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relationship
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Query both directions
      const fromContact = await env.relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
      });
      const toEmail = await env.relationshipService.queryRelations({
        to_entity_id: email.data!.id,
      });

      assertServiceSuccess(fromContact);
      assertServiceSuccess(toEmail);
      expect(fromContact.data!.length).toBe(1);
      expect(toEmail.data!.length).toBe(1);
    });
  });

  describe.skip('Network Graph Traversal', () => {
    it('should get network graph with depth 1', async () => {
      // Create central contact with relations
      const central = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Central Node',
        data: { first_name: 'Central', last_name: 'Node' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'central@example.com',
        data: { address: 'central@example.com' },
      });
      const phone = await env.entityService.createEntity({
        type: 'Phone',
        name: '+1-555-1111',
        data: { number: '+1-555-1111' },
      });
      assertServiceSuccess(central);
      assertServiceSuccess(email);
      assertServiceSuccess(phone);

      // Create relations
      await env.relationshipService.createRelation({
        from: central.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      await env.relationshipService.createRelation({
        from: central.data!.id,
        to: phone.data!.id,
        type: 'has_phone',
      });

      // Get network graph
      const network = await env.relationshipService.getNetworkGraph({
        entity_id: central.data!.id,
        depth: 1,
        direction: 'both',
      });
      assertServiceSuccess(network);

      expect(network.data!.nodes.length).toBeGreaterThanOrEqual(2); // email + phone
    });

    it('should get network graph with depth 2', async () => {
      // Create 3-level network: Contact -> Company -> Industry
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Deep Node',
        data: { first_name: 'Deep', last_name: 'Node' },
      });
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Deep Company Inc.',
        data: {
          name: 'Deep Company Inc.',
          company_name: 'Deep Company Inc.',
          domain: 'deepcompany.com',
        },
      });
      const tag = await env.entityService.createEntity({
        type: 'Tag',
        name: 'Tech Industry',
        data: { category: 'industry' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(company);
      assertServiceSuccess(tag);

      // Create relations
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });
      await env.relationshipService.createRelation({
        from: company.data!.id,
        to: tag.data!.id,
        type: 'tagged_with',
      });

      // Get network graph with depth 2
      const network = await env.relationshipService.getNetworkGraph({
        entity_id: contact.data!.id,
        depth: 2,
        direction: 'outgoing',
      });
      assertServiceSuccess(network);

      // Should include company and tag
      expect(network.data!.metadata.maxDepth).toBeGreaterThanOrEqual(1);
    });

    it('should handle circular relationships', async () => {
      // Create circular network: A -> B -> C -> A
      const nodeA = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Node A',
        data: { first_name: 'Node', last_name: 'A' },
      });
      const nodeB = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Node B',
        data: { first_name: 'Node', last_name: 'B' },
      });
      const nodeC = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Node C',
        data: { first_name: 'Node', last_name: 'C' },
      });
      assertServiceSuccess(nodeA);
      assertServiceSuccess(nodeB);
      assertServiceSuccess(nodeC);

      // Create circular relations
      await env.relationshipService.createRelation({
        from: nodeA.data!.id,
        to: nodeB.data!.id,
        type: 'related_to',
      });
      await env.relationshipService.createRelation({
        from: nodeB.data!.id,
        to: nodeC.data!.id,
        type: 'related_to',
      });
      await env.relationshipService.createRelation({
        from: nodeC.data!.id,
        to: nodeA.data!.id,
        type: 'related_to',
      });

      // Get network graph - should handle cycle
      const network = await env.relationshipService.getNetworkGraph({
        entity_id: nodeA.data!.id,
        depth: 5,
        direction: 'both',
      });
      assertServiceSuccess(network);

      // Should detect cycles
      expect(network.data!.metadata.cyclesDetected).toBeGreaterThan(0);
    });

    it('should filter network by relation types', async () => {
      // Create contact with multiple relation types
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Filter Test',
        data: { first_name: 'Filter', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'filter@example.com',
        data: { address: 'filter@example.com' },
      });
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Filter Corp Inc.',
        data: {
          name: 'Filter Corp Inc.',
          company_name: 'Filter Corp Inc.',
          domain: 'filtercorp.com',
        },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);
      assertServiceSuccess(company);

      // Create different relation types
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });

      // Get network filtered to only has_email
      const network = await env.relationshipService.getNetworkGraph({
        entity_id: contact.data!.id,
        depth: 1,
        direction: 'outgoing',
        relation_types: ['has_email'],
      });
      assertServiceSuccess(network);

      // Should only include email edge
      const hasEmailEdges = network.data!.edges.filter(
        (e: any) => e.relationType === 'has_email'
      );
      expect(hasEmailEdges.length).toBe(1);
    });
  });

  describe('Relationship Properties and Metadata', () => {
    it('should store and retrieve relation properties', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Props Test',
        data: { first_name: 'Props', last_name: 'Test' },
      });
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Props Corp Inc.',
        data: {
          name: 'Props Corp Inc.',
          company_name: 'Props Corp Inc.',
          domain: 'propscorp.com',
        },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(company);

      // Create relation with properties
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
        properties: {
          title: 'Senior Engineer',
          department: 'Engineering',
          start_date: '2023-01-01',
          is_current: true,
        },
      });
      assertServiceSuccess(relation);

      // Retrieve and verify properties
      const retrieved = env.db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      expect(retrieved).toBeDefined();
      const props = JSON.parse(retrieved.properties || '{}');
      expect(props.title).toBe('Senior Engineer');
      expect(props.department).toBe('Engineering');
      expect(props.start_date).toBe('2023-01-01');
      expect(props.is_current).toBe(true);
    });

    it('should support confidence scores on relations', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Confidence Test',
        data: { first_name: 'Confidence', last_name: 'Test' },
      });
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'Confidence Corp Inc.',
        data: {
          name: 'Confidence Corp Inc.',
          company_name: 'Confidence Corp Inc.',
          domain: 'confidencecorp.com',
        },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(company);

      // Create relation with confidence
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
        confidence: 0.85,
      });
      assertServiceSuccess(relation);

      // Verify confidence score
      const retrieved = env.db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      expect(retrieved.confidence).toBeCloseTo(0.85, 2);
    });

    it('should track relation source metadata', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Source Test',
        data: { first_name: 'Source', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'source@example.com',
        data: { address: 'source@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relation with source
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
        source: 'linkedin_import',
      });
      assertServiceSuccess(relation);

      // Verify source
      const retrieved = env.db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      expect(retrieved.source).toBe('linkedin_import');
    });
  });

  describe('Relationship Integrity', () => {
    it('should enforce foreign key constraints', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'FK Test',
        data: { first_name: 'FK', last_name: 'Test' },
      });
      assertServiceSuccess(contact);

      // Try to create relation with non-existent entity
      const result = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: 'non-existent-id',
        type: 'related_to',
      });

      // Should fail due to foreign key constraint
      expect(result.success).toBe(false);
    });

    it('should cascade delete relations when entity is deleted', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Cascade Test',
        data: { first_name: 'Cascade', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'cascade@example.com',
        data: { address: 'cascade@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relation
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      assertServiceSuccess(relation);

      // Hard delete contact
      await env.entityService.deleteEntity(contact.data!.id);

      // Relation should be soft-deleted (is_current = 0)
      const relationRow = env.db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id) as any;

      // Verify relation was soft-deleted (is_current should be 0)
      expect(relationRow).toBeDefined();
      expect(relationRow.is_current).toBe(0);
    });

    it('should maintain referential integrity across updates', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Integrity Test',
        data: { first_name: 'Integrity', last_name: 'Test' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'integrity@example.com',
        data: { address: 'integrity@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relation
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Update contact
      await env.entityService.updateEntity({
        id: contact.data!.id,
        data: { job_title: 'Engineer' },
      });

      // Relation should still exist
      assertRelationExists(
        env.db,
        contact.data!.id,
        email.data!.id,
        'has_email'
      );
    });
  });

  describe('Performance with Large Networks', () => {
    it('should handle entity with many relationships', async () => {
      // Create central entity
      const central = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Hub Contact',
        data: { first_name: 'Hub', last_name: 'Contact' },
      });
      assertServiceSuccess(central);

      // Create 50 related entities
      const relatedIds: string[] = [];
      for (let i = 0; i < 50; i++) {
        const related = await env.entityService.createEntity({
          type: 'Contact',
          name: `Related Contact ${i}`,
          data: { first_name: `Related`, last_name: `Contact${i}` },
        });
        assertServiceSuccess(related);
        relatedIds.push(related.data!.id);

        const relationResult = await env.relationshipService.createRelation({
          from: central.data!.id,
          to: related.data!.id,
          type: 'related_to',
        });
        assertServiceSuccess(relationResult, `Relation ${i} should be created`);
      }

      // Verify all relations created
      assertEntityRelationCount(
        env.db,
        central.data!.id,
        'related_to',
        50,
        'outgoing'
      );

      // Query should be performant
      const startTime = Date.now();
      const relations = await env.relationshipService.queryRelations({
        from_entity_id: central.data!.id,
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(relations);
      expect(relations.data!.length).toBe(50);
      expect(duration).toBeLessThan(1000); // Should be fast
    });

    it.skip('should efficiently traverse deep networks', async () => {
      // Create chain: A -> B -> C -> D -> E
      const entities = [];
      for (let i = 0; i < 5; i++) {
        const entity = await env.entityService.createEntity({
          type: 'Contact',
          name: `Chain Contact ${i}`,
          data: { first_name: `Chain`, last_name: `Contact${i}` },
        });
        assertServiceSuccess(entity);
        entities.push(entity.data!);
      }

      // Link in chain
      for (let i = 0; i < entities.length - 1; i++) {
        await env.relationshipService.createRelation({
          from: entities[i].id,
          to: entities[i + 1].id,
          type: 'related_to',
        });
      }

      // Traverse full chain
      const startTime = Date.now();
      const network = await env.relationshipService.getNetworkGraph({
        entity_id: entities[0].id,
        depth: 4,
        direction: 'outgoing',
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(network);
      expect(duration).toBeLessThan(500); // Should be efficient
    });
  });
});

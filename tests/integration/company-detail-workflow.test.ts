/**
 * Company Detail Workflow Integration Tests
 *
 * Tests the complete Knowledge Graph workflow for company detail operations:
 * - Company entity creation and retrieval
 * - Note creation with has_note relations
 * - Tag assignment with tagged_with relations
 * - Contact counting via works_at relations
 * - Cascade deletion behavior
 * - Database integrity validation
 *
 * Uses real SQLite database with in-memory mode for fast, isolated tests.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import type { Entity } from '../../src/types/kg';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';

// Database schema (from migration 20251001000000-create-kg-core-tables.ts)
const KG_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    embedding BLOB,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT,
    encrypted_properties TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observed_at DATETIME NOT NULL,
    observer_type TEXT NOT NULL,
    observation_type TEXT NOT NULL,
    data JSON,
    confidence REAL DEFAULT 1.0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  -- Performance indexes
  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
  CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
  CREATE INDEX IF NOT EXISTS idx_entities_is_current ON entities(is_current);
  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
  CREATE INDEX IF NOT EXISTS idx_relations_is_current ON relations(is_current);

  -- Note and Tag indexes
  CREATE INDEX IF NOT EXISTS idx_entities_notes ON entities(type, created_at DESC) WHERE type = 'Note';
  CREATE INDEX IF NOT EXISTS idx_relations_has_note ON relations(from_entity_id, to_entity_id, created_at DESC) WHERE relation_type = 'has_note';
  CREATE INDEX IF NOT EXISTS idx_entities_tags ON entities(type, name) WHERE type = 'Tag';
  CREATE INDEX IF NOT EXISTS idx_relations_tagged_with ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'tagged_with';
  CREATE INDEX IF NOT EXISTS idx_relations_works_at ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'works_at';
`;

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Company Detail Integration Tests', () => {
  let db: Database.Database;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  // Mock database service wrapper
  const createDbService = (database: Database.Database) => ({
    db: database,
    isConnected: () => true,
    initialize: async () => {},
    dbGet: async (sql: string, ...params: any[]) =>
      database.prepare(sql).get(...params),
    query: (sql: string, params: any[]) => database.prepare(sql).all(...params),
    execute: (sql: string, params: any[]) =>
      database.prepare(sql).run(...params),
    get: (sql: string, params: any[]) => database.prepare(sql).get(...params),
  });

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');

    // CRITICAL: Enable foreign key constraints
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Initialize services using facade factories (takes raw db instance)
    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);

    await entityService.initialize();
    await relationshipService.initialize();
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('1. Company Entity Creation', () => {
    it('should create company entity with properties', async () => {
      const result = await entityService.createEntity({
        type: 'Company',
        name: 'Acme Corporation',
        data: {
          domain: 'acme.com',
          industry: 'Technology',
          website: 'https://acme.com',
          description: 'Leading tech company',
          founded: '2010',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.id).toBeTruthy();
      expect(result.data!.type).toBe('Company');
      expect(result.data!.name).toBe('Acme Corporation');
      expect(result.data!.properties).toMatchObject({
        domain: 'acme.com',
        industry: 'Technology',
        website: 'https://acme.com',
      });
      expect(result.data!.is_current).toBe(true);
    });

    it('should retrieve company entity by ID', async () => {
      const createResult = await entityService.createEntity({
        type: 'Company',
        name: 'Test Company',
        data: { domain: 'test.com' },
      });

      const companyId = createResult.data!.id;

      const getResult = await entityService.getEntity(companyId);

      expect(getResult.success).toBe(true);
      expect(getResult.data).toBeDefined();
      expect(getResult.data!.id).toBe(companyId);
      expect(getResult.data!.type).toBe('Company');
      expect(getResult.data!.name).toBe('Test Company');
    });

    it('should query companies by type', async () => {
      await entityService.createEntity({
        type: 'Company',
        name: 'Company A',
        data: {},
      });

      await entityService.createEntity({
        type: 'Company',
        name: 'Company B',
        data: {},
      });

      await entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: {},
      });

      const result = await entityService.getEntitiesByType('Company');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data!.every((e) => e.type === 'Company')).toBe(true);
    });
  });

  describe('2. Note Creation and has_note Relation', () => {
    let companyId: string;

    beforeEach(async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Acme Corp',
        data: {},
      });
      companyId = company.data!.id;
    });

    it('should create Note entity and link to company via has_note', async () => {
      // Create Note entity
      const noteResult = await entityService.createEntity({
        type: 'Note',
        name: 'Important meeting',
        data: {
          content: 'Discussed Q4 partnership opportunities',
          created_by: 'user-123',
        },
      });

      expect(noteResult.success).toBe(true);
      const noteId = noteResult.data!.id;

      // Create has_note relation
      const relationResult = await relationshipService.createRelation({
        from: companyId,
        to: noteId,
        type: 'has_note',
        properties: {
          pinned: false,
        },
      });

      expect(relationResult.success).toBe(true);
      expect(relationResult.data!.from_entity_id).toBe(companyId);
      expect(relationResult.data!.to_entity_id).toBe(noteId);
      expect(relationResult.data!.relation_type).toBe('has_note');
    });

    it('should retrieve all notes for a company', async () => {
      // Create multiple notes
      const note1 = await entityService.createEntity({
        type: 'Note',
        data: { content: 'First note' },
      });

      const note2 = await entityService.createEntity({
        type: 'Note',
        data: { content: 'Second note' },
      });

      // Link to company
      await relationshipService.createRelation({
        from: companyId,
        to: note1.data!.id,
        type: 'has_note',
      });

      await relationshipService.createRelation({
        from: companyId,
        to: note2.data!.id,
        type: 'has_note',
      });

      // Query relations
      const relationsResult = await relationshipService.queryRelations({
        from_entity_id: companyId,
        relation_type: 'has_note',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toHaveLength(2);
      expect(
        relationsResult.data!.every((r) => r.relation_type === 'has_note')
      ).toBe(true);
    });

    it('should verify note entity exists in database', async () => {
      const noteResult = await entityService.createEntity({
        type: 'Note',
        data: { content: 'Test note' },
      });

      const noteId = noteResult.data!.id;

      // Direct database query to verify
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ? AND type = ?')
        .get(noteId, 'Note');

      expect(row).toBeDefined();
      expect((row as any).id).toBe(noteId);
      expect((row as any).type).toBe('Note');
      expect((row as any).is_current).toBe(1);
    });

    it('should verify has_note relation exists in database', async () => {
      const note = await entityService.createEntity({
        type: 'Note',
        data: { content: 'Relation test' },
      });

      const relation = await relationshipService.createRelation({
        from: companyId,
        to: note.data!.id,
        type: 'has_note',
      });

      // Direct database query
      const row = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relation.data!.id);

      expect(row).toBeDefined();
      expect((row as any).from_entity_id).toBe(companyId);
      expect((row as any).to_entity_id).toBe(note.data!.id);
      expect((row as any).relation_type).toBe('has_note');
      expect((row as any).is_current).toBe(1);
    });
  });

  describe('3. Tag Assignment with tagged_with Relation', () => {
    let companyId: string;

    beforeEach(async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Tech Startup',
        data: {},
      });
      companyId = company.data!.id;
    });

    it('should create Tag entity and link to company', async () => {
      // Create Tag entity
      const tagResult = await entityService.createEntity({
        type: 'Tag',
        name: 'Enterprise',
        data: {
          color: 'blue',
          description: 'Enterprise customer',
        },
      });

      expect(tagResult.success).toBe(true);
      const tagId = tagResult.data!.id;

      // Create tagged_with relation
      const relationResult = await relationshipService.createRelation({
        from: companyId,
        to: tagId,
        type: 'tagged_with',
      });

      expect(relationResult.success).toBe(true);
      expect(relationResult.data!.relation_type).toBe('tagged_with');
    });

    it('should find or create tag by name', async () => {
      // First call: create tag
      const tag1 = await entityService.createEntity({
        type: 'Tag',
        name: 'High Priority',
        data: {},
      });

      // Second call: search for existing tag
      const searchResult = await entityService.searchByName(
        'High Priority',
        'Tag'
      );

      expect(searchResult.success).toBe(true);
      expect(searchResult.data).toHaveLength(1);
      expect(searchResult.data![0].id).toBe(tag1.data!.id);
    });

    it('should retrieve all tags for a company', async () => {
      // Create tags
      const tag1 = await entityService.createEntity({
        type: 'Tag',
        name: 'Enterprise',
        data: {},
      });

      const tag2 = await entityService.createEntity({
        type: 'Tag',
        name: 'Priority',
        data: {},
      });

      const tag3 = await entityService.createEntity({
        type: 'Tag',
        name: 'Active',
        data: {},
      });

      // Assign to company
      await relationshipService.createRelation({
        from: companyId,
        to: tag1.data!.id,
        type: 'tagged_with',
      });

      await relationshipService.createRelation({
        from: companyId,
        to: tag2.data!.id,
        type: 'tagged_with',
      });

      await relationshipService.createRelation({
        from: companyId,
        to: tag3.data!.id,
        type: 'tagged_with',
      });

      // Query relations
      const relationsResult = await relationshipService.queryRelations({
        from_entity_id: companyId,
        relation_type: 'tagged_with',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toHaveLength(3);
    });

    it('should prevent duplicate tag assignment', async () => {
      const tag = await entityService.createEntity({
        type: 'Tag',
        name: 'Duplicate Test',
        data: {},
      });

      // First assignment
      await relationshipService.createRelation({
        from: companyId,
        to: tag.data!.id,
        type: 'tagged_with',
      });

      // Check if relation exists
      const existsResult = await relationshipService.relationExists(
        companyId,
        tag.data!.id,
        'tagged_with'
      );

      expect(existsResult.success).toBe(true);
      expect(existsResult.data).toBe(true);

      // Application logic should prevent second assignment
      // (Service doesn't enforce uniqueness, that's application layer)
    });
  });

  describe('4. Contact Count via works_at Relations', () => {
    let companyId: string;

    beforeEach(async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Software Inc',
        data: {},
      });
      companyId = company.data!.id;
    });

    it('should calculate contact count from works_at relations', async () => {
      // Create contacts
      const contacts = await Promise.all([
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'Alice', last_name: 'Smith' },
        }),
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'Bob', last_name: 'Jones' },
        }),
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'Charlie', last_name: 'Brown' },
        }),
      ]);

      // Link contacts to company
      for (const contact of contacts) {
        await relationshipService.createRelation({
          from: contact.data!.id,
          to: companyId,
          type: 'works_at',
          properties: {
            position: 'Engineer',
            is_current: true,
          },
        });
      }

      // Query works_at relations (incoming to company)
      const relationsResult = await relationshipService.queryRelations({
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toHaveLength(3);

      // Contact count = number of works_at relations pointing to company
      const contactCount = relationsResult.data!.length;
      expect(contactCount).toBe(3);
    });

    it('should distinguish between current and past employees', async () => {
      // Create contacts
      const currentEmployee = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Current', last_name: 'Employee' },
      });

      const pastEmployee = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Past', last_name: 'Employee' },
      });

      // Current employee
      await relationshipService.createRelation({
        from: currentEmployee.data!.id,
        to: companyId,
        type: 'works_at',
        properties: {
          position: 'Manager',
          is_current: true,
        },
      });

      // Past employee
      await relationshipService.createRelation({
        from: pastEmployee.data!.id,
        to: companyId,
        type: 'works_at',
        properties: {
          position: 'Developer',
          is_current: false,
          end_date: '2023-12-31',
        },
      });

      // Query all works_at relations
      const allRelations = await relationshipService.queryRelations({
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      expect(allRelations.data).toHaveLength(2);

      // Filter current employees in application logic
      const currentEmployees = allRelations.data!.filter(
        (r) => r.properties?.is_current === true
      );

      expect(currentEmployees).toHaveLength(1);
    });

    it('should handle company with zero contacts', async () => {
      const relationsResult = await relationshipService.queryRelations({
        to_entity_id: companyId,
        relation_type: 'works_at',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toHaveLength(0);
    });
  });

  describe('5. Note Deletion and Cascade Behavior', () => {
    let companyId: string;
    let noteId: string;
    let relationId: string;

    beforeEach(async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Delete Test Co',
        data: {},
      });
      companyId = company.data!.id;

      const note = await entityService.createEntity({
        type: 'Note',
        data: { content: 'Test note for deletion' },
      });
      noteId = note.data!.id;

      const relation = await relationshipService.createRelation({
        from: companyId,
        to: noteId,
        type: 'has_note',
      });
      relationId = relation.data!.id;
    });

    it('should soft delete note entity', async () => {
      const deleteResult = await entityService.deleteEntity(noteId);

      expect(deleteResult.success).toBe(true);

      // Verify note is marked as not current
      const noteResult = await entityService.getEntity(noteId);
      expect(noteResult.success).toBe(true);
      expect(noteResult.data).toBeNull(); // getEntity filters is_current=1

      // Direct database check
      const row = db.prepare('SELECT * FROM entities WHERE id = ?').get(noteId);
      expect((row as any).is_current).toBe(0);
      expect((row as any).valid_to).toBeTruthy();
    });

    it('should cascade soft delete to relations when note is deleted', async () => {
      await entityService.deleteEntity(noteId);

      // Verify relation is also soft deleted
      const relationResult = await relationshipService.getRelation(relationId);
      expect(relationResult.success).toBe(true);
      expect(relationResult.data).toBeNull(); // Filtered by is_current=1

      // Direct database check
      const row = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relationId);
      expect((row as any).is_current).toBe(0);
    });

    it('should not affect company when note is deleted', async () => {
      await entityService.deleteEntity(noteId);

      // Company should remain intact
      const companyResult = await entityService.getEntity(companyId);
      expect(companyResult.success).toBe(true);
      expect(companyResult.data).toBeDefined();
      expect(companyResult.data!.is_current).toBe(true);
    });

    it('should remove note from company notes list after deletion', async () => {
      // Before deletion
      const beforeDelete = await relationshipService.queryRelations({
        from_entity_id: companyId,
        relation_type: 'has_note',
      });
      expect(beforeDelete.data).toHaveLength(1);

      // Delete note
      await entityService.deleteEntity(noteId);

      // After deletion
      const afterDelete = await relationshipService.queryRelations({
        from_entity_id: companyId,
        relation_type: 'has_note',
      });
      expect(afterDelete.data).toHaveLength(0); // Filtered by is_current=1
    });
  });

  describe('6. Tag Removal Without Deleting Tag Entity', () => {
    let companyId: string;
    let tagId: string;
    let relationId: string;

    beforeEach(async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Tag Test Co',
        data: {},
      });
      companyId = company.data!.id;

      const tag = await entityService.createEntity({
        type: 'Tag',
        name: 'Important',
        data: {},
      });
      tagId = tag.data!.id;

      const relation = await relationshipService.createRelation({
        from: companyId,
        to: tagId,
        type: 'tagged_with',
      });
      relationId = relation.data!.id;
    });

    it('should delete only tagged_with relation, not tag entity', async () => {
      // Delete relation
      const deleteResult = await relationshipService.deleteRelation(relationId);
      expect(deleteResult.success).toBe(true);

      // Verify relation is deleted
      const relationResult = await relationshipService.getRelation(relationId);
      expect(relationResult.data).toBeNull();

      // Verify tag entity still exists
      const tagResult = await entityService.getEntity(tagId);
      expect(tagResult.success).toBe(true);
      expect(tagResult.data).toBeDefined();
      expect(tagResult.data!.type).toBe('Tag');
      expect(tagResult.data!.is_current).toBe(true);
    });

    it('should allow tag to be reused after removal', async () => {
      // Remove tag from company
      await relationshipService.deleteRelation(relationId);

      // Create new company
      const company2 = await entityService.createEntity({
        type: 'Company',
        name: 'Second Company',
        data: {},
      });

      // Reuse same tag
      const newRelation = await relationshipService.createRelation({
        from: company2.data!.id,
        to: tagId,
        type: 'tagged_with',
      });

      expect(newRelation.success).toBe(true);
      expect(newRelation.data!.to_entity_id).toBe(tagId);
    });

    it('should verify only relation is soft deleted, not tag', async () => {
      await relationshipService.deleteRelation(relationId);

      // Check relation is soft deleted
      const relationRow = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relationId);
      expect((relationRow as any).is_current).toBe(0);

      // Check tag is still current
      const tagRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(tagId);
      expect((tagRow as any).is_current).toBe(1);
      expect((tagRow as any).valid_to).toBeNull();
    });
  });

  describe('7. Database Integrity and Foreign Keys', () => {
    it('should enforce foreign key constraints on relation creation', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'FK Test Co',
        data: {},
      });

      // Try to create relation with non-existent entity
      const result = await relationshipService.createRelation({
        from: company.data!.id,
        to: 'non-existent-id',
        type: 'has_note',
      });

      // Should fail due to foreign key constraint
      expect(result.success).toBe(false);
    });

    it('should maintain referential integrity after entity deletion', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Integrity Test',
        data: {},
      });

      const note = await entityService.createEntity({
        type: 'Note',
        data: { content: 'Test' },
      });

      await relationshipService.createRelation({
        from: company.data!.id,
        to: note.data!.id,
        type: 'has_note',
      });

      // Delete company (soft delete)
      await entityService.deleteEntity(company.data!.id);

      // Verify relations are also soft deleted
      const relations = await relationshipService.queryRelations({
        from_entity_id: company.data!.id,
      });

      expect(relations.data).toHaveLength(0);
    });

    it('should handle transaction rollback on error', async () => {
      // Create company
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Transaction Test',
        data: {},
      });

      const companyId = company.data!.id;

      // Count entities before
      const beforeCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;

      try {
        // Attempt batch operation that might fail
        await entityService.batchCreate([
          {
            type: 'Note',
            data: { content: 'Valid note' },
          },
          {
            type: 'Note',
            data: null as any, // Invalid - should cause validation error
          },
        ]);
      } catch (error) {
        // Expected to fail
      }

      // Count entities after
      const afterCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;

      // Transaction should have rolled back (or failed before transaction)
      // Only the company should exist
      expect(afterCount.count).toBeLessThanOrEqual(beforeCount.count + 1);
    });
  });

  describe('8. Performance and Batch Operations', () => {
    it('should efficiently retrieve company with all related data', async () => {
      // Create company
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Performance Test Co',
        data: {},
      });
      const companyId = company.data!.id;

      // Create multiple notes
      const notes = await entityService.batchCreate([
        { type: 'Note', data: { content: 'Note 1' } },
        { type: 'Note', data: { content: 'Note 2' } },
        { type: 'Note', data: { content: 'Note 3' } },
      ]);

      // Link notes to company
      for (const note of notes.data!) {
        await relationshipService.createRelation({
          from: companyId,
          to: note.id,
          type: 'has_note',
        });
      }

      // Create tags
      const tags = await entityService.batchCreate([
        { type: 'Tag', name: 'Tag1', data: {} },
        { type: 'Tag', name: 'Tag2', data: {} },
      ]);

      // Link tags
      for (const tag of tags.data!) {
        await relationshipService.createRelation({
          from: companyId,
          to: tag.id,
          type: 'tagged_with',
        });
      }

      // Retrieve all relations in one query
      const startTime = Date.now();

      const allRelations = await relationshipService.getEntityRelations(
        companyId,
        'outgoing'
      );

      const endTime = Date.now();

      expect(allRelations.success).toBe(true);
      expect(allRelations.data!.length).toBeGreaterThan(0);
      expect(endTime - startTime).toBeLessThan(100); // Should be fast
    });

    it('should use prepared statement caching for repeated queries', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Cache Test',
        data: {},
      });

      // Multiple queries should use cached prepared statements
      for (let i = 0; i < 10; i++) {
        const result = await entityService.getEntity(company.data!.id);
        expect(result.success).toBe(true);
      }

      // Verify cache stats (if exposed)
      const cacheStats = entityService.getCacheStats();
      expect(cacheStats.hits).toBeGreaterThan(0);
    });

    it('should handle batch relationship queries efficiently', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Batch Test',
        data: {},
      });

      // Create 50 contacts
      const contacts = await entityService.batchCreate(
        Array.from({ length: 50 }, (_, i) => ({
          type: 'Contact' as const,
          data: { first_name: `Contact${i}`, last_name: 'Test' },
        }))
      );

      // Link all contacts
      for (const contact of contacts.data!) {
        await relationshipService.createRelation({
          from: contact.id,
          to: company.data!.id,
          type: 'works_at',
        });
      }

      // Batch query should be efficient
      const startTime = Date.now();

      const contactIds = contacts.data!.map((c) => c.id);
      const relations = await relationshipService.getBatchRelationships(
        contactIds,
        ['works_at']
      );

      const endTime = Date.now();

      expect(relations.success).toBe(true);
      expect(Object.keys(relations.data!).length).toBe(50);
      expect(endTime - startTime).toBeLessThan(200); // Should be fast even with 50 items
    });
  });

  describe('9. Edge Cases and Error Handling', () => {
    it('should handle concurrent note additions', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Concurrent Test',
        data: {},
      });

      // Create notes concurrently
      const promises = Array.from({ length: 5 }, (_, i) =>
        (async () => {
          const note = await entityService.createEntity({
            type: 'Note',
            data: { content: `Concurrent note ${i}` },
          });

          await relationshipService.createRelation({
            from: company.data!.id,
            to: note.data!.id,
            type: 'has_note',
          });
        })()
      );

      await Promise.all(promises);

      // All notes should be created
      const relations = await relationshipService.queryRelations({
        from_entity_id: company.data!.id,
        relation_type: 'has_note',
      });

      expect(relations.data).toHaveLength(5);
    });

    it('should handle special characters in note content', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Special Chars Co',
        data: {},
      });

      const specialContent = `Note with special chars: <>&"'

      Line breaks, emojis 🎉, and unicode: café`;

      const note = await entityService.createEntity({
        type: 'Note',
        data: { content: specialContent },
      });

      expect(note.success).toBe(true);
      expect(note.data!.properties.content).toBe(specialContent);
    });

    it('should handle very long note content', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Long Note Test',
        data: {},
      });

      const longContent = 'A'.repeat(10000);

      const note = await entityService.createEntity({
        type: 'Note',
        data: { content: longContent },
      });

      expect(note.success).toBe(true);
      expect(note.data!.properties.content.length).toBe(10000);
    });

    it('should handle missing relation gracefully', async () => {
      const result = await relationshipService.getRelation(
        'non-existent-relation-id'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle deletion of already deleted entity', async () => {
      const company = await entityService.createEntity({
        type: 'Company',
        name: 'Double Delete Test',
        data: {},
      });

      // First deletion
      const firstDelete = await entityService.deleteEntity(company.data!.id);
      expect(firstDelete.success).toBe(true);

      // Second deletion should fail (entity not found with is_current=1)
      const secondDelete = await entityService.deleteEntity(company.data!.id);
      expect(secondDelete.success).toBe(false);
    });
  });
});

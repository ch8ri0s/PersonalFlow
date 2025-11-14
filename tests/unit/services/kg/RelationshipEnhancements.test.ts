/**
 * Tests for Enhanced Relationship Management Features
 *
 * Tests Phase 2-5 implementations:
 * - Validation engine (works_at, has_email, has_phone, tagged_with)
 * - Lifecycle hooks (events)
 * - Helper methods (symmetric, replace, clone, merge)
 * - Aggregation queries (stats, orphaned, common connections)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../../src/services/DatabaseService';
// Import from Facade as per architecture guidelines (CLAUDE.md)
import { RelationshipService } from '../../../../src/services/kg/RelationshipServiceFacade';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';

const KG_SCHEMA = `
  CREATE TABLE entities (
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

  CREATE TABLE relations (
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

  CREATE TABLE observations (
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

  CREATE INDEX idx_entities_type ON entities(type);
  CREATE INDEX idx_relations_from ON relations(from_entity_id);
  CREATE INDEX idx_relations_to ON relations(to_entity_id);
  CREATE INDEX idx_relations_type ON relations(relation_type);
  CREATE INDEX idx_relations_is_current ON relations(is_current);
`;

describe('Enhanced Relationship Management', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let relationshipService: RelationshipService;
  let entityService: EntityService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    dbService = new DatabaseService(':memory:', { db });
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);

    await entityService.initialize();
    await relationshipService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Phase 2: Validation Engine', () => {
    it('should validate works_at relationship types', async () => {
      // Create Contact and Company
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });
      const companyResult = await entityService.createEntity('Company', {
        name: 'Acme Corp',
      });

      expect(contactResult.success).toBe(true);
      expect(companyResult.success).toBe(true);

      // Valid: Contact -> works_at -> Company
      const validResult = await relationshipService.createRelation({
        from: contactResult.data!.id,
        to: companyResult.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Engineer',
          is_current: true,
        },
      });

      expect(validResult.success).toBe(true);
    });

    it('should reject invalid works_at relationship types', async () => {
      // Create two contacts
      const contact1 = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const contact2 = await entityService.createEntity('Contact', {
        first_name: 'Jane',
      });

      // Invalid: Contact -> works_at -> Contact (should be Company)
      const invalidResult = await relationshipService.createRelation({
        from: contact1.data!.id,
        to: contact2.data!.id,
        type: 'works_at',
      });

      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('cannot point to Contact');
    });

    it('should validate has_email cardinality constraints', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const email = await entityService.createEntity('Email', {
        address: 'john@example.com',
      });

      // First relation should succeed
      const result1 = await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result1.success).toBe(true);

      // Second relation to same email should fail (unique constraint)
      const result2 = await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      expect(result2.success).toBe(false);
      expect(result2.error).toContain('Duplicate');
    });

    it('should validate tagged_with relationships', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const tag = await entityService.createEntity('Tag', {
        name: 'Engineering',
      });

      // Valid: Contact -> tagged_with -> Tag
      const result = await relationshipService.createRelation({
        from: contact.data!.id,
        to: tag.data!.id,
        type: 'tagged_with',
      });

      expect(result.success).toBe(true);

      // Duplicate tag should be rejected
      const duplicateResult = await relationshipService.createRelation({
        from: contact.data!.id,
        to: tag.data!.id,
        type: 'tagged_with',
      });

      expect(duplicateResult.success).toBe(false);
      expect(duplicateResult.error).toContain('already tagged');
    });
  });

  describe('Phase 3: Helper Methods', () => {
    it('should create symmetric relationships', async () => {
      const contact1 = await entityService.createEntity('Contact', {
        first_name: 'Alice',
      });
      const contact2 = await entityService.createEntity('Contact', {
        first_name: 'Bob',
      });

      const result = await relationshipService.createSymmetricRelation({
        entity1: contact1.data!.id,
        entity2: contact2.data!.id,
        type: 'colleague_of',
        properties: { since: '2024-01-01' },
      });

      expect(result.success).toBe(true);
      expect(result.data!.forward).toBeDefined();
      expect(result.data!.reverse).toBeDefined();

      // Verify both directions exist
      const forward = await relationshipService.queryRelations({
        from_entity_id: contact1.data!.id,
        to_entity_id: contact2.data!.id,
        relation_type: 'colleague_of',
      });
      const reverse = await relationshipService.queryRelations({
        from_entity_id: contact2.data!.id,
        to_entity_id: contact1.data!.id,
        relation_type: 'colleague_of',
      });

      expect(forward.data!.length).toBe(1);
      expect(reverse.data!.length).toBe(1);
    });

    it('should replace relationships atomically', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const oldEmail = await entityService.createEntity('Email', {
        address: 'old@example.com',
      });
      const newEmail = await entityService.createEntity('Email', {
        address: 'new@example.com',
      });

      // Create initial relationship
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: oldEmail.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      // Replace with new email
      const result = await relationshipService.replaceRelationship({
        from: contact.data!.id,
        oldTo: oldEmail.data!.id,
        newTo: newEmail.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result.success).toBe(true);

      // Verify old relationship is deleted
      const oldRels = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        to_entity_id: oldEmail.data!.id,
      });
      expect(oldRels.data!.length).toBe(0);

      // Verify new relationship exists
      const newRels = await relationshipService.queryRelations({
        from_entity_id: contact.data!.id,
        to_entity_id: newEmail.data!.id,
      });
      expect(newRels.data!.length).toBe(1);
    });

    it('should merge relationships from multiple entities', async () => {
      const primary = await entityService.createEntity('Contact', {
        first_name: 'John Primary',
      });
      const duplicate1 = await entityService.createEntity('Contact', {
        first_name: 'John Duplicate 1',
      });
      const duplicate2 = await entityService.createEntity('Contact', {
        first_name: 'John Duplicate 2',
      });

      const email1 = await entityService.createEntity('Email', {
        address: 'email1@example.com',
      });
      const email2 = await entityService.createEntity('Email', {
        address: 'email2@example.com',
      });

      // Create relationships for duplicates
      await relationshipService.createRelation({
        from: duplicate1.data!.id,
        to: email1.data!.id,
        type: 'has_email',
      });
      await relationshipService.createRelation({
        from: duplicate2.data!.id,
        to: email2.data!.id,
        type: 'has_email',
      });

      // Merge into primary
      const mergeResult = await relationshipService.mergeRelationships({
        sourceEntityIds: [duplicate1.data!.id, duplicate2.data!.id],
        targetEntityId: primary.data!.id,
        relationTypes: ['has_email'],
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merged).toBe(2);

      // Verify primary now has both emails
      const primaryRels = await relationshipService.getEntityRelations(
        primary.data!.id,
        'outgoing'
      );
      expect(primaryRels.data!.length).toBe(2);
    });
  });

  describe('Phase 4: Lifecycle Events', () => {
    it('should emit afterCreate events', async () => {
      const events: any[] = [];

      // Register event handler
      relationshipService.onRelationshipEvent('afterCreate', (payload) => {
        events.push(payload);
      });

      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const email = await entityService.createEntity('Email', {
        address: 'john@example.com',
      });

      await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Wait for async events
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(events.length).toBeGreaterThan(0);
      expect(events[0].relation.relation_type).toBe('has_email');
    });
  });

  describe('Phase 5: Aggregation Queries', () => {
    it('should get relationship statistics', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const email = await entityService.createEntity('Email', {
        address: 'john@example.com',
      });
      const phone = await entityService.createEntity('Phone', {
        number: '+1234567890',
      });
      const company = await entityService.createEntity('Company', {
        name: 'Acme Corp',
      });

      // Create multiple relationship types
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: phone.data!.id,
        type: 'has_phone',
      });
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });

      const stats = await relationshipService.getRelationshipStats(
        contact.data!.id
      );

      expect(stats.success).toBe(true);
      expect(stats.data!.total).toBe(3);
      expect(stats.data!.byType['has_email']).toBe(1);
      expect(stats.data!.byType['has_phone']).toBe(1);
      expect(stats.data!.byType['works_at']).toBe(1);
    });

    it('should find orphaned entities', async () => {
      // Create orphaned email (no relationships)
      await entityService.createEntity('Email', {
        address: 'orphan@example.com',
      });

      // Create connected email
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
      });
      const connectedEmail = await entityService.createEntity('Email', {
        address: 'connected@example.com',
      });
      await relationshipService.createRelation({
        from: contact.data!.id,
        to: connectedEmail.data!.id,
        type: 'has_email',
      });

      const orphans = await relationshipService.findOrphanedEntities('Email');

      expect(orphans.success).toBe(true);
      expect(orphans.data!.length).toBe(1);
      expect(orphans.data![0].properties.address).toBe('orphan@example.com');
    });

    it('should find common connections', async () => {
      const contact1 = await entityService.createEntity('Contact', {
        first_name: 'Alice',
      });
      const contact2 = await entityService.createEntity('Contact', {
        first_name: 'Bob',
      });
      const company = await entityService.createEntity('Company', {
        name: 'Acme Corp',
      });

      // Both work at same company
      await relationshipService.createRelation({
        from: contact1.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });
      await relationshipService.createRelation({
        from: contact2.data!.id,
        to: company.data!.id,
        type: 'works_at',
      });

      const common = await relationshipService.findCommonConnections(
        contact1.data!.id,
        contact2.data!.id,
        ['works_at']
      );

      expect(common.success).toBe(true);
      expect(common.data!.length).toBe(1);
      expect(common.data![0].name).toBe('Acme Corp');
    });
  });

  describe('Integration: Full Workflow', () => {
    it('should handle complete contact creation with validation and events', async () => {
      const events: any[] = [];
      relationshipService.onRelationshipEvent('afterCreate', (payload) => {
        events.push(payload);
      });

      // Create contact
      const contact = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
      });

      // Create contact methods
      const email = await entityService.createEntity('Email', {
        address: 'jane@example.com',
      });
      const phone = await entityService.createEntity('Phone', {
        number: '+1234567890',
      });

      // Create company
      const company = await entityService.createEntity('Company', {
        name: 'Tech Startup Inc',
      });

      // Create validated relationships
      const emailRel = await relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
        properties: { is_primary: true, email_type: 'work' },
      });

      const phoneRel = await relationshipService.createRelation({
        from: contact.data!.id,
        to: phone.data!.id,
        type: 'has_phone',
        properties: { is_primary: true, phone_type: 'mobile' },
      });

      const workRel = await relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
        properties: {
          job_title: 'Senior Engineer',
          is_current: true,
          start_date: '2024-01-01',
        },
      });

      // Verify all relationships created successfully
      expect(emailRel.success).toBe(true);
      expect(phoneRel.success).toBe(true);
      expect(workRel.success).toBe(true);

      // Verify statistics
      const stats = await relationshipService.getRelationshipStats(
        contact.data!.id
      );
      expect(stats.data!.total).toBe(3);
      expect(stats.data!.byType['has_email']).toBe(1);
      expect(stats.data!.byType['has_phone']).toBe(1);
      expect(stats.data!.byType['works_at']).toBe(1);

      // Verify events were emitted
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(events.length).toBe(3);
    });
  });
});

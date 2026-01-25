import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Relationship Performance Integration', () => {
  let db: Database.Database;
  let dbService: any;
  let relationshipService: RelationshipService;
  let entityService: EntityService;

  beforeEach(async () => {
    db = new Database(':memory:');

    // CRITICAL: Enable foreign key constraints (SQLite default is OFF)
    db.pragma('foreign_keys = ON');

    // Setup schema for entities and relations tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
      CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
      CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
      CREATE INDEX IF NOT EXISTS idx_relations_is_current ON relations(is_current);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      close: async () => {},
      shutdown: async () => {},
    };

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  it('should batch create 100+ relationships efficiently', async () => {
    // First create entities
    const contactResult = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'John', last_name: 'Doe' },
    });
    const contactId = contactResult.data!.id;

    // Create 100 email entities
    const emailPromises = Array.from({ length: 100 }, (_, i) =>
      entityService.createEntity({
        type: 'Email',
        data: { address: `email${i}@example.com` },
      })
    );
    const emails = await Promise.all(emailPromises);

    // Measure relationship creation performance
    const startTime = Date.now();

    // Create relationships
    const relationPromises = emails.map((email) =>
      relationshipService.createRelation({
        from: contactId,
        to: email.data!.id,
        type: 'has_email',
        properties: { index: emails.indexOf(email) },
      })
    );

    const results = await Promise.all(relationPromises);
    const duration = Date.now() - startTime;

    // Verify all succeeded
    expect(results.every((r) => r.success)).toBe(true);
    expect(results.length).toBe(100);

    // Should be reasonably fast (less than 10 seconds)
    expect(duration).toBeLessThan(10000);

    // Verify relationships were created
    const count = db
      .prepare('SELECT COUNT(*) as count FROM relations')
      .get() as { count: number };
    expect(count.count).toBe(100);
  });

  it('should handle statement caching for repeated relation types', async () => {
    // Create test entities
    const contact1 = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Alice' },
    });
    const contact2 = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Bob' },
    });
    const email1 = await entityService.createEntity({
      type: 'Email',
      data: { address: 'alice@example.com' },
    });
    const email2 = await entityService.createEntity({
      type: 'Email',
      data: { address: 'bob@example.com' },
    });

    // Create multiple has_email relations (same type)
    const results = await Promise.all([
      relationshipService.createRelation({
        from: contact1.data!.id,
        to: email1.data!.id,
        type: 'has_email',
      }),
      relationshipService.createRelation({
        from: contact2.data!.id,
        to: email2.data!.id,
        type: 'has_email',
      }),
    ]);

    expect(results.every((r) => r.success)).toBe(true);

    // Verify clear statement cache method exists
    expect(typeof (relationshipService as any).clearStatementCache).toBe(
      'function'
    );
  });

  it('should handle complex relationship networks', async () => {
    // Create a network: Contact -> Company -> Industry
    const contact = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Engineer', last_name: 'Person' },
    });
    const company = await entityService.createEntity({
      type: 'Company',
      data: { name: 'Tech Corp' },
    });
    const industry = await entityService.createEntity({
      type: 'Tag',
      data: { name: 'Technology' },
    });

    // Create relationships
    const worksAt = await relationshipService.createRelation({
      from: contact.data!.id,
      to: company.data!.id,
      type: 'works_at',
      properties: { role: 'Software Engineer', start_date: '2023-01-01' },
    });

    const companyIndustry = await relationshipService.createRelation({
      from: company.data!.id,
      to: industry.data!.id,
      type: 'tagged_with',
    });

    expect(worksAt.success).toBe(true);
    expect(companyIndustry.success).toBe(true);

    // Query the network
    const fromContact = db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1'
      )
      .all(contact.data!.id);
    expect(fromContact.length).toBe(1);

    const fromCompany = db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1'
      )
      .all(company.data!.id);
    expect(fromCompany.length).toBe(1);
  });

  it('should maintain referential integrity', async () => {
    // Create entities
    const contact = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Test' },
    });
    const email = await entityService.createEntity({
      type: 'Email',
      data: { address: 'test@example.com' },
    });

    // Create relation
    const relation = await relationshipService.createRelation({
      from: contact.data!.id,
      to: email.data!.id,
      type: 'has_email',
    });

    expect(relation.success).toBe(true);

    // Try to create relation with non-existent entity (should fail)
    const invalidRelation = await relationshipService.createRelation({
      from: 'non-existent-id',
      to: email.data!.id,
      type: 'has_email',
    });

    // Should fail due to foreign key constraint
    expect(invalidRelation.success).toBe(false);
  });

  it('should handle bidirectional relationships', async () => {
    // Create two contacts
    const alice = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Alice' },
    });
    const bob = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Bob' },
    });

    // Create bidirectional "knows" relationships
    const aliceKnowsBob = await relationshipService.createRelation({
      from: alice.data!.id,
      to: bob.data!.id,
      type: 'knows',
      properties: { since: '2020-01-01' },
    });

    const bobKnowsAlice = await relationshipService.createRelation({
      from: bob.data!.id,
      to: alice.data!.id,
      type: 'knows',
      properties: { since: '2020-01-01' },
    });

    expect(aliceKnowsBob.success).toBe(true);
    expect(bobKnowsAlice.success).toBe(true);

    // Query both directions
    const aliceRelations = db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1'
      )
      .all(alice.data!.id);
    expect(aliceRelations.length).toBe(1);

    const bobRelations = db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1'
      )
      .all(bob.data!.id);
    expect(bobRelations.length).toBe(1);
  });

  it('should support relationship properties', async () => {
    const contact = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Employee' },
    });
    const company = await entityService.createEntity({
      type: 'Company',
      data: { name: 'Company Inc' },
    });

    const relation = await relationshipService.createRelation({
      from: contact.data!.id,
      to: company.data!.id,
      type: 'works_at',
      properties: {
        role: 'Senior Engineer',
        department: 'Engineering',
        start_date: '2022-01-15',
        salary_range: '100k-150k',
        remote: true,
      },
      strength: 0.95,
      confidence: 0.9,
    });

    expect(relation.success).toBe(true);
    expect(relation.data?.properties).toMatchObject({
      role: 'Senior Engineer',
      department: 'Engineering',
      remote: true,
    });
    expect(relation.data?.strength).toBe(0.95);
    expect(relation.data?.confidence).toBe(0.9);
  });

  it('should handle many-to-many relationships', async () => {
    // Create a contact with multiple tags
    const contact = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'Tagged', last_name: 'Person' },
    });

    const tags = await Promise.all([
      entityService.createEntity({ type: 'Tag', data: { name: 'VIP' } }),
      entityService.createEntity({ type: 'Tag', data: { name: 'Client' } }),
      entityService.createEntity({ type: 'Tag', data: { name: 'Partner' } }),
    ]);

    // Create multiple tagged_with relations
    const relations = await Promise.all(
      tags.map((tag) =>
        relationshipService.createRelation({
          from: contact.data!.id,
          to: tag.data!.id,
          type: 'tagged_with',
        })
      )
    );

    expect(relations.every((r) => r.success)).toBe(true);
    expect(relations.length).toBe(3);

    // Verify many-to-many
    const contactTags = db
      .prepare(
        "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'tagged_with' AND is_current = 1"
      )
      .all(contact.data!.id);
    expect(contactTags.length).toBe(3);
  });
});

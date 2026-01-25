/**
 * Transaction Atomicity Integration Tests
 *
 * Real-world integration tests for ACID properties:
 * - Batch operations atomicity (all or nothing)
 * - Concurrent transaction isolation
 * - Nested transaction with partial rollback
 * - Transaction timeout and lock management
 * - Cross-service transaction coordination
 *
 * Uses REAL SQLite databases (in-memory) to verify actual behavior
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import { EntityRepository } from '../../src/repositories/EntityRepository';
import { RelationRepository } from '../../src/repositories/RelationRepository';
import type { DatabaseService } from '../../src/types/services';

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Transaction Atomicity Integration Tests', () => {
  let db: MainDatabaseService;
  let dbService: DatabaseService;
  let entityRepo: EntityRepository;
  let relationRepo: RelationRepository;

  beforeEach(async () => {
    // Real SQLite database (in-memory)
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    // Create Knowledge Graph schema
    await db.run(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      )
    `);

    await db.run(`
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    dbService = {
      db: db.db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    entityRepo = new EntityRepository(dbService);
    relationRepo = new RelationRepository(dbService);
  });

  afterEach(async () => {
    try {
      if (db.isInTransaction()) {
        db.rollback();
      }
    } catch {
      // Already rolled back
    }
    await db.close();
  });

  describe('Batch Create Atomicity', () => {
    it('should rollback all entities if one fails - all or nothing', async () => {
      const entities = [
        { type: 'Contact', name: 'Entity 1', properties: { index: 1 } },
        { type: 'Contact', name: 'Entity 2', properties: { index: 2 } },
        { type: 'Contact', name: 'Entity 3', properties: { index: 3 } },
        { type: 'Contact', name: 'Entity 4', properties: { index: 4 } },
        { type: 'Contact', name: 'Entity 5', properties: { index: 5 } },
      ];

      try {
        db.withTransaction(() => {
          // Create first 4 entities
          for (let i = 0; i < 4; i++) {
            db.db
              .prepare(
                'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .run(
                `entity-${i}`,
                entities[i].type,
                entities[i].name,
                JSON.stringify(entities[i].properties),
                new Date().toISOString(),
                new Date().toISOString()
              );
          }

          // 5th entity will fail (duplicate ID with first)
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
              'entity-0', // Duplicate ID
              entities[4].type,
              entities[4].name,
              JSON.stringify(entities[4].properties),
              new Date().toISOString(),
              new Date().toISOString()
            );
        });

        expect.fail('Should have thrown unique constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('UNIQUE');
      }

      // Verify ZERO entities were created (atomicity)
      const allEntities = await db.all('SELECT * FROM entities');
      expect(allEntities).toHaveLength(0);
    });

    it('should commit all entities if all succeed', async () => {
      const entities = [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { email: 'john@example.com' },
        },
        {
          type: 'Company',
          name: 'Acme Corp',
          properties: { domain: 'acme.com' },
        },
        {
          type: 'Email',
          name: 'john@example.com',
          properties: { address: 'john@example.com' },
        },
      ];

      db.withTransaction(() => {
        for (let i = 0; i < entities.length; i++) {
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
              `entity-${i}`,
              entities[i].type,
              entities[i].name,
              JSON.stringify(entities[i].properties),
              new Date().toISOString(),
              new Date().toISOString()
            );
        }
      });

      // Verify all 3 entities were created
      const allEntities = await db.all('SELECT * FROM entities');
      expect(allEntities).toHaveLength(3);

      const types = allEntities.map((e) => e.type);
      expect(types).toContain('Contact');
      expect(types).toContain('Company');
      expect(types).toContain('Email');
    });

    it('should rollback entities AND relations atomically', async () => {
      try {
        db.withTransaction(() => {
          // Create contact
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(
              'contact-1',
              'Contact',
              'John Doe',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Create email
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(
              'email-1',
              'Email',
              'john@example.com',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Create relation
          db.db
            .prepare(
              'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
              'rel-1',
              'contact-1',
              'email-1',
              'has_email',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Force error - duplicate relation
          db.db
            .prepare(
              'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
              'rel-1',
              'contact-1',
              'email-1',
              'has_email',
              new Date().toISOString(),
              new Date().toISOString()
            );
        });

        expect.fail('Should have thrown unique constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('UNIQUE');
      }

      // Verify NOTHING was created
      const entities = await db.all('SELECT * FROM entities');
      const relations = await db.all('SELECT * FROM relations');
      expect(entities).toHaveLength(0);
      expect(relations).toHaveLength(0);
    });
  });

  describe('Concurrent Transaction Isolation', () => {
    it('should maintain isolation between sequential transactions', async () => {
      // Transaction 1: Create contact
      db.withTransaction(() => {
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(
            'contact-1',
            'Contact',
            'Alice',
            new Date().toISOString(),
            new Date().toISOString()
          );
      });

      // Transaction 2: Create different contact
      db.withTransaction(() => {
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(
            'contact-2',
            'Contact',
            'Bob',
            new Date().toISOString(),
            new Date().toISOString()
          );
      });

      // Both should exist
      const entities = await db.all('SELECT * FROM entities ORDER BY name');
      expect(entities).toHaveLength(2);
      expect(entities[0].name).toBe('Alice');
      expect(entities[1].name).toBe('Bob');
    });

    it('should isolate failed transaction from successful one', async () => {
      // Successful transaction
      db.withTransaction(() => {
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(
            'contact-1',
            'Contact',
            'Success',
            new Date().toISOString(),
            new Date().toISOString()
          );
      });

      // Failed transaction
      try {
        db.withTransaction(() => {
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(
              'contact-2',
              'Contact',
              'Will Fail',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Force error
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(
              'contact-1',
              'Contact',
              'Duplicate',
              new Date().toISOString(),
              new Date().toISOString()
            );
        });
        expect.fail('Should have thrown error');
      } catch (error) {
        // Expected
      }

      // Only first transaction should have committed
      const entities = await db.all('SELECT * FROM entities');
      expect(entities).toHaveLength(1);
      expect(entities[0].name).toBe('Success');
    });

    it('should handle write-after-read correctly', async () => {
      // Insert initial data
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'contact-1',
          'Contact',
          'Original',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction();

      // Read
      const originalValue = await db.get(
        'SELECT name FROM entities WHERE id = ?',
        ['contact-1']
      );
      expect(originalValue.name).toBe('Original');

      // Write
      await db.run('UPDATE entities SET name = ? WHERE id = ?', [
        'Modified',
        'contact-1',
      ]);

      // Read again within transaction
      const modifiedValue = await db.get(
        'SELECT name FROM entities WHERE id = ?',
        ['contact-1']
      );
      expect(modifiedValue.name).toBe('Modified');

      db.commit();

      // Verify persistence
      const finalValue = await db.get(
        'SELECT name FROM entities WHERE id = ?',
        ['contact-1']
      );
      expect(finalValue.name).toBe('Modified');
    });
  });

  describe('Nested Transaction with Partial Rollback', () => {
    it('should rollback inner transaction while preserving outer', async () => {
      db.beginTransaction(); // Outer transaction

      // Create entity 1 in outer transaction
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-1',
          'Contact',
          'Outer Entity',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction(); // Inner transaction (savepoint)

      // Create entity 2 in inner transaction
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-2',
          'Contact',
          'Inner Entity',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Rollback inner transaction
      db.rollback();

      // Commit outer transaction
      db.commit();

      // Verify: entity-1 exists, entity-2 doesn't
      const entity1 = await db.get('SELECT * FROM entities WHERE id = ?', [
        'entity-1',
      ]);
      const entity2 = await db.get('SELECT * FROM entities WHERE id = ?', [
        'entity-2',
      ]);

      expect(entity1).toBeDefined();
      expect(entity1.name).toBe('Outer Entity');
      expect(entity2).toBeUndefined();
    });

    it('should handle complex nested transaction scenario', async () => {
      db.beginTransaction(); // Level 1

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-1',
          'Contact',
          'Level 1',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction(); // Level 2

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-2',
          'Contact',
          'Level 2',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction(); // Level 3

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-3',
          'Contact',
          'Level 3',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Rollback level 3
      db.rollback();

      // Commit level 2
      db.commit();

      // Commit level 1
      db.commit();

      // Verify: entity-1 and entity-2 exist, entity-3 doesn't
      const results = await db.all('SELECT * FROM entities ORDER BY name');
      expect(results).toHaveLength(2);
      expect(results[0].name).toBe('Level 1');
      expect(results[1].name).toBe('Level 2');
    });

    it('should rollback all nested levels on outer rollback', async () => {
      db.beginTransaction(); // Outer

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-1',
          'Contact',
          'Outer',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction(); // Inner 1

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-2',
          'Contact',
          'Inner 1',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      db.beginTransaction(); // Inner 2

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-3',
          'Contact',
          'Inner 2',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Commit inner levels
      db.commit();
      db.commit();

      // Rollback outer - should rollback everything
      db.rollback();

      // Verify: NOTHING exists
      const results = await db.all('SELECT * FROM entities');
      expect(results).toHaveLength(0);
    });
  });

  describe('Foreign Key Cascade and Transactions', () => {
    it('should handle cascading deletes within transaction', async () => {
      db.withTransaction(() => {
        // Create contact
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(
            'contact-1',
            'Contact',
            'John Doe',
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Create email
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(
            'email-1',
            'Email',
            'john@example.com',
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Create relation
        db.db
          .prepare(
            'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'rel-1',
            'contact-1',
            'email-1',
            'has_email',
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Delete contact - should cascade to relation
        db.db.prepare('DELETE FROM entities WHERE id = ?').run('contact-1');
      });

      // Verify contact and relation are deleted, email remains
      const entities = await db.all('SELECT * FROM entities');
      const relations = await db.all('SELECT * FROM relations');

      expect(entities).toHaveLength(1);
      expect(entities[0].type).toBe('Email');
      expect(relations).toHaveLength(0);
    });

    it('should rollback cascading deletes on transaction failure', async () => {
      // Create entities and relations
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'contact-1',
          'Contact',
          'John Doe',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'email-1',
          'Email',
          'john@example.com',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      await db.run(
        'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          'rel-1',
          'contact-1',
          'email-1',
          'has_email',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      try {
        db.withTransaction(() => {
          // Delete contact (cascades to relation)
          db.db.prepare('DELETE FROM entities WHERE id = ?').run('contact-1');

          // Force error
          throw new Error('Simulated error');
        });
        expect.fail('Should have thrown error');
      } catch (error) {
        expect((error as Error).message).toBe('Simulated error');
      }

      // Verify rollback - contact and relation still exist
      const entities = await db.all('SELECT * FROM entities');
      const relations = await db.all('SELECT * FROM relations');

      expect(entities).toHaveLength(2);
      expect(relations).toHaveLength(1);
    });
  });

  describe('Cross-Repository Transaction Coordination', () => {
    it('should coordinate entity and relation creation atomically', async () => {
      try {
        db.withTransaction(() => {
          // Create contact via repository pattern
          const contact = db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING *'
            )
            .get(
              'contact-1',
              'Contact',
              'John Doe',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Create email
          const email = db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING *'
            )
            .get(
              'email-1',
              'Email',
              'john@example.com',
              new Date().toISOString(),
              new Date().toISOString()
            );

          // Create relation with invalid foreign key (will fail)
          db.db
            .prepare(
              'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
              'rel-1',
              'invalid-id',
              'email-1',
              'has_email',
              new Date().toISOString(),
              new Date().toISOString()
            );
        });

        expect.fail('Should have thrown FK constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('FOREIGN KEY');
      }

      // Verify complete rollback
      const entities = await db.all('SELECT * FROM entities');
      const relations = await db.all('SELECT * FROM relations');
      expect(entities).toHaveLength(0);
      expect(relations).toHaveLength(0);
    });

    it('should handle complex multi-entity workflow atomically', async () => {
      db.withTransaction(() => {
        // Create contact
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'contact-1',
            'Contact',
            'John Doe',
            JSON.stringify({ first_name: 'John', last_name: 'Doe' }),
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Create company
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'company-1',
            'Company',
            'Acme Corp',
            JSON.stringify({ domain: 'acme.com' }),
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Create email
        db.db
          .prepare(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'email-1',
            'Email',
            'john@acme.com',
            JSON.stringify({ address: 'john@acme.com' }),
            new Date().toISOString(),
            new Date().toISOString()
          );

        // Create relations
        db.db
          .prepare(
            'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'rel-1',
            'contact-1',
            'email-1',
            'has_email',
            new Date().toISOString(),
            new Date().toISOString()
          );

        db.db
          .prepare(
            'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'rel-2',
            'contact-1',
            'company-1',
            'works_at',
            new Date().toISOString(),
            new Date().toISOString()
          );
      });

      // Verify all entities and relations created
      const entities = await db.all('SELECT * FROM entities');
      const relations = await db.all('SELECT * FROM relations');

      expect(entities).toHaveLength(3);
      expect(relations).toHaveLength(2);

      // Verify relations are correct
      const hasEmail = await db.get(
        'SELECT * FROM relations WHERE relation_type = ?',
        ['has_email']
      );
      const worksAt = await db.get(
        'SELECT * FROM relations WHERE relation_type = ?',
        ['works_at']
      );

      expect(hasEmail.from_entity_id).toBe('contact-1');
      expect(hasEmail.to_entity_id).toBe('email-1');
      expect(worksAt.from_entity_id).toBe('contact-1');
      expect(worksAt.to_entity_id).toBe('company-1');
    });
  });

  describe('Transaction Performance and Limits', () => {
    it('should handle 100 entity batch insert within transaction', async () => {
      const startTime = Date.now();

      db.withTransaction(() => {
        for (let i = 0; i < 100; i++) {
          db.db
            .prepare(
              'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(
              `entity-${i}`,
              'Contact',
              `Contact ${i}`,
              new Date().toISOString(),
              new Date().toISOString()
            );
        }
      });

      const elapsed = Date.now() - startTime;

      // Verify all 100 entities created
      const entities = await db.all('SELECT * FROM entities');
      expect(entities).toHaveLength(100);

      // Performance check: should complete in reasonable time (< 1 second)
      expect(elapsed).toBeLessThan(1000);
    });

    it('should handle deep nesting of transactions (10 levels)', async () => {
      const maxDepth = 10;

      // Begin nested transactions
      for (let i = 0; i < maxDepth; i++) {
        db.beginTransaction();
      }

      expect(db.getTransactionDepth()).toBe(maxDepth);

      // Insert data at deepest level
      await db.run(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          'entity-deep',
          'Contact',
          'Deep Entity',
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      );

      // Commit all levels
      for (let i = 0; i < maxDepth; i++) {
        db.commit();
      }

      expect(db.isInTransaction()).toBe(false);

      // Verify data persisted
      const result = await db.get('SELECT * FROM entities WHERE id = ?', [
        'entity-deep',
      ]);
      expect(result).toBeDefined();
    });
  });
});

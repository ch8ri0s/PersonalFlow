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

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';

describe('Transaction Atomicity Integration Tests', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create Knowledge Graph schema
    db.exec(`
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

    db.exec(`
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
  });

  afterEach(() => {
    db?.close();
  });

  describe('Batch Create Atomicity', () => {
    it('should rollback all entities if one fails - all or nothing', () => {
      const entities = [
        { type: 'Contact', name: 'Entity 1', properties: { index: 1 } },
        { type: 'Contact', name: 'Entity 2', properties: { index: 2 } },
        { type: 'Contact', name: 'Entity 3', properties: { index: 3 } },
        { type: 'Contact', name: 'Entity 4', properties: { index: 4 } },
        { type: 'Contact', name: 'Entity 5', properties: { index: 5 } },
      ];

      const trx = db.transaction(() => {
        // Create first 4 entities
        for (let i = 0; i < 4; i++) {
          db.prepare(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(
            `entity-${i}`,
            entities[i].type,
            entities[i].name,
            JSON.stringify(entities[i].properties),
            new Date().toISOString(),
            new Date().toISOString()
          );
        }

        // 5th entity will fail (duplicate ID with first)
        db.prepare(
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'entity-0', // Duplicate ID
          entities[4].type,
          entities[4].name,
          JSON.stringify(entities[4].properties),
          new Date().toISOString(),
          new Date().toISOString()
        );
      });

      try {
        trx();
        expect.fail('Should have thrown unique constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('UNIQUE');
      }

      // Verify ZERO entities were created (atomicity)
      const allEntities = db.prepare('SELECT * FROM entities').all();
      expect(allEntities).toHaveLength(0);
    });

    it('should commit all entities if all succeed', () => {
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

      const trx = db.transaction(() => {
        for (let i = 0; i < entities.length; i++) {
          db.prepare(
            'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(
            `entity-${i}`,
            entities[i].type,
            entities[i].name,
            JSON.stringify(entities[i].properties),
            new Date().toISOString(),
            new Date().toISOString()
          );
        }
      });

      trx();

      // Verify all 3 entities were created
      const allEntities = db.prepare('SELECT * FROM entities').all() as any[];
      expect(allEntities).toHaveLength(3);

      const types = allEntities.map((e) => e.type);
      expect(types).toContain('Contact');
      expect(types).toContain('Company');
      expect(types).toContain('Email');
    });

    it('should rollback entities AND relations atomically', () => {
      const trx = db.transaction(() => {
        // Create contact
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'contact-1',
          'Contact',
          'John Doe',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create email
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'email-1',
          'Email',
          'john@example.com',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create relation
        db.prepare(
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'rel-1',
          'contact-1',
          'email-1',
          'has_email',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Force error - duplicate relation
        db.prepare(
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'rel-1',
          'contact-1',
          'email-1',
          'has_email',
          new Date().toISOString(),
          new Date().toISOString()
        );
      });

      try {
        trx();
        expect.fail('Should have thrown unique constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('UNIQUE');
      }

      // Verify NOTHING was created
      const entities = db.prepare('SELECT * FROM entities').all();
      const relations = db.prepare('SELECT * FROM relations').all();
      expect(entities).toHaveLength(0);
      expect(relations).toHaveLength(0);
    });
  });

  describe('Concurrent Transaction Isolation', () => {
    it('should maintain isolation between sequential transactions', () => {
      // Transaction 1: Create contact
      db.transaction(() => {
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'contact-1',
          'Contact',
          'Alice',
          new Date().toISOString(),
          new Date().toISOString()
        );
      })();

      // Transaction 2: Create different contact
      db.transaction(() => {
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'contact-2',
          'Contact',
          'Bob',
          new Date().toISOString(),
          new Date().toISOString()
        );
      })();

      // Both should exist
      const entities = db
        .prepare('SELECT * FROM entities ORDER BY name')
        .all() as any[];
      expect(entities).toHaveLength(2);
      expect(entities[0].name).toBe('Alice');
      expect(entities[1].name).toBe('Bob');
    });

    it('should isolate failed transaction from successful one', () => {
      // Successful transaction
      db.transaction(() => {
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'contact-1',
          'Contact',
          'Success',
          new Date().toISOString(),
          new Date().toISOString()
        );
      })();

      // Failed transaction
      try {
        db.transaction(() => {
          db.prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          ).run(
            'contact-2',
            'Contact',
            'Will Fail',
            new Date().toISOString(),
            new Date().toISOString()
          );

          // Force error
          db.prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          ).run(
            'contact-1',
            'Contact',
            'Duplicate',
            new Date().toISOString(),
            new Date().toISOString()
          );
        })();
        expect.fail('Should have thrown error');
      } catch (error) {
        // Expected
      }

      // Only first transaction should have committed
      const entities = db.prepare('SELECT * FROM entities').all() as any[];
      expect(entities).toHaveLength(1);
      expect(entities[0].name).toBe('Success');
    });

    it('should handle write-after-read correctly', () => {
      // Insert initial data
      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'contact-1',
        'Contact',
        'Original',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.transaction(() => {
        // Read
        const originalValue = db
          .prepare('SELECT name FROM entities WHERE id = ?')
          .get('contact-1') as any;
        expect(originalValue.name).toBe('Original');

        // Write
        db.prepare('UPDATE entities SET name = ? WHERE id = ?').run(
          'Modified',
          'contact-1'
        );

        // Read again within transaction
        const modifiedValue = db
          .prepare('SELECT name FROM entities WHERE id = ?')
          .get('contact-1') as any;
        expect(modifiedValue.name).toBe('Modified');
      })();

      // Verify persistence
      const finalValue = db
        .prepare('SELECT name FROM entities WHERE id = ?')
        .get('contact-1') as any;
      expect(finalValue.name).toBe('Modified');
    });
  });

  describe('Nested Transaction with Partial Rollback', () => {
    it('should rollback inner savepoint while preserving outer', () => {
      db.prepare('BEGIN').run();

      // Create entity 1 in outer transaction
      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-1',
        'Contact',
        'Outer Entity',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare('SAVEPOINT inner1').run();

      // Create entity 2 in inner savepoint
      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-2',
        'Contact',
        'Inner Entity',
        new Date().toISOString(),
        new Date().toISOString()
      );

      // Rollback inner savepoint
      db.prepare('ROLLBACK TO SAVEPOINT inner1').run();
      db.prepare('RELEASE SAVEPOINT inner1').run();

      // Commit outer transaction
      db.prepare('COMMIT').run();

      // Verify: entity-1 exists, entity-2 doesn't
      const entity1 = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get('entity-1') as any;
      const entity2 = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get('entity-2');

      expect(entity1).toBeDefined();
      expect(entity1.name).toBe('Outer Entity');
      expect(entity2).toBeUndefined();
    });

    it('should handle complex nested savepoint scenario', () => {
      db.prepare('BEGIN').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-1',
        'Contact',
        'Level 1',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare('SAVEPOINT level2').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-2',
        'Contact',
        'Level 2',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare('SAVEPOINT level3').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-3',
        'Contact',
        'Level 3',
        new Date().toISOString(),
        new Date().toISOString()
      );

      // Rollback level 3
      db.prepare('ROLLBACK TO SAVEPOINT level3').run();
      db.prepare('RELEASE SAVEPOINT level3').run();

      // Release level 2 (commit it)
      db.prepare('RELEASE SAVEPOINT level2').run();

      // Commit level 1
      db.prepare('COMMIT').run();

      // Verify: entity-1 and entity-2 exist, entity-3 doesn't
      const results = db
        .prepare('SELECT * FROM entities ORDER BY name')
        .all() as any[];
      expect(results).toHaveLength(2);
      expect(results[0].name).toBe('Level 1');
      expect(results[1].name).toBe('Level 2');
    });

    it('should rollback all nested levels on outer rollback', () => {
      db.prepare('BEGIN').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-1',
        'Contact',
        'Outer',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare('SAVEPOINT inner1').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-2',
        'Contact',
        'Inner 1',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare('SAVEPOINT inner2').run();

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-3',
        'Contact',
        'Inner 2',
        new Date().toISOString(),
        new Date().toISOString()
      );

      // Release inner savepoints (commit them within transaction)
      db.prepare('RELEASE SAVEPOINT inner2').run();
      db.prepare('RELEASE SAVEPOINT inner1').run();

      // Rollback outer - should rollback everything
      db.prepare('ROLLBACK').run();

      // Verify: NOTHING exists
      const results = db.prepare('SELECT * FROM entities').all();
      expect(results).toHaveLength(0);
    });
  });

  describe('Foreign Key Cascade and Transactions', () => {
    it('should handle cascading deletes within transaction', () => {
      db.transaction(() => {
        // Create contact
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'contact-1',
          'Contact',
          'John Doe',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create email
        db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          'email-1',
          'Email',
          'john@example.com',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create relation
        db.prepare(
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'rel-1',
          'contact-1',
          'email-1',
          'has_email',
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Delete contact - should cascade to relation
        db.prepare('DELETE FROM entities WHERE id = ?').run('contact-1');
      })();

      // Verify contact and relation are deleted, email remains
      const entities = db.prepare('SELECT * FROM entities').all() as any[];
      const relations = db.prepare('SELECT * FROM relations').all();

      expect(entities).toHaveLength(1);
      expect(entities[0].type).toBe('Email');
      expect(relations).toHaveLength(0);
    });

    it('should rollback cascading deletes on transaction failure', () => {
      // Create entities and relations
      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'contact-1',
        'Contact',
        'John Doe',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'email-1',
        'Email',
        'john@example.com',
        new Date().toISOString(),
        new Date().toISOString()
      );

      db.prepare(
        'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        'rel-1',
        'contact-1',
        'email-1',
        'has_email',
        new Date().toISOString(),
        new Date().toISOString()
      );

      try {
        db.transaction(() => {
          // Delete contact (cascades to relation)
          db.prepare('DELETE FROM entities WHERE id = ?').run('contact-1');

          // Force error
          throw new Error('Simulated error');
        })();
        expect.fail('Should have thrown error');
      } catch (error) {
        expect((error as Error).message).toBe('Simulated error');
      }

      // Verify rollback - contact and relation still exist
      const entities = db.prepare('SELECT * FROM entities').all();
      const relations = db.prepare('SELECT * FROM relations').all();

      expect(entities).toHaveLength(2);
      expect(relations).toHaveLength(1);
    });
  });

  describe('Cross-Repository Transaction Coordination', () => {
    it('should coordinate entity and relation creation atomically', () => {
      try {
        db.transaction(() => {
          // Create contact
          db.prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          ).run(
            'contact-1',
            'Contact',
            'John Doe',
            new Date().toISOString(),
            new Date().toISOString()
          );

          // Create email
          db.prepare(
            'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          ).run(
            'email-1',
            'Email',
            'john@example.com',
            new Date().toISOString(),
            new Date().toISOString()
          );

          // Create relation with invalid foreign key (will fail)
          db.prepare(
            'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(
            'rel-1',
            'invalid-id',
            'email-1',
            'has_email',
            new Date().toISOString(),
            new Date().toISOString()
          );
        })();

        expect.fail('Should have thrown FK constraint error');
      } catch (error) {
        expect((error as Error).message).toContain('FOREIGN KEY');
      }

      // Verify complete rollback
      const entities = db.prepare('SELECT * FROM entities').all();
      const relations = db.prepare('SELECT * FROM relations').all();
      expect(entities).toHaveLength(0);
      expect(relations).toHaveLength(0);
    });

    it('should handle complex multi-entity workflow atomically', () => {
      db.transaction(() => {
        // Create contact
        db.prepare(
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'contact-1',
          'Contact',
          'John Doe',
          JSON.stringify({ first_name: 'John', last_name: 'Doe' }),
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create company
        db.prepare(
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'company-1',
          'Company',
          'Acme Corp',
          JSON.stringify({ domain: 'acme.com' }),
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create email
        db.prepare(
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'email-1',
          'Email',
          'john@acme.com',
          JSON.stringify({ address: 'john@acme.com' }),
          new Date().toISOString(),
          new Date().toISOString()
        );

        // Create relations
        db.prepare(
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'rel-1',
          'contact-1',
          'email-1',
          'has_email',
          new Date().toISOString(),
          new Date().toISOString()
        );

        db.prepare(
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          'rel-2',
          'contact-1',
          'company-1',
          'works_at',
          new Date().toISOString(),
          new Date().toISOString()
        );
      })();

      // Verify all entities and relations created
      const entities = db.prepare('SELECT * FROM entities').all();
      const relations = db.prepare('SELECT * FROM relations').all();

      expect(entities).toHaveLength(3);
      expect(relations).toHaveLength(2);

      // Verify relations are correct
      const hasEmail = db
        .prepare('SELECT * FROM relations WHERE relation_type = ?')
        .get('has_email') as any;
      const worksAt = db
        .prepare('SELECT * FROM relations WHERE relation_type = ?')
        .get('works_at') as any;

      expect(hasEmail.from_entity_id).toBe('contact-1');
      expect(hasEmail.to_entity_id).toBe('email-1');
      expect(worksAt.from_entity_id).toBe('contact-1');
      expect(worksAt.to_entity_id).toBe('company-1');
    });
  });

  describe('Transaction Performance and Limits', () => {
    it('should handle 100 entity batch insert within transaction', () => {
      const startTime = Date.now();

      db.transaction(() => {
        const stmt = db.prepare(
          'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
        );
        for (let i = 0; i < 100; i++) {
          stmt.run(
            `entity-${i}`,
            'Contact',
            `Contact ${i}`,
            new Date().toISOString(),
            new Date().toISOString()
          );
        }
      })();

      const elapsed = Date.now() - startTime;

      // Verify all 100 entities created
      const entities = db.prepare('SELECT * FROM entities').all();
      expect(entities).toHaveLength(100);

      // Performance check: should complete in reasonable time (< 1 second)
      expect(elapsed).toBeLessThan(1000);
    });

    it('should handle deep nesting of savepoints (10 levels)', () => {
      const maxDepth = 10;

      db.prepare('BEGIN').run();

      // Begin nested savepoints
      for (let i = 0; i < maxDepth; i++) {
        db.prepare(`SAVEPOINT sp_${i}`).run();
      }

      // Insert data at deepest level
      db.prepare(
        'INSERT INTO entities (id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(
        'entity-deep',
        'Contact',
        'Deep Entity',
        new Date().toISOString(),
        new Date().toISOString()
      );

      // Release all savepoints
      for (let i = maxDepth - 1; i >= 0; i--) {
        db.prepare(`RELEASE SAVEPOINT sp_${i}`).run();
      }

      // Commit outer transaction
      db.prepare('COMMIT').run();

      // Verify data persisted
      const result = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get('entity-deep');
      expect(result).toBeDefined();
    });
  });
});

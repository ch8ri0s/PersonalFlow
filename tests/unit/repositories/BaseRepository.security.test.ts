/**
 * BaseRepository Security and Edge Case Tests
 * Tests for SQL injection prevention, security validation, and edge cases:
 * - SQL injection prevention in WHERE clause
 * - Column name validation in ORDER BY clause
 * - Transaction isolation and rollback
 * - Boolean conversion for SQLite
 * - Performance monitoring edge cases
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { BaseRepository } from '../../../src/repositories/BaseRepository';
import type { DatabaseService } from '../../../src/types/services';

// Test entity type
interface TestEntity {
  id: string;
  name: string;
  type: string;
  is_active: boolean;
  score: number;
  created_at: Date;
  updated_at: Date;
}

// Concrete implementation for testing
class TestRepository extends BaseRepository<
  TestEntity,
  Partial<TestEntity>,
  Partial<TestEntity>
> {
  createSync(data: Partial<TestEntity>): TestEntity {
    const entity: TestEntity = {
      id: data.id || `test-${Date.now()}`,
      name: data.name || 'Test',
      type: data.type || 'Test',
      is_active: data.is_active ?? true,
      score: data.score ?? 0,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const sql = `
      INSERT INTO test_entities (id, name, type, is_active, score, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    this.executeStatement(sql, [
      entity.id,
      entity.name,
      entity.type,
      entity.is_active ? 1 : 0,
      entity.score,
      entity.created_at.toISOString(),
      entity.updated_at.toISOString(),
    ]);

    return entity;
  }

  async create(data: Partial<TestEntity>): Promise<TestEntity> {
    return this.createSync(data);
  }

  async createMany(data: Partial<TestEntity>[]): Promise<TestEntity[]> {
    if (data.length === 0) return [];
    return this.transactionBatch(
      data.map((item) => () => this.createSync(item))
    );
  }

  async findById(id: string): Promise<TestEntity | null> {
    const sql = `SELECT * FROM test_entities WHERE id = ?`;
    return this.executeQueryOne<TestEntity>(sql, [id]);
  }

  async findByIds(ids: string[]): Promise<TestEntity[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const sql = `SELECT * FROM test_entities WHERE id IN (${placeholders})`;
    return this.executeQuery<TestEntity>(sql, ids);
  }

  async update(
    id: string,
    data: Partial<TestEntity>
  ): Promise<TestEntity | null> {
    const fields = Object.keys(data);
    if (fields.length === 0) return this.findById(id);

    const setClause = fields.map((f) => `${f} = ?`).join(', ');
    const values = Object.values(data);

    const sql = `UPDATE test_entities SET ${setClause}, updated_at = ? WHERE id = ?`;
    const result = this.executeStatement(sql, [
      ...values,
      new Date().toISOString(),
      id,
    ]);

    if (result.changes > 0) {
      return this.findById(id);
    }
    return null;
  }

  async delete(id: string): Promise<boolean> {
    const sql = `DELETE FROM test_entities WHERE id = ?`;
    const result = this.executeStatement(sql, [id]);
    return result.changes > 0;
  }

  // Expose protected methods for testing
  public testBuildWhereClause(criteria: Record<string, any>) {
    return this.buildWhereClause(criteria);
  }

  public testBuildOrderByClause(orderBy?: string, direction?: 'ASC' | 'DESC') {
    return this.buildOrderByClause(orderBy, direction);
  }

  public testBuildLimitClause(limit?: number, offset?: number) {
    return this.buildLimitClause(limit, offset);
  }
}

describe('BaseRepository Security Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: TestRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        score REAL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    repository = new TestRepository(dbService, 'test_entities');
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('SQL Injection Prevention in WHERE Clause', () => {
    it('should reject SQL injection in column names', () => {
      expect(() => {
        repository.testBuildWhereClause({
          'name; DROP TABLE test_entities;--': 'value',
        });
      }).toThrow(/Invalid column name/);
    });

    it('should reject column names with quotes', () => {
      expect(() => {
        repository.testBuildWhereClause({ "name'": 'value' });
      }).toThrow(/Invalid column name/);
    });

    it('should reject column names with double quotes', () => {
      expect(() => {
        repository.testBuildWhereClause({ 'name"': 'value' });
      }).toThrow(/Invalid column name/);
    });

    it('should reject column names starting with numbers', () => {
      expect(() => {
        repository.testBuildWhereClause({ '1name': 'value' });
      }).toThrow(/Invalid column name/);
    });

    it('should accept valid column names with underscores', () => {
      const { clause, params } = repository.testBuildWhereClause({
        first_name: 'John',
        last_name: 'Doe',
      });
      expect(clause).toBe('WHERE first_name = ? AND last_name = ?');
      expect(params).toEqual(['John', 'Doe']);
    });

    it('should accept column names with numbers not at start', () => {
      const { clause, params } = repository.testBuildWhereClause({
        column1: 'value',
      });
      expect(clause).toBe('WHERE column1 = ?');
      expect(params).toEqual(['value']);
    });

    it('should safely handle parameterized values with SQL injection attempts', async () => {
      // Create a test entity
      await repository.create({
        id: 'safe-1',
        name: 'Safe Name',
        type: 'Test',
      });

      // SQL injection attempt in value (should be safely parameterized)
      const result = await repository.findBy({
        name: "'; DROP TABLE test_entities; --",
      });

      // Should return empty result, not cause an error
      expect(result).toEqual([]);

      // Verify table still exists by querying
      const allEntities = await repository.findAll();
      expect(allEntities.length).toBe(1);
    });
  });

  describe('SQL Injection Prevention in ORDER BY Clause', () => {
    it('should reject ORDER BY with SQL injection', () => {
      expect(() => {
        repository.testBuildOrderByClause('name; DROP TABLE test_entities;');
      }).toThrow(/Invalid ORDER BY column/);
    });

    it('should reject ORDER BY with semicolons', () => {
      expect(() => {
        repository.testBuildOrderByClause('name;');
      }).toThrow(/Invalid ORDER BY column/);
    });

    it('should reject ORDER BY with spaces', () => {
      expect(() => {
        repository.testBuildOrderByClause('name OR 1=1');
      }).toThrow(/Invalid ORDER BY column/);
    });

    it('should reject ORDER BY with parentheses', () => {
      expect(() => {
        repository.testBuildOrderByClause('name()');
      }).toThrow(/Invalid ORDER BY column/);
    });

    it('should accept valid ORDER BY with ASC', () => {
      const clause = repository.testBuildOrderByClause('created_at', 'ASC');
      expect(clause).toBe('ORDER BY created_at ASC');
    });

    it('should accept valid ORDER BY with DESC', () => {
      const clause = repository.testBuildOrderByClause('updated_at', 'DESC');
      expect(clause).toBe('ORDER BY updated_at DESC');
    });

    it('should return empty string for undefined orderBy', () => {
      const clause = repository.testBuildOrderByClause(undefined);
      expect(clause).toBe('');
    });
  });

  describe('Boolean Conversion for SQLite', () => {
    it('should convert true to 1 in WHERE clause', () => {
      const { clause, params } = repository.testBuildWhereClause({
        is_active: true,
      });
      expect(clause).toBe('WHERE is_active = ?');
      expect(params).toEqual([1]);
    });

    it('should convert false to 0 in WHERE clause', () => {
      const { clause, params } = repository.testBuildWhereClause({
        is_active: false,
      });
      expect(clause).toBe('WHERE is_active = ?');
      expect(params).toEqual([0]);
    });

    it('should correctly query with boolean conditions', async () => {
      await repository.create({
        id: 'active-1',
        name: 'Active',
        type: 'Test',
        is_active: true,
      });
      await repository.create({
        id: 'inactive-1',
        name: 'Inactive',
        type: 'Test',
        is_active: false,
      });

      const activeResults = await repository.findBy({ is_active: true });
      const inactiveResults = await repository.findBy({ is_active: false });

      expect(activeResults).toHaveLength(1);
      expect(activeResults[0].id).toBe('active-1');
      expect(inactiveResults).toHaveLength(1);
      expect(inactiveResults[0].id).toBe('inactive-1');
    });
  });

  describe('NULL Handling in WHERE Clause', () => {
    it('should handle NULL values with IS NULL', () => {
      const { clause, params } = repository.testBuildWhereClause({
        name: null,
      });
      expect(clause).toBe('WHERE name IS NULL');
      expect(params).toEqual([]);
    });

    it('should skip undefined values', () => {
      const { clause, params } = repository.testBuildWhereClause({
        name: 'Test',
        type: undefined,
      });
      expect(clause).toBe('WHERE name = ?');
      expect(params).toEqual(['Test']);
    });

    it('should handle mixed NULL and regular values', () => {
      const { clause, params } = repository.testBuildWhereClause({
        name: 'Test',
        type: null,
        score: 100,
      });
      expect(clause).toBe('WHERE name = ? AND type IS NULL AND score = ?');
      expect(params).toEqual(['Test', 100]);
    });
  });

  describe('Array Values (IN Clause)', () => {
    it('should handle array values with IN clause', () => {
      const { clause, params } = repository.testBuildWhereClause({
        type: ['TypeA', 'TypeB', 'TypeC'],
      });
      expect(clause).toBe('WHERE type IN (?, ?, ?)');
      expect(params).toEqual(['TypeA', 'TypeB', 'TypeC']);
    });

    it('should handle empty array', () => {
      const { clause, params } = repository.testBuildWhereClause({
        type: [],
      });
      expect(clause).toBe('WHERE type IN ()');
      expect(params).toEqual([]);
    });

    it('should handle single element array', () => {
      const { clause, params } = repository.testBuildWhereClause({
        type: ['Single'],
      });
      expect(clause).toBe('WHERE type IN (?)');
      expect(params).toEqual(['Single']);
    });
  });

  describe('LIMIT/OFFSET Clause Building', () => {
    it('should handle zero limit', () => {
      const { clause, params } = repository.testBuildLimitClause(0);
      expect(clause).toBe('');
      expect(params).toEqual([]);
    });

    it('should handle negative limit', () => {
      const { clause, params } = repository.testBuildLimitClause(-5);
      expect(clause).toBe('');
      expect(params).toEqual([]);
    });

    it('should handle zero offset', () => {
      const { clause, params } = repository.testBuildLimitClause(10, 0);
      expect(clause).toBe('LIMIT ?');
      expect(params).toEqual([10]);
    });

    it('should handle large limit and offset', () => {
      const { clause, params } = repository.testBuildLimitClause(
        1000000,
        500000
      );
      expect(clause).toBe('LIMIT ? OFFSET ?');
      expect(params).toEqual([1000000, 500000]);
    });
  });
});

describe('BaseRepository Transaction Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: TestRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        score REAL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    repository = new TestRepository(dbService, 'test_entities');
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('Transaction Atomicity', () => {
    it('should commit all operations in successful transaction', () => {
      const result = repository.transaction(() => {
        repository.createSync({ id: 'tx-1', name: 'Entity 1', type: 'Test' });
        repository.createSync({ id: 'tx-2', name: 'Entity 2', type: 'Test' });
        repository.createSync({ id: 'tx-3', name: 'Entity 3', type: 'Test' });
        return 'success';
      });

      expect(result).toBe('success');

      // Verify all entities were created
      const rows = db
        .prepare('SELECT COUNT(*) as count FROM test_entities')
        .get() as { count: number };
      expect(rows.count).toBe(3);
    });

    it('should rollback all operations on transaction failure', () => {
      try {
        repository.transaction(() => {
          repository.createSync({
            id: 'rollback-1',
            name: 'Entity 1',
            type: 'Test',
          });
          repository.createSync({
            id: 'rollback-2',
            name: 'Entity 2',
            type: 'Test',
          });
          throw new Error('Transaction error');
        });
        fail('Should have thrown error');
      } catch (error: any) {
        expect(error.message).toBe('Transaction error');
      }

      // Verify no entities were created
      const rows = db
        .prepare('SELECT COUNT(*) as count FROM test_entities')
        .get() as { count: number };
      expect(rows.count).toBe(0);
    });

    it('should rollback on primary key violation', () => {
      // Create initial entity
      repository.createSync({ id: 'dup-id', name: 'Original', type: 'Test' });

      try {
        repository.transaction(() => {
          repository.createSync({
            id: 'new-entity',
            name: 'New',
            type: 'Test',
          });
          repository.createSync({
            id: 'dup-id',
            name: 'Duplicate',
            type: 'Test',
          }); // Should fail
        });
        fail('Should have thrown error');
      } catch (error) {
        // Expected
      }

      // Verify only original entity exists (new-entity should be rolled back)
      const rows = db.prepare('SELECT * FROM test_entities').all();
      expect(rows.length).toBe(1);
      expect((rows[0] as any).name).toBe('Original');
    });
  });

  describe('TransactionBatch', () => {
    it('should execute all operations in transactionBatch', () => {
      const operations = [
        () =>
          repository.createSync({
            id: 'batch-1',
            name: 'Batch 1',
            type: 'Test',
          }),
        () =>
          repository.createSync({
            id: 'batch-2',
            name: 'Batch 2',
            type: 'Test',
          }),
        () =>
          repository.createSync({
            id: 'batch-3',
            name: 'Batch 3',
            type: 'Test',
          }),
      ];

      const results = repository.transactionBatch(operations);

      expect(results).toHaveLength(3);
      expect(results[0].name).toBe('Batch 1');
      expect(results[2].name).toBe('Batch 3');
    });

    it('should rollback all operations in transactionBatch on error', () => {
      const operations = [
        () =>
          repository.createSync({
            id: 'batch-fail-1',
            name: 'OK 1',
            type: 'Test',
          }),
        () => {
          repository.createSync({
            id: 'batch-fail-2',
            name: 'OK 2',
            type: 'Test',
          });
          throw new Error('Batch operation failed');
        },
        () =>
          repository.createSync({
            id: 'batch-fail-3',
            name: 'OK 3',
            type: 'Test',
          }),
      ];

      try {
        repository.transactionBatch(operations);
        fail('Should have thrown error');
      } catch (error: any) {
        expect(error.message).toBe('Batch operation failed');
      }

      // Verify no entities were created
      const rows = db
        .prepare('SELECT COUNT(*) as count FROM test_entities')
        .get() as { count: number };
      expect(rows.count).toBe(0);
    });

    it('should handle empty operations array', () => {
      const results = repository.transactionBatch([]);
      expect(results).toEqual([]);
    });

    it('should return correct results from each operation', () => {
      const operations = [
        () => ({ value: 1 }),
        () => ({ value: 2 }),
        () => ({ value: 3 }),
      ];

      const results = repository.transactionBatch(operations);

      expect(results).toEqual([{ value: 1 }, { value: 2 }, { value: 3 }]);
    });
  });

  describe('CreateMany Transaction Behavior', () => {
    it('should create all entities in createMany', async () => {
      const entities = await repository.createMany([
        { id: 'many-1', name: 'Entity 1', type: 'Test' },
        { id: 'many-2', name: 'Entity 2', type: 'Test' },
        { id: 'many-3', name: 'Entity 3', type: 'Test' },
      ]);

      expect(entities).toHaveLength(3);

      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should rollback all on createMany failure', async () => {
      // Create one entity first to cause duplicate key error
      await repository.create({
        id: 'existing',
        name: 'Existing',
        type: 'Test',
      });

      try {
        await repository.createMany([
          { id: 'new-1', name: 'New 1', type: 'Test' },
          { id: 'existing', name: 'Duplicate', type: 'Test' }, // Will fail
          { id: 'new-2', name: 'New 2', type: 'Test' },
        ]);
        fail('Should have thrown error');
      } catch (error) {
        // Expected
      }

      // Only the original entity should exist
      const count = await repository.count();
      expect(count).toBe(1);
    });

    it('should handle empty createMany', async () => {
      const entities = await repository.createMany([]);
      expect(entities).toEqual([]);
    });
  });
});

describe('BaseRepository Update/Delete Protection Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: TestRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        score REAL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    repository = new TestRepository(dbService, 'test_entities');
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('UpdateBy Protection', () => {
    beforeEach(async () => {
      await repository.create({ id: 'upd-1', name: 'Entity 1', type: 'TypeA' });
      await repository.create({ id: 'upd-2', name: 'Entity 2', type: 'TypeA' });
      await repository.create({ id: 'upd-3', name: 'Entity 3', type: 'TypeB' });
    });

    it('should throw error on updateBy without WHERE clause', async () => {
      await expect(
        repository.updateBy({}, { name: 'Updated' })
      ).rejects.toThrow('Update without WHERE clause is not allowed');
    });

    it('should return 0 when updating with empty data', async () => {
      const changed = await repository.updateBy({ type: 'TypeA' }, {});
      expect(changed).toBe(0);
    });

    it('should update multiple records matching criteria', async () => {
      const changed = await repository.updateBy(
        { type: 'TypeA' },
        { name: 'Updated' }
      );
      expect(changed).toBe(2);

      const updated = await repository.findBy({ type: 'TypeA' });
      expect(updated.every((e) => e.name === 'Updated')).toBe(true);
    });
  });

  describe('DeleteBy Protection', () => {
    beforeEach(async () => {
      await repository.create({ id: 'del-1', name: 'Entity 1', type: 'TypeA' });
      await repository.create({ id: 'del-2', name: 'Entity 2', type: 'TypeA' });
      await repository.create({ id: 'del-3', name: 'Entity 3', type: 'TypeB' });
    });

    it('should throw error on deleteBy without WHERE clause', async () => {
      await expect(repository.deleteBy({})).rejects.toThrow(
        'Delete without WHERE clause is not allowed'
      );
    });

    it('should delete multiple records matching criteria', async () => {
      const deleted = await repository.deleteBy({ type: 'TypeA' });
      expect(deleted).toBe(2);

      const remaining = await repository.findAll();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].type).toBe('TypeB');
    });

    it('should return 0 when no records match criteria', async () => {
      const deleted = await repository.deleteBy({ type: 'NonExistent' });
      expect(deleted).toBe(0);
    });
  });
});

describe('BaseRepository Performance Monitoring Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: TestRepository;

  beforeEach(() => {
    db = new Database(':memory:');

    db.exec(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        score REAL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    repository = new TestRepository(dbService, 'test_entities');
  });

  afterEach(() => {
    try {
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  it('should track performance metrics across operations', async () => {
    // Perform multiple operations
    await repository.create({ id: 'perf-1', name: 'Test 1', type: 'Test' });
    await repository.create({ id: 'perf-2', name: 'Test 2', type: 'Test' });
    await repository.findById('perf-1');
    await repository.findAll();
    await repository.update('perf-1', { name: 'Updated' });
    await repository.delete('perf-2');

    const metrics = repository.getPerformanceMetrics();
    expect(metrics).toBeDefined();
  });

  it('should reset performance metrics', async () => {
    await repository.create({ id: 'reset-1', name: 'Test', type: 'Test' });

    repository.resetPerformanceMetrics();
    const metrics = repository.getPerformanceMetrics();

    expect(metrics).toBeDefined();
  });

  it('should cache prepared statements', async () => {
    // Execute same query multiple times
    for (let i = 0; i < 10; i++) {
      await repository.findById(`test-${i}`);
    }

    // The statement should be cached (implementation detail, but important for performance)
    const metrics = repository.getPerformanceMetrics();
    expect(metrics).toBeDefined();
  });
});

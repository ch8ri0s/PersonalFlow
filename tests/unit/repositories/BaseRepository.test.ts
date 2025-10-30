/**
 * BaseRepository Unit Tests
 * Tests for the base repository implementation covering:
 * - Query execution with caching
 * - WHERE clause building
 * - ORDER BY and LIMIT clause building
 * - Performance monitoring
 * - Transaction support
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
  created_at: Date;
  updated_at: Date;
  is_current: boolean;
}

// Concrete implementation for testing
class TestRepository extends BaseRepository<TestEntity, Partial<TestEntity>, Partial<TestEntity>> {
  /**
   * Synchronous create for use within transactions
   */
  createSync(data: Partial<TestEntity>): TestEntity {
    const entity: TestEntity = {
      id: data.id || 'test-id',
      name: data.name || 'Test',
      type: data.type || 'Test',
      created_at: new Date(),
      updated_at: new Date(),
      is_current: true,
    };

    const sql = `INSERT INTO test_entities (id, name, type, created_at, updated_at, is_current) VALUES (?, ?, ?, ?, ?, ?)`;
    this.executeStatement(sql, [
      entity.id,
      entity.name,
      entity.type,
      entity.created_at.toISOString(),
      entity.updated_at.toISOString(),
      entity.is_current ? 1 : 0,
    ]);

    return entity;
  }

  /**
   * Async wrapper for backwards compatibility
   */
  async create(data: Partial<TestEntity>): Promise<TestEntity> {
    return this.createSync(data);
  }

  /**
   * Batch create entities within a single atomic transaction
   * All entities will be created or none will be created (atomicity guarantee)
   */
  async createMany(data: Partial<TestEntity>[]): Promise<TestEntity[]> {
    if (data.length === 0) return [];

    // Use synchronous transactionBatch for proper atomicity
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

  async update(id: string, data: Partial<TestEntity>): Promise<TestEntity | null> {
    const fields = Object.keys(data);
    if (fields.length === 0) return this.findById(id);

    const setClause = fields.map(f => `${f} = ?`).join(', ');
    const values = Object.values(data);

    const sql = `UPDATE test_entities SET ${setClause}, updated_at = ? WHERE id = ?`;
    const result = this.executeStatement(sql, [...values, new Date().toISOString(), id]);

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
}

describe('BaseRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: TestRepository;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create test table
    db.exec(`
      CREATE TABLE test_entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        is_current INTEGER DEFAULT 1
      )
    `);

    // Create database service wrapper with transaction support
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      // Transaction method required by BaseRepository
      withTransaction: <T>(callback: () => T): T => {
        // Execute synchronous callback within better-sqlite3 transaction
        const transaction = db.transaction(() => {
          return callback();
        });
        return transaction();
      },
    } as DatabaseService;

    // Create repository instance
    repository = new TestRepository(dbService, 'test_entities');
  });

  afterEach(() => {
    try {
      // Close database - :memory: database will be automatically garbage collected
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('Query Execution with Caching', () => {
    it('should cache prepared statements', async () => {
      const entity = await repository.create({ id: 'test-1', name: 'Test Entity', type: 'Test' });

      // First query - statement should be prepared
      const result1 = await repository.findById('test-1');
      expect(result1).toBeDefined();
      expect(result1?.name).toBe('Test Entity');

      // Second query - should use cached statement
      const result2 = await repository.findById('test-1');
      expect(result2).toBeDefined();
      expect(result2?.name).toBe('Test Entity');
    });

    it('should execute queries and return multiple results', async () => {
      await repository.create({ id: 'test-1', name: 'Entity 1', type: 'Test' });
      await repository.create({ id: 'test-2', name: 'Entity 2', type: 'Test' });

      const results = await repository.findAll();
      expect(results).toHaveLength(2);
      expect(results[0].name).toBe('Entity 1');
      expect(results[1].name).toBe('Entity 2');
    });

    it('should execute single query and return one result', async () => {
      await repository.create({ id: 'test-1', name: 'Entity 1', type: 'Test' });

      const result = await repository.findById('test-1');
      expect(result).toBeDefined();
      expect(result?.name).toBe('Entity 1');
    });

    it('should return null for non-existent entity', async () => {
      const result = await repository.findById('non-existent');
      expect(result).toBeNull();
    });

    it('should clear statement cache', () => {
      repository['clearCache']();
      const cacheSize = repository['stmtCache'].size;
      expect(cacheSize).toBe(0);
    });
  });

  describe('WHERE Clause Building', () => {
    it('should build WHERE clause with single condition', () => {
      const { clause, params } = repository['buildWhereClause']({ name: 'Test' });
      expect(clause).toBe('WHERE name = ?');
      expect(params).toEqual(['Test']);
    });

    it('should build WHERE clause with multiple conditions', () => {
      const { clause, params } = repository['buildWhereClause']({ name: 'Test', type: 'Example' });
      expect(clause).toBe('WHERE name = ? AND type = ?');
      expect(params).toEqual(['Test', 'Example']);
    });

    it('should handle NULL values in WHERE clause', () => {
      const { clause, params } = repository['buildWhereClause']({ name: null });
      expect(clause).toBe('WHERE name IS NULL');
      expect(params).toEqual([]);
    });

    it('should skip undefined values in WHERE clause', () => {
      const { clause, params } = repository['buildWhereClause']({ name: 'Test', type: undefined });
      expect(clause).toBe('WHERE name = ?');
      expect(params).toEqual(['Test']);
    });

    it('should handle array values (IN clause)', () => {
      const { clause, params } = repository['buildWhereClause']({ type: ['Test', 'Example'] });
      expect(clause).toBe('WHERE type IN (?, ?)');
      expect(params).toEqual(['Test', 'Example']);
    });

    it('should return empty clause for empty criteria', () => {
      const { clause, params } = repository['buildWhereClause']({});
      expect(clause).toBe('');
      expect(params).toEqual([]);
    });
  });

  describe('ORDER BY Clause Building', () => {
    it('should build ORDER BY clause with ASC direction', () => {
      const clause = repository['buildOrderByClause']('name', 'ASC');
      expect(clause).toBe('ORDER BY name ASC');
    });

    it('should build ORDER BY clause with DESC direction', () => {
      const clause = repository['buildOrderByClause']('created_at', 'DESC');
      expect(clause).toBe('ORDER BY created_at DESC');
    });

    it('should return empty string for no column', () => {
      const clause = repository['buildOrderByClause'](undefined);
      expect(clause).toBe('');
    });

    it('should reject invalid column names to prevent SQL injection', () => {
      expect(() => {
        repository['buildOrderByClause']('name; DROP TABLE test_entities;');
      }).toThrow('Invalid ORDER BY column');
    });

    it('should allow valid column names with underscores', () => {
      const clause = repository['buildOrderByClause']('created_at');
      expect(clause).toBe('ORDER BY created_at ASC');
    });
  });

  describe('LIMIT/OFFSET Clause Building', () => {
    it('should build LIMIT clause', () => {
      const { clause, params } = repository['buildLimitClause'](10);
      expect(clause).toBe('LIMIT ?');
      expect(params).toEqual([10]);
    });

    it('should build OFFSET clause', () => {
      const { clause, params } = repository['buildLimitClause'](undefined, 5);
      expect(clause).toBe('OFFSET ?');
      expect(params).toEqual([5]);
    });

    it('should build LIMIT and OFFSET clause', () => {
      const { clause, params } = repository['buildLimitClause'](10, 5);
      expect(clause).toBe('LIMIT ? OFFSET ?');
      expect(params).toEqual([10, 5]);
    });

    it('should return empty for no limit or offset', () => {
      const { clause, params } = repository['buildLimitClause']();
      expect(clause).toBe('');
      expect(params).toEqual([]);
    });

    it('should ignore limit of 0 or negative', () => {
      const { clause, params } = repository['buildLimitClause'](0);
      expect(clause).toBe('');
      expect(params).toEqual([]);
    });
  });

  describe('CRUD Operations', () => {
    it('should create entity', async () => {
      const entity = await repository.create({
        id: 'create-test',
        name: 'Create Test',
        type: 'Test',
      });

      expect(entity.id).toBe('create-test');
      expect(entity.name).toBe('Create Test');

      const found = await repository.findById('create-test');
      expect(found).toBeDefined();
      expect(found?.name).toBe('Create Test');
    });

    it('should create multiple entities', async () => {
      const entities = await repository.createMany([
        { id: 'bulk-1', name: 'Bulk 1', type: 'Test' },
        { id: 'bulk-2', name: 'Bulk 2', type: 'Test' },
        { id: 'bulk-3', name: 'Bulk 3', type: 'Test' },
      ]);

      expect(entities).toHaveLength(3);
      expect(entities[0].name).toBe('Bulk 1');
      expect(entities[2].name).toBe('Bulk 3');

      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should update entity', async () => {
      await repository.create({ id: 'update-test', name: 'Original', type: 'Test' });

      const updated = await repository.update('update-test', { name: 'Updated' });
      expect(updated).toBeDefined();
      expect(updated?.name).toBe('Updated');
    });

    it('should delete entity', async () => {
      await repository.create({ id: 'delete-test', name: 'To Delete', type: 'Test' });

      const deleted = await repository.delete('delete-test');
      expect(deleted).toBe(true);

      const found = await repository.findById('delete-test');
      expect(found).toBeNull();
    });

    it('should return null when updating non-existent entity', async () => {
      const result = await repository.update('non-existent', { name: 'Updated' });
      expect(result).toBeNull();
    });

    it('should return false when deleting non-existent entity', async () => {
      const result = await repository.delete('non-existent');
      expect(result).toBe(false);
    });
  });

  describe('Query Methods', () => {
    beforeEach(async () => {
      await repository.create({ id: 'query-1', name: 'Alice', type: 'User' });
      await repository.create({ id: 'query-2', name: 'Bob', type: 'User' });
      await repository.create({ id: 'query-3', name: 'Charlie', type: 'Admin' });
    });

    it('should find all entities', async () => {
      const results = await repository.findAll();
      expect(results).toHaveLength(3);
    });

    it('should find all with limit', async () => {
      const results = await repository.findAll({ limit: 2 });
      expect(results).toHaveLength(2);
    });

    it('should find all with offset', async () => {
      const results = await repository.findAll({ limit: 2, offset: 1 });
      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('query-2');
    });

    it('should find all with ordering', async () => {
      const results = await repository.findAll({ orderBy: 'name', orderDirection: 'DESC' });
      expect(results[0].name).toBe('Charlie');
      expect(results[2].name).toBe('Alice');
    });

    it('should find all with WHERE clause', async () => {
      const results = await repository.findAll({ where: { type: 'User' } });
      expect(results).toHaveLength(2);
    });

    it('should find one entity', async () => {
      const result = await repository.findOne({ name: 'Alice' });
      expect(result).toBeDefined();
      expect(result?.name).toBe('Alice');
    });

    it('should return null when finding one with no match', async () => {
      const result = await repository.findOne({ name: 'NonExistent' });
      expect(result).toBeNull();
    });

    it('should find by criteria', async () => {
      const results = await repository.findBy({ type: 'User' });
      expect(results).toHaveLength(2);
    });

    it('should find by multiple IDs', async () => {
      const results = await repository.findByIds(['query-1', 'query-3']);
      expect(results).toHaveLength(2);
      expect(results.map(r => r.name).sort()).toEqual(['Alice', 'Charlie']);
    });
  });

  describe('Bulk Operations', () => {
    it('should update by criteria', async () => {
      await repository.create({ id: 'bulk-1', name: 'User 1', type: 'User' });
      await repository.create({ id: 'bulk-2', name: 'User 2', type: 'User' });
      await repository.create({ id: 'bulk-3', name: 'Admin 1', type: 'Admin' });

      const changed = await repository.updateBy({ type: 'User' }, { name: 'Updated User' });
      expect(changed).toBe(2);

      const users = await repository.findBy({ type: 'User' });
      expect(users.every(u => u.name === 'Updated User')).toBe(true);
    });

    it('should throw error when updating without WHERE clause', async () => {
      await expect(repository.updateBy({}, { name: 'Updated' })).rejects.toThrow(
        'Update without WHERE clause is not allowed'
      );
    });

    it('should delete by criteria', async () => {
      await repository.create({ id: 'del-1', name: 'User 1', type: 'User' });
      await repository.create({ id: 'del-2', name: 'User 2', type: 'User' });
      await repository.create({ id: 'del-3', name: 'Admin 1', type: 'Admin' });

      const deleted = await repository.deleteBy({ type: 'User' });
      expect(deleted).toBe(2);

      const remaining = await repository.findAll();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].type).toBe('Admin');
    });

    it('should throw error when deleting without WHERE clause', async () => {
      await expect(repository.deleteBy({})).rejects.toThrow(
        'Delete without WHERE clause is not allowed'
      );
    });
  });

  describe('Count and Exists', () => {
    beforeEach(async () => {
      await repository.create({ id: 'count-1', name: 'User 1', type: 'User' });
      await repository.create({ id: 'count-2', name: 'User 2', type: 'User' });
      await repository.create({ id: 'count-3', name: 'Admin 1', type: 'Admin' });
    });

    it('should count all entities', async () => {
      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should count with criteria', async () => {
      const count = await repository.count({ type: 'User' });
      expect(count).toBe(2);
    });

    it('should check if entity exists', async () => {
      const exists = await repository.exists('count-1');
      expect(exists).toBe(true);
    });

    it('should return false for non-existent entity', async () => {
      const exists = await repository.exists('non-existent');
      expect(exists).toBe(false);
    });
  });

  describe('Raw Queries', () => {
    beforeEach(async () => {
      await repository.create({ id: 'raw-1', name: 'Test 1', type: 'Test' });
      await repository.create({ id: 'raw-2', name: 'Test 2', type: 'Test' });
    });

    it('should execute raw query', async () => {
      const results = await repository.rawQuery<TestEntity>(
        'SELECT * FROM test_entities WHERE name LIKE ?',
        ['%Test%']
      );
      expect(results).toHaveLength(2);
    });

    it('should execute raw query for single result', async () => {
      const result = await repository.rawQueryOne<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['raw-1']
      );
      expect(result).toBeDefined();
      expect(result?.name).toBe('Test 1');
    });
  });

  describe('Transactions', () => {
    it('should execute synchronous operations in transaction', () => {
      const result = repository.transaction(() => {
        repository.createSync({ id: 'tx-1', name: 'TX 1', type: 'Test' });
        repository.createSync({ id: 'tx-2', name: 'TX 2', type: 'Test' });
        return 'success';
      });

      expect(result).toBe('success');

      // Verify both entities were created
      const entity1 = repository['executeQueryOne']<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['tx-1']
      );
      const entity2 = repository['executeQueryOne']<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['tx-2']
      );

      expect(entity1).toBeDefined();
      expect(entity1?.name).toBe('TX 1');
      expect(entity2).toBeDefined();
      expect(entity2?.name).toBe('TX 2');
    });

    it('should rollback transaction on error', () => {
      try {
        repository.transaction(() => {
          repository.createSync({ id: 'rollback-1', name: 'Test', type: 'Test' });
          throw new Error('Test error');
        });
        fail('Should have thrown error');
      } catch (error: any) {
        expect(error.message).toBe('Test error');
      }

      // Verify no entities were created due to rollback
      const result = repository['executeQueryOne']<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['rollback-1']
      );
      expect(result).toBeNull();
    });

    it('should support nested transactions with transactionBatch', async () => {
      const operations = [
        () => repository.createSync({ id: 'batch-1', name: 'Batch 1', type: 'Test' }),
        () => repository.createSync({ id: 'batch-2', name: 'Batch 2', type: 'Test' }),
        () => repository.createSync({ id: 'batch-3', name: 'Batch 3', type: 'Test' }),
      ];

      const results = repository.transactionBatch(operations);

      expect(results).toHaveLength(3);
      expect(results[0].name).toBe('Batch 1');
      expect(results[2].name).toBe('Batch 3');

      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should rollback all operations in transactionBatch on error', () => {
      const operations = [
        () => repository.createSync({ id: 'rollback-batch-1', name: 'Test 1', type: 'Test' }),
        () => {
          repository.createSync({ id: 'rollback-batch-2', name: 'Test 2', type: 'Test' });
          throw new Error('Batch error');
        },
      ];

      try {
        repository.transactionBatch(operations);
        fail('Should have thrown error');
      } catch (error: any) {
        expect(error.message).toBe('Batch error');
      }

      // Verify no entities were created
      const result1 = repository['executeQueryOne']<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['rollback-batch-1']
      );
      const result2 = repository['executeQueryOne']<TestEntity>(
        'SELECT * FROM test_entities WHERE id = ?',
        ['rollback-batch-2']
      );

      expect(result1).toBeNull();
      expect(result2).toBeNull();
    });
  });

  describe('Performance Monitoring', () => {
    it('should track performance metrics', async () => {
      await repository.create({ id: 'perf-1', name: 'Test', type: 'Test' });
      await repository.findById('perf-1');
      await repository.update('perf-1', { name: 'Updated' });

      const metrics = repository.getPerformanceMetrics();
      expect(metrics).toBeDefined();
    });

    it('should reset performance metrics', async () => {
      await repository.create({ id: 'reset-1', name: 'Test', type: 'Test' });

      repository.resetPerformanceMetrics();
      const metrics = repository.getPerformanceMetrics();
      expect(metrics).toBeDefined();
    });
  });
});

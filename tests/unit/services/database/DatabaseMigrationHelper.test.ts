/**
 * Tests for DatabaseMigrationHelper
 * Validates database migration operations for encrypted database conversion
 * Supports AC1 (encrypted database creation) via migration path
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as MigrationHelper from '../../../../src/services/database/security/helpers/DatabaseMigrationHelper';

describe('DatabaseMigrationHelper', () => {
  let mockSourceDb: any;
  let mockTargetDb: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockSourceDb = {
      prepare: vi.fn(),
      exec: vi.fn(),
      pragma: vi.fn(),
    };

    mockTargetDb = {
      prepare: vi.fn(),
      exec: vi.fn(),
      pragma: vi.fn(),
      transaction: vi.fn(),
    };
  });

  describe('getAllTables', () => {
    it('should return all non-sqlite tables', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { name: 'entities' },
          { name: 'relations' },
          { name: 'observations' },
        ]),
      });

      const tables = MigrationHelper.getAllTables(mockSourceDb);

      expect(tables).toEqual([
        { name: 'entities' },
        { name: 'relations' },
        { name: 'observations' },
      ]);
    });

    it('should exclude sqlite internal tables', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      const tables = MigrationHelper.getAllTables(mockSourceDb);

      expect(mockSourceDb.prepare).toHaveBeenCalledWith(
        expect.stringContaining("NOT LIKE 'sqlite_%'")
      );
      expect(tables).toEqual([]);
    });
  });

  describe('copyTables', () => {
    it('should copy table schema and data from source to target', () => {
      const tables = [{ name: 'entities' }];

      // Mock source: get schema
      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('sqlite_master')) {
          return {
            get: vi.fn().mockReturnValue({ sql: 'CREATE TABLE entities (id TEXT, name TEXT)' }),
          };
        }
        // SELECT * FROM entities
        return {
          all: vi.fn().mockReturnValue([
            { id: '1', name: 'John' },
            { id: '2', name: 'Jane' },
          ]),
        };
      });

      // Mock target: create table and insert
      const mockInsertStmt = { run: vi.fn() };
      mockTargetDb.prepare.mockReturnValue(mockInsertStmt);
      mockTargetDb.transaction.mockImplementation((fn: Function) => {
        return (rows: any[]) => fn(rows);
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables);

      // Should create table in target
      expect(mockTargetDb.exec).toHaveBeenCalledWith(
        'CREATE TABLE entities (id TEXT, name TEXT)'
      );
      // Should insert rows
      expect(mockInsertStmt.run).toHaveBeenCalledTimes(2);
    });

    it('should handle empty tables', () => {
      const tables = [{ name: 'empty_table' }];

      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('sqlite_master')) {
          return {
            get: vi.fn().mockReturnValue({ sql: 'CREATE TABLE empty_table (id TEXT)' }),
          };
        }
        return {
          all: vi.fn().mockReturnValue([]),
        };
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables);

      // Should create table but not attempt to insert
      expect(mockTargetDb.exec).toHaveBeenCalledWith('CREATE TABLE empty_table (id TEXT)');
      expect(mockTargetDb.transaction).not.toHaveBeenCalled();
    });

    it('should report progress during copy', () => {
      const tables = [{ name: 'entities' }, { name: 'relations' }];
      const progressCallback = vi.fn();

      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('sqlite_master')) {
          return { get: vi.fn().mockReturnValue({ sql: 'CREATE TABLE t (id TEXT)' }) };
        }
        return { all: vi.fn().mockReturnValue([]) };
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables, progressCallback);

      expect(progressCallback).toHaveBeenCalled();
      // Should report progress for each table
      const progressCalls = progressCallback.mock.calls;
      expect(progressCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('copyIndexes', () => {
    it('should copy all indexes from source to target', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { sql: 'CREATE INDEX idx_entity_type ON entities (entity_type)' },
          { sql: 'CREATE INDEX idx_relation_from ON relations (from_entity_id)' },
        ]),
      });

      MigrationHelper.copyIndexes(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).toHaveBeenCalledTimes(2);
      expect(mockTargetDb.exec).toHaveBeenCalledWith(
        'CREATE INDEX idx_entity_type ON entities (entity_type)'
      );
    });

    it('should handle databases with no indexes', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      MigrationHelper.copyIndexes(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).not.toHaveBeenCalled();
    });
  });

  describe('copyTriggers', () => {
    it('should copy all triggers from source to target', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { sql: 'CREATE TRIGGER update_timestamp AFTER UPDATE ON entities BEGIN UPDATE entities SET updated_at = datetime(); END' },
        ]),
      });

      MigrationHelper.copyTriggers(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).toHaveBeenCalledTimes(1);
    });

    it('should skip null SQL triggers', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { sql: null },
          { sql: 'CREATE TRIGGER valid_trigger AFTER INSERT ON entities BEGIN END' },
        ]),
      });

      MigrationHelper.copyTriggers(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyDatabaseIntegrity', () => {
    it('should pass when integrity check returns ok', () => {
      mockTargetDb.pragma.mockReturnValue([{ integrity_check: 'ok' }]);

      expect(() => MigrationHelper.verifyDatabaseIntegrity(mockTargetDb)).not.toThrow();
    });

    it('should throw when integrity check fails', () => {
      mockTargetDb.pragma.mockReturnValue([{ integrity_check: 'FAILED: some error' }]);

      expect(() => MigrationHelper.verifyDatabaseIntegrity(mockTargetDb)).toThrow(
        'Integrity check failed'
      );
    });
  });
});

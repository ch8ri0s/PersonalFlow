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
    it('should return all non-sqlite, non-virtual tables', () => {
      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('CREATE VIRTUAL TABLE')) {
          // Virtual tables query
          return { all: vi.fn().mockReturnValue([]) };
        }
        // All tables query
        return {
          all: vi.fn().mockReturnValue([
            { name: 'entities', sql: 'CREATE TABLE entities (id TEXT)' },
            { name: 'relations', sql: 'CREATE TABLE relations (id TEXT)' },
            {
              name: 'observations',
              sql: 'CREATE TABLE observations (id TEXT)',
            },
          ]),
        };
      });

      const tables = MigrationHelper.getAllTables(mockSourceDb);

      expect(tables).toEqual([
        { name: 'entities', sql: 'CREATE TABLE entities (id TEXT)' },
        { name: 'relations', sql: 'CREATE TABLE relations (id TEXT)' },
        { name: 'observations', sql: 'CREATE TABLE observations (id TEXT)' },
      ]);
    });

    it('should exclude virtual tables and their shadow tables', () => {
      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('CREATE VIRTUAL TABLE')) {
          return { all: vi.fn().mockReturnValue([{ name: 'entities_fts' }]) };
        }
        return {
          all: vi.fn().mockReturnValue([
            { name: 'entities', sql: 'CREATE TABLE entities (id TEXT)' },
            {
              name: 'entities_fts',
              sql: 'CREATE VIRTUAL TABLE entities_fts USING fts5(...)',
            },
            {
              name: 'entities_fts_data',
              sql: 'CREATE TABLE entities_fts_data (id INTEGER)',
            },
            {
              name: 'entities_fts_idx',
              sql: 'CREATE TABLE entities_fts_idx (segid INTEGER)',
            },
          ]),
        };
      });

      const tables = MigrationHelper.getAllTables(mockSourceDb);

      expect(tables).toEqual([
        { name: 'entities', sql: 'CREATE TABLE entities (id TEXT)' },
      ]);
    });

    it('should exclude sqlite internal tables', () => {
      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('CREATE VIRTUAL TABLE')) {
          return { all: vi.fn().mockReturnValue([]) };
        }
        return { all: vi.fn().mockReturnValue([]) };
      });

      const tables = MigrationHelper.getAllTables(mockSourceDb);

      expect(mockSourceDb.prepare).toHaveBeenCalledWith(
        expect.stringContaining("NOT LIKE 'sqlite_%'")
      );
      expect(tables).toEqual([]);
    });
  });

  describe('copyTables', () => {
    function mockSourceWithSchema(
      schemas: Record<
        string,
        {
          sql: string;
          columns: Array<{ name: string; hidden: number }>;
          rows: any[];
        }
      >
    ) {
      mockSourceDb.prepare.mockImplementation((sql: string) => {
        if (sql.includes('sqlite_master')) {
          return {
            get: vi.fn().mockImplementation((tableName: string) => {
              const schema = schemas[tableName];
              return schema ? { sql: schema.sql } : undefined;
            }),
          };
        }
        if (sql.includes('pragma_table_xinfo')) {
          // Uses validated quoted identifier: pragma_table_xinfo("tableName")
          const pragmaMatch = sql.match(/pragma_table_xinfo\("(\w+)"\)/);
          const pragmaTable = pragmaMatch?.[1] || '';
          return {
            all: vi.fn().mockReturnValue(schemas[pragmaTable]?.columns || []),
          };
        }
        // SELECT columns FROM "table" (quoted identifiers)
        const tableMatch = sql.match(/FROM "(\w+)"/);
        const tableName = tableMatch?.[1] || '';
        return { all: vi.fn().mockReturnValue(schemas[tableName]?.rows || []) };
      });
    }

    it('should copy table schema and data from source to target', () => {
      const tables = [{ name: 'entities' }];

      mockSourceWithSchema({
        entities: {
          sql: 'CREATE TABLE entities (id TEXT, name TEXT)',
          columns: [
            { name: 'id', hidden: 0 },
            { name: 'name', hidden: 0 },
          ],
          rows: [
            { id: '1', name: 'John' },
            { id: '2', name: 'Jane' },
          ],
        },
      });

      const mockInsertStmt = { run: vi.fn() };
      mockTargetDb.prepare.mockReturnValue(mockInsertStmt);
      mockTargetDb.transaction.mockImplementation((fn: Function) => {
        return (rows: any[]) => fn(rows);
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables);

      expect(mockTargetDb.exec).toHaveBeenCalledWith(
        'CREATE TABLE entities (id TEXT, name TEXT)'
      );
      expect(mockInsertStmt.run).toHaveBeenCalledTimes(2);
    });

    it('should skip generated columns during data copy', () => {
      const tables = [{ name: 'entities' }];

      mockSourceWithSchema({
        entities: {
          sql: 'CREATE TABLE entities (id TEXT, name TEXT, email_extracted TEXT GENERATED ALWAYS AS (...))',
          columns: [
            { name: 'id', hidden: 0 },
            { name: 'name', hidden: 0 },
            { name: 'email_extracted', hidden: 2 },
          ],
          rows: [{ id: '1', name: 'John' }],
        },
      });

      const mockInsertStmt = { run: vi.fn() };
      mockTargetDb.prepare.mockReturnValue(mockInsertStmt);
      mockTargetDb.transaction.mockImplementation((fn: Function) => {
        return (rows: any[]) => fn(rows);
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables);

      // Should use only non-generated columns in INSERT (with quoted identifiers)
      expect(mockTargetDb.prepare).toHaveBeenCalledWith(
        'INSERT INTO "entities" ("id","name") VALUES (?,?)'
      );
    });

    it('should handle empty tables', () => {
      const tables = [{ name: 'empty_table' }];

      mockSourceWithSchema({
        empty_table: {
          sql: 'CREATE TABLE empty_table (id TEXT)',
          columns: [{ name: 'id', hidden: 0 }],
          rows: [],
        },
      });

      MigrationHelper.copyTables(mockSourceDb, mockTargetDb, tables);

      expect(mockTargetDb.exec).toHaveBeenCalledWith(
        'CREATE TABLE empty_table (id TEXT)'
      );
      expect(mockTargetDb.transaction).not.toHaveBeenCalled();
    });

    it('should report progress during copy', () => {
      const tables = [{ name: 'entities' }, { name: 'relations' }];
      const progressCallback = vi.fn();

      mockSourceWithSchema({
        entities: {
          sql: 'CREATE TABLE entities (id TEXT)',
          columns: [{ name: 'id', hidden: 0 }],
          rows: [],
        },
        relations: {
          sql: 'CREATE TABLE relations (id TEXT)',
          columns: [{ name: 'id', hidden: 0 }],
          rows: [],
        },
      });

      MigrationHelper.copyTables(
        mockSourceDb,
        mockTargetDb,
        tables,
        progressCallback
      );

      expect(progressCallback).toHaveBeenCalled();
      const progressCalls = progressCallback.mock.calls;
      expect(progressCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('copyIndexes', () => {
    it('should copy all indexes from source to target', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi
          .fn()
          .mockReturnValue([
            { sql: 'CREATE INDEX idx_entity_type ON entities (entity_type)' },
            {
              sql: 'CREATE INDEX idx_relation_from ON relations (from_entity_id)',
            },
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
        all: vi
          .fn()
          .mockReturnValue([
            {
              sql: 'CREATE TRIGGER update_timestamp AFTER UPDATE ON entities BEGIN UPDATE entities SET updated_at = datetime(); END',
            },
          ]),
      });

      MigrationHelper.copyTriggers(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).toHaveBeenCalledTimes(1);
    });

    it('should skip null SQL triggers', () => {
      mockSourceDb.prepare.mockReturnValue({
        all: vi
          .fn()
          .mockReturnValue([
            { sql: null },
            {
              sql: 'CREATE TRIGGER valid_trigger AFTER INSERT ON entities BEGIN END',
            },
          ]),
      });

      MigrationHelper.copyTriggers(mockSourceDb, mockTargetDb);

      expect(mockTargetDb.exec).toHaveBeenCalledTimes(1);
    });
  });

  describe('verifyDatabaseIntegrity', () => {
    it('should pass when integrity check returns ok', () => {
      mockTargetDb.pragma.mockReturnValue([{ integrity_check: 'ok' }]);

      expect(() =>
        MigrationHelper.verifyDatabaseIntegrity(mockTargetDb)
      ).not.toThrow();
    });

    it('should throw when integrity check fails', () => {
      mockTargetDb.pragma.mockReturnValue([
        { integrity_check: 'FAILED: some error' },
      ]);

      expect(() =>
        MigrationHelper.verifyDatabaseIntegrity(mockTargetDb)
      ).toThrow('Integrity check failed');
    });
  });
});

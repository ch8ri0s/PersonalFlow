/**
 * Migration Validator Test Suite
 *
 * Tests database migration security validation including:
 * - Table name whitelisting
 * - SQL injection prevention
 * - Dangerous operation detection
 * - Schema consistency checks
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { MigrationValidator } from '../../src/services/security/MigrationValidator';
import { Database } from 'better-sqlite3';
import * as fs from 'fs';

// Mock dependencies
vi.mock('fs');
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('MigrationValidator', () => {
  let validator: MigrationValidator;
  let mockDb: any;

  beforeEach(() => {
    // Reset singleton
    (MigrationValidator as any).instance = null;
    validator = MigrationValidator.getInstance();

    // Mock database
    mockDb = {
      prepare: vi.fn().mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null)
      })
    };

    vi.clearAllMocks();
  });

  describe('SQL Statement Validation', () => {
    it('should allow valid CREATE TABLE statements', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE IF NOT EXISTS entities (
              id TEXT PRIMARY KEY,
              type TEXT NOT NULL,
              name TEXT NOT NULL
            );
          \`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.errors).toHaveLength(0);
      expect(result.data?.securityIssues).toHaveLength(0);
    });

    it('should block unauthorized table access', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE unauthorized_table (
              id TEXT PRIMARY KEY
            );
          \`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors.some(e => e.includes('unauthorized_table'))).toBe(true);
    });

    it('should detect SQL injection patterns', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            SELECT * FROM users WHERE id = 1 UNION SELECT * FROM passwords; --
          \`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.securityIssues.length).toBeGreaterThan(0);
    });

    it('should block dangerous operations', async () => {
      const dangerousCases = [
        'DROP DATABASE test;',
        'TRUNCATE TABLE users;',
        'PRAGMA temp.load_extension = "malicious";',
        'SELECT load_extension("evil.so");'
      ];

      for (const dangerous of dangerousCases) {
        const migrationContent = `
          export async function up(db: Database): Promise<void> {
            db.exec(\`${dangerous}\`);
          }
        `;

        const result = await validator.validateMigrationContent(migrationContent);

        expect(result.success).toBe(true);
        expect(result.data?.valid).toBe(false);
        expect(result.data?.securityIssues.length).toBeGreaterThan(0);
      }
    });

    it('should allow whitelisted table patterns', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE migration_temp_backup (
              id TEXT PRIMARY KEY
            );
            CREATE INDEX idx_entities_type ON entities(type);
            CREATE VIEW view_contact_summary AS SELECT * FROM contacts;
          \`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
    });

    it('should detect hex literals and encoding tricks', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            INSERT INTO entities (id) VALUES (CHAR(65));
            UPDATE entities SET data = 0x48656c6c6f;
          \`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.securityIssues.length).toBeGreaterThan(0);
    });
  });

  describe('TypeScript Content Validation', () => {
    it('should detect dangerous Node.js imports', async () => {
      const migrationContent = `
        import { exec } from 'child_process';
        import fs from 'fs-extra';

        export async function up(db: Database): Promise<void> {
          exec('rm -rf /');
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.securityIssues.some(s => s.includes('child_process'))).toBe(true);
      expect(result.data?.securityIssues.some(s => s.includes('fs-extra'))).toBe(true);
    });

    it('should detect dynamic code execution', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          eval('malicious code');
          new Function('return malicious')();
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.securityIssues.some(s => s.includes('Dynamic code execution'))).toBe(true);
    });

    it('should detect unauthorized file system operations', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          fs.unlink('/etc/passwd');
          fs.writeFile('backdoor.js', 'malicious');
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.securityIssues.some(s => s.includes('file system operations'))).toBe(true);
    });

    it('should allow safe TypeScript code', async () => {
      const migrationContent = `
        import { Database } from 'better-sqlite3';

        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE contacts (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL
            );
          \`);

          console.log('Migration completed');
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.securityIssues).toHaveLength(0);
    });
  });

  describe('File Validation', () => {
    it('should validate existing migration files', async () => {
      const filePath = '/path/to/migration.ts';
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`CREATE TABLE entities (id TEXT PRIMARY KEY);\`);
        }
      `;

      (fs.existsSync as Mock).mockReturnValue(true);
      (fs.readFileSync as Mock).mockReturnValue(migrationContent);

      const result = await validator.validateMigrationFile(filePath);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
    });

    it('should handle non-existent files', async () => {
      (fs.existsSync as Mock).mockReturnValue(false);

      const result = await validator.validateMigrationFile('/nonexistent.ts');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Migration file not found');
    });

    it('should handle file read errors', async () => {
      (fs.existsSync as Mock).mockReturnValue(true);
      (fs.readFileSync as Mock).mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const result = await validator.validateMigrationFile('/protected.ts');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to validate migration');
    });
  });

  describe('Schema Validation', () => {
    it('should detect table creation conflicts', async () => {
      mockDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { name: 'entities' },
          { name: 'relations' }
        ])
      });

      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`CREATE TABLE entities (id TEXT);\`);
        }
      `;

      const result = await validator.validateAgainstSchema(mockDb, migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.errors.some(e => e.includes('already exists'))).toBe(true);
    });

    it('should allow CREATE TABLE IF NOT EXISTS', async () => {
      mockDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ name: 'entities' }])
      });

      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`CREATE TABLE IF NOT EXISTS entities (id TEXT);\`);
        }
      `;

      const result = await validator.validateAgainstSchema(mockDb, migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.errors).toHaveLength(0);
    });

    it('should warn about missing referenced tables', async () => {
      mockDb.prepare
        .mockReturnValueOnce({
          all: vi.fn().mockReturnValue([{ name: 'entities' }])
        })
        .mockReturnValueOnce({
          get: vi.fn().mockReturnValue(null) // Referenced table doesn't exist
        });

      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE relations (
              id TEXT PRIMARY KEY,
              entity_id TEXT REFERENCES missing_table(id)
            );
          \`);
        }
      `;

      const result = await validator.validateAgainstSchema(mockDb, migrationContent);

      expect(result.success).toBe(true);
      expect(result.data?.warnings.some(w => w.includes('missing_table'))).toBe(true);
    });
  });

  describe('Pre-execution Security Check', () => {
    it('should pass valid migrations', async () => {
      mockDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null)
      });

      const validMigration = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`CREATE TABLE contacts (id TEXT PRIMARY KEY);\`);
        }
      `;

      const result = await validator.preExecutionCheck(
        mockDb,
        'valid-migration',
        validMigration
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should reject invalid migrations', async () => {
      const invalidMigration = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`DROP DATABASE malicious;\`);
        }
      `;

      const result = await validator.preExecutionCheck(
        mockDb,
        'invalid-migration',
        invalidMigration
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('security validation');
    });

    it('should reject migrations with schema conflicts', async () => {
      mockDb.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ name: 'contacts' }])
      });

      const conflictingMigration = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`CREATE TABLE contacts (id TEXT);\`);
        }
      `;

      const result = await validator.preExecutionCheck(
        mockDb,
        'conflicting-migration',
        conflictingMigration
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('conflicts with existing schema');
    });
  });

  describe('Table Name Extraction', () => {
    it('should extract table names from various SQL operations', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`
            CREATE TABLE new_table (id TEXT);
            ALTER TABLE existing_table ADD COLUMN name TEXT;
            INSERT INTO data_table VALUES (1, 'test');
            UPDATE config_table SET value = 'new';
            DELETE FROM temp_table WHERE id = 1;
            SELECT * FROM query_table;
          \`);
        }
      `;

      // This tests the internal table extraction logic
      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);

      // Should detect unauthorized table access for all non-whitelisted tables
      const unauthorizedTables = [
        'new_table', 'existing_table', 'data_table',
        'config_table', 'temp_table', 'query_table'
      ];

      for (const table of unauthorizedTables) {
        expect(result.data?.errors.some(e => e.includes(table))).toBe(true);
      }
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty migration content', async () => {
      const result = await validator.validateMigrationContent('');

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.errors).toHaveLength(0);
    });

    it('should handle malformed SQL', async () => {
      const migrationContent = `
        export async function up(db: Database): Promise<void> {
          db.exec(\`INVALID SQL SYNTAX HERE;;;\`);
        }
      `;

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(true);
      // Should still validate structure even if SQL is malformed
      expect(result.data?.valid).toBeDefined();
    });

    it('should handle validation system errors gracefully', async () => {
      const migrationContent = 'valid content';

      // Mock internal method to throw
      vi.spyOn(validator as any, 'extractSQLStatements').mockImplementation(() => {
        throw new Error('Internal error');
      });

      const result = await validator.validateMigrationContent(migrationContent);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });
  });

  describe('Configuration', () => {
    it('should use custom security configuration', () => {
      const customConfig = {
        allowedTables: ['custom_table'],
        allowedOperations: ['SELECT'],
        forbiddenPatterns: [/custom_pattern/i],
        requireExplicitTableNames: true
      };

      const customValidator = MigrationValidator.getInstance(customConfig);

      // Reset singleton for custom config
      (MigrationValidator as any).instance = null;
      const newValidator = MigrationValidator.getInstance(customConfig);

      expect(newValidator).toBeDefined();
    });
  });
});
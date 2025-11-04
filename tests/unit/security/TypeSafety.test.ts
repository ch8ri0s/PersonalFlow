/**
 * TDD Tests for Type Safety Violations
 * These tests are written FIRST and should FAIL
 *
 * Issue: CODE_QUALITY_REVIEW_2025-11-04.md - Section 5: Type Safety Violations
 *
 * Problems to fix:
 * 1. connectorHandlers.ts:126 - Double type assertion (as any as Type)
 * 2. EntityService.ts:264 - Type assertion to access nested property
 * 3. OpikService.ts:83 - Type assertion to access db property
 * 4. Excessive use of 'as any' throughout codebase (47 occurrences)
 *
 * Solution: Use type guards instead of assertions
 */

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Unmock fs for these tests - we need real file reads
vi.unmock('fs');

/**
 * Test Suite 1: Code Analysis - No 'as any' Type Assertions
 *
 * These tests scan actual source files for type safety violations
 */
describe('Type Safety - Source Code Analysis', () => {
  const projectRoot = join(__dirname, '../../../');

  it('should not have double type assertion in connectorHandlers.ts', () => {
    const filePath = join(
      projectRoot,
      'src/electron/handlers/migrated/connectorHandlers.ts'
    );
    const content = readFileSync(filePath, 'utf-8');

    // This pattern should NOT exist: 'as any as SomeType'
    const doubleAssertionPattern = /as\s+any\s+as\s+/g;
    const matches = content.match(doubleAssertionPattern);

    if (matches) {
      const lines = content.split('\n');
      const violationLines: string[] = [];
      lines.forEach((line, idx) => {
        if (doubleAssertionPattern.test(line)) {
          violationLines.push(`Line ${idx + 1}: ${line.trim()}`);
        }
      });

      expect(
        matches,
        `Found ${matches.length} double type assertions 'as any as Type' in connectorHandlers.ts:\n${violationLines.join('\n')}`
      ).toBeNull();
    }
  });

  it('should not have type assertion to access db in EntityService.ts', () => {
    const filePath = join(projectRoot, 'src/services/kg/EntityService.ts');
    const content = readFileSync(filePath, 'utf-8');

    // This pattern should NOT exist: (this.db as any).db
    const dbAssertionPattern = /\(this\.db\s+as\s+any\)\.db/g;
    const matches = content.match(dbAssertionPattern);

    if (matches) {
      const lines = content.split('\n');
      const violationLines: string[] = [];
      lines.forEach((line, idx) => {
        if (dbAssertionPattern.test(line)) {
          violationLines.push(`Line ${idx + 1}: ${line.trim()}`);
        }
      });

      expect(
        matches,
        `Found ${matches.length} type assertions '(this.db as any).db' in EntityService.ts:\n${violationLines.join('\n')}`
      ).toBeNull();
    }
  });

  it('should not have type assertion to access db in OpikService.ts', () => {
    const filePath = join(
      projectRoot,
      'src/services/kg/integrations/OpikService.ts'
    );
    const content = readFileSync(filePath, 'utf-8');

    // This pattern should NOT exist: (entityService as any).db
    const serviceAssertionPattern = /\(entityService\s+as\s+any\)\.db/g;
    const matches = content.match(serviceAssertionPattern);

    if (matches) {
      const lines = content.split('\n');
      const violationLines: string[] = [];
      lines.forEach((line, idx) => {
        if (serviceAssertionPattern.test(line)) {
          violationLines.push(`Line ${idx + 1}: ${line.trim()}`);
        }
      });

      expect(
        matches,
        `Found ${matches.length} type assertions '(entityService as any).db' in OpikService.ts:\n${violationLines.join('\n')}`
      ).toBeNull();
    }
  });

  it('should not have excessive as any casts in core service files', () => {
    const serviceFiles = [
      'src/services/kg/EntityService.ts',
      'src/services/kg/RelationshipService.ts',
      'src/services/kg/SearchService.ts',
      'src/services/kg/integrations/OpikService.ts',
      'src/services/kg/integrations/GmailService.ts',
      'src/services/kg/integrations/LinkedInService.ts',
    ];

    const violations: { file: string; count: number; lines: string[] }[] = [];

    serviceFiles.forEach((file) => {
      const filePath = join(projectRoot, file);
      try {
        const content = readFileSync(filePath, 'utf-8');
        const asAnyPattern = /\bas\s+any\b/g;
        const matches = content.match(asAnyPattern);

        if (matches && matches.length > 2) {
          // Allow up to 2 'as any' per file
          const lines = content.split('\n');
          const violationLines: string[] = [];
          lines.forEach((line, idx) => {
            if (/\bas\s+any\b/.test(line)) {
              violationLines.push(`  Line ${idx + 1}: ${line.trim()}`);
            }
          });

          violations.push({
            file,
            count: matches.length,
            lines: violationLines,
          });
        }
      } catch (error) {
        // File might not exist, skip
      }
    });

    if (violations.length > 0) {
      const report = violations
        .map(
          (v) =>
            `\n${v.file} has ${v.count} 'as any' casts (max 2 allowed):\n${v.lines.join('\n')}`
        )
        .join('\n');

      expect(
        violations.length,
        `Found excessive 'as any' type casts in ${violations.length} files:${report}`
      ).toBe(0);
    }
  });

  it('should not have excessive as any casts in IPC handlers', () => {
    const handlerFiles = [
      'src/electron/handlers/migrated/connectorHandlers.ts',
      'src/electron/handlers/migrated/entityHandlers.ts',
      'src/electron/handlers/migrated/relationHandlers.ts',
      'src/electron/handlers/migrated/searchHandlers.ts',
    ];

    const violations: { file: string; count: number; lines: string[] }[] = [];

    handlerFiles.forEach((file) => {
      const filePath = join(projectRoot, file);
      try {
        const content = readFileSync(filePath, 'utf-8');
        const asAnyPattern = /\bas\s+any\b/g;
        const matches = content.match(asAnyPattern);

        if (matches && matches.length > 2) {
          // Allow up to 2 'as any' per handler file
          const lines = content.split('\n');
          const violationLines: string[] = [];
          lines.forEach((line, idx) => {
            if (/\bas\s+any\b/.test(line)) {
              violationLines.push(`  Line ${idx + 1}: ${line.trim()}`);
            }
          });

          violations.push({
            file,
            count: matches.length,
            lines: violationLines,
          });
        }
      } catch (error) {
        // File might not exist, skip
      }
    });

    if (violations.length > 0) {
      const report = violations
        .map(
          (v) =>
            `\n${v.file} has ${v.count} 'as any' casts (max 2 allowed):\n${v.lines.join('\n')}`
        )
        .join('\n');

      expect(
        violations.length,
        `Found excessive 'as any' type casts in ${violations.length} handler files:${report}`
      ).toBe(0);
    }
  });
});

/**
 * Test Suite 2: Type Guard Functions Must Exist
 *
 * These tests verify that type guard utility functions exist
 */
describe('Type Safety - Type Guard Utilities', () => {
  it('should have isDatabaseService type guard in utils', () => {
    const filePath = join(
      __dirname,
      '../../../src/utils/typeGuards.ts'
    );

    // This will fail until typeGuards.ts exists with isDatabaseService
    expect(() => {
      const content = readFileSync(filePath, 'utf-8');
      expect(content).toContain('isDatabaseService');
      expect(content).toContain('value is DatabaseService');
    }).not.toThrow();
  });

  it('should have isSqliteDatabase type guard in utils', () => {
    const filePath = join(
      __dirname,
      '../../../src/utils/typeGuards.ts'
    );

    // This will fail until typeGuards.ts exists with isSqliteDatabase
    expect(() => {
      const content = readFileSync(filePath, 'utf-8');
      expect(content).toContain('isSqliteDatabase');
      expect(content).toContain('value is');
    }).not.toThrow();
  });

  it('should have isValidConnectorConfig type guard in connectors', () => {
    const filePath = join(
      __dirname,
      '../../../src/services/kg/integrations/connectors/typeGuards.ts'
    );

    // This will fail until connector typeGuards.ts exists
    expect(() => {
      const content = readFileSync(filePath, 'utf-8');
      expect(content).toContain('isValidConnectorConfig');
      expect(content).toContain('value is ConnectorConfig');
    }).not.toThrow();
  });
});

/**
 * Test Suite 3: DatabaseService Interface Must Be Properly Typed
 *
 * These tests verify interfaces expose proper types
 */
describe('Type Safety - Service Interfaces', () => {
  it('should have DatabaseService interface with properly typed db property', () => {
    const filePath = join(
      __dirname,
      '../../../src/types/serviceManager.ts'
    );
    const content = readFileSync(filePath, 'utf-8');

    // DatabaseService should expose db property as BetterSqlite3.Database
    expect(content).toContain('interface DatabaseService');

    // Should NOT require type assertion to access db
    // db property should be typed, not 'any'
    const hasDbProperty =
      content.includes('db:') || content.includes('readonly db:');
    expect(
      hasDbProperty,
      'DatabaseService interface must have properly typed db property'
    ).toBe(true);
  });

  it('should have BaseService expose database access without type assertion', () => {
    const filePath = join(__dirname, '../../../src/services/BaseService.ts');
    const content = readFileSync(filePath, 'utf-8');

    // Should have protected db property
    expect(content).toContain('class BaseService');

    // Should NOT use (this.db as any).db pattern
    const hasTypeAssertion = content.includes('(this.db as any)');
    expect(
      hasTypeAssertion,
      'BaseService should not use type assertions to access db'
    ).toBe(false);
  });

  it('should have EntityService with typed prepare method, not any', () => {
    const filePath = join(__dirname, '../../../src/services/kg/EntityService.ts');
    const content = readFileSync(filePath, 'utf-8');

    // Find prepare method
    const prepareMethodRegex = /private\s+prepare\s*\([^)]*\)\s*:\s*any/;
    const hasAnyReturnType = prepareMethodRegex.test(content);

    expect(
      hasAnyReturnType,
      'EntityService.prepare() should return typed Statement, not any'
    ).toBe(false);
  });
});

/**
 * Test Suite 4: SecureConfigService Must Accept Proper Types
 *
 * Test that SecureConfigService constructor doesn't require type assertion
 */
describe('Type Safety - SecureConfigService', () => {
  it('should accept DatabaseService directly without type assertion', () => {
    const filePath = join(
      __dirname,
      '../../../src/services/kg/integrations/OpikService.ts'
    );
    const content = readFileSync(filePath, 'utf-8');

    // Should NOT have: new SecureConfigService((entityService as any).db)
    const hasTypeAssertion = content.includes(
      'new SecureConfigService((entityService as any)'
    );

    expect(
      hasTypeAssertion,
      'OpikService should not use type assertion when creating SecureConfigService'
    ).toBe(false);
  });

  it('should have SecureConfigService constructor accept DatabaseService', () => {
    const filePath = join(
      __dirname,
      '../../../src/services/SecureConfigService.ts'
    );
    const content = readFileSync(filePath, 'utf-8');

    // Constructor should accept DatabaseService type
    expect(content).toContain('constructor');

    // Should accept proper type, not require (service as any).db
    const constructorRegex = /constructor\s*\([^)]*db[^)]*\)/;
    expect(constructorRegex.test(content)).toBe(true);
  });
});

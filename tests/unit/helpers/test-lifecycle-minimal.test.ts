/**
 * Minimal test of actual database lifecycle helper
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports
import { vi, describe, it, expect } from 'vitest';
vi.unmock('better-sqlite3');

import { useTestDatabase } from '../../helpers/test-lifecycle';

// @vitest-environment node

describe('Minimal Database Test', () => {
  const { getDb, getService } = useTestDatabase();

  it('should provide database', () => {
    const db = getDb();
    expect(db).toBeDefined();
    expect(db.instance).toBeDefined();
  });

  it('should provide database service', () => {
    const service = getService();
    expect(service).toBeDefined();
    expect(service.db).toBeDefined();
  });

  it('should execute query', () => {
    const db = getDb();
    const result = db.instance.prepare('SELECT 1 as value').get() as { value: number };
    expect(result.value).toBe(1);
  });
});

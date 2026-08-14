/**
 * Tests for ScanSkipCache (cross-source dedup)
 * Story 5.9 Task 3: Generalize ScanSkipCache
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
  logError: vi.fn(),
}));

import { ScanSkipCache } from '../../../../../src/services/kg/integrations/scanning/ScanSkipCache';

function createMockEntityService() {
  return {
    queryEntities: vi.fn().mockResolvedValue({ success: true, data: { entities: [] } }),
  };
}

function createMockSuggestionRepo() {
  return {
    findWithOptions: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
  };
}

function createMockDbService() {
  const mockStmt = { run: vi.fn(), all: vi.fn().mockReturnValue([]), get: vi.fn() };
  return {
    prepare: vi.fn().mockReturnValue(mockStmt),
    db: { prepare: vi.fn().mockReturnValue(mockStmt) },
  };
}

function createCache(overrides?: {
  entityService?: any;
  suggestionRepository?: any;
  dbService?: any;
}) {
  return new ScanSkipCache({
    entityService: overrides?.entityService ?? createMockEntityService(),
    suggestionRepository: overrides?.suggestionRepository ?? null,
    dbService: overrides?.dbService ?? null,
  });
}

describe('ScanSkipCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('build()', () => {
    it('clears previous cache before rebuild', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();

      const cache = createCache({ entityService, dbService });

      // First build adds some data
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ address: 'old@test.com' }]),
        get: vi.fn(),
        run: vi.fn(),
      });
      await cache.build();
      expect(cache.size).toBeGreaterThan(0);

      // Second build should clear and rebuild
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn(),
        run: vi.fn(),
      });
      await cache.build();
      expect(cache.size).toBe(0);
    });

    it('loads KG contact emails via SQL', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          { address: 'alice@example.com' },
          { address: 'bob@example.com' },
        ]),
        get: vi.fn(),
        run: vi.fn(),
      });

      const cache = createCache({ entityService, dbService });
      await cache.build();

      expect(cache.getSkipReason('alice@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('bob@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('unknown@example.com')).toBeNull();
    });

    it('uses correct SQL column names (type, not entity_type)', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn(),
        run: vi.fn(),
      });

      const cache = createCache({ entityService, dbService });
      await cache.build();

      // Capture the SQL string passed to prepare()
      const sqlString = (dbService.prepare as any).mock.calls[0]?.[0];
      expect(sqlString).toBeDefined();
      expect(sqlString).toContain('e.type');
      expect(sqlString).toContain('c.type');
      expect(sqlString).not.toContain('entity_type');
    });

    it('loads pending suggestions from ALL sources (no sourceContext filter)', async () => {
      const entityService = createMockEntityService();
      const repo = createMockSuggestionRepo();
      repo.findWithOptions.mockResolvedValue([
        { payload: { email: 'gmail@example.com' } },
        { payload: { email: 'outlook@example.com' } },
      ]);

      const cache = createCache({ entityService, suggestionRepository: repo });
      await cache.build();

      // Verify no sourceContext was passed
      expect(repo.findWithOptions).toHaveBeenCalledWith({
        status: 'pending',
        suggestionType: 'contact',
        limit: 100000,
      });

      expect(cache.getSkipReason('gmail@example.com')).toBe('pending_suggestion');
      expect(cache.getSkipReason('outlook@example.com')).toBe('pending_suggestion');
    });

    it('loads blocklist entries', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();

      // SQL query for KG emails returns empty
      const kgStmt = { all: vi.fn().mockReturnValue([]), get: vi.fn(), run: vi.fn() };
      // Blocklist query returns entries
      const blStmt = {
        all: vi.fn().mockReturnValue([{ email: 'spam@test.com' }]),
        get: vi.fn(),
        run: vi.fn(),
      };
      dbService.prepare
        .mockReturnValueOnce(kgStmt) // KG emails query
        .mockReturnValueOnce(blStmt); // Blocklist query

      const cache = createCache({ entityService, dbService });
      await cache.build();

      expect(cache.getSkipReason('spam@test.com')).toBe('blocklist');
    });

    it('handles missing dependencies gracefully', async () => {
      const entityService = createMockEntityService();
      const cache = createCache({ entityService });
      await cache.build();
      expect(cache.size).toBe(0);
    });

    it('handles SQL query errors gracefully', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();
      dbService.prepare.mockImplementation(() => {
        throw new Error('SQL error');
      });

      const cache = createCache({ entityService, dbService });
      // Should not throw
      await cache.build();
      expect(cache.size).toBe(0);
    });
  });

  describe('getSkipReason()', () => {
    it('is case-insensitive', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ address: 'Alice@Example.COM' }]),
        get: vi.fn(),
        run: vi.fn(),
      });

      const cache = createCache({ entityService, dbService });
      await cache.build();

      expect(cache.getSkipReason('alice@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('ALICE@EXAMPLE.COM')).toBe('kg_contact');
    });
  });

  describe('clear()', () => {
    it('empties the cache', async () => {
      const entityService = createMockEntityService();
      const dbService = createMockDbService();
      dbService.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ address: 'a@t.com' }]),
        get: vi.fn(),
        run: vi.fn(),
      });

      const cache = createCache({ entityService, dbService });
      await cache.build();
      expect(cache.size).toBeGreaterThan(0);

      cache.clear();
      expect(cache.size).toBe(0);
    });
  });
});

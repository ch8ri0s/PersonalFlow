import { describe, it, expect, vi } from 'vitest';
import { runStatus } from '../../../../src/cli/commands/status';

describe('runStatus', () => {
  const mockServices = {
    // Canonical IDatabaseAccess seam: runStatus now calls services.db.get(sql)
    // instead of reaching through to the raw better-sqlite3 handle.
    db: {
      get: vi
        .fn()
        .mockResolvedValueOnce({ count: 16482 }) // entities
        .mockResolvedValueOnce({ count: 8291 }), // relations
    },
    settingsService: {},
    entityService: {},
    relationshipService: {},
    searchService: {},
    noteFileService: {},
    contactWorkflowService: {},
    duplicateDetectionService: {},
    entityMergeService: {},
    repositoryManager: {},
    transactionManager: {},
  } as any;

  it('returns entity and relation counts', async () => {
    const result = await runStatus(mockServices, 'standalone', '/path/to/db');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.entities).toBe(16482);
      expect(result.data.relations).toBe(8291);
      expect(result.data.mode).toBe('standalone');
      expect(result.data.db_path).toBe('/path/to/db');
      expect(result.data.version).toBeDefined();
    }
  });

  it('returns 0 counts on DB error', async () => {
    const brokenServices = {
      ...mockServices,
      db: {
        db: {
          prepare: vi.fn().mockImplementation(() => {
            throw new Error('DB error');
          }),
        },
      },
    } as any;

    const result = await runStatus(brokenServices, 'standalone', '/path/to/db');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.entities).toBe(0);
      expect(result.data.relations).toBe(0);
    }
  });
});

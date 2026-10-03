// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 Task 7.1 — `getSyncStates()` truthful readout.
 *
 * The engine (Story 53.6) never writes `apple_sync_state` any more, so
 * `getSyncStates()` must be backed by the engine's own state
 * (`contact_source_records` + `sync_conflicts`), not the legacy repo.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  getSyncStates,
  resetAllImports,
  type SyncStateOperationsDeps,
} from '../../../../../../src/plugins/apple-contacts/services/appleContactsSync/SyncStateOperations';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

function baseDeps(
  overrides: Partial<SyncStateOperationsDeps> = {}
): SyncStateOperationsDeps {
  return {
    entityService: {
      getEntitiesByIds: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any,
    relationshipService: {} as any,
    transactionManager: {} as any,
    syncStateRepo: {} as any,
    ...overrides,
  };
}

function fakeSourceRepo(
  records: Array<{
    entityId: string;
    connector?: string;
    remoteId?: string | null;
  }>
) {
  const rows = records.map((record) => ({
    connector: 'apple',
    remoteId: record.remoteId ?? null,
    ...record,
  }));
  return {
    getBySourceConnector: vi.fn((connector: string) =>
      rows.filter((row) => row.connector === connector)
    ),
    getByEntity: vi.fn((entityId: string) =>
      rows.filter((row) => row.entityId === entityId)
    ),
    deleteBySourceConnector: vi.fn(),
  };
}

describe('SyncStateOperations.getSyncStates (Story 53.7 Task 7.1)', () => {
  it('returns an empty list when the engine composition is not wired (no sourceRecordRepo)', async () => {
    const result = await getSyncStates(baseDeps());

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });

  it('builds sync states from contact_source_records, resolving contact_name via getEntitiesByIds', async () => {
    const getEntitiesByIds = vi.fn().mockResolvedValue({
      success: true,
      data: [{ id: 'contact-1', name: 'Jane Doe' }],
    });
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-1',
          entityId: 'contact-1',
          connector: 'apple',
          remoteId: 'APPLE-1',
          payload: {},
          provenance: {},
          observedAt: 1000,
          createdAt: 1000,
          updatedAt: 1_700_000_000_000,
        },
      ]),
    };
    const syncConflictRepo = { listOpen: vi.fn().mockReturnValue([]) };

    const result = await getSyncStates(
      baseDeps({
        entityService: { getEntitiesByIds } as any,
        sourceRecordRepo: sourceRecordRepo as any,
        syncConflictRepo,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual([
      {
        id: 'src-1',
        contact_id: 'contact-1',
        contact_name: 'Jane Doe',
        apple_identifier: 'APPLE-1',
        last_synced: new Date(1_700_000_000_000),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      },
    ]);
    expect(sourceRecordRepo.getBySourceConnector).toHaveBeenCalledWith('apple');
    expect(getEntitiesByIds).toHaveBeenCalledWith(['contact-1']);
  });

  it('marks a row conflict when sync_conflicts has an OPEN row for that ident', async () => {
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-1',
          entityId: 'contact-1',
          connector: 'apple',
          remoteId: 'APPLE-1',
          payload: {},
          provenance: {},
          observedAt: 1000,
          createdAt: 1000,
          updatedAt: 2000,
        },
      ]),
    };
    const syncConflictRepo = {
      listOpen: vi.fn().mockReturnValue([{ ident: 'APPLE-1' }]),
    };

    const result = await getSyncStates(
      baseDeps({ sourceRecordRepo: sourceRecordRepo as any, syncConflictRepo })
    );

    expect(result.success).toBe(true);
    expect(result.data?.[0].sync_status).toBe('conflict');
    expect(syncConflictRepo.listOpen).toHaveBeenCalledWith({ source: 'apple' });
  });

  it('filters out source records with a null remote_id', async () => {
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-1',
          entityId: 'contact-1',
          connector: 'apple',
          remoteId: null,
          payload: {},
          provenance: {},
          observedAt: 1000,
          createdAt: 1000,
          updatedAt: 2000,
        },
      ]),
    };

    const result = await getSyncStates(
      baseDeps({ sourceRecordRepo: sourceRecordRepo as any })
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });

  it('applies the status filter', async () => {
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-1',
          entityId: 'c1',
          connector: 'apple',
          remoteId: 'A1',
          payload: {},
          provenance: {},
          observedAt: 1,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'src-2',
          entityId: 'c2',
          connector: 'apple',
          remoteId: 'A2',
          payload: {},
          provenance: {},
          observedAt: 2,
          createdAt: 2,
          updatedAt: 2,
        },
      ]),
    };
    const syncConflictRepo = {
      listOpen: vi.fn().mockReturnValue([{ ident: 'A2' }]),
    };

    const result = await getSyncStates(
      baseDeps({ sourceRecordRepo: sourceRecordRepo as any, syncConflictRepo }),
      { status: 'conflict' }
    );

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].apple_identifier).toBe('A2');
  });

  it('coalesces a null/garbage updatedAt to the epoch so the last-synced sort stays deterministic (P8)', async () => {
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-good',
          entityId: 'c-good',
          connector: 'apple',
          remoteId: 'A-GOOD',
          payload: {},
          provenance: {},
          observedAt: 1,
          createdAt: 1,
          updatedAt: 1_700_000_000_000,
        },
        {
          id: 'src-null',
          entityId: 'c-null',
          connector: 'apple',
          remoteId: 'A-NULL',
          payload: {},
          provenance: {},
          observedAt: 1,
          createdAt: 1,
          updatedAt: null,
        },
        {
          id: 'src-garbage',
          entityId: 'c-garbage',
          connector: 'apple',
          remoteId: 'A-GARBAGE',
          payload: {},
          provenance: {},
          observedAt: 1,
          createdAt: 1,
          updatedAt: 'not-a-timestamp',
        },
      ]),
    };

    const result = await getSyncStates(
      baseDeps({ sourceRecordRepo: sourceRecordRepo as any })
    );

    expect(result.success).toBe(true);
    // Every row must resolve to a valid (non-NaN) Date so the sort
    // comparator never receives NaN — the null/garbage rows fall back to
    // the epoch and therefore sort last (oldest), deterministically.
    const states = result.data ?? [];
    expect(states).toHaveLength(3);
    for (const state of states) {
      expect(Number.isNaN(state.last_synced.getTime())).toBe(false);
    }
    expect(states.map((s) => s.apple_identifier)).toEqual([
      'A-GOOD',
      'A-NULL',
      'A-GARBAGE',
    ]);
    expect(states[1].last_synced).toEqual(new Date(0));
    expect(states[2].last_synced).toEqual(new Date(0));
  });

  it('returns an empty list for a non-bidirectional direction filter (engine only syncs bidirectionally)', async () => {
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        {
          id: 'src-1',
          entityId: 'c1',
          connector: 'apple',
          remoteId: 'A1',
          payload: {},
          provenance: {},
          observedAt: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      ]),
    };

    const result = await getSyncStates(
      baseDeps({ sourceRecordRepo: sourceRecordRepo as any }),
      { direction: 'to_apple' }
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
  });
});

describe('SyncStateOperations.resetAllImports (Story 53.6 cutover)', () => {
  function resetDeps(
    overrides: Partial<SyncStateOperationsDeps> = {}
  ): SyncStateOperationsDeps {
    return baseDeps({
      transactionManager: {
        withTransaction: vi.fn(async (fn: () => Promise<unknown>) => fn()),
      } as any,
      syncStateRepo: {
        deleteAll: vi.fn().mockResolvedValue([]),
      } as any,
      entityService: {
        getEntitiesByIds: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
      } as any,
      relationshipService: {
        findToEntityIdsByFromIds: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        findOrphanedEntityIds: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      } as any,
      sourceRecordRepo: fakeSourceRepo([]),
      ...overrides,
    });
  }

  it('soft-deletes engine-imported contacts when apple_sync_state is empty', async () => {
    const deleteEntity = vi.fn().mockResolvedValue({ success: true });
    const sourceRecordRepo = {
      getBySourceConnector: vi.fn().mockReturnValue([
        { entityId: 'engine-contact-1', remoteId: 'APPLE-1' },
        { entityId: 'engine-contact-2', remoteId: 'APPLE-2' },
        { entityId: 'engine-contact-1', remoteId: 'APPLE-1-work' },
      ]),
      deleteBySourceConnector: vi.fn(),
    };
    const syncStateRepo = {
      deleteAll: vi.fn().mockResolvedValue([]),
    };

    const result = await resetAllImports(
      resetDeps({
        entityService: { deleteEntity } as any,
        sourceRecordRepo: sourceRecordRepo as any,
        syncStateRepo: syncStateRepo as any,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.deleted_contacts).toBe(2);
    expect(result.data?.deleted_sync_states).toBe(2);
    expect(deleteEntity).toHaveBeenCalledWith('engine-contact-1');
    expect(deleteEntity).toHaveBeenCalledWith('engine-contact-2');
    expect(sourceRecordRepo.deleteBySourceConnector).toHaveBeenCalledWith(
      'apple'
    );
  });

  it('unions legacy apple_sync_state IDs with engine source-record IDs', async () => {
    const deleteEntity = vi.fn().mockResolvedValue({ success: true });

    const result = await resetAllImports(
      resetDeps({
        entityService: { deleteEntity } as any,
        syncStateRepo: {
          deleteAll: vi.fn().mockResolvedValue(['legacy-contact', 'shared']),
        } as any,
        sourceRecordRepo: {
          getBySourceConnector: vi
            .fn()
            .mockReturnValue([
              { entityId: 'engine-contact' },
              { entityId: 'shared' },
            ]),
          deleteBySourceConnector: vi.fn(),
        } as any,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.deleted_contacts).toBe(3);
    expect(deleteEntity).toHaveBeenCalledWith('legacy-contact');
    expect(deleteEntity).toHaveBeenCalledWith('engine-contact');
    expect(deleteEntity).toHaveBeenCalledWith('shared');
  });

  it('falls back to legacy IDs when the engine source-record repo is not wired', async () => {
    const deleteEntity = vi.fn().mockResolvedValue({ success: true });

    const result = await resetAllImports(
      resetDeps({
        entityService: { deleteEntity } as any,
        sourceRecordRepo: undefined,
        syncStateRepo: {
          deleteAll: vi.fn().mockResolvedValue(['legacy-only']),
        } as any,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.deleted_contacts).toBe(1);
    expect(deleteEntity).toHaveBeenCalledWith('legacy-only');
  });

  it('clears apple source records before soft-deleting contacts', async () => {
    const callOrder: string[] = [];
    const deleteBySourceConnector = vi.fn(() => {
      callOrder.push('source-records');
    });
    const deleteEntity = vi.fn(async () => {
      callOrder.push('delete-entity');
      return { success: true };
    });

    const result = await resetAllImports(
      resetDeps({
        entityService: { deleteEntity } as any,
        syncStateRepo: {
          deleteAll: vi.fn().mockResolvedValue(['contact-1']),
        } as any,
        sourceRecordRepo: {
          getBySourceConnector: vi.fn().mockReturnValue([]),
          deleteBySourceConnector,
        } as any,
      })
    );

    expect(result.success).toBe(true);
    expect(deleteBySourceConnector).toHaveBeenCalledWith('apple');
    expect(deleteEntity).toHaveBeenCalledWith('contact-1');
    // The write-back tap tombstones any surviving `apple` source row when it
    // sees the `deleted` event, and the engine then DELETE_REMOTEs the live
    // macOS card — so the rows must be gone before the soft-delete runs.
    expect(callOrder.indexOf('source-records')).toBeLessThan(
      callOrder.indexOf('delete-entity')
    );
  });

  it('does not soft-delete a merge survivor that also has a non-Apple source record', async () => {
    const deleteEntity = vi.fn().mockResolvedValue({ success: true });
    const sourceRecordRepo = fakeSourceRepo([
      { entityId: 'merged-survivor', connector: 'apple', remoteId: 'APPLE-1' },
      {
        entityId: 'merged-survivor',
        connector: 'linkedin',
        remoteId: 'linkedin.com/in/alice',
      },
      { entityId: 'apple-only', connector: 'apple', remoteId: 'APPLE-2' },
    ]);

    const result = await resetAllImports(
      resetDeps({
        entityService: { deleteEntity } as any,
        sourceRecordRepo: sourceRecordRepo as any,
        syncStateRepo: {
          deleteAll: vi.fn().mockResolvedValue(['merged-survivor']),
        } as any,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.deleted_contacts).toBe(1);
    expect(deleteEntity).toHaveBeenCalledWith('apple-only');
    expect(deleteEntity).not.toHaveBeenCalledWith('merged-survivor');
    expect(sourceRecordRepo.deleteBySourceConnector).toHaveBeenCalledWith(
      'apple'
    );
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-301: `EntityMergeService` re-keys the survivor and the losers of a
 * committed merge (and every contact an undo restores) through the injected
 * stored-state blocking-key service — only after the transaction resolved,
 * never on failure, and best-effort (a re-key failure never fails the merge).
 *
 * The transaction is stubbed to return a canned result so the test pins the
 * post-commit tap alone; the real-database behaviour is covered by
 * tests/integration/kg/dedup-edited-and-new-contacts.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { EntityMergeService } from '../../../../../src/services/kg/workflows/EntityMergeService';
import { logger } from '../../../../../src/utils/logger';

type Rekeyer = {
  recomputeForEntity: ReturnType<typeof vi.fn<(contactId: string) => boolean>>;
  removeForEntity: ReturnType<typeof vi.fn<(contactId: string) => void>>;
};

function makeService(options: {
  transactionResult?: unknown;
  transactionError?: Error;
  rekeyer?: Rekeyer;
  events: string[];
}): EntityMergeService {
  const transactionManager = {
    withTransaction: vi.fn(async () => {
      options.events.push('commit');
      if (options.transactionError) throw options.transactionError;
      return options.transactionResult;
    }),
  };
  return new EntityMergeService({} as never, {
    entityService: {} as never,
    relationshipService: {} as never,
    transactionManager: transactionManager as never,
    mergeHistoryRepo: {} as never,
    snapshotRepo: {} as never,
    fieldProvenanceRepo: {} as never,
    deduplicationService: {} as never,
    blockingKeyService: options.rekeyer,
  });
}

function makeRekeyer(events: string[], current: Set<string>): Rekeyer {
  return {
    recomputeForEntity: vi.fn((id: string) => {
      events.push(`recompute:${id}`);
      return current.has(id);
    }),
    removeForEntity: vi.fn((id: string) => {
      events.push(`remove:${id}`);
    }),
  };
}

describe('EntityMergeService blocking-key re-key (DW-301)', () => {
  let events: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    events = [];
  });

  it('mergeEntities re-keys the survivor and drops non-current losers after commit', async () => {
    const rekeyer = makeRekeyer(events, new Set(['a']));
    const service = makeService({
      transactionResult: { merged_entity: { id: 'a' }, warnings: [] },
      rekeyer,
      events,
    });

    const result = await service.mergeEntities({
      primary_entity_id: 'a',
      duplicate_entity_ids: ['b', 'c'],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(true);
    expect(events).toEqual([
      'commit',
      'recompute:a',
      'recompute:b',
      'remove:b',
      'recompute:c',
      'remove:c',
    ]);
  });

  it('mergeWithFieldSelections re-keys the representative and its losers after commit', async () => {
    const rekeyer = makeRekeyer(events, new Set(['a']));
    const service = makeService({
      transactionResult: { success: true, merged_entity_id: 'a' },
      rekeyer,
      events,
    });

    const result = await service.mergeWithFieldSelections({
      representative_entity_id: 'a',
      duplicate_entity_ids: ['b'],
      field_selections: { selected_email_ids: [], selected_phone_ids: [] },
    } as never);

    expect(result.success).toBe(true);
    expect(events).toEqual([
      'commit',
      'recompute:a',
      'recompute:b',
      'remove:b',
    ]);
  });

  it('undoMerge re-keys the survivor and every restored contact after commit', async () => {
    const rekeyer = makeRekeyer(events, new Set(['a', 'b', 'c']));
    const service = makeService({
      transactionResult: {
        restored_entities: [{ id: 'b' }, { id: 'c' }],
        deleted_entity_id: 'a',
      },
      rekeyer,
      events,
    });

    const result = await service.undoMerge('history-1', 'user-1');

    expect(result.success).toBe(true);
    expect(events).toEqual([
      'commit',
      'recompute:a',
      'recompute:b',
      'recompute:c',
    ]);
    expect(rekeyer.removeForEntity).not.toHaveBeenCalled();
  });

  it('does not re-key when the merge or undo transaction fails', async () => {
    const rekeyer = makeRekeyer(events, new Set(['a']));
    const service = makeService({
      transactionError: new Error('rolled back'),
      rekeyer,
      events,
    });

    const merged = await service.mergeEntities({
      primary_entity_id: 'a',
      duplicate_entity_ids: ['b'],
      merge_strategy: 'properties',
    });
    const undone = await service.undoMerge('history-1', 'user-1');

    expect(merged.success).toBe(false);
    expect(undone.success).toBe(false);
    expect(rekeyer.recomputeForEntity).not.toHaveBeenCalled();
  });

  it('a re-key failure is logged and never fails the merge', async () => {
    const rekeyer: Rekeyer = {
      recomputeForEntity: vi.fn((id: string) => {
        if (id === 'a') throw new Error('db locked');
        return false;
      }),
      removeForEntity: vi.fn(),
    };
    const service = makeService({
      transactionResult: { merged_entity: { id: 'a' }, warnings: [] },
      rekeyer,
      events,
    });

    const result = await service.mergeEntities({
      primary_entity_id: 'a',
      duplicate_entity_ids: ['b'],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith(
      'EntityMergeService.mergeEntities: blocking-key re-key failed',
      expect.objectContaining({ entityId: 'a', error: 'db locked' })
    );
    // The loser is still handled after the survivor failed.
    expect(rekeyer.removeForEntity).toHaveBeenCalledWith('b');
  });

  it('is a no-op without an injected blocking-key service', async () => {
    const service = makeService({
      transactionResult: { merged_entity: { id: 'a' }, warnings: [] },
      events,
    });

    const result = await service.mergeEntities({
      primary_entity_id: 'a',
      duplicate_entity_ids: ['b'],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(true);
    expect(events).toEqual(['commit']);
  });
});

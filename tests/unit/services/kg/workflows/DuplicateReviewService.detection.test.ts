/**
 * DuplicateReviewService — detection pipeline, queues and review decisions
 *
 * Characterization tests pinning the public surface that the
 * extract-and-delegate refactor must preserve exactly:
 *  - detectDuplicates orchestration (fetch -> pipeline -> group creation)
 *  - confidence/priority math and field-score validation
 *  - batch sessions, queues, pagination, statistics
 *  - review decision transitions (merge/skip/dismiss/delete)
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DuplicateReviewService } from '../../../../../src/services/kg/workflows/DuplicateReviewService';

const contactEntity = (id: string) => ({
  id,
  type: 'Contact',
  name: id,
  properties: { first_name: id, last_name: 'X' },
});

describe('DuplicateReviewService detection + decisions', () => {
  let duplicateGroupRepo: any;
  let deduplicationService: any;
  let entityService: any;
  let contactHydrationService: any;
  let service: DuplicateReviewService;

  beforeEach(() => {
    duplicateGroupRepo = {
      find: vi.fn().mockResolvedValue([]),
      findById: vi.fn(),
      create: vi.fn(async (g: any) => ({ ...g })),
      addMember: vi.fn().mockResolvedValue({}),
      getMembers: vi.fn().mockResolvedValue([]),
      update: vi.fn(async (id: string, patch: any) => ({ id, ...patch })),
      delete: vi.fn().mockResolvedValue(undefined),
      deletePendingGroups: vi.fn().mockResolvedValue(0),
      countByStatus: vi.fn(
        async (s: string) =>
          (
            ({
              pending: 1,
              reviewed: 2,
              merged: 3,
              skipped: 4,
              dismissed: 5,
            }) as any
          )[s]
      ),
    };
    deduplicationService = {
      findAllDuplicates: vi.fn().mockResolvedValue({
        success: true,
        data: { clusters: [], executionTime: 12 },
      }),
    };
    entityService = {
      searchEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
      getEntity: vi.fn(),
    };
    contactHydrationService = {
      hydrateContacts: vi.fn(async (entities: any[]) => ({
        success: true,
        data: entities,
      })),
    };

    service = new DuplicateReviewService(
      duplicateGroupRepo,
      deduplicationService,
      entityService,
      contactHydrationService
    );
  });

  it('returns empty result when fewer than 2 entities exist', async () => {
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: [contactEntity('a')],
    });

    const result = await service.detectDuplicates({ entity_type: 'Contact' });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      duplicate_groups: [],
      total_groups: 0,
      total_entities_affected: 0,
      detection_time_ms: 0,
    });
    expect(deduplicationService.findAllDuplicates).not.toHaveBeenCalled();
  });

  it('loads the candidate pool with embeddings so semantic scoring has a signal', async () => {
    await service.detectDuplicates({ entity_type: 'Company' });

    expect(entityService.searchEntities).toHaveBeenCalledWith(
      { type: 'Company', is_current: true },
      { include_embedding: true }
    );
  });

  it('fails when entity fetch fails', async () => {
    entityService.searchEntities.mockResolvedValue({
      success: false,
      data: undefined,
    });

    const result = await service.detectDuplicates({ entity_type: 'Contact' });
    expect(result.success).toBe(false);
  });

  it('hydrates Contact entities before running the pipeline', async () => {
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });

    await service.detectDuplicates({ entity_type: 'Contact', threshold: 0.9 });

    expect(contactHydrationService.hydrateContacts).toHaveBeenCalledWith(
      entities,
      { gracefulFallback: true }
    );
    expect(deduplicationService.findAllDuplicates).toHaveBeenCalledWith(
      entities,
      'Contact',
      0.9,
      undefined
    );
  });

  it('forwards AbortSignal to findAllDuplicates (PERF-02)', async () => {
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    const controller = new AbortController();

    await service.detectDuplicates({
      entity_type: 'Contact',
      threshold: 0.85,
      signal: controller.signal,
    });

    expect(deduplicationService.findAllDuplicates).toHaveBeenCalledWith(
      entities,
      'Contact',
      0.85,
      controller.signal
    );
  });

  it('propagates CANCELLED when the pipeline aborts (PERF-02)', async () => {
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: [contactEntity('a'), contactEntity('b')],
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: false,
      error: 'Deduplication cancelled',
      code: 'CANCELLED',
    });

    const result = await service.detectDuplicates({
      entity_type: 'Contact',
      signal: new AbortController().signal,
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('CANCELLED');
    expect(result.error).toMatch(/cancelled/i);
  });

  it('does not hydrate Company entities', async () => {
    const entities = [
      { id: 'c1', type: 'Company', name: 'c1', properties: {} },
      { id: 'c2', type: 'Company', name: 'c2', properties: {} },
    ];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });

    await service.detectDuplicates({ entity_type: 'Company' });
    expect(contactHydrationService.hydrateContacts).not.toHaveBeenCalled();
  });

  it("persists the cluster's real confidence when present (not the scan threshold)", async () => {
    // Regression: groups stored min(threshold + (size-2)*0.05, 1) — for every
    // 2-entity cluster that is exactly the review threshold (0.65), which sits
    // BELOW the duplicates page's default confidence filter (0.7). Result:
    // every detected duplicate was invisible in the UI. The cluster's actual
    // average pair score (ClusteringService) must win when available.
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [
          {
            size: 2,
            entities,
            entityIds: ['a', 'b'],
            fieldScores: {},
            confidence: 0.99,
          },
        ],
        executionTime: 10,
      },
    });
    duplicateGroupRepo.deletePendingGroups.mockResolvedValue(0);

    const result = await service.detectDuplicates({
      entity_type: 'Contact',
      threshold: 0.65,
      detection_method: 'fuzzy',
    });

    expect(result.success).toBe(true);
    const createdArg = duplicateGroupRepo.create.mock.calls[0][0];
    expect(createdArg.confidence_score).toBeCloseTo(0.99);
    expect(createdArg.priority).toBe(99);
  });

  it('creates groups from valid clusters with computed confidence/priority', async () => {
    const entities = [
      contactEntity('a'),
      contactEntity('b'),
      contactEntity('c'),
    ];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [
          {
            size: 2,
            entities: [entities[0], entities[1]],
            entityIds: ['a', 'b'],
            fieldScores: { a: { name: 0.9 }, b: { name: 0.9 } },
          },
          {
            // singleton — must be filtered out (no group created)
            size: 1,
            entities: [entities[2]],
            entityIds: ['c'],
            fieldScores: {},
          },
        ],
        executionTime: 50,
      },
    });
    duplicateGroupRepo.deletePendingGroups.mockResolvedValue(1);

    const result = await service.detectDuplicates({
      entity_type: 'Contact',
      threshold: 0.85,
      detection_method: 'fuzzy',
    });

    expect(result.success).toBe(true);
    // total_groups counts ALL clusters (incl. singleton); 1 group actually created
    expect(result.data!.total_groups).toBe(2);
    expect(result.data!.total_entities_affected).toBe(3);
    expect(result.data!.detection_time_ms).toBe(50);
    expect(duplicateGroupRepo.deletePendingGroups).toHaveBeenCalledWith(
      'Contact'
    );
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    const createdArg = duplicateGroupRepo.create.mock.calls[0][0];
    // confidence = min(0.85 + (2-2)*0.05, 1.0) = 0.85 ; priority = round(85) = 85
    expect(createdArg.confidence_score).toBeCloseTo(0.85);
    expect(createdArg.priority).toBe(85);
    expect(createdArg.detection_method).toBe('fuzzy');
    expect(createdArg.status).toBe('pending');
    // both members added, first is representative
    expect(duplicateGroupRepo.addMember).toHaveBeenCalledTimes(2);
    expect(duplicateGroupRepo.addMember.mock.calls[0][3]).toBe(true);
    expect(duplicateGroupRepo.addMember.mock.calls[1][3]).toBe(false);
  });

  it('drops invalid field scores (out of 0..1) but still adds the member', async () => {
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [
          {
            size: 2,
            entities: [entities[0], entities[1]],
            entityIds: ['a', 'b'],
            fieldScores: { a: { name: 5 }, b: { name: 0.7 } },
          },
        ],
        executionTime: 1,
      },
    });

    await service.detectDuplicates({ entity_type: 'Contact' });

    // entity 'a' had invalid score -> empty {} ; 'b' kept
    expect(duplicateGroupRepo.addMember.mock.calls[0]).toEqual([
      expect.any(String),
      'a',
      {},
      true,
    ]);
    expect(duplicateGroupRepo.addMember.mock.calls[1]).toEqual([
      expect.any(String),
      'b',
      { name: 0.7 },
      false,
    ]);
  });

  it('skips group creation when create_groups is false', async () => {
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [
          { size: 2, entities, entityIds: ['a', 'b'], fieldScores: {} },
        ],
        executionTime: 1,
      },
    });

    const result = await service.detectDuplicates({
      entity_type: 'Contact',
      create_groups: false,
    });
    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
  });

  it('createBatchSession returns batch metadata with group count', async () => {
    const entities = [contactEntity('a'), contactEntity('b')];
    entityService.searchEntities.mockResolvedValue({
      success: true,
      data: entities,
    });
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [
          { size: 2, entities, entityIds: ['a', 'b'], fieldScores: {} },
        ],
        executionTime: 1,
      },
    });

    const result = await service.createBatchSession('Contact');
    expect(result.success).toBe(true);
    expect(result.data!.entity_type).toBe('Contact');
    expect(result.data!.group_count).toBe(1);
    expect(result.data!.batch_id).toMatch(/^batch_/);
  });

  it('getDuplicateGroups paginates and reports has_more', async () => {
    const groups = Array.from({ length: 5 }, (_, i) => ({
      id: `g${i}`,
      entity_type: 'Contact',
    }));
    duplicateGroupRepo.find.mockResolvedValue(groups);

    const result = await service.getDuplicateGroups(undefined, {
      limit: 2,
      offset: 0,
    });
    expect(result.success).toBe(true);
    expect(result.data!.groups).toHaveLength(2);
    expect(result.data!.total_count).toBe(5);
    expect(result.data!.has_more).toBe(true);
  });

  it('getBatchQueue queries pending groups for a batch', async () => {
    const groups = [{ id: 'g1', entity_type: 'Contact' }];
    duplicateGroupRepo.find.mockResolvedValue(groups);

    const result = await service.getBatchQueue('batch_123');
    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.find).toHaveBeenCalledWith({
      batch_id: 'batch_123',
      status: 'pending',
    });
    expect(result.data).toEqual(groups);
  });

  it('markAsReviewed records the decision', async () => {
    const result = await service.markAsReviewed('g1', 'merge', 'user1', 'note');
    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.update).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({
        status: 'reviewed',
        reviewed_by: 'user1',
        review_decision: 'merge',
        review_notes: 'note',
      })
    );
  });

  it('dismissGroup marks dismissed with not_duplicate decision', async () => {
    const result = await service.dismissGroup('g1', 'user1', 'because');
    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.update).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({
        status: 'dismissed',
        review_decision: 'not_duplicate',
        review_notes: 'because',
      })
    );
  });

  it('deleteGroup delegates to the repo', async () => {
    const result = await service.deleteGroup('g1');
    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.delete).toHaveBeenCalledWith('g1');
  });

  it('getStatistics aggregates counts by status', async () => {
    const result = await service.getStatistics();
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      pending: 1,
      reviewed: 2,
      merged: 3,
      skipped: 4,
      dismissed: 5,
    });
  });
});

describe('DuplicateReviewService detection — dismissed (keep_separate) clusters', () => {
  const cluster = (ids: string[], confidence = 1) => ({
    id: `cluster-${ids.join('-')}`,
    entities: ids.map(contactEntity),
    entityIds: ids,
    size: ids.length,
    representative: contactEntity(ids[0]),
    representativeId: ids[0],
    confidence,
    matchType: 'exact',
  });

  function build(
    clusters: any[],
    separatePairs: Array<[string, string]>
  ): { service: DuplicateReviewService; repo: any } {
    const repo = {
      find: vi.fn().mockResolvedValue([]),
      create: vi.fn(async (g: any) => ({ ...g })),
      addMember: vi.fn().mockResolvedValue({}),
      deletePendingGroups: vi.fn().mockResolvedValue(0),
    };
    const rules = {
      isKeepSeparate: vi.fn((a: string, b: string) =>
        separatePairs.some(
          ([x, y]) => (x === a && y === b) || (x === b && y === a)
        )
      ),
    };
    const service = new DuplicateReviewService(
      repo as any,
      {
        findAllDuplicates: vi.fn().mockResolvedValue({
          success: true,
          data: { clusters, executionTime: 1 },
        }),
      } as any,
      {
        searchEntities: vi.fn().mockResolvedValue({
          success: true,
          data: [contactEntity('a'), contactEntity('b'), contactEntity('c')],
        }),
      } as any,
      {
        hydrateContacts: vi.fn(async (entities: any[]) => ({
          success: true,
          data: entities,
        })),
      } as any,
      rules as any
    );
    return { service, repo };
  }

  it('drops a pair cluster that was dismissed', async () => {
    const { service, repo } = build([cluster(['a', 'b'])], [['a', 'b']]);

    const result = await service.detectDuplicates({ entity_type: 'Contact' });

    expect(result.data?.total_groups).toBe(0);
    expect(result.data?.duplicate_groups).toEqual([]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('keeps a cluster when only some of its pairs were dismissed', async () => {
    const { service, repo } = build([cluster(['a', 'b', 'c'])], [['a', 'b']]);

    const result = await service.detectDuplicates({ entity_type: 'Contact' });

    expect(result.data?.total_groups).toBe(1);
    expect(repo.create).toHaveBeenCalledTimes(1);
  });

  it('drops a 3-member cluster whose every pair was dismissed', async () => {
    const { service } = build(
      [cluster(['a', 'b', 'c'])],
      [
        ['a', 'b'],
        ['b', 'c'],
        ['a', 'c'],
      ]
    );

    const result = await service.detectDuplicates({ entity_type: 'Contact' });

    expect(result.data?.total_groups).toBe(0);
  });

  it('keeps non-dismissed clusters alongside dismissed ones', async () => {
    const { service } = build(
      [cluster(['a', 'b']), cluster(['b', 'c'])],
      [['a', 'b']]
    );

    const result = await service.detectDuplicates({ entity_type: 'Contact' });

    expect(result.data?.total_groups).toBe(1);
    expect(result.data?.total_entities_affected).toBe(2);
  });
});

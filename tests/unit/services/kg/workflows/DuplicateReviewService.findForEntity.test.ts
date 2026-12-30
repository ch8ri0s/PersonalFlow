// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1318: `findDuplicatesForEntity` answers from the detected clusters and
 * never creates, replaces or deletes review groups.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DuplicateReviewService } from '../../../../../src/services/kg/workflows/DuplicateReviewService';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';

const contact = (id: string) => ({
  id,
  type: 'Contact',
  name: id,
  properties: { first_name: id, last_name: 'X' },
});

describe('DuplicateReviewService.findDuplicatesForEntity (DW-1318)', () => {
  let duplicateGroupRepo: any;
  let deduplicationService: any;
  let entityService: any;
  let service: DuplicateReviewService;

  beforeEach(() => {
    duplicateGroupRepo = {
      find: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      addMember: vi.fn(),
      deletePendingGroups: vi.fn(),
    };
    deduplicationService = {
      findAllDuplicates: vi.fn().mockResolvedValue({
        success: true,
        data: {
          clusters: [
            {
              entities: [],
              entityIds: ['a', 'b'],
              size: 2,
              confidence: 0.97,
              fieldScores: { b: { email: 1 } },
            },
          ],
          executionTime: 5,
        },
      }),
    };
    entityService = {
      searchEntities: vi.fn().mockResolvedValue({
        success: true,
        data: [contact('a'), contact('b'), contact('c')],
      }),
      getEntity: vi.fn(async (id: string) => ({
        success: true,
        data: contact(id),
      })),
    };
    service = new DuplicateReviewService(
      duplicateGroupRepo,
      deduplicationService,
      entityService,
      {
        hydrateContacts: vi.fn(async (entities: any[]) => ({
          success: true,
          data: entities,
        })),
      } as any
    );
  });

  it('names the other members of the cluster and writes no review group', async () => {
    const result = await service.findDuplicatesForEntity({
      entity_id: 'a',
      entity_type: 'Contact',
    });

    expect(result).toEqual({
      success: true,
      data: {
        has_duplicates: true,
        potential_duplicates: [
          {
            entity: contact('b'),
            confidence_score: 0.97,
            field_scores: { email: 1 },
          },
        ],
      },
    });
    expect(deduplicationService.findAllDuplicates).toHaveBeenCalledWith(
      expect.any(Array),
      'Contact',
      DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      undefined
    );
    expect(duplicateGroupRepo.deletePendingGroups).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
  });

  it('passes the threshold and caps the answer at max_results', async () => {
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: true,
      data: {
        clusters: [{ entities: [], entityIds: ['a', 'b', 'c'], size: 3 }],
        executionTime: 5,
      },
    });

    const result = await service.findDuplicatesForEntity({
      entity_id: 'a',
      entity_type: 'Contact',
      threshold: 0.8,
      max_results: 1,
    });

    expect(result.data?.potential_duplicates).toEqual([
      { entity: contact('b'), confidence_score: 0.8, field_scores: {} },
    ]);
    expect(deduplicationService.findAllDuplicates).toHaveBeenCalledWith(
      expect.any(Array),
      'Contact',
      0.8,
      undefined
    );
  });

  it('skips a member that cannot be read', async () => {
    entityService.getEntity.mockResolvedValue({ success: false, data: null });
    const result = await service.findDuplicatesForEntity({
      entity_id: 'a',
      entity_type: 'Contact',
    });
    expect(result.data).toEqual({
      has_duplicates: false,
      potential_duplicates: [],
    });
  });

  it('reports a failed pipeline as a failure, not as "no duplicates"', async () => {
    deduplicationService.findAllDuplicates.mockResolvedValue({
      success: false,
      error: 'pipeline broke',
      code: 'X',
    });
    const result = await service.findDuplicatesForEntity({
      entity_id: 'a',
      entity_type: 'Contact',
    });
    expect(result).toMatchObject({
      success: false,
      error: 'pipeline broke',
      code: 'X',
    });
  });

  it('reports a failed candidate read as a failure', async () => {
    entityService.searchEntities.mockResolvedValue({ success: false });
    const result = await service.findDuplicatesForEntity({
      entity_id: 'a',
      entity_type: 'Company',
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to fetch entities for deduplication');
  });
});

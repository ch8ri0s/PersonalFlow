// SPDX-License-Identifier: EUPL-1.2
/**
 * CrmSummaryService (Story 70.2): wraps the four metric reads in one
 * ServiceResult; a failing read is a failure, never a 0. Story 70.4: the
 * four statements run one at a time with a yield between them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const trace = vi.hoisted(() => ({ events: [] as string[] }));

vi.mock('../../../../../src/utils/yieldToEventLoop', () => ({
  yieldToEventLoop: () => {
    trace.events.push('yield');
    return Promise.resolve();
  },
}));
import {
  CrmSummaryService,
  type CrmSummaryReader,
} from '../../../../../src/services/kg/intelligence/CrmSummaryService';

function reader(overrides: Partial<CrmSummaryReader> = {}): CrmSummaryReader {
  return {
    getRelationshipCount: vi.fn(() => 100),
    getOrphanCount: vi.fn(() => 5),
    getMissingInfoCount: vi.fn(() => 12),
    getTopTags: vi.fn(() => [{ tag: 'vip', count: 15 }]),
    ...overrides,
  };
}

describe('CrmSummaryService.getCrmSummaryCounts', () => {
  beforeEach(() => {
    trace.events = [];
  });

  it('yields between the four statements, never inside one', async () => {
    const step = (name: string, value: unknown) =>
      vi.fn(() => {
        trace.events.push(name);
        return value;
      });
    await new CrmSummaryService(
      reader({
        getRelationshipCount: step('relations', 1) as never,
        getOrphanCount: step('orphans', 1) as never,
        getMissingInfoCount: step('missing', 1) as never,
        getTopTags: step('tags', []) as never,
      })
    ).getCrmSummaryCounts();
    expect(trace.events).toEqual([
      'relations',
      'yield',
      'orphans',
      'yield',
      'missing',
      'yield',
      'tags',
    ]);
  });

  it('returns every count from the repository', async () => {
    const result = await new CrmSummaryService(reader()).getCrmSummaryCounts();
    expect(result).toEqual({
      success: true,
      data: {
        total_relationships: 100,
        orphan_contacts: 5,
        contacts_missing_info: 12,
        top_tags: [{ tag: 'vip', count: 15 }],
      },
    });
  });

  it.each([
    'getRelationshipCount',
    'getOrphanCount',
    'getMissingInfoCount',
    'getTopTags',
  ] as const)(
    'reports a failing %s as a failure with its message',
    async (name) => {
      const service = new CrmSummaryService(
        reader({
          [name]: vi.fn(() => {
            throw new Error(`${name} failed`);
          }),
        })
      );
      const result = await service.getCrmSummaryCounts();
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
      expect(result.error).toBe(`${name} failed`);
    }
  );

  it('reports a non-Error throw with a generic message', async () => {
    const service = new CrmSummaryService(
      reader({
        getOrphanCount: vi.fn(() => {
          throw 'boom';
        }),
      })
    );
    expect((await service.getCrmSummaryCounts()).error).toBe(
      'Failed to read CRM summary counts'
    );
  });
});

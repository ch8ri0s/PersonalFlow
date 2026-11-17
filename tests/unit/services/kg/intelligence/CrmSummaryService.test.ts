// SPDX-License-Identifier: EUPL-1.2
/**
 * CrmSummaryService (Story 70.2): wraps the four metric reads in one
 * ServiceResult; a failing read is a failure, never a 0.
 */
import { describe, it, expect, vi } from 'vitest';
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
  it('returns every count from the repository', () => {
    const result = new CrmSummaryService(reader()).getCrmSummaryCounts();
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
  ] as const)('reports a failing %s as a failure with its message', (name) => {
    const service = new CrmSummaryService(
      reader({
        [name]: vi.fn(() => {
          throw new Error(`${name} failed`);
        }),
      })
    );
    const result = service.getCrmSummaryCounts();
    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).toBe(`${name} failed`);
  });

  it('reports a non-Error throw with a generic message', () => {
    const service = new CrmSummaryService(
      reader({
        getOrphanCount: vi.fn(() => {
          throw 'boom';
        }),
      })
    );
    expect(service.getCrmSummaryCounts().error).toBe(
      'Failed to read CRM summary counts'
    );
  });
});

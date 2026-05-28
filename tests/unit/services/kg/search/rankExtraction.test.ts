import { describe, it, expect } from 'vitest';
import { extractRanked } from '../../../../../src/services/kg/search/helpers/rankExtraction';
import type { ServiceResult } from '../../../../../src/types/services';
import type { SearchResult } from '../../../../../src/services/kg/search/SemanticSearchService';

const makeSuccess = (
  ids: string[]
): PromiseSettledResult<ServiceResult<SearchResult[]>> => ({
  status: 'fulfilled',
  value: {
    success: true,
    data: ids.map((id) => ({ entity: { id } as any, score: 0 })),
    error: undefined,
  },
});

describe('extractRanked', () => {
  it('returns [] for a rejected promise', () => {
    const settled: PromiseSettledResult<ServiceResult<SearchResult[]>> = {
      status: 'rejected',
      reason: new Error('boom'),
    };
    expect(extractRanked(settled)).toEqual([]);
  });

  it('returns [] when the ServiceResult was unsuccessful', () => {
    const settled: PromiseSettledResult<ServiceResult<SearchResult[]>> = {
      status: 'fulfilled',
      value: { success: false, data: undefined, error: 'down' as any },
    };
    expect(extractRanked(settled)).toEqual([]);
  });

  it('returns [] when data is undefined or empty', () => {
    expect(
      extractRanked({
        status: 'fulfilled',
        value: { success: true, data: undefined, error: undefined },
      })
    ).toEqual([]);
    expect(extractRanked(makeSuccess([]))).toEqual([]);
  });

  it('maps successful results to 1-indexed ranks', () => {
    const out = extractRanked(makeSuccess(['a', 'b', 'c']));
    expect(out).toEqual([
      { id: 'a', rank: 1 },
      { id: 'b', rank: 2 },
      { id: 'c', rank: 3 },
    ]);
  });

  it('drops entries with no entity id', () => {
    const settled: PromiseSettledResult<ServiceResult<SearchResult[]>> = {
      status: 'fulfilled',
      value: {
        success: true,
        data: [
          { entity: { id: 'a' } as any, score: 0 },
          { entity: {} as any, score: 0 }, // no id — skip
          { entity: { id: 'c' } as any, score: 0 },
        ],
        error: undefined,
      },
    };
    const out = extractRanked(settled);
    expect(out).toEqual([
      { id: 'a', rank: 1 },
      { id: 'c', rank: 2 },
    ]);
  });
});

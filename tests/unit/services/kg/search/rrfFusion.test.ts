import { describe, it, expect } from 'vitest';
import {
  rrfFusion,
  type RankedCandidate,
} from '../../../../../src/services/kg/search/helpers/rrfFusion';

describe('rrfFusion', () => {
  it('returns empty map for two empty inputs', () => {
    const out = rrfFusion([], []);
    expect(out.size).toBe(0);
  });

  it('contributes a single term when candidate is only in BM25', () => {
    const bm25: RankedCandidate[] = [{ id: 'a', rank: 1 }];
    const out = rrfFusion(bm25, [], 60);
    expect(out.get('a')?.rrf_score).toBeCloseTo(1 / (60 + 1));
    expect(out.get('a')?.bm25_rank).toBe(1);
    expect(out.get('a')?.vector_rank).toBeUndefined();
  });

  it('contributes a single term when candidate is only in vector', () => {
    const vec: RankedCandidate[] = [{ id: 'a', rank: 1 }];
    const out = rrfFusion([], vec, 60);
    expect(out.get('a')?.rrf_score).toBeCloseTo(1 / (60 + 1));
    expect(out.get('a')?.vector_rank).toBe(1);
    expect(out.get('a')?.bm25_rank).toBeUndefined();
  });

  it('sums two terms when candidate appears in both rankings', () => {
    const bm25: RankedCandidate[] = [{ id: 'a', rank: 2 }];
    const vec: RankedCandidate[] = [{ id: 'a', rank: 3 }];
    const out = rrfFusion(bm25, vec, 60);
    const expected = 1 / (60 + 2) + 1 / (60 + 3);
    expect(out.get('a')?.rrf_score).toBeCloseTo(expected);
    expect(out.get('a')?.bm25_rank).toBe(2);
    expect(out.get('a')?.vector_rank).toBe(3);
  });

  it('respects custom k parameter', () => {
    const bm25: RankedCandidate[] = [{ id: 'a', rank: 1 }];
    expect(rrfFusion(bm25, [], 10).get('a')?.rrf_score).toBeCloseTo(1 / 11);
    expect(rrfFusion(bm25, [], 100).get('a')?.rrf_score).toBeCloseTo(1 / 101);
  });

  it('handles disjoint lists — every entry has exactly one term', () => {
    const bm25: RankedCandidate[] = [
      { id: 'a', rank: 1 },
      { id: 'b', rank: 2 },
    ];
    const vec: RankedCandidate[] = [
      { id: 'c', rank: 1 },
      { id: 'd', rank: 2 },
    ];
    const out = rrfFusion(bm25, vec, 60);
    expect(out.size).toBe(4);
    expect(out.get('a')?.bm25_rank).toBe(1);
    expect(out.get('a')?.vector_rank).toBeUndefined();
    expect(out.get('c')?.vector_rank).toBe(1);
    expect(out.get('c')?.bm25_rank).toBeUndefined();
  });
});

import { describe, it, expect } from 'vitest';
import {
  mmrRerank,
  type ScoredCandidate,
} from '../../../../../src/services/kg/search/helpers/mmrRerank';

/** Helper: build a Float32Array embedding from raw numbers. */
const vec = (...xs: number[]) => Float32Array.from(xs);

/** Helper: build a Buffer view of a Float32Array (mirrors SQLite BLOB shape). */
const buf = (...xs: number[]) => {
  const f = Float32Array.from(xs);
  return Buffer.from(f.buffer, f.byteOffset, f.byteLength);
};

describe('mmrRerank', () => {
  it('returns [] for empty input', () => {
    expect(mmrRerank([], 5, 0.7)).toEqual([]);
  });

  it('returns at most topK results', () => {
    const cs: ScoredCandidate[] = Array.from({ length: 10 }).map((_, i) => ({
      entity: { id: `e${i}`, embedding: vec(1, 0) } as any,
      score: 1 - i * 0.01,
    }));
    const out = mmrRerank(cs, 3, 0.7);
    expect(out).toHaveLength(3);
  });

  it('λ=1: pure relevance — returns input order by score', () => {
    const cs: ScoredCandidate[] = [
      { entity: { id: 'a', embedding: vec(1, 0) } as any, score: 0.9 },
      { entity: { id: 'b', embedding: vec(1, 0) } as any, score: 0.8 }, // near-duplicate
      { entity: { id: 'c', embedding: vec(0, 1) } as any, score: 0.7 }, // diverse
    ];
    const out = mmrRerank(cs, 3, 1.0);
    expect(out.map((r) => r.entity.id)).toEqual(['a', 'b', 'c']);
  });

  it('λ=0: pure diversity — picks the most dissimilar second candidate', () => {
    const cs: ScoredCandidate[] = [
      { entity: { id: 'a', embedding: vec(1, 0) } as any, score: 0.99 },
      { entity: { id: 'b', embedding: vec(0.99, 0.01) } as any, score: 0.98 }, // near-dup of a
      { entity: { id: 'c', embedding: vec(0, 1) } as any, score: 0.1 }, // diverse
    ];
    const out = mmrRerank(cs, 2, 0.0);
    // First pick is highest score (a). Second pick is most dissimilar — c.
    expect(out[0]?.entity.id).toBe('a');
    expect(out[1]?.entity.id).toBe('c');
  });

  it('5 near-identical candidates: at most 2 reach top-5 under λ=0.7', () => {
    // 5 near-duplicate "John Smith" entities clustered on dim 0, plus 5
    // genuinely distinct candidates each placed on their own orthogonal
    // axis (dims 2-6, 7-D embedding). That makes both intra-distinct and
    // dup-vs-distinct cosines = 0, so MMR's diversity term operates on
    // a clean signal rather than a fixture artefact.
    //
    // Distinct score = 0.6 (vs 0.95→0.91 for dups): a small enough gap
    // that at λ=0.7 the diversity term (max 0.3·1.0 = 0.3) overpowers the
    // 0.7 × score gap once a single dup is in the selection — exactly the
    // "diversity penalty does its job" property the spec is asserting.
    const dupes: ScoredCandidate[] = Array.from({ length: 5 }).map((_, i) => ({
      entity: {
        id: `dup-${i}`,
        embedding: vec(1, i * 0.001, 0, 0, 0, 0, 0),
      } as any,
      score: 0.95 - i * 0.01,
    }));
    const distinct: ScoredCandidate[] = Array.from({ length: 5 }).map(
      (_, i) => {
        // e_(i+2): unit vector on dimension (i+2) of a 7-dim space.
        const e = [0, 0, 0, 0, 0, 0, 0];
        e[i + 2] = 1;
        return {
          entity: { id: `dist-${i}`, embedding: vec(...e) } as any,
          score: 0.6,
        };
      }
    );
    const out = mmrRerank([...dupes, ...distinct], 5, 0.7);
    const dupCount = out.filter((r) => r.entity.id.startsWith('dup-')).length;
    expect(dupCount).toBeLessThanOrEqual(2);
  });

  it('accepts Buffer embeddings and converts internally', () => {
    const cs: ScoredCandidate[] = [
      { entity: { id: 'a', embedding: buf(1, 0) } as any, score: 0.9 },
      { entity: { id: 'b', embedding: buf(0, 1) } as any, score: 0.8 },
    ];
    const out = mmrRerank(cs, 2, 0.5);
    expect(out).toHaveLength(2);
  });

  it('keeps candidates with no embedding — no diversity penalty', () => {
    const cs: ScoredCandidate[] = [
      { entity: { id: 'a', embedding: vec(1, 0) } as any, score: 0.9 },
      { entity: { id: 'b', embedding: null } as any, score: 0.8 },
      { entity: { id: 'c', embedding: vec(0, 1) } as any, score: 0.7 },
    ];
    const out = mmrRerank(cs, 3, 0.7);
    // None dropped due to missing embedding
    expect(out).toHaveLength(3);
    expect(out.map((r) => r.entity.id).sort()).toEqual(['a', 'b', 'c']);
  });
});

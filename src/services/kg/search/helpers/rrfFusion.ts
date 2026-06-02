// SPDX-License-Identifier: EUPL-1.2

export interface RankedCandidate {
  id: string;
  rank: number;
}

export interface FusedScore {
  id: string;
  rrf_score: number;
  bm25_rank?: number;
  vector_rank?: number;
}

/**
 * Reciprocal Rank Fusion (Cormack et al. 2009).
 *
 * rrf(d) = sum_over_retrievers 1 / (k + rank_r(d))
 *
 * A candidate present in only one ranking contributes a single term — no
 * zero penalty for single-modality hits. `k = 60` is the canonical default.
 */
export function rrfFusion(
  bm25: RankedCandidate[],
  vector: RankedCandidate[],
  k: number = 60
): Map<string, FusedScore> {
  const out = new Map<string, FusedScore>();

  for (const c of bm25) {
    out.set(c.id, {
      id: c.id,
      rrf_score: 1 / (k + c.rank),
      bm25_rank: c.rank,
    });
  }

  for (const c of vector) {
    const existing = out.get(c.id);
    const term = 1 / (k + c.rank);
    if (existing) {
      existing.rrf_score += term;
      existing.vector_rank = c.rank;
    } else {
      out.set(c.id, {
        id: c.id,
        rrf_score: term,
        vector_rank: c.rank,
      });
    }
  }

  return out;
}

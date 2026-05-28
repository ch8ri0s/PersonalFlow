// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';

export interface ScoredCandidate {
  entity: Entity;
  score: number;
  bm25_rank?: number;
  vector_rank?: number;
  boosted_terms?: string[];
}

/**
 * Convert a SQLite BLOB (Float32 LE) or Float32Array into Float32Array.
 * Returns `null` if there is no usable embedding.
 */
function toFloat32(
  emb: Buffer | Float32Array | null | undefined
): Float32Array | null {
  if (!emb) return null;
  if (emb instanceof Float32Array) return emb;
  // Buffer: aligned 4-byte view of underlying ArrayBuffer.
  return new Float32Array(emb.buffer, emb.byteOffset, emb.byteLength / 4);
}

/** Cosine similarity. Returns 0 when either vector has zero norm. */
function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Max cosine similarity of candidate i against any previously selected index
 * in `selectedIdx`. Returns 0 if the candidate has no embedding or if no
 * selected index has an embedding (no diversity penalty applies).
 */
function maxSimToSelected(
  i: number,
  selectedIdx: readonly number[],
  embeddings: readonly (Float32Array | null)[]
): number {
  const ei = embeddings[i];
  if (!ei) return 0;
  let maxSim = 0;
  for (const j of selectedIdx) {
    const ej = embeddings[j];
    if (!ej) continue;
    const sim = cosine(ei, ej);
    if (sim > maxSim) maxSim = sim;
  }
  return maxSim;
}

/**
 * Greedy MMR pick: scan `remaining` and return the index with the highest
 * MMR score, or -1 if nothing scores. Splits the inner loop out of the
 * main function so cognitive complexity stays under the project limit.
 */
function pickNextMmr(
  candidates: readonly ScoredCandidate[],
  embeddings: readonly (Float32Array | null)[],
  selectedIdx: readonly number[],
  // ReadonlySet is a TS lib type and trips PersonalFlow's `no-undef` ESLint
  // rule in src/ (same situation as Task 4's PromiseSettledResult); use the
  // mutable Set type as a read-only parameter by convention.
  remaining: Set<number>,
  lambda: number
): number {
  let bestIdx = -1;
  let bestMmr = -Infinity;
  for (const i of remaining) {
    const c = candidates[i];
    if (!c) continue;
    const maxSim = maxSimToSelected(i, selectedIdx, embeddings);
    const mmr = lambda * c.score - (1 - lambda) * maxSim;
    if (mmr > bestMmr) {
      bestMmr = mmr;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Maximal Marginal Relevance (Carbonell & Goldstein 1998).
 *
 *   mmr(d, S) = λ * score(d) − (1 − λ) * max_{s ∈ S} sim(d, s)
 *
 * Greedy selection until `topK` reached or candidates exhausted.
 * Candidates with no embedding incur no diversity penalty (they are still
 * returned, just never reduce another candidate's MMR score).
 */
export function mmrRerank(
  candidates: ScoredCandidate[],
  topK: number,
  lambda: number = 0.7
): ScoredCandidate[] {
  if (candidates.length === 0 || topK <= 0) return [];

  // Pre-compute embeddings once.
  const embeddings = candidates.map((c) => toFloat32(c.entity.embedding));

  const selected: ScoredCandidate[] = [];
  const selectedIdx: number[] = [];
  const remaining = new Set(candidates.map((_, i) => i));

  while (selected.length < topK && remaining.size > 0) {
    const bestIdx = pickNextMmr(
      candidates,
      embeddings,
      selectedIdx,
      remaining,
      lambda
    );
    if (bestIdx === -1) break;
    const picked = candidates[bestIdx];
    if (picked) selected.push(picked);
    selectedIdx.push(bestIdx);
    remaining.delete(bestIdx);
  }

  return selected;
}

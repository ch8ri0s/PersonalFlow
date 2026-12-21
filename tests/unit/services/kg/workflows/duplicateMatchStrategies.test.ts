// SPDX-License-Identifier: EUPL-1.2
/**
 * duplicateMatchStrategies Unit Tests
 *
 * Tests for the match-strategy helpers extracted from DuplicateScanService:
 *   - checkNameFuzzyMatch
 *   - checkEmbeddingSimilar
 *   - buildMatchReasonsFromBreakdown
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  checkNameFuzzyMatch,
  checkEmbeddingSimilar,
  buildMatchReasonsFromBreakdown,
  EMBEDDING_SIMILAR_COSINE_THRESHOLD,
} from '../../../../../src/services/kg/workflows/duplicateMatchStrategies';
import type { Entity } from '../../../../../src/types/kg';
import type { MatchReason } from '../../../../../src/types/duplicate';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeContact(properties: Record<string, string | undefined>): Entity {
  return {
    id: 'test-id',
    type: 'Contact',
    name: `${properties.first_name ?? ''} ${properties.last_name ?? ''}`.trim(),
    properties,
    confidence: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
  } as unknown as Entity;
}

// ---------------------------------------------------------------------------
// checkNameFuzzyMatch
// ---------------------------------------------------------------------------

describe('checkNameFuzzyMatch', () => {
  let reasons: MatchReason[];

  beforeEach(() => {
    reasons = [];
  });

  it('adds a name_fuzzy reason for identical first names', () => {
    const c1 = makeContact({ first_name: 'Alice' });
    const c2 = makeContact({ first_name: 'Alice' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('name_fuzzy');
    expect(reasons[0].field).toBe('first_name');
    expect(reasons[0].similarity).toBeCloseTo(1.0, 2);
  });

  it('adds a name_fuzzy reason for identical last names', () => {
    const c1 = makeContact({ last_name: 'Smith' });
    const c2 = makeContact({ last_name: 'Smith' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].field).toBe('last_name');
  });

  it('adds two reasons when both first and last names match', () => {
    const c1 = makeContact({ first_name: 'Alice', last_name: 'Smith' });
    const c2 = makeContact({ first_name: 'Alice', last_name: 'Smith' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(2);
    const fields = reasons.map((r) => r.field);
    expect(fields).toContain('first_name');
    expect(fields).toContain('last_name');
  });

  it('adds a reason for names with high fuzzy similarity (typo)', () => {
    // "Robert" vs "Robet" — fuzz.ratio should be high enough (>= 0.8)
    const c1 = makeContact({ first_name: 'Robert' });
    const c2 = makeContact({ first_name: 'Robet' });

    checkNameFuzzyMatch(c1, c2, reasons);

    // Similarity = fuzz.ratio("robert","robet")/100 — expect a match
    expect(reasons).toHaveLength(1);
    expect(reasons[0].similarity).toBeGreaterThanOrEqual(0.8);
  });

  it('does not add a reason for names with low fuzzy similarity', () => {
    const c1 = makeContact({ first_name: 'Alice' });
    const c2 = makeContact({ first_name: 'Zach' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when first_name is absent in either contact', () => {
    const c1 = makeContact({ first_name: 'Alice' });
    const c2 = makeContact({});

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when last_name is absent in either contact', () => {
    const c1 = makeContact({ last_name: 'Smith' });
    const c2 = makeContact({});

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('is case-insensitive for fuzzy comparison', () => {
    const c1 = makeContact({ first_name: 'ALICE' });
    const c2 = makeContact({ first_name: 'alice' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].similarity).toBeCloseTo(1.0, 2);
  });

  it('includes both names in the details string', () => {
    const c1 = makeContact({ first_name: 'Alice' });
    const c2 = makeContact({ first_name: 'Alice' });

    checkNameFuzzyMatch(c1, c2, reasons);

    expect(reasons[0].details).toContain('Alice');
  });
});

// ---------------------------------------------------------------------------
// checkEmbeddingSimilar (Story 45.4 / Story 4.1a)
// ---------------------------------------------------------------------------

/** Build an entity with a Float32Array embedding stored as a Buffer view. */
function makeContactWithEmbedding(vector: Float32Array | null): Entity {
  const base = makeContact({ first_name: 'Test', last_name: 'Person' });
  if (vector === null) return base;
  // Mirror SqliteVecRepository's storage layout: Float32Array → Buffer.
  const buffer = Buffer.from(
    vector.buffer,
    vector.byteOffset,
    vector.byteLength
  );
  return { ...(base as object), embedding: buffer } as unknown as Entity;
}

function unitVector(seed: number, dims = 384): Float32Array {
  const v = new Float32Array(dims);
  for (let i = 0; i < dims; i++) v[i] = Math.sin(seed + i * 0.01);
  // normalize so cosine ≡ dot product
  let norm = 0;
  for (let i = 0; i < dims; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  for (let i = 0; i < dims; i++) v[i] /= norm;
  return v;
}

describe('checkEmbeddingSimilar', () => {
  let reasons: MatchReason[];

  beforeEach(() => {
    reasons = [];
  });

  it('adds embedding_similar reason when both embeddings are nearly identical', () => {
    const v = unitVector(1);
    const c1 = makeContactWithEmbedding(v);
    const c2 = makeContactWithEmbedding(v);

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('embedding_similar');
    expect(reasons[0].field).toBe('embedding');
    expect(reasons[0].similarity).toBeGreaterThanOrEqual(
      EMBEDDING_SIMILAR_COSINE_THRESHOLD
    );
    expect(reasons[0].similarity).toBeCloseTo(1.0, 5);
    expect(reasons[0].details).toMatch(/Semantic similarity: \d+%/);
  });

  it('skips silently when contact1 lacks an embedding', () => {
    const v = unitVector(1);
    const c1 = makeContactWithEmbedding(null);
    const c2 = makeContactWithEmbedding(v);

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('skips silently when contact2 lacks an embedding', () => {
    const v = unitVector(1);
    const c1 = makeContactWithEmbedding(v);
    const c2 = makeContactWithEmbedding(null);

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('skips silently when both embeddings are missing', () => {
    const c1 = makeContactWithEmbedding(null);
    const c2 = makeContactWithEmbedding(null);

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when cosine similarity is below the threshold', () => {
    // Two orthogonal one-hot vectors → cosine = 0, well under 0.85 threshold
    const v1 = new Float32Array(384);
    v1[0] = 1;
    const v2 = new Float32Array(384);
    v2[1] = 1;
    const c1 = makeContactWithEmbedding(v1);
    const c2 = makeContactWithEmbedding(v2);

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('skips silently when embedding dimensions mismatch', () => {
    const c1 = makeContactWithEmbedding(unitVector(1, 384));
    const c2 = makeContactWithEmbedding(unitVector(1, 128));

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('skips silently when buffer byte length is not a multiple of 4', () => {
    const v = unitVector(1);
    const c1 = makeContactWithEmbedding(v);
    // Truncate by 1 byte → invalid Float32 view
    const truncated = Buffer.from(v.buffer, v.byteOffset, v.byteLength - 1);
    const c2 = {
      ...(makeContact({ first_name: 'X' }) as object),
      embedding: truncated,
    } as unknown as Entity;

    checkEmbeddingSimilar(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// buildMatchReasonsFromBreakdown — reason mapping (52.4 review)
// ---------------------------------------------------------------------------

describe('buildMatchReasonsFromBreakdown', () => {
  it('maps a linkedin_url agreement to a reason so it is not dropped', () => {
    const reasons = buildMatchReasonsFromBreakdown([
      {
        field: 'linkedin_url',
        valueA: 'https://linkedin.com/in/jane',
        valueB: 'https://linkedin.com/in/jane',
        agreement: 'agree',
        weight: 4,
      },
    ]);
    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('linkedin_url_match');
    expect(reasons[0].field).toBe('linkedin_url');
  });

  it('maps a company agreement to a reason', () => {
    const reasons = buildMatchReasonsFromBreakdown([
      {
        field: 'company',
        valueA: 'acme',
        valueB: 'acme',
        agreement: 'agree',
        weight: 2,
      },
    ]);
    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('company_match');
  });

  it('does not push a reason for a disagreeing field', () => {
    const reasons = buildMatchReasonsFromBreakdown([
      {
        field: 'linkedin_url',
        valueA: 'a',
        valueB: 'b',
        agreement: 'disagree',
        weight: -1,
      },
    ]);
    expect(reasons).toHaveLength(0);
  });
});

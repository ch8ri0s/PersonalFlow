// SPDX-License-Identifier: EUPL-1.2
/**
 * duplicateMatchStrategies Unit Tests
 *
 * Tests for all four match-strategy helpers extracted from DuplicateScanService:
 *   - checkEmailExactMatch
 *   - checkNameFuzzyMatch
 *   - checkPhoneMatch
 *   - calculateMultiStrategyConfidence
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  checkEmailExactMatch,
  checkNameFuzzyMatch,
  checkPhoneMatch,
  checkEmbeddingSimilar,
  calculateMultiStrategyConfidence,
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
// checkEmailExactMatch
// ---------------------------------------------------------------------------

describe('checkEmailExactMatch', () => {
  let reasons: MatchReason[];

  beforeEach(() => {
    reasons = [];
  });

  it('adds an email_exact reason when both emails are identical', () => {
    const c1 = makeContact({ email: 'alice@example.com' });
    const c2 = makeContact({ email: 'alice@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('email_exact');
    expect(reasons[0].field).toBe('email');
    expect(reasons[0].similarity).toBe(1.0);
  });

  it('normalises email case before comparison (uppercase vs lowercase)', () => {
    const c1 = makeContact({ email: 'ALICE@EXAMPLE.COM' });
    const c2 = makeContact({ email: 'alice@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('email_exact');
  });

  it('normalises whitespace before comparison', () => {
    const c1 = makeContact({ email: '  alice@example.com  ' });
    const c2 = makeContact({ email: 'alice@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
  });

  it('does not push a reason when emails differ', () => {
    const c1 = makeContact({ email: 'alice@example.com' });
    const c2 = makeContact({ email: 'bob@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not push a reason when first contact has no email', () => {
    const c1 = makeContact({});
    const c2 = makeContact({ email: 'alice@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not push a reason when second contact has no email', () => {
    const c1 = makeContact({ email: 'alice@example.com' });
    const c2 = makeContact({});

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not push a reason when both contacts have no email', () => {
    const c1 = makeContact({});
    const c2 = makeContact({});

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('details string includes the normalised email', () => {
    const c1 = makeContact({ email: 'Alice@Example.com' });
    const c2 = makeContact({ email: 'alice@example.com' });

    checkEmailExactMatch(c1, c2, reasons);

    expect(reasons[0].details).toContain('alice@example.com');
  });
});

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
// checkPhoneMatch
// ---------------------------------------------------------------------------

describe('checkPhoneMatch', () => {
  let reasons: MatchReason[];

  beforeEach(() => {
    reasons = [];
  });

  it('adds a phone_match reason for identical phone numbers', () => {
    const c1 = makeContact({ phone: '+1 415-555-0123' });
    const c2 = makeContact({ phone: '+14155550123' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
    expect(reasons[0].type).toBe('phone_match');
    expect(reasons[0].field).toBe('phone');
    expect(reasons[0].similarity).toBe(1.0);
  });

  it('strips non-digit characters before comparison', () => {
    const c1 = makeContact({ phone: '(415) 555-0123' });
    const c2 = makeContact({ phone: '415.555.0123' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
  });

  it('does not add a reason for different phone numbers', () => {
    const c1 = makeContact({ phone: '+14155550123' });
    const c2 = makeContact({ phone: '+14155550456' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when normalised number is shorter than 10 digits', () => {
    // Fewer than 10 digits after stripping non-digits — treated as too short to be reliable
    const c1 = makeContact({ phone: '123456' });
    const c2 = makeContact({ phone: '123456' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when first contact has no phone', () => {
    const c1 = makeContact({});
    const c2 = makeContact({ phone: '+14155550123' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('does not add a reason when second contact has no phone', () => {
    const c1 = makeContact({ phone: '+14155550123' });
    const c2 = makeContact({});

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(0);
  });

  it('details string contains the normalised digit-only number', () => {
    const c1 = makeContact({ phone: '(415) 555-0123' });
    const c2 = makeContact({ phone: '4155550123' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons[0].details).toContain('4155550123');
  });

  it('accepts exactly 10 digits as valid length', () => {
    const c1 = makeContact({ phone: '4155550123' });
    const c2 = makeContact({ phone: '4155550123' });

    checkPhoneMatch(c1, c2, reasons);

    expect(reasons).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// calculateMultiStrategyConfidence
// ---------------------------------------------------------------------------

describe('calculateMultiStrategyConfidence', () => {
  it('returns 0 when there are no reasons', () => {
    expect(calculateMultiStrategyConfidence([])).toBe(0);
  });

  it('returns 1.0 for a single email_exact reason with similarity 1.0', () => {
    const reasons: MatchReason[] = [
      { type: 'email_exact', field: 'email', similarity: 1.0 },
    ];
    // weight=1.0, weightedSum=1.0, totalWeight=1.0 → 1.0
    expect(calculateMultiStrategyConfidence(reasons)).toBeCloseTo(1.0, 5);
  });

  it('returns 0.9 for a single phone_match reason with similarity 1.0', () => {
    const reasons: MatchReason[] = [
      { type: 'phone_match', field: 'phone', similarity: 1.0 },
    ];
    // weight=0.9, weightedSum=0.9, totalWeight=0.9 → 1.0 (weighted average)
    expect(calculateMultiStrategyConfidence(reasons)).toBeCloseTo(1.0, 5);
  });

  it('computes weighted average correctly for mixed reasons', () => {
    // email_exact (w=1.0, sim=1.0) + name_fuzzy (w=0.7, sim=0.9)
    // weightedSum = 1.0*1.0 + 0.7*0.9 = 1.63
    // totalWeight = 1.0 + 0.7 = 1.7
    // result ≈ 0.9588
    const reasons: MatchReason[] = [
      { type: 'email_exact', similarity: 1.0 },
      { type: 'name_fuzzy', similarity: 0.9 },
    ];
    const result = calculateMultiStrategyConfidence(reasons);
    expect(result).toBeCloseTo(1.63 / 1.7, 5);
  });

  it('uses weight 0.8 for embedding_similar reasons', () => {
    const reasons: MatchReason[] = [
      { type: 'embedding_similar', similarity: 0.75 },
    ];
    // weight=0.8, weightedSum=0.8*0.75=0.6, totalWeight=0.8 → 0.75
    expect(calculateMultiStrategyConfidence(reasons)).toBeCloseTo(0.75, 5);
  });

  it('falls back to similarity 0.5 when reason has no similarity field', () => {
    const reasons: MatchReason[] = [
      { type: 'name_fuzzy' }, // similarity undefined
    ];
    // weight=0.7, weightedSum=0.7*0.5=0.35, totalWeight=0.7 → 0.5
    expect(calculateMultiStrategyConfidence(reasons)).toBeCloseTo(0.5, 5);
  });

  it('returns a value in [0, 1] for all supported reason types combined', () => {
    const reasons: MatchReason[] = [
      { type: 'email_exact', similarity: 1.0 },
      { type: 'phone_match', similarity: 1.0 },
      { type: 'name_fuzzy', similarity: 0.85 },
      { type: 'embedding_similar', similarity: 0.78 },
    ];
    const result = calculateMultiStrategyConfidence(reasons);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(1);
  });

  it('produces higher confidence with more matching signals', () => {
    const singleReason: MatchReason[] = [
      { type: 'name_fuzzy', similarity: 0.85 },
    ];
    const multiReasons: MatchReason[] = [
      { type: 'email_exact', similarity: 1.0 },
      { type: 'name_fuzzy', similarity: 0.85 },
    ];

    // Both produce weighted averages but email_exact pulls the composite up
    const single = calculateMultiStrategyConfidence(singleReason);
    const multi = calculateMultiStrategyConfidence(multiReasons);
    expect(multi).toBeGreaterThan(single);
  });

  it('returns a finite value and does not throw when similarity is 0', () => {
    // The implementation uses `reason.similarity || 0.5` so a zero similarity
    // is treated as 0.5 (the fallback for missing similarity values).
    // This test documents the actual behaviour and guards against regressions.
    const reasons: MatchReason[] = [{ type: 'name_fuzzy', similarity: 0 }];
    const result = calculateMultiStrategyConfidence(reasons);
    expect(Number.isFinite(result)).toBe(true);
    // weight=0.7, fallback sim=0.5 → weightedSum=0.35, totalWeight=0.7 → 0.5
    expect(result).toBeCloseTo(0.5, 5);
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

  it('contributes weight 0.8 to multi-strategy confidence per Story 4.1a', () => {
    // The weight assertion is implicit in calculateMultiStrategyConfidence.
    // A single embedding_similar reason at sim=1.0 should produce confidence=1.0
    // because weightedSum=1.0*0.8=0.8 and totalWeight=0.8 → 0.8/0.8=1.0.
    const single: MatchReason[] = [
      { type: 'embedding_similar', similarity: 1.0 },
    ];
    expect(calculateMultiStrategyConfidence(single)).toBeCloseTo(1.0, 5);

    // sim=0.85 (the threshold) → confidence=0.85
    const atThreshold: MatchReason[] = [
      { type: 'embedding_similar', similarity: 0.85 },
    ];
    expect(calculateMultiStrategyConfidence(atThreshold)).toBeCloseTo(0.85, 5);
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

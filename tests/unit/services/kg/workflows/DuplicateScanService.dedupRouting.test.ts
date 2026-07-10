/**
 * DuplicateScanService — UnifiedDedupMatcher routing (Story 52.4, Phase 3)
 *
 * Verifies the on-demand scan path (`runFullScan`) routes every pair
 * comparison through `UnifiedDedupMatcher` instead of the old per-strategy
 * `findMatchReasons` switch + `calculateMultiStrategyConfidence`:
 *  - a `keepSeparate`-flagged pair (aggregation "never merge" rule) is never
 *    surfaced, even though its raw fields would otherwise score very high.
 *  - an otherwise-identical pair WITHOUT that rule IS surfaced.
 *  - the default `similarity_threshold` is `DeduplicationConfig.thresholds
 *    .reviewThreshold` (0.65), not the old hardcoded 0.7 — and the gate is
 *    driven by `band`/`confidence` from the adapter, not a local strategy
 *    switch.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { DuplicateScanService } from '../../../../../src/services/kg/workflows/DuplicateScanService';
import { UnifiedDedupMatcher } from '../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../src/services/kg/workflows/deduplication/config';
import type { AggregationRuleService } from '../../../../../src/services/kg/workflows/deduplication/AggregationRuleService';

interface RawContactRow {
  id: string;
  type: string;
  properties: string;
  is_current: number;
  created_at: string;
  updated_at: string;
}

function row(id: string, props: Record<string, unknown>): RawContactRow {
  return {
    id,
    type: 'Contact',
    properties: JSON.stringify(props),
    is_current: 1,
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
  };
}

function buildMockDb(contactRows: RawContactRow[]) {
  const runMock = vi.fn().mockReturnValue({ changes: 1 });
  const prepare = vi.fn((sql: string) => {
    if (sql.includes('SELECT * FROM entities')) {
      return { all: () => contactRows, get: vi.fn(), run: vi.fn() };
    }
    // duplicate_suggestions INSERT and any other statement
    return { all: () => [], get: vi.fn(() => null), run: runMock };
  });
  return { db: { prepare }, runMock };
}

describe('DuplicateScanService - UnifiedDedupMatcher routing (Story 52.4 Phase 3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never surfaces a keepSeparate-flagged pair, even with identical fields', async () => {
    // contact-a / contact-b are field-for-field identical (would otherwise
    // be a slam-dunk 'auto' band) but are flagged "never merge" by the
    // aggregation rule service. contact-c / contact-d are equally identical
    // but have NO such rule and must still surface.
    const contactRows = [
      row('contact-a', {
        first_name: 'John',
        last_name: 'Keepseparate',
        email: 'dup@example.com',
        source: 'linkedin',
      }),
      row('contact-b', {
        first_name: 'John',
        last_name: 'Keepseparate',
        email: 'dup@example.com',
        source: 'linkedin',
      }),
      row('contact-c', {
        first_name: 'Amy',
        last_name: 'Overlap',
        email: 'amy@example.com',
        source: 'gmail',
      }),
      row('contact-d', {
        first_name: 'Amy',
        last_name: 'Overlap',
        email: 'amy@example.com',
        source: 'apple',
      }),
    ];
    const { db } = buildMockDb(contactRows);

    const fakeAggregationRuleService = {
      isKeepSeparate: vi.fn((a: string, b: string) => {
        const pair = [a, b].sort();
        return pair[0] === 'contact-a' && pair[1] === 'contact-b';
      }),
    } as unknown as AggregationRuleService;

    const unifiedMatcher = new UnifiedDedupMatcher({
      aggregationRuleService: fakeAggregationRuleService,
    });
    const service = new DuplicateScanService(db as any, unifiedMatcher);

    const result = await service.runFullScan({});

    expect(result.success).toBe(true);
    const pairs = result.data!.suggestions.map((s) =>
      [s.contact1_id, s.contact2_id].sort().join(':')
    );

    expect(pairs).not.toContain('contact-a:contact-b');
    expect(pairs).toContain('contact-c:contact-d');
  });

  it('uses DeduplicationConfig.thresholds.reviewThreshold (0.65), not a hardcoded 0.7, as the default gate', async () => {
    const contactRows = [
      row('contact-x', {
        first_name: 'Review',
        last_name: 'Band',
        email: 'x@example.com',
      }),
      row('contact-y', {
        first_name: 'Review',
        last_name: 'Band',
        email: 'y@example.com',
      }),
    ];
    const { db } = buildMockDb(contactRows);
    const unifiedMatcher = new UnifiedDedupMatcher();
    const service = new DuplicateScanService(db as any, unifiedMatcher);

    // Force a deterministic 'review'-band score of 0.68 — between the new
    // default (0.65) and the old hardcoded literal (0.7) — to prove the
    // default now admits it.
    vi.spyOn(UnifiedDedupMatcher.prototype, 'scorePair').mockReturnValue({
      overall: 0.68,
      band: 'review',
      isDuplicate: true,
      fieldScores: { last_name: 1 },
      fieldBreakdown: [
        {
          field: 'name',
          valueA: 'Review Band',
          valueB: 'Review Band',
          agreement: 'agree',
          weight: 1,
        },
      ],
      sameSource: false,
      keepSeparate: false,
    });

    expect(DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold).toBe(0.65);

    const result = await service.runFullScan({});

    expect(result.success).toBe(true);
    expect(result.data!.suggestions).toHaveLength(1);
    expect(result.data!.suggestions[0].confidence).toBeCloseTo(0.68, 2);
  });

  it('gates on the caller-supplied similarity_threshold via the adapter score', async () => {
    const contactRows = [
      row('contact-x', { first_name: 'A', last_name: 'B', email: 'x@ex.com' }),
      row('contact-y', { first_name: 'A', last_name: 'B', email: 'y@ex.com' }),
    ];
    const { db } = buildMockDb(contactRows);
    const unifiedMatcher = new UnifiedDedupMatcher();
    const service = new DuplicateScanService(db as any, unifiedMatcher);

    vi.spyOn(UnifiedDedupMatcher.prototype, 'scorePair').mockReturnValue({
      overall: 0.68,
      band: 'review',
      isDuplicate: true,
      fieldScores: { last_name: 1 },
      fieldBreakdown: [
        {
          field: 'name',
          valueA: 'A B',
          valueB: 'A B',
          agreement: 'agree',
          weight: 1,
        },
      ],
      sameSource: false,
      keepSeparate: false,
    });

    // Caller asks for a stricter bar than the 0.68 score clears.
    const result = await service.runFullScan({ similarity_threshold: 0.9 });

    expect(result.success).toBe(true);
    expect(result.data!.suggestions).toHaveLength(0);
  });
});

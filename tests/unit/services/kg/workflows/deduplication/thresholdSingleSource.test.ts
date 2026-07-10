// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.4 Phase 2 (AC2) — single source of truth for the dedup duplicate
 * cutoff.
 *
 * After Phase 2, the pipeline no longer carries divergent 0.8 / 0.85 threshold
 * literals: every default duplicate cutoff traces to
 * `DeduplicationConfig.thresholds.reviewThreshold`. These tests prove that:
 *
 *  1. Changing `DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold` (the one
 *     canonical source) changes what the orchestrator, MatchingService, and
 *     DeduplicationService treat as the default cutoff — verified by
 *     re-importing those modules after mutating the source.
 *  2. Behaviorally, a Contact pair whose score sits between the review cutoff
 *     (0.65) and auto-merge (0.93) is flagged as a duplicate at the default
 *     threshold but NOT at an overriding 0.99 threshold.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import type { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { createContact } from '../../../../../fixtures/deduplication-orchestrator-fixtures';

const CONFIG_PATH =
  '../../../../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';
const ORCH_TYPES_PATH =
  '../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.types';
const MATCHING_PATH =
  '../../../../../../src/services/kg/workflows/deduplication/orchestration/MatchingService';
const DEDUP_SERVICE_PATH =
  '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';

/**
 * Reset the module registry, mutate the canonical reviewThreshold, then import
 * a consumer module so its module-level default recomputes against the mutated
 * value. Every consumer re-imported after the mutation shares the same fresh
 * config instance.
 */
async function loadConsumersWithReviewThreshold(value: number) {
  vi.resetModules();
  const config = await import(CONFIG_PATH);
  config.DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold = value;

  const orchTypes = await import(ORCH_TYPES_PATH);
  const matching = await import(MATCHING_PATH);
  const dedup = await import(DEDUP_SERVICE_PATH);
  return { config, orchTypes, matching, dedup };
}

describe('Dedup threshold single source of truth (Story 52.4 AC2)', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('orchestrator DEFAULT_CONFIG.threshold follows reviewThreshold', async () => {
    const canonical = await loadConsumersWithReviewThreshold(0.65);
    expect(
      canonical.config.DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold
    ).toBe(0.65);
    expect(canonical.orchTypes.DEFAULT_CONFIG.threshold).toBe(0.65);

    const shifted = await loadConsumersWithReviewThreshold(0.42);
    expect(shifted.orchTypes.DEFAULT_CONFIG.threshold).toBe(0.42);
  });

  it('MatchingService default cutoff follows reviewThreshold', async () => {
    // Fresh import at review=0.65: a pair scoring exactly 0.65 is a duplicate
    // (inclusive), 0.64 is not.
    const { matching } = await loadConsumersWithReviewThreshold(0.65);
    const service = new matching.MatchingService();

    const at = service.matchPair(
      { pair: [{}, {}], score: { overall: 0.65 } } as never,
      'Contact'
    );
    const below = service.matchPair(
      { pair: [{}, {}], score: { overall: 0.64 } } as never,
      'Contact'
    );
    expect(at.data.isDuplicate).toBe(true);
    expect(below.data.isDuplicate).toBe(false);

    // Re-import with review=0.9: now 0.65 is below the default cutoff.
    const shifted = await loadConsumersWithReviewThreshold(0.9);
    const shiftedService = new shifted.matching.MatchingService();
    const nowBelow = shiftedService.matchPair(
      { pair: [{}, {}], score: { overall: 0.65 } } as never,
      'Contact'
    );
    expect(nowBelow.data.isDuplicate).toBe(false);
  });

  it('pipeline: a pair scoring 0.7 is a duplicate at the default cutoff (0.65) but not at 0.99', async () => {
    const { dedup } = await loadConsumersWithReviewThreshold(0.65);

    // Stub matcher that scores every Contact pair at 0.7 — between the review
    // cutoff (0.65) and auto-merge (0.93). Routed for Contact comparisons.
    const stubMatcher = {
      scoreNormalized: (): {
        overall: number;
        fieldScores: Record<string, number>;
        explanation: string;
      } => ({
        overall: 0.7,
        fieldScores: { email: 1, name: 1 },
        explanation: 'stub',
      }),
    } as unknown as UnifiedDedupMatcher;

    const service = new dedup.DeduplicationService({}, {}, stubMatcher);

    // Two contacts that block together (same email domain + last name) but are
    // NOT exact-hash duplicates (different local-part emails) so they reach the
    // comparison/matching stages where the threshold is applied.
    const a = createContact('sst-a', {
      properties: {
        email: 'john.a@example.com',
        first_name: 'John',
        last_name: 'Doe',
      },
    });
    const b = createContact('sst-b', {
      properties: {
        email: 'john.b@example.com',
        first_name: 'John',
        last_name: 'Doe',
      },
    });

    const asDup = await service.findAllDuplicates([a, b], 'Contact');
    expect(asDup.success).toBe(true);
    expect(asDup.data.clusters).toHaveLength(1);
    expect(asDup.data.clusters[0].size).toBe(2);

    const notDup = await service.findAllDuplicates([a, b], 'Contact', 0.99);
    expect(notDup.success).toBe(true);
    expect(notDup.data.clusters).toHaveLength(0);
  });
});

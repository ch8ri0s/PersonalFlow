// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — orchestrator progress reporting.
 *
 * Cancellation alone leaves the user staring at a spinner with no idea
 * whether cancelling is worth it. The orchestrator therefore publishes a
 * determinate 0–100 percentage: coarse jumps on stage boundaries, and
 * fine-grained ticks inside the comparison stage where the time goes.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationOrchestrator } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator';
import { STAGE_PROGRESS_BOUNDS } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/deduplicationProgress';
import type { ActivityRegistryService } from '../../../../../../../src/services/kg/orchestration/ActivityRegistryService';
import type {
  ComparisonResult,
  DeduplicationProgressEvent,
} from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.types';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';

/** Pair count the fake comparison service pretends to work through. */
const PAIR_COUNT = 8;

function entity(id: string): Entity {
  return {
    id,
    type: 'Contact',
    name: `Contact ${id}`,
    properties: { first_name: 'Contact', last_name: id },
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function normalized(id: string): NormalizedEntity {
  return {
    id,
    type: 'Contact',
    normalizedFields: { firstName: 'contact', lastName: id },
    blockingKeys: ['block'],
    originalEntity: entity(id),
  } as unknown as NormalizedEntity;
}

interface ActivityUpdate {
  progress_percent?: number;
  current_stage?: string | null;
}

function createFakeRegistry(): {
  registry: ActivityRegistryService;
  updates: ActivityUpdate[];
} {
  const updates: ActivityUpdate[] = [];
  const registry = {
    registerActivity: vi.fn(() => ({ id: 'activity-1' })),
    updateActivity: vi.fn((_id: string, data: ActivityUpdate) => {
      updates.push(data);
    }),
    completeActivity: vi.fn(),
    failActivity: vi.fn(),
  } as unknown as ActivityRegistryService;
  return { registry, updates };
}

/**
 * Stage services stubbed to the structural interfaces the orchestrator
 * declares, so this suite exercises orchestration rather than scoring.
 */
function createOrchestrator(): DeduplicationOrchestrator {
  const pairs = Array.from({ length: PAIR_COUNT }, (_, i) => [
    normalized(`a-${i}`),
    normalized(`b-${i}`),
  ]) as Array<[NormalizedEntity, NormalizedEntity]>;

  return new DeduplicationOrchestrator({
    preprocessingService: {
      batchNormalize: vi.fn(() => ({
        success: true,
        data: pairs.flat(),
      })),
    },
    blockingService: {
      createBlocks: vi.fn(() => ({
        success: true,
        data: new Map([['block', pairs.flat()]]),
      })),
      getCandidatePairs: vi.fn(() => ({ success: true, data: pairs })),
    },
    comparisonService: {
      batchCompare: vi.fn(
        async (
          input: Array<[NormalizedEntity, NormalizedEntity]>,
          _type: unknown,
          onProgress?: (compared: number, total: number) => void
        ) => {
          // Mimic the real service: a tick per chunk, then a final tick.
          onProgress?.(input.length / 2, input.length);
          onProgress?.(input.length, input.length);
          return { success: true, data: [] as ComparisonResult[] };
        }
      ),
    },
    matchingService: {
      batchMatch: vi.fn(() => ({ success: true, data: [] })),
    },
    clusteringService: {
      buildClusters: vi.fn(() => ({ success: true, data: [] })),
    },
  } as never);
}

describe('DeduplicationOrchestrator — progress reporting', () => {
  let orchestrator: DeduplicationOrchestrator;

  beforeEach(() => {
    orchestrator = createOrchestrator();
  });

  it('pushes a determinate progress percentage to the activity registry', async () => {
    const { registry, updates } = createFakeRegistry();
    orchestrator.setActivityRegistry(registry);

    const result = await orchestrator.deduplicate(
      [entity('a-0'), entity('b-0')],
      'Contact'
    );

    expect(result.success).toBe(true);
    const percents = updates
      .map((u) => u.progress_percent)
      .filter((p): p is number => typeof p === 'number');

    expect(percents.length).toBeGreaterThan(0);
    for (let i = 1; i < percents.length; i++) {
      expect(percents[i]).toBeGreaterThanOrEqual(percents[i - 1]!);
    }
  });

  it('reports comparison sub-progress inside the comparison band', async () => {
    const { registry, updates } = createFakeRegistry();
    orchestrator.setActivityRegistry(registry);

    await orchestrator.deduplicate([entity('a-0'), entity('b-0')], 'Contact');

    const { start, end } = STAGE_PROGRESS_BOUNDS.comparison;
    const midBand = Math.round((start + end) / 2);
    const percents = updates.map((u) => u.progress_percent);

    // The half-way tick from batchCompare must land mid-band, not on a
    // stage boundary — that is the whole point of sub-stage progress.
    expect(percents).toContain(midBand);
    expect(percents).toContain(end);
  });

  it('emits progress events for in-process subscribers', async () => {
    const events: DeduplicationProgressEvent[] = [];
    orchestrator.on('progress', (e: DeduplicationProgressEvent) =>
      events.push(e)
    );

    await orchestrator.deduplicate([entity('a-0'), entity('b-0')], 'Contact');

    expect(events.map((e) => e.stage)).toContain('comparison');
    const comparisonEvents = events.filter((e) => e.stage === 'comparison');
    expect(comparisonEvents.at(-1)).toMatchObject({
      stage: 'comparison',
      percent: STAGE_PROGRESS_BOUNDS.comparison.end,
      completed: PAIR_COUNT,
      total: PAIR_COUNT,
    });
  });

  it('runs without an activity registry wired', async () => {
    const events: DeduplicationProgressEvent[] = [];
    orchestrator.on('progress', (e: DeduplicationProgressEvent) =>
      events.push(e)
    );

    const result = await orchestrator.deduplicate(
      [entity('a-0'), entity('b-0')],
      'Contact'
    );

    expect(result.success).toBe(true);
    expect(events.length).toBeGreaterThan(0);
  });

  it('suppresses progress events when emitEvents is disabled', async () => {
    const events: DeduplicationProgressEvent[] = [];
    orchestrator.on('progress', (e: DeduplicationProgressEvent) =>
      events.push(e)
    );

    await orchestrator.deduplicate([entity('a-0'), entity('b-0')], 'Contact', {
      emitEvents: false,
    });

    expect(events).toEqual([]);
  });
});

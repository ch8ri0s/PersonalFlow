// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — findAllDuplicates publishes determinate progress.
 *
 * Cancellation alone leaves the user staring at a spinner with no idea
 * whether cancelling is worth it. The pipeline therefore publishes a 0–100
 * percentage: coarse jumps on stage boundaries, and fine-grained ticks inside
 * the comparison stage where a large scan spends its time.
 *
 * Driven through the DeduplicationService facade per ADR-009 — the stage
 * bands and per-chunk ticks are asserted from the public progress events, not
 * by importing orchestration internals.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationService } from '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import type { ActivityRegistryService } from '../../../../../../src/services/kg/orchestration/ActivityRegistryService';
import { createContact } from '../../../../../fixtures/deduplication-orchestrator-fixtures';

/**
 * Comparison band on the 0–100 scale. Pinned here as a behavioural contract
 * for the UI (a value strictly inside the band means "still comparing").
 */
const COMPARISON_BAND = { start: 20, end: 85 };

/** ComparisonService yields to the event loop (and ticks) every 250 pairs. */
const COMPARISON_TICK_EVERY = 250;

/**
 * 30 contacts sharing an email domain fall into one block — C(30, 2) = 435
 * candidate pairs, enough to cross a tick boundary before the final tick.
 */
const SHARED_DOMAIN_CONTACTS = 30;

interface ProgressEvent {
  stage: string;
  percent: number;
  completed?: number;
  total?: number;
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

function sharedDomainContacts() {
  return Array.from({ length: SHARED_DOMAIN_CONTACTS }, (_, i) =>
    createContact(`contact-${i}`, {
      properties: {
        email: `person${i}@shared.example`,
        first_name: `First${i}`,
        last_name: `Last${i}`,
      },
    })
  );
}

describe('DeduplicationService.findAllDuplicates progress (PERF-02)', () => {
  let service: DeduplicationService;

  beforeEach(() => {
    service = new DeduplicationService({});
  });

  it('pushes a monotonic determinate percentage to the activity registry', async () => {
    const { registry, updates } = createFakeRegistry();
    service.setActivityRegistry(registry);

    const result = await service.findAllDuplicates(
      sharedDomainContacts(),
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
    expect(percents.at(-1)).toBe(100);
  });

  it('reports comparison sub-progress strictly inside the comparison band', async () => {
    const { registry, updates } = createFakeRegistry();
    service.setActivityRegistry(registry);

    await service.findAllDuplicates(sharedDomainContacts(), 'Contact');

    const percents = updates
      .map((u) => u.progress_percent)
      .filter((p): p is number => typeof p === 'number');

    // A tick landing strictly inside the band is the whole point of
    // sub-stage progress: "stage N of 6" would sit on a boundary instead.
    const midBand = percents.filter(
      (p) => p > COMPARISON_BAND.start && p < COMPARISON_BAND.end
    );
    expect(midBand.length).toBeGreaterThan(0);
    expect(percents).toContain(COMPARISON_BAND.end);
  });

  it('ticks once per comparison chunk and maps pairs onto the band', async () => {
    const events: ProgressEvent[] = [];
    service.on('progress', (e: ProgressEvent) => events.push(e));

    await service.findAllDuplicates(sharedDomainContacts(), 'Contact');

    // Skip the stage-entry event (completed 0 / total 0): only ticks that
    // carry a pair count exercise the sub-stage mapping.
    const comparison = events.filter(
      (e) => e.stage === 'comparison' && (e.total ?? 0) > 0
    );
    expect(comparison.length).toBeGreaterThanOrEqual(2);

    const first = comparison[0]!;
    expect(first.completed).toBe(COMPARISON_TICK_EVERY);
    expect(first.total).toBeGreaterThan(COMPARISON_TICK_EVERY);
    const span = COMPARISON_BAND.end - COMPARISON_BAND.start;
    expect(first.percent).toBe(
      Math.round(
        COMPARISON_BAND.start + (first.completed! / first.total!) * span
      )
    );

    expect(comparison.at(-1)).toMatchObject({
      stage: 'comparison',
      percent: COMPARISON_BAND.end,
      completed: first.total,
      total: first.total,
    });
  });

  it('emits progress events without an activity registry wired', async () => {
    const events: ProgressEvent[] = [];
    service.on('progress', (e: ProgressEvent) => events.push(e));

    const result = await service.findAllDuplicates(
      sharedDomainContacts(),
      'Contact'
    );

    expect(result.success).toBe(true);
    expect(events.length).toBeGreaterThan(0);
  });

  it('suppresses progress events when emitEvents is disabled', async () => {
    const events: ProgressEvent[] = [];
    service.on('progress', (e: ProgressEvent) => events.push(e));

    await service
      .getOrchestrator()
      .deduplicate(sharedDomainContacts(), 'Contact', { emitEvents: false });

    expect(events).toEqual([]);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — `batchCompare` progress reporting.
 *
 * Comparison is the long pole of a full scan, so it reports how many pairs
 * it has scored at the same points where it already yields to the event
 * loop. Without that, the renderer can only show an indeterminate spinner.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ComparisonService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import { ContactDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';

function normalizedContact(id: string): NormalizedEntity {
  const originalEntity: Entity = {
    id,
    type: 'Contact',
    name: `Person ${id}`,
    properties: {
      emails: [{ value: `${id}@example.com`, isPrimary: true }],
      first_name: 'Person',
      last_name: id,
    },
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return {
    id,
    type: 'Contact',
    normalizedFields: {
      email: `${id}@example.com`,
      firstName: 'person',
      lastName: id,
    },
    blockingKeys: [],
    originalEntity,
  };
}

function makePairs(count: number): Array<[NormalizedEntity, NormalizedEntity]> {
  return Array.from({ length: count }, (_, i) => [
    normalizedContact(`a-${i}`),
    normalizedContact(`b-${i}`),
  ]);
}

describe('ComparisonService.batchCompare — progress reporting', () => {
  let service: ComparisonService;

  beforeEach(() => {
    service = new ComparisonService(
      new ContactDeduplicationStrategy(),
      new CompanyDeduplicationStrategy()
    );
  });

  it('reports a final progress tick covering every pair', async () => {
    const pairs = makePairs(5);
    const ticks: Array<{ compared: number; total: number }> = [];

    const result = await service.batchCompare(
      pairs,
      'Contact',
      (compared, total) => ticks.push({ compared, total })
    );

    expect(result.success).toBe(true);
    expect(ticks.at(-1)).toEqual({ compared: 5, total: 5 });
  });

  it('reports intermediate ticks at the event-loop yield boundaries', async () => {
    // 600 pairs crosses the 250-pair yield chunk twice before the final tick.
    const pairs = makePairs(600);
    const ticks: Array<{ compared: number; total: number }> = [];

    await service.batchCompare(pairs, 'Contact', (compared, total) =>
      ticks.push({ compared, total })
    );

    expect(ticks.map((t) => t.compared)).toEqual([250, 500, 600]);
    expect(ticks.every((t) => t.total === 600)).toBe(true);
  });

  it('reports monotonically increasing counts', async () => {
    const pairs = makePairs(600);
    const compared: number[] = [];

    await service.batchCompare(pairs, 'Contact', (done) => compared.push(done));

    for (let i = 1; i < compared.length; i++) {
      expect(compared[i]).toBeGreaterThan(compared[i - 1]!);
    }
  });

  it('emits no progress for an empty batch', async () => {
    const ticks: number[] = [];

    const result = await service.batchCompare([], 'Contact', (compared) =>
      ticks.push(compared)
    );

    expect(result.success).toBe(true);
    expect(ticks).toEqual([]);
  });

  it('still compares when no progress callback is supplied', async () => {
    const result = await service.batchCompare(makePairs(3), 'Contact');

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(3);
  });

  it('does not let a throwing progress callback fail the batch', async () => {
    const result = await service.batchCompare(makePairs(3), 'Contact', () => {
      throw new Error('listener blew up');
    });

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(3);
  });
});

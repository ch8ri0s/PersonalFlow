// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — findAllDuplicates (UI find-all path) honours AbortSignal.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DeduplicationService } from '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import type { ActivityRegistryService } from '../../../../../../src/services/kg/orchestration/ActivityRegistryService';
import {
  createContact,
  exactDuplicates,
} from '../../../../../fixtures/deduplication-orchestrator-fixtures';

function createFakeRegistry() {
  const registry = {
    registerActivity: vi.fn(() => ({ id: 'activity-1' })),
    updateActivity: vi.fn(),
    completeActivity: vi.fn(),
    failActivity: vi.fn(),
    cancelActivity: vi.fn(() => true),
  };
  return registry as typeof registry & ActivityRegistryService;
}

describe('DeduplicationService.findAllDuplicates AbortSignal (PERF-02)', () => {
  let service: DeduplicationService;

  beforeEach(() => {
    service = new DeduplicationService({});
  });

  it('returns CANCELLED when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await service.findAllDuplicates(
      exactDuplicates,
      'Contact',
      undefined,
      controller.signal
    );

    expect(result.success).toBe(false);
    expect(result.code).toBe('CANCELLED');
    expect(result.error).toMatch(/cancelled/i);
  });

  it('records a user abort as a cancelled activity, not a failed one', async () => {
    const registry = createFakeRegistry();
    service.setActivityRegistry(registry);
    const controller = new AbortController();
    controller.abort();

    const result = await service.findAllDuplicates(
      exactDuplicates,
      'Contact',
      undefined,
      controller.signal
    );

    expect(result.code).toBe('CANCELLED');
    expect(registry.cancelActivity).toHaveBeenCalledWith('activity-1');
    expect(registry.failActivity).not.toHaveBeenCalled();
  });

  it('completes when signal is present but not aborted', async () => {
    const entities = [
      createContact('a', {
        properties: {
          email: 'a@example.com',
          first_name: 'A',
          last_name: 'One',
        },
      }),
      createContact('b', {
        properties: {
          email: 'b@example.com',
          first_name: 'B',
          last_name: 'Two',
        },
      }),
    ];
    const controller = new AbortController();

    const result = await service.findAllDuplicates(
      entities,
      'Contact',
      0.93,
      controller.signal
    );

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
  });
});

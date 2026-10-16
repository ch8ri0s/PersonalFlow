// SPDX-License-Identifier: EUPL-1.2
/**
 * intelligenceDirectClient.gapAnalysis — Story 49.3. The REAL client against a
 * mocked passthrough preload: the request goes out as `{ entity_id }` and the
 * snake_case `GapSignal[]` comes back camelCase, transformed exactly once.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { intelligenceDirectClient } from '../../../src/renderer/src/ipc/clients';

const gapAnalysis = vi.fn();

beforeEach(() => {
  gapAnalysis.mockReset();
  Object.defineProperty(globalThis, 'window', {
    value: {
      kg: {
        invoke: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        intelligence: { gapAnalysis },
      },
    },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

describe('intelligenceDirectClient.gapAnalysis', () => {
  it('sends { entity_id } and returns camelCase gap signals', async () => {
    gapAnalysis.mockResolvedValue({
      success: true,
      data: [
        {
          entity_id: 'contact-1',
          gap_type: 'stale_interaction',
          severity: 'medium',
          description: 'No interaction in 120 days',
          recommended_action: 'Reach out',
          confidence: 1,
          days_since: 120,
        },
      ],
    });

    const result = await intelligenceDirectClient.gapAnalysis({
      entityId: 'contact-1',
    });

    expect(gapAnalysis).toHaveBeenCalledWith({ entity_id: 'contact-1' });
    expect(result).toEqual({
      success: true,
      data: [
        {
          entityId: 'contact-1',
          gapType: 'stale_interaction',
          severity: 'medium',
          description: 'No interaction in 120 days',
          recommendedAction: 'Reach out',
          confidence: 1,
          daysSince: 120,
        },
      ],
    });
  });

  it('passes a failed result through', async () => {
    gapAnalysis.mockResolvedValue({
      success: false,
      error: 'Entity not found',
      code: 'NOT_FOUND',
    });

    const result = await intelligenceDirectClient.gapAnalysis({
      entityId: 'missing',
    });

    expect(result.success).toBe(false);
  });

  it('turns a thrown invoke into a failed result instead of throwing', async () => {
    gapAnalysis.mockRejectedValue(new Error('boom'));

    const result = await intelligenceDirectClient.gapAnalysis({
      entityId: 'contact-1',
    });

    expect(result).toMatchObject({ success: false, code: 'IPC_ERROR' });
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2, I/O matrix "Burst": 10 changes in 200ms through the REAL
 * renderer change path (`dataService`, whose subscription manager coalesces
 * a burst) give one fetch, then one apply. The ≥333ms spacing between
 * applies is proven on a fake clock in `onboardingGraphThrottle.test.ts`.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnboardingGraphView } from '../../../../types/kg-api-core';

const mockGetOnboardingGraph = vi.fn();

vi.mock('../../../../ipc/clients', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  relationDirectClient: {
    getOnboardingGraph: (...args: unknown[]) => mockGetOnboardingGraph(...args),
  },
}));

import { dataService } from '../../../../services/UnifiedDataService';
import { useOnboardingGraph } from '../useOnboardingGraph';

function graphOf(contacts: number): OnboardingGraphView {
  return {
    contactTotal: contacts,
    organisationTotal: 0,
    contacts: Array.from({ length: contacts }, (_, i) => ({ id: `c${i}` })),
    organisations: [],
    links: [],
  };
}

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useOnboardingGraph — burst through dataService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockGetOnboardingGraph.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('10 changes in 200ms → one fetch, then one apply', async () => {
    mockGetOnboardingGraph.mockResolvedValue({
      success: true,
      data: graphOf(0),
    });
    const { result, unmount } = renderHook(() => useOnboardingGraph());
    await flush();
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(1);
    expect(result.current.batch).toBe(1);

    mockGetOnboardingGraph.mockResolvedValue({
      success: true,
      data: graphOf(10),
    });
    for (let i = 0; i < 10; i += 1) {
      dataService.notifyExternalChange({
        entityType: 'contact',
        operation: 'created',
        entityId: `c${i}`,
      });
      await flush(20);
    }
    await flush(1000);

    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
    expect(result.current.batch).toBe(2);
    expect(result.current.snapshot?.contactTotal).toBe(10);
    unmount();
  });
});

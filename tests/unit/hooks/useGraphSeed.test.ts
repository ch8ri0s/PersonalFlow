// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useGraphSeed — specifically the Story 61.1 change where
 * 'workRelationships' (Company mode) becomes a full load of Contacts +
 * Companies, closing the previous companies-only/expand-on-click gap.
 */

import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockGetByType = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: {
    getByType: (...args: unknown[]) => mockGetByType(...args),
  },
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { useGraphSeed } from '../../../src/renderer/src/hooks/domain/useGraphSeed';

function entityRow(id: string, name: string) {
  return { id, name, updated_at: '2026-01-01T00:00:00Z' };
}

describe('useGraphSeed — workRelationships (Company mode, Story 61.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches both Contact and Company entities (full load, no expand-on-click)', async () => {
    mockGetByType.mockImplementation(({ type }: { type: string }) => {
      if (type === 'Contact') {
        return Promise.resolve({
          success: true,
          data: {
            entities: [entityRow('c1', 'Alice'), entityRow('c2', 'Bob')],
          },
        });
      }
      if (type === 'Company') {
        return Promise.resolve({
          success: true,
          data: { entities: [entityRow('co1', 'Acme')] },
        });
      }
      throw new Error(`unexpected type ${type}`);
    });

    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'workRelationships' })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const types = mockGetByType.mock.calls.map((c) => c[0].type).sort();
    expect(types).toEqual(['Company', 'Contact']);

    const entityTypes = result.current.seedNodes
      .map((n) => n.entityType)
      .sort();
    expect(entityTypes).toEqual(['Company', 'Contact', 'Contact']);
  });

  it('fetches the same Contact+Company shape for allRelationships (both branches now identical)', async () => {
    mockGetByType.mockImplementation(() =>
      Promise.resolve({ success: true, data: { entities: [] } })
    );

    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'allRelationships' })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const types = mockGetByType.mock.calls.map((c) => c[0].type).sort();
    expect(types).toEqual(['Company', 'Contact']);
  });

  it('surfaces a backend failure as an error and clears seed nodes', async () => {
    mockGetByType.mockResolvedValue({
      success: false,
      error: 'boom',
    });

    const { result } = renderHook(() =>
      useGraphSeed({ viewMode: 'workRelationships' })
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBeTruthy();
    expect(result.current.seedNodes).toEqual([]);
  });
});

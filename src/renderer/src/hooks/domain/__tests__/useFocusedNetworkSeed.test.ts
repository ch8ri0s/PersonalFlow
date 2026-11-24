// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useFocusedNetworkSeed } from '../useFocusedNetworkSeed';

const mockNetwork = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (window as any).kg = {
    relation: {
      network: mockNetwork,
    },
  };
});

describe('useFocusedNetworkSeed', () => {
  it('does nothing when entityId is null', () => {
    const { result } = renderHook(() => useFocusedNetworkSeed(null));

    expect(mockNetwork).not.toHaveBeenCalled();
    expect(result.current.seedNodes).toEqual([]);
  });

  it('fetches a 2-hop network for the given entity', async () => {
    mockNetwork.mockResolvedValue({
      success: true,
      data: { nodes: [], edges: [] },
    });

    renderHook(() => useFocusedNetworkSeed('contact-1'));

    await waitFor(() => {
      expect(mockNetwork).toHaveBeenCalledWith('contact-1', 2);
    });
  });

  it('shapes contact -> company -> coworkers into seed nodes marked isSeed', async () => {
    mockNetwork.mockResolvedValue({
      success: true,
      data: {
        nodes: [
          {
            entity: { id: 'contact-1', name: 'Alice', type: 'Contact' },
            depth: 0,
          },
          { entity: { id: 'acme', name: 'Acme', type: 'Company' }, depth: 1 },
          {
            entity: { id: 'contact-2', name: 'Bob', type: 'Contact' },
            depth: 2,
          },
        ],
        edges: [
          { from: 'contact-1', to: 'acme', relationType: 'works_at' },
          { from: 'contact-2', to: 'acme', relationType: 'works_at' },
        ],
      },
    });

    const { result } = renderHook(() => useFocusedNetworkSeed('contact-1'));

    await waitFor(() => expect(result.current.seedNodes).toHaveLength(3));

    const ids = result.current.seedNodes.map((n) => n.id).sort();
    expect(ids).toEqual(['acme', 'contact-1', 'contact-2']);
    expect(result.current.seedNodes.every((n) => n.isSeed)).toBe(true);

    const acmeNode = result.current.seedNodes.find((n) => n.id === 'acme');
    expect(acmeNode?.entityType).toBe('Company');
    expect(acmeNode?.label).toBe('Acme');
  });

  it('surfaces a backend error', async () => {
    mockNetwork.mockResolvedValue({ success: false, error: 'boom' });

    const { result } = renderHook(() => useFocusedNetworkSeed('contact-1'));

    await waitFor(() => expect(result.current.error).toBe('boom'));
    expect(result.current.seedNodes).toEqual([]);
  });

  // DW-322 — the view's Retry: refetch clears the error and reports loading
  // until the network lands.
  it('refetch clears a load error, is loading while in flight, then shows the network', async () => {
    mockNetwork.mockResolvedValueOnce({ success: false, error: 'boom' });
    const { result } = renderHook(() => useFocusedNetworkSeed('contact-1'));
    await waitFor(() => expect(result.current.error).toBe('boom'));

    let release: () => void = () => {};
    mockNetwork.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return {
        success: true,
        data: {
          nodes: [
            {
              entity: { id: 'contact-1', name: 'Alice', type: 'Contact' },
              depth: 0,
            },
          ],
          edges: [],
        },
      };
    });
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.refetch();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      release();
      await pending;
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.seedNodes).toHaveLength(1);
  });

  it('refetches when entityId changes', async () => {
    mockNetwork.mockResolvedValue({
      success: true,
      data: { nodes: [], edges: [] },
    });

    const { rerender } = renderHook(
      ({ id }: { id: string | null }) => useFocusedNetworkSeed(id),
      { initialProps: { id: 'contact-1' } }
    );

    await waitFor(() =>
      expect(mockNetwork).toHaveBeenCalledWith('contact-1', 2)
    );

    rerender({ id: 'contact-2' });

    await waitFor(() =>
      expect(mockNetwork).toHaveBeenCalledWith('contact-2', 2)
    );
  });
});

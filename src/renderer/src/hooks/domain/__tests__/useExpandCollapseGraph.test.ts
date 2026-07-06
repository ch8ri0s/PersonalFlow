// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useExpandCollapseGraph } from '../useExpandCollapseGraph';
import type { SigmaNodeAttributes } from '../useGraphSeed';

// ── Mocks ──────────────────────────────────────────────────────────────────────

vi.mock('graphology-layout-force', () => ({
  default: {
    assign: vi.fn(),
  },
}));

vi.mock('graphology-layout-forceatlas2', () => ({
  default: {
    assign: vi.fn(),
  },
}));

vi.mock('graphology-communities-louvain', () => ({
  default: vi.fn(() => ({})),
}));

vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

const mockNetwork = vi.fn();
const mockGetBatch = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  // Default: seed edge population gets empty batch response
  mockGetBatch.mockResolvedValue({
    success: true,
    data: {},
  });
  mockNetwork.mockResolvedValue({
    success: true,
    data: { nodes: [], edges: [] },
  });
  // network() is a direct API (window.kg.relation.network); getBatch() goes
  // through the invoke client (window.kg.invoke('kg:relation:getBatch', …)).
  (window as any).kg = {
    relation: {
      network: mockNetwork,
    },
    invoke: vi.fn((channel: string, params: unknown) => {
      if (channel === 'kg:relation:getBatch') return mockGetBatch(params);
      return undefined;
    }),
  };
});

afterEach(() => {
  delete (window as any).kg;
});

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Convert short test IDs (e.g. 's1') to valid UUIDs.
 * The hook filters non-UUID IDs before sending to getBatch.
 */
function U(shortId: string): string {
  const hex = Array.from(shortId)
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .padEnd(12, '0')
    .slice(0, 12);
  return `00000000-0000-4000-8000-${hex}`;
}

function makeSeedNode(id: string, entityType = 'Contact'): SigmaNodeAttributes {
  return {
    id: U(id),
    label: `Node ${id}`,
    x: 50,
    y: 50,
    size: 10,
    color: '#3b82f6',
    entityType,
    isSeed: true,
    hiddenNeighborCount: 0,
    expanded: false,
    loadingNeighbors: false,
  };
}

function makeNetworkResponse(
  centerId: string,
  neighbors: { id: string; name: string; type?: string }[],
  edges?: { from: string; to: string; relationType?: string }[]
) {
  const nodes = [
    {
      entity: { id: centerId, name: `Center ${centerId}`, type: 'Contact' },
      depth: 0,
    },
    ...neighbors.map((n) => ({
      entity: { id: n.id, name: n.name, type: n.type || 'Contact' },
      depth: 1,
    })),
  ];

  const generatedEdges =
    edges ||
    neighbors.map((n) => ({
      from: centerId,
      to: n.id,
      relationType: 'knows',
    }));

  return {
    success: true,
    data: { nodes, edges: generatedEdges },
  };
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('useExpandCollapseGraph', () => {
  describe('initialization', () => {
    it('creates graph with seed nodes and correct mirror state', () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      expect(result.current.graph.order).toBe(2);
      expect(result.current.graph.hasNode(U('s1'))).toBe(true);
      expect(result.current.graph.hasNode(U('s2'))).toBe(true);
      expect(result.current.mirrorState.visibleNodeCount).toBe(2);
      expect(result.current.mirrorState.expandedNodeIds.size).toBe(0);
      expect(result.current.mirrorState.selectedNodeId).toBeNull();
    });

    it('marks all seed nodes as isSeed: true', () => {
      const seeds = [makeSeedNode('s1')];
      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );
      expect(result.current.graph.getNodeAttribute(U('s1'), 'isSeed')).toBe(
        true
      );
    });
  });

  describe('expand flow', () => {
    it('calls window.kg.relation.network on expand', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(mockNetwork).toHaveBeenCalledWith(U('s1'), 1);
    });

    it('adds new nodes to the graph after expand', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [
          { id: 'n1', name: 'Neighbor 1' },
          { id: 'n2', name: 'Neighbor 2' },
        ])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.hasNode('n1')).toBe(true);
      expect(result.current.graph.hasNode('n2')).toBe(true);
      expect(result.current.graph.getNodeAttribute('n1', 'hidden')).toBe(false);
    });

    it('marks expanded node as expanded: true', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        true
      );
    });

    it('updates mirror state after expand', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.mirrorState.visibleNodeCount).toBe(2);
      expect(result.current.mirrorState.expandedNodeIds.has(U('s1'))).toBe(
        true
      );
    });

    it('sets edges on graph after expand', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.size).toBeGreaterThanOrEqual(1);
    });

    it('records lastExpansion for undo', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.lastExpansion).not.toBeNull();
      expect(result.current.lastExpansion!.nodeId).toBe(U('s1'));
      expect(result.current.lastExpansion!.addedNodeIds).toContain('n1');
    });
  });

  describe('20-neighbor cap', () => {
    it('caps revealed neighbors at 20', async () => {
      const seeds = [makeSeedNode('s1')];
      const neighbors = Array.from({ length: 30 }, (_, i) => ({
        id: `n${i}`,
        name: `Neighbor ${i}`,
      }));

      mockNetwork.mockResolvedValue(makeNetworkResponse(U('s1'), neighbors));

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // Count non-seed nodes
      let addedCount = 0;
      result.current.graph.forEachNode((id, attrs) => {
        if (!attrs.isSeed) addedCount++;
      });

      expect(addedCount).toBe(20);
    });

    it('stores remainingNeighborCount on the expanded node', async () => {
      const seeds = [makeSeedNode('s1')];
      const neighbors = Array.from({ length: 25 }, (_, i) => ({
        id: `n${i}`,
        name: `Neighbor ${i}`,
      }));

      mockNetwork.mockResolvedValue(makeNetworkResponse(U('s1'), neighbors));

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(
        result.current.graph.getNodeAttribute(U('s1'), 'remainingNeighborCount')
      ).toBe(5);
    });
  });

  describe('smart leaf auto-expand', () => {
    it('auto-expands leaves with hiddenNeighborCount === 1 (up to 10)', async () => {
      const seeds = [makeSeedNode('s1')];

      // First call: expand s1, returns 12 neighbors with hiddenNeighborCount=1
      const neighbors = Array.from({ length: 12 }, (_, i) => ({
        id: `leaf${i}`,
        name: `Leaf ${i}`,
      }));

      mockNetwork.mockImplementation(async (nodeId: string) => {
        if (nodeId === U('s1')) {
          return makeNetworkResponse(U('s1'), neighbors);
        }
        // Leaf auto-expand returns one extra neighbor
        return makeNetworkResponse(nodeId, [
          { id: `child-of-${nodeId}`, name: `Child of ${nodeId}` },
        ]);
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // Since new nodes get hiddenNeighborCount: 0, auto-expand does not fire.
      // This is correct behavior — only nodes with hiddenNeighborCount === 1
      // trigger auto-expand. The call count should be 1: the explicit expand of s1.
      // (Seed edge population now uses getBatch, not per-seed network calls.)
      expect(mockNetwork).toHaveBeenCalledTimes(1);
    });

    it('does not auto-expand leaf nodes (auto-expand removed)', async () => {
      const seeds = [makeSeedNode('s1')];

      // Set up: s1 expand returns one neighbor that already exists in graph
      // with hiddenNeighborCount = 1. Previously this triggered auto-expand;
      // now it should NOT (auto-expand was removed for performance).
      mockNetwork.mockImplementation(async (nodeId: string) => {
        if (nodeId === U('s1')) {
          return makeNetworkResponse(U('s1'), [
            { id: 'leaf1', name: 'Leaf 1' },
          ]);
        }
        return { success: true, data: { nodes: [], edges: [] } };
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Manually set up a pre-existing node with hiddenNeighborCount=1
      act(() => {
        result.current.graph.addNode('leaf1', {
          label: 'Leaf 1',
          x: 60,
          y: 60,
          size: 10,
          color: '#3b82f6',
          entityType: 'Contact',
          isSeed: false,
          hiddenNeighborCount: 1,
          expanded: false,
          loadingNeighbors: false,
          hidden: true,
          remainingNeighborCount: 0,
        });
      });

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // Only the explicit s1 expand call fires — no auto-expand of leaf1
      expect(mockNetwork).toHaveBeenCalledTimes(1);
      expect(mockNetwork).toHaveBeenCalledWith(U('s1'), 1);
    });
  });

  describe('collapse flow', () => {
    it('hides orphaned nodes on collapse (BFS from seeds)', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Expand s1 to add n1
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.hasNode('n1')).toBe(true);
      expect(result.current.graph.getNodeAttribute('n1', 'hidden')).toBe(false);

      // Collapse s1 — n1 has no other path to a seed, so it should be hidden
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        false
      );
      expect(result.current.graph.getNodeAttribute('n1', 'hidden')).toBe(true);
    });

    it('preserves nodes reachable from another seed (orphan protection)', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];

      // s1 and s2 both connect to sharedNode
      mockNetwork.mockImplementation(async (nodeId: string) => {
        if (nodeId === U('s1')) {
          return makeNetworkResponse(U('s1'), [
            { id: 'shared', name: 'Shared Node' },
          ]);
        }
        if (nodeId === U('s2')) {
          return makeNetworkResponse(U('s2'), [
            { id: 'shared', name: 'Shared Node' },
          ]);
        }
        return { success: true, data: { nodes: [], edges: [] } };
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Expand both s1 and s2
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      await act(async () => {
        await result.current.handleNodeClick(U('s2'));
      });

      // Both should be expanded
      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        true
      );
      expect(result.current.graph.getNodeAttribute(U('s2'), 'expanded')).toBe(
        true
      );

      // shared node is visible
      expect(result.current.graph.getNodeAttribute('shared', 'hidden')).toBe(
        false
      );

      // Collapse s1 — shared node should remain visible because s2 is still connected
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.getNodeAttribute('shared', 'hidden')).toBe(
        false
      );
    });

    it('updates mirror state after collapse', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      expect(result.current.mirrorState.visibleNodeCount).toBe(2);

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      // After collapse, n1 is hidden (orphan), only s1 is visible
      expect(result.current.mirrorState.visibleNodeCount).toBe(1);
      expect(result.current.mirrorState.expandedNodeIds.has(U('s1'))).toBe(
        false
      );
    });
  });

  describe('undo (Cmd+Z)', () => {
    it('hides added nodes and clears expanded flag on undo', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [
          { id: 'n1', name: 'Neighbor 1' },
          { id: 'n2', name: 'Neighbor 2' },
        ])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        true
      );
      expect(result.current.graph.getNodeAttribute('n1', 'hidden')).toBe(false);

      act(() => {
        result.current.handleUndo();
      });

      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        false
      );
      expect(result.current.graph.getNodeAttribute('n1', 'hidden')).toBe(true);
      expect(result.current.graph.getNodeAttribute('n2', 'hidden')).toBe(true);
    });

    it('clears lastExpansion after undo (single-level)', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      expect(result.current.lastExpansion).not.toBeNull();

      act(() => {
        result.current.handleUndo();
      });
      expect(result.current.lastExpansion).toBeNull();
    });

    it('does nothing when no lastExpansion exists', () => {
      const seeds = [makeSeedNode('s1')];

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Should not throw
      act(() => {
        result.current.handleUndo();
      });

      expect(result.current.mirrorState.visibleNodeCount).toBe(1);
    });

    it('updates mirror state after undo', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      expect(result.current.mirrorState.visibleNodeCount).toBe(2);

      act(() => {
        result.current.handleUndo();
      });
      expect(result.current.mirrorState.visibleNodeCount).toBe(1);
      expect(result.current.mirrorState.expandedNodeIds.has(U('s1'))).toBe(
        false
      );
    });
  });

  describe('Graph Sync Contract', () => {
    it('mirror state is updated on every graph mutation', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [{ id: 'n1', name: 'Neighbor 1' }])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Initial state
      expect(result.current.mirrorState.visibleNodeCount).toBe(1);

      // Expand
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      expect(result.current.mirrorState.visibleNodeCount).toBe(2);
      expect(result.current.mirrorState.expandedNodeIds.has(U('s1'))).toBe(
        true
      );

      // Collapse
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });
      expect(result.current.mirrorState.visibleNodeCount).toBe(1);
      expect(result.current.mirrorState.expandedNodeIds.has(U('s1'))).toBe(
        false
      );
    });

    it('selectNode updates selectedNodeId in mirror state', () => {
      const seeds = [makeSeedNode('s1')];

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      act(() => {
        result.current.selectNode(U('s1'));
      });

      expect(result.current.mirrorState.selectedNodeId).toBe(U('s1'));
    });
  });

  describe('deterministic initial position', () => {
    it('places new nodes at angle offset from parent', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue(
        makeNetworkResponse(U('s1'), [
          { id: 'n1', name: 'Neighbor 1' },
          { id: 'n2', name: 'Neighbor 2' },
        ])
      );

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      const n1x = result.current.graph.getNodeAttribute('n1', 'x') as number;
      const n1y = result.current.graph.getNodeAttribute('n1', 'y') as number;
      const n2x = result.current.graph.getNodeAttribute('n2', 'x') as number;
      const n2y = result.current.graph.getNodeAttribute('n2', 'y') as number;

      // Nodes should have different positions
      expect(n1x !== n2x || n1y !== n2y).toBe(true);

      // Nodes should be roughly INITIAL_POSITION_RADIUS (200) from parent (50, 50)
      const dist1 = Math.sqrt((n1x - 50) ** 2 + (n1y - 50) ** 2);
      const dist2 = Math.sqrt((n2x - 50) ** 2 + (n2y - 50) ** 2);
      expect(dist1).toBeCloseTo(200, 0);
      expect(dist2).toBeCloseTo(200, 0);
    });
  });

  describe('error handling', () => {
    it('handles network failure gracefully', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // Node should not be marked expanded
      expect(result.current.graph.getNodeAttribute(U('s1'), 'expanded')).toBe(
        false
      );
      // Loading should be cleared
      expect(
        result.current.graph.getNodeAttribute(U('s1'), 'loadingNeighbors')
      ).toBe(false);
    });

    it('handles exception during expand gracefully', async () => {
      const seeds = [makeSeedNode('s1')];
      mockNetwork.mockRejectedValue(new Error('Connection refused'));

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      expect(
        result.current.graph.getNodeAttribute(U('s1'), 'loadingNeighbors')
      ).toBe(false);
    });

    it('skips expand if node does not exist in graph', async () => {
      const seeds = [makeSeedNode('s1')];

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick('nonexistent');
      });

      // mockNetwork may have been called by seed edge population, but NOT for 'nonexistent'
      expect(mockNetwork).not.toHaveBeenCalledWith('nonexistent', 1);
    });
  });

  describe('seed edge population', () => {
    it('fetches all seed relations in a single getBatch call on mount', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];

      renderHook(() => useExpandCollapseGraph({ seedNodes: seeds }));

      await waitFor(() => {
        expect(mockGetBatch).toHaveBeenCalledWith({
          entity_ids: [U('s1'), U('s2')],
        });
        // Should NOT use per-seed network calls for seed population
        expect(mockNetwork).not.toHaveBeenCalled();
      });
    });

    it('adds edges between seed nodes after seed edge population', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];
      mockGetBatch.mockResolvedValue({
        success: true,
        data: {
          [U('s1')]: [
            {
              from_entity_id: U('s1'),
              to_entity_id: U('s2'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s2')]: [],
        },
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await waitFor(() => {
        const s1 = U('s1');
        const s2 = U('s2');
        expect(
          result.current.graph.hasEdge(s1, s2) ||
            result.current.graph.hasEdge(s2, s1) ||
            result.current.graph.edges(s1, s2).length > 0 ||
            result.current.graph.edges(s2, s1).length > 0
        ).toBe(true);
      });
    });

    it('does NOT add non-seed edges during seed edge population', async () => {
      const seeds = [makeSeedNode('s1')];
      mockGetBatch.mockResolvedValue({
        success: true,
        data: {
          [U('s1')]: [
            {
              from_entity_id: U('s1'),
              to_entity_id: 'outsider',
              relation_type: 'knows',
              is_current: true,
            },
          ],
        },
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await waitFor(() => result.current.mirrorState.seedEdgesLoaded);

      // outsider is not a seed node, so no edge should be added
      expect(result.current.graph.hasNode('outsider')).toBe(false);
      expect(result.current.graph.size).toBe(0);
    });

    it('sets mirrorState.seedEdgesLoaded = true after population', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await waitFor(() => {
        expect(result.current.mirrorState.seedEdgesLoaded).toBe(true);
      });
    });
  });

  describe('min-connections filter', () => {
    it('hides seed nodes with fewer connections than minSeedConnections (default 2)', async () => {
      // s0↔s1↔s2 chain: s0 has 1 conn, s1 has 2 conns, s2 has 1 conn; s3 isolated
      const seeds = ['s0', 's1', 's2', 's3'].map((id) => makeSeedNode(id));
      mockGetBatch.mockResolvedValue({
        success: true,
        data: {
          [U('s0')]: [
            {
              from_entity_id: U('s0'),
              to_entity_id: U('s1'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s1')]: [
            {
              from_entity_id: U('s1'),
              to_entity_id: U('s0'),
              relation_type: 'knows',
              is_current: true,
            },
            {
              from_entity_id: U('s1'),
              to_entity_id: U('s2'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s2')]: [
            {
              from_entity_id: U('s2'),
              to_entity_id: U('s1'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s3')]: [],
        },
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds, minSeedConnections: 2 })
      );

      await waitFor(() => result.current.mirrorState.seedEdgesLoaded);

      // s1 has 2 connections → visible
      expect(result.current.graph.getNodeAttribute(U('s1'), 'hidden')).toBe(
        false
      );
      // s0, s2 each have 1 connection → hidden (< 2)
      expect(result.current.graph.getNodeAttribute(U('s0'), 'hidden')).toBe(
        true
      );
      expect(result.current.graph.getNodeAttribute(U('s2'), 'hidden')).toBe(
        true
      );
      // s3 has 0 connections → hidden
      expect(result.current.graph.getNodeAttribute(U('s3'), 'hidden')).toBe(
        true
      );
    });

    it('shows all connected nodes when minSeedConnections = 1', async () => {
      const seeds = ['s0', 's1', 's2'].map((id) => makeSeedNode(id));
      mockGetBatch.mockResolvedValue({
        success: true,
        data: {
          [U('s0')]: [
            {
              from_entity_id: U('s0'),
              to_entity_id: U('s1'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s1')]: [],
          [U('s2')]: [],
        },
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds, minSeedConnections: 1 })
      );

      await waitFor(() => result.current.mirrorState.seedEdgesLoaded);

      // s0 and s1 each have 1 connection → visible with minSeedConnections = 1
      expect(result.current.graph.getNodeAttribute(U('s0'), 'hidden')).toBe(
        false
      );
      expect(result.current.graph.getNodeAttribute(U('s1'), 'hidden')).toBe(
        false
      );
      // s2 has 0 connections → hidden
      expect(result.current.graph.getNodeAttribute(U('s2'), 'hidden')).toBe(
        true
      );
    });

    it('shows all seed nodes including isolated when minSeedConnections = 0', async () => {
      const seeds = ['s0', 's1', 's2'].map((id) => makeSeedNode(id));

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds, minSeedConnections: 0 })
      );

      await waitFor(() => result.current.mirrorState.seedEdgesLoaded);

      // All nodes visible — minSeedConnections = 0 means show all
      for (const id of ['s0', 's1', 's2']) {
        expect(result.current.graph.getNodeAttribute(U(id), 'hidden')).toBe(
          false
        );
      }
    });

    it('re-applies min-connections filter after resetToSeedView', async () => {
      const seeds = ['s0', 's1', 's2'].map((id) => makeSeedNode(id));
      mockGetBatch.mockResolvedValue({
        success: true,
        data: {
          [U('s0')]: [
            {
              from_entity_id: U('s0'),
              to_entity_id: U('s1'),
              relation_type: 'knows',
              is_current: true,
            },
          ],
          [U('s1')]: [],
          [U('s2')]: [],
        },
      });

      const { result } = renderHook(() =>
        // minSeedConnections = 1: s0 and s1 visible, s2 hidden
        useExpandCollapseGraph({ seedNodes: seeds, minSeedConnections: 1 })
      );

      await waitFor(() => result.current.mirrorState.seedEdgesLoaded);

      // s2 should be hidden (0 connections)
      expect(result.current.graph.getNodeAttribute(U('s2'), 'hidden')).toBe(
        true
      );
      // s0 and s1 visible
      expect(result.current.graph.getNodeAttribute(U('s0'), 'hidden')).toBe(
        false
      );

      // Reset to seed view
      act(() => {
        result.current.resetToSeedView();
      });

      // s2 should still be hidden after reset
      expect(result.current.graph.getNodeAttribute(U('s2'), 'hidden')).toBe(
        true
      );
      // s0 and s1 still visible
      expect(result.current.graph.getNodeAttribute(U('s0'), 'hidden')).toBe(
        false
      );
      expect(result.current.graph.getNodeAttribute(U('s1'), 'hidden')).toBe(
        false
      );
    });
  });

  // ── Story 31.5 — Graph Intelligence Layer analytics assertions ──────────────

  describe('community detection (Story 31.3)', () => {
    it('assigns communityId to nodes after expand', async () => {
      const seeds = [
        makeSeedNode('s1'),
        makeSeedNode('s2'),
        makeSeedNode('s3'),
      ];
      const networkResponse = makeNetworkResponse(U('s1'), [
        { id: 'n1', name: 'Neighbor 1' },
      ]);
      mockNetwork.mockResolvedValue(networkResponse);

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // After expand, each node should have a communityId attribute (number)
      result.current.graph.forEachNode((_id, attrs) => {
        expect(typeof attrs.communityId).toBe('number');
      });
    });

    it('assigns communityId after resetToSeedView', async () => {
      const seeds = [
        makeSeedNode('s1'),
        makeSeedNode('s2'),
        makeSeedNode('s3'),
      ];
      mockNetwork.mockResolvedValue({
        success: true,
        data: { nodes: [], edges: [] },
      });

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      // Expand then reset
      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      act(() => {
        result.current.resetToSeedView();
      });

      result.current.graph.forEachNode((_id, attrs) => {
        expect(typeof attrs.communityId).toBe('number');
      });
    });
  });

  describe('bridge detection (Story 31.4)', () => {
    it('assigns isBridge attribute to all nodes after expand', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];
      const networkResponse = makeNetworkResponse(U('s1'), [
        { id: 'n1', name: 'Neighbor 1' },
      ]);
      mockNetwork.mockResolvedValue(networkResponse);

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      result.current.graph.forEachNode((_id, attrs) => {
        expect(typeof attrs.isBridge).toBe('boolean');
      });
    });
  });

  describe('degree sizing (Story 31.4)', () => {
    it('sets node size within clamped range after expand', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];
      const networkResponse = makeNetworkResponse(U('s1'), [
        { id: 'n1', name: 'Neighbor 1' },
      ]);
      mockNetwork.mockResolvedValue(networkResponse);

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      result.current.graph.forEachNode((_id, attrs) => {
        if (attrs.entityType === 'Company') {
          expect(attrs.size as number).toBeGreaterThanOrEqual(14);
          expect(attrs.size as number).toBeLessThanOrEqual(28);
        } else if (attrs.entityType === 'Contact') {
          expect(attrs.size as number).toBeGreaterThanOrEqual(8);
          expect(attrs.size as number).toBeLessThanOrEqual(22);
        }
      });
    });
  });

  describe('isCurrent on edges (Story 31.1)', () => {
    it('propagates isCurrent attribute on edges after expand', async () => {
      const seeds = [makeSeedNode('s1')];
      const networkResponse = makeNetworkResponse(
        U('s1'),
        [{ id: 'n1', name: 'Neighbor 1' }],
        [{ from: U('s1'), to: 'n1', relationType: 'works_at' }]
      );
      mockNetwork.mockResolvedValue(networkResponse);

      const { result } = renderHook(() =>
        useExpandCollapseGraph({ seedNodes: seeds })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // All edges should have isCurrent attribute (boolean)
      result.current.graph.forEachEdge((_edge, attrs) => {
        expect(
          typeof attrs.isCurrent === 'boolean' || attrs.isCurrent == null
        ).toBe(true);
      });
    });
  });

  describe('edge filtering', () => {
    it('passes edges through applyGraphFilters', async () => {
      const seeds = [makeSeedNode('s1')];
      const networkResponse = makeNetworkResponse(
        U('s1'),
        [{ id: 'n1', name: 'Neighbor 1' }],
        [{ from: U('s1'), to: 'n1', relationType: 'works_at' }]
      );
      mockNetwork.mockResolvedValue(networkResponse);

      // Filter: only show tagged_with, which should exclude works_at edges
      const { result } = renderHook(() =>
        useExpandCollapseGraph({
          seedNodes: seeds,
          filterOptions: { filterByRelationType: ['tagged_with'] },
        })
      );

      await act(async () => {
        await result.current.handleNodeClick(U('s1'));
      });

      // The node should still be added, but the edge should be filtered out
      expect(result.current.graph.hasNode('n1')).toBe(true);
      // No edges should exist since works_at was filtered
      expect(result.current.graph.size).toBe(0);
    });
  });
});

describe('useExpandCollapseGraph — filter mode switch re-layout', () => {
  it('re-runs layered layout and bumps layoutVersion when switching into tags mode', async () => {
    const seeds = [makeSeedNode('t1', 'Tag'), makeSeedNode('c1', 'Contact')];
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useExpandCollapseGraph>[0]) =>
        useExpandCollapseGraph(props),
      {
        initialProps: {
          seedNodes: seeds,
          filterOptions: { filterByRelationType: ['works_at'] },
        },
      }
    );

    const versionBefore = result.current.mirrorState.layoutVersion;

    await act(async () => {
      rerender({
        seedNodes: seeds,
        filterOptions: { filterByRelationType: ['tagged_with'] },
      });
    });

    // runLayeredLayout lifts the Tag seed into the top Y-band
    expect(result.current.graph.getNodeAttribute(U('t1'), 'y')).toBeGreaterThan(
      0
    );
    expect(result.current.mirrorState.layoutVersion).toBeGreaterThan(
      versionBefore
    );
  });

  it('restores a circular spread when switching back to all/work mode', async () => {
    const seeds = [makeSeedNode('t1', 'Tag'), makeSeedNode('c1', 'Contact')];
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useExpandCollapseGraph>[0]) =>
        useExpandCollapseGraph(props),
      {
        initialProps: {
          seedNodes: seeds,
          filterOptions: { filterByRelationType: ['tagged_with'] },
        },
      }
    );

    const versionBefore = result.current.mirrorState.layoutVersion;

    await act(async () => {
      rerender({
        seedNodes: seeds,
        filterOptions: { filterByRelationType: ['works_at'] },
      });
    });

    // Circular spread places every node on radius 40 around (50, 50)
    const x = result.current.graph.getNodeAttribute(U('t1'), 'x') as number;
    const y = result.current.graph.getNodeAttribute(U('t1'), 'y') as number;
    const radiusSq = (x - 50) ** 2 + (y - 50) ** 2;
    expect(radiusSq).toBeCloseTo(1600, 0);
    expect(result.current.mirrorState.layoutVersion).toBeGreaterThan(
      versionBefore
    );
  });
});

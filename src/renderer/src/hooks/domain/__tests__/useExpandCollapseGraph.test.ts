// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import type { MultiGraph } from 'graphology';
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
const mockGetGraphEdges = vi.fn();

/** Build a `getGraphEdges`-shaped flat edge row (Story 61.1 fetch shape). */
function edgeRow(
  from: string,
  to: string,
  relationType: string,
  isCurrent = true,
  idSuffix = `${from}-${to}-${relationType}`
) {
  return {
    id: `rel-${idSuffix}`,
    from_entity_id: from,
    to_entity_id: to,
    relation_type: relationType,
    properties: { is_current: isCurrent },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Default: seed edge population gets an empty flat edge list.
  mockGetGraphEdges.mockResolvedValue({
    success: true,
    data: [],
  });
  mockNetwork.mockResolvedValue({
    success: true,
    data: { nodes: [], edges: [] },
  });
  // Both network() and getGraphEdges() are direct APIs (Story 61.1 replaced
  // the invoke-based getBatch with the direct getGraphEdges bulk endpoint).
  (window as any).kg = {
    relation: {
      network: mockNetwork,
      getGraphEdges: mockGetGraphEdges,
    },
    invoke: vi.fn(() => undefined),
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

  describe('Graph Sync Contract', () => {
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

  describe('seed edge population', () => {
    it('fetches all seed relations in a single getGraphEdges call on mount', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];

      renderHook(() => useExpandCollapseGraph({ seedNodes: seeds }));

      await waitFor(() => {
        expect(mockGetGraphEdges).toHaveBeenCalledWith(
          expect.objectContaining({
            entity_ids: [U('s1'), U('s2')],
          })
        );
        // Should NOT use per-seed network calls for seed population
        expect(mockNetwork).not.toHaveBeenCalled();
      });
    });

    it('adds edges between seed nodes after seed edge population', async () => {
      const seeds = [makeSeedNode('s1'), makeSeedNode('s2')];
      mockGetGraphEdges.mockResolvedValue({
        success: true,
        data: [edgeRow(U('s1'), U('s2'), 'knows')],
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
      mockGetGraphEdges.mockResolvedValue({
        success: true,
        data: [edgeRow(U('s1'), 'outsider', 'knows')],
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
      mockGetGraphEdges.mockResolvedValue({
        success: true,
        data: [
          edgeRow(U('s0'), U('s1'), 'knows'),
          edgeRow(U('s1'), U('s2'), 'knows'),
        ],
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
      mockGetGraphEdges.mockResolvedValue({
        success: true,
        data: [edgeRow(U('s0'), U('s1'), 'knows')],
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
      mockGetGraphEdges.mockResolvedValue({
        success: true,
        data: [edgeRow(U('s0'), U('s1'), 'knows')],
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
});

describe('useExpandCollapseGraph — mode switch (Story 61.2)', () => {
  it('bumps layoutVersion and un-hides seeds without overwriting positions', async () => {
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
    // Simulate a settled layout the mode switch must not clobber.
    act(() => {
      result.current.graph.setNodeAttribute(U('t1'), 'x', 1234);
      result.current.graph.setNodeAttribute(U('t1'), 'y', 5678);
      result.current.graph.setNodeAttribute(U('t1'), 'hidden', true);
    });

    await act(async () => {
      rerender({
        seedNodes: seeds,
        filterOptions: { filterByRelationType: ['tagged_with'] },
      });
    });

    // Positions belong to the seed effect / position cache now — the
    // mode-switch effect no longer runs a layout of its own.
    expect(result.current.graph.getNodeAttribute(U('t1'), 'x')).toBe(1234);
    expect(result.current.graph.getNodeAttribute(U('t1'), 'y')).toBe(5678);
    // Stale per-mode hidden state is still cleared.
    expect(result.current.graph.getNodeAttribute(U('t1'), 'hidden')).toBe(
      false
    );
    expect(result.current.mirrorState.layoutVersion).toBeGreaterThan(
      versionBefore
    );
  });

  it('bumps layoutVersion when switching back to work mode', async () => {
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

    expect(result.current.mirrorState.layoutVersion).toBeGreaterThan(
      versionBefore
    );
  });

  it('takes the explicit viewMode over the relation-type filter', async () => {
    const seeds = [makeSeedNode('t1', 'Tag'), makeSeedNode('c1', 'Contact')];
    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [edgeRow(U('t1'), U('c1'), 'tagged_with')],
    });

    const { result } = renderHook(() =>
      useExpandCollapseGraph({
        seedNodes: seeds,
        viewMode: 'tagLinked',
        // Deliberately contradicts the mode — the classic Network page feeds
        // this prop from the relation-type checkboxes.
        filterOptions: { filterByRelationType: ['works_at'] },
      })
    );

    await waitFor(() =>
      expect(result.current.mirrorState.seedEdgesLoaded).toBe(true)
    );

    // Tag-mode min-connections cascade ran (Contact keeps its tagged_with edge)
    expect(result.current.graph.getNodeAttribute(U('c1'), 'hidden')).toBe(
      false
    );
    expect(result.current.graph.size).toBe(1);
  });

  it('keeps works_at in Company mode even when the filter lists tagged_with', async () => {
    // The classic Network page ships `['works_at','tagged_with']` as its
    // DEFAULT checkbox state (`useNetworkState`), so the relation-type sniff
    // resolved every graph that omitted `viewMode` — the focused-entity path —
    // to `tagLinked`. Because Story 61.2 gates seed edges on the mode
    // allowlist, that silently deleted every `works_at` edge and Company from
    // a graph the toggle labelled "Companies". `viewMode` must win.
    const seeds = [
      makeSeedNode('c1', 'Contact'),
      makeSeedNode('co1', 'Company'),
    ];
    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [edgeRow(U('c1'), U('co1'), 'works_at')],
    });

    const { result } = renderHook(() =>
      useExpandCollapseGraph({
        seedNodes: seeds,
        viewMode: 'workRelationships',
        filterOptions: { filterByRelationType: ['works_at', 'tagged_with'] },
      })
    );

    await waitFor(() =>
      expect(result.current.mirrorState.seedEdgesLoaded).toBe(true)
    );

    expect(result.current.graph.size).toBe(1);
    expect(result.current.graph.hasNode(U('co1'))).toBe(true);
    expect(result.current.graph.getNodeAttribute(U('co1'), 'hidden')).toBe(
      false
    );
  });
});

describe('useExpandCollapseGraph — per-mode position cache (Story 61.2)', () => {
  let rafSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Synchronous rAF so the chunked ForceAtlas2 budget drains inside act().
    rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      }) as unknown as ReturnType<typeof vi.spyOn>;
  });

  afterEach(() => {
    rafSpy.mockRestore();
  });

  it('restores cached positions on re-entry: no layout runs, layoutSettled still true', async () => {
    const companySeeds = [makeSeedNode('c1'), makeSeedNode('co1', 'Company')];
    const tagSeeds = [makeSeedNode('t1', 'Tag'), makeSeedNode('c1')];

    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [edgeRow(U('c1'), U('co1'), 'works_at')],
    });

    // ForceAtlas2 stand-in that moves every node to a recognisable position.
    vi.mocked(forceAtlas2.assign).mockImplementation(((graph: MultiGraph) => {
      graph.forEachNode((id: string) => {
        graph.setNodeAttribute(id, 'x', 777);
        graph.setNodeAttribute(id, 'y', 888);
      });
    }) as unknown as typeof forceAtlas2.assign);

    const { result, rerender } = renderHook(
      (props: Parameters<typeof useExpandCollapseGraph>[0]) =>
        useExpandCollapseGraph(props),
      {
        // Annotated (not `as const`): `as const` would narrow the inferred
        // props type to the initial mode and make `rerender` reject the switch.
        initialProps: {
          seedNodes: companySeeds,
          viewMode: 'workRelationships',
        } as Parameters<typeof useExpandCollapseGraph>[0],
      }
    );

    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );
    expect(result.current.graph.getNodeAttribute(U('c1'), 'x')).toBe(777);
    expect(forceAtlas2.assign).toHaveBeenCalled();

    // → Tags (new graph identity, different mode)
    await act(async () => {
      rerender({ seedNodes: tagSeeds, viewMode: 'tagLinked' as const });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    // → back to Companies: same seed set, same edge count → cache hit
    vi.mocked(forceAtlas2.assign).mockClear();
    await act(async () => {
      rerender({
        seedNodes: companySeeds,
        viewMode: 'workRelationships' as const,
      });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    expect(forceAtlas2.assign).not.toHaveBeenCalled();
    // A fresh MultiGraph starts at the seed position (50, 50) — 777 proves the
    // cached positions were written back.
    expect(result.current.graph.getNodeAttribute(U('c1'), 'x')).toBe(777);
    expect(result.current.graph.getNodeAttribute(U('c1'), 'y')).toBe(888);
  });

  it('keeps a layoutCacheEnabled:false graph out of the mode cache', async () => {
    // The focused-entity 2-hop network shares the ACTIVE mode (it must, or it
    // runs under the other mode's allowlists) but is not that mode's full
    // seed. The cache holds one entry per mode, so if the focused graph could
    // write, focusing a contact would evict the full graph's entry and force a
    // complete re-layout on exit — defeating AC3 on the commonest interaction.
    const companySeeds = [makeSeedNode('c1'), makeSeedNode('co1', 'Company')];
    const focusedSeeds = [makeSeedNode('c9'), makeSeedNode('co9', 'Company')];

    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [edgeRow(U('c1'), U('co1'), 'works_at')],
    });
    vi.mocked(forceAtlas2.assign).mockImplementation(((graph: MultiGraph) => {
      graph.forEachNode((id: string) => {
        graph.setNodeAttribute(id, 'x', 777);
        graph.setNodeAttribute(id, 'y', 888);
      });
    }) as unknown as typeof forceAtlas2.assign);

    const { result, rerender } = renderHook(
      (props: Parameters<typeof useExpandCollapseGraph>[0]) =>
        useExpandCollapseGraph(props),
      {
        initialProps: {
          seedNodes: companySeeds,
          viewMode: 'workRelationships',
          layoutCacheEnabled: true,
        } as Parameters<typeof useExpandCollapseGraph>[0],
      }
    );

    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    // Focus a contact: same mode, but not cacheable.
    await act(async () => {
      rerender({
        seedNodes: focusedSeeds,
        viewMode: 'workRelationships' as const,
        layoutCacheEnabled: false,
      });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    // Exit focus: the full graph's entry must have survived the focused pass.
    vi.mocked(forceAtlas2.assign).mockClear();
    await act(async () => {
      rerender({
        seedNodes: companySeeds,
        viewMode: 'workRelationships' as const,
        layoutCacheEnabled: true,
      });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    expect(forceAtlas2.assign).not.toHaveBeenCalled();
    expect(result.current.graph.getNodeAttribute(U('c1'), 'x')).toBe(777);
  });

  it('bypasses the cache and re-runs layout when the edge count changed', async () => {
    const companySeeds = [makeSeedNode('c1'), makeSeedNode('co1', 'Company')];
    const tagSeeds = [makeSeedNode('t1', 'Tag'), makeSeedNode('c1')];

    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [edgeRow(U('c1'), U('co1'), 'works_at')],
    });
    vi.mocked(forceAtlas2.assign).mockImplementation(((graph: MultiGraph) => {
      graph.forEachNode((id: string) => {
        graph.setNodeAttribute(id, 'x', 777);
      });
    }) as unknown as typeof forceAtlas2.assign);

    const { result, rerender } = renderHook(
      (props: Parameters<typeof useExpandCollapseGraph>[0]) =>
        useExpandCollapseGraph(props),
      {
        // Annotated (not `as const`): `as const` would narrow the inferred
        // props type to the initial mode and make `rerender` reject the switch.
        initialProps: {
          seedNodes: companySeeds,
          viewMode: 'workRelationships',
        } as Parameters<typeof useExpandCollapseGraph>[0],
      }
    );
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    await act(async () => {
      rerender({ seedNodes: tagSeeds, viewMode: 'tagLinked' as const });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    // The underlying data changed while Company mode was cached.
    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [
        edgeRow(U('c1'), U('co1'), 'works_at'),
        edgeRow(U('c1'), U('co1'), 'colleagues'),
      ],
    });
    vi.mocked(forceAtlas2.assign).mockClear();

    await act(async () => {
      rerender({
        seedNodes: companySeeds,
        viewMode: 'workRelationships' as const,
      });
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );

    expect(forceAtlas2.assign).toHaveBeenCalled();
  });
});

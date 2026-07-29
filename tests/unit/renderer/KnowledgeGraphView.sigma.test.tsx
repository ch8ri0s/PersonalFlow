// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: KnowledgeGraphView with Sigma WebGL renderer
 * Tests: mounts with seed nodes, expand fires kg:relation:network, collapse hides nodes
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock react-router-dom before any imports that use it
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  useLocation: () => ({
    pathname: '/network',
    search: '',
    hash: '',
    state: null,
  }),
  MemoryRouter: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock graphology-layout-force to avoid actual layout computation
vi.mock('graphology-layout-force', () => ({
  default: {
    assign: vi.fn(),
  },
}));

// Mock graphology-communities-louvain to avoid actual community detection
vi.mock('graphology-communities-louvain', () => ({
  default: vi.fn(() => ({})),
}));

// Mock canvas.getContext so WebGL POC check passes in happy-dom
const originalGetContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (
  this: HTMLCanvasElement,
  contextId: string,
  ...args: unknown[]
) {
  if (contextId === 'webgl' || contextId === 'experimental-webgl') {
    return {} as WebGLRenderingContext; // non-null = WebGL "available"
  }
  return originalGetContext.call(this, contextId as never, ...(args as []));
} as typeof HTMLCanvasElement.prototype.getContext;

// Mock sigma — jsdom has no WebGL context
const mockCameraState = { x: 0, y: 0, ratio: 1, angle: 0 };
const mockCamera = {
  animatedZoom: vi.fn(),
  animatedUnzoom: vi.fn(),
  animatedReset: vi.fn(),
  // Story 61.3 — the focus camera drives animate/getState/isAnimated.
  animate: vi.fn(),
  getState: vi.fn(() => mockCameraState),
  isAnimated: vi.fn(() => false),
};
// Story 61.3 — wheel / stage-drag cancellation hooks.
const mockMouseCaptor = {
  isMouseDown: false,
  on: vi.fn(),
  off: vi.fn(),
};
/**
 * Story 61.4 — the post-`nodeReducer` display cache. `isNodeVisible` reads
 * exactly this, so making a node "not in this view" means returning either
 * `undefined` (no node) or `{ hidden: true }` here — never a second predicate.
 */
type MockDisplay = { x: number; y: number; hidden: boolean } | undefined;
let displayDataImpl: (id: string) => MockDisplay = () => ({
  x: 0.5,
  y: 0.5,
  hidden: false,
});
const mockGetNodeDisplayData = vi.fn((id: string) => displayDataImpl(id));
function setNodeDisplayData(impl: (id: string) => MockDisplay): void {
  displayDataImpl = impl;
}
function resetNodeDisplayData(): void {
  displayDataImpl = () => ({ x: 0.5, y: 0.5, hidden: false });
}

const mockSigmaOn = vi.fn();
const mockSigmaOff = vi.fn();
const mockSigmaOnce = vi.fn();
const mockSigmaRefresh = vi.fn();
const mockSigmaKill = vi.fn();
vi.mock('sigma', () => ({
  default: class MockSigma {
    on = mockSigmaOn;
    off = mockSigmaOff;
    once = mockSigmaOnce;
    setSetting = vi.fn();
    kill = mockSigmaKill;
    refresh = mockSigmaRefresh;
    getCamera = vi.fn(() => mockCamera);
    getGraph = vi.fn();
    getCustomBBox = vi.fn(() => null);
    getBBox = vi.fn(() => ({}));
    setCustomBBox = vi.fn();
    viewportToGraph = vi.fn(() => ({ x: 0, y: 0 }));
    graphToViewport = vi.fn(() => ({ x: 0, y: 0 }));
    // Story 61.3 — post-reducer display cache + viewport conversion.
    getDimensions = vi.fn(() => ({ width: 200, height: 200 }));
    viewportToFramedGraph = vi.fn(({ x, y }: { x: number; y: number }) => ({
      x: x / 100 - 1,
      y: 1 - y / 100,
    }));
    // Story 61.4 — `isNodeVisible` reads the same cache, so tests that need a
    // hidden node swap this implementation via `setNodeDisplayData`.
    getNodeDisplayData = mockGetNodeDisplayData;
    getMouseCaptor = vi.fn(() => mockMouseCaptor);
  },
}));

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Eye: () => <span>Eye</span>,
  ExternalLink: () => <span>ExternalLink</span>,
  Edit: () => <span>Edit</span>,
  Trash2: () => <span>Trash2</span>,
  HelpCircle: () => <span>HelpCircle</span>,
  ChevronDown: () => <span>ChevronDown</span>,
  ChevronUp: () => <span>ChevronUp</span>,
  X: () => <span>X</span>,
  // Story 61.5: GraphModeEmptyState / GraphHiddenCountChip / GraphEmptyState.
  Building2: () => <span>Building2</span>,
  Tags: () => <span>Tags</span>,
  EyeOff: () => <span>EyeOff</span>,
  Network: () => <span>Network</span>,
}));

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock uiStore
vi.mock('../../../src/renderer/src/stores/uiStore', () => ({
  useUIStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      setGraphStats: vi.fn(),
      setGraphCenterEntity: vi.fn(),
      graphStats: {},
      graphMode: { minSeedConnections: 0, centerEntityId: null },
    }),
  selectGraphMode: (state: { graphMode: unknown }) => state.graphMode,
}));

// Mock LoadingSpinner
vi.mock('../../../src/renderer/src/components/LoadingSpinner', () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner">Loading...</div>,
}));

// Mock graphFilters
vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/graphFilters',
  () => ({
    applyGraphFiltersWithCenter: (nodes: unknown[], edges: unknown[]) => ({
      nodes,
      edges,
    }),
    applyGraphFilters: (nodes: unknown[], edges: unknown[]) => ({
      nodes,
      edges,
    }),
    removeInsignificantHubs: (nodes: unknown[], edges: unknown[]) => ({
      nodes,
      edges,
    }),
    removeOrphanedNodes: (nodes: unknown[]) => nodes,
  })
);

// Mock relationship transformers
vi.mock('../../../src/renderer/src/utils/relationshipTransformers', () => ({
  transformRelationType: (t: string) => t,
  formatRelationLabel: (t: string) => t.replace(/_/g, ' '),
}));

// Import after mocks
import { useExpandCollapseGraph } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph';
import type { GraphMirrorState } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph';

// ── Test helpers ─────────────────────────────────────────────────────────────

const SEED_NODE_ID = '00000000-0000-0000-0000-000000000001';
const NEIGHBOR_NODE_ID = '00000000-0000-0000-0000-000000000002';

/** Invoke the most recently registered sigma listener for `event`. */
function fireSigmaEvent(event: string, payload: unknown): void {
  const call = [...mockSigmaOn.mock.calls]
    .reverse()
    .find((call: unknown[]) => call[0] === event);
  if (!call) throw new Error(`sigma listener "${event}" was never registered`);
  (call[1] as (p: unknown) => void)(payload);
}

/** Seed node fixture shared by the direct SigmaGraphCanvas mounts. */
const FOCUS_SEED_NODES = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    label: 'Seed Contact',
    x: 50,
    y: 50,
    size: 10,
    color: '#3b82f6',
    entityType: 'Contact' as const,
    isSeed: true,
    hiddenNeighborCount: 0,
    expanded: false,
    loadingNeighbors: false,
  },
];

function buildNetworkResponse(nodeId: string) {
  return {
    success: true,
    data: {
      nodes: [
        {
          entity: {
            id: nodeId,
            name: 'Seed Contact',
            type: 'Contact',
            properties: {},
          },
          depth: 0,
        },
        {
          entity: {
            id: NEIGHBOR_NODE_ID,
            name: 'Neighbor Contact',
            type: 'Contact',
            properties: {},
          },
          depth: 1,
        },
      ],
      edges: [
        {
          from: nodeId,
          to: NEIGHBOR_NODE_ID,
          relationType: 'knows',
          properties: {},
        },
      ],
    },
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('SigmaGraphCanvas Phase 2 — Sigma WebGL renderer', () => {
  function setupSigmaMocks() {
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(
      async (channel: string, payload?: Record<string, unknown>) => {
        if (channel === 'kg:settings:get') {
          if (payload?.key === 'experimental.sigmaGraph')
            return { success: true, data: true };
          if (payload?.key === 'experimental.sigmaGraphHintDismissed')
            return { success: true, data: true };
        }
        return { success: true, data: null };
      }
    );

    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    getByType.mockImplementation(async (opts: { type: string }) => {
      if (opts.type === 'Contact') {
        return {
          success: true,
          data: [
            {
              id: '00000000-0000-0000-0000-000000000001',
              name: 'Test',
              updated_at: '2026-01-01',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    setupSigmaMocks();
  });

  it('renders sigma canvas container div when sigma is enabled', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(() => {
      expect(screen.getByTestId('sigma-canvas-container')).toBeDefined();
    });
  });

  it('creates Sigma instance on mount when seed nodes are loaded', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    // Wait for seed nodes to load and sigma to initialise
    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'enterNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    expect(mockSigmaOn).toHaveBeenCalledWith('clickNode', expect.any(Function));
    expect(mockSigmaOn).toHaveBeenCalledWith(
      'doubleClickNode',
      expect.any(Function)
    );
  });

  it('registers all required sigma event listeners', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        const registeredEvents = mockSigmaOn.mock.calls.map(([event]) => event);
        expect(registeredEvents).toContain('enterNode');
      },
      { timeout: 3000 }
    );

    const registeredEvents = mockSigmaOn.mock.calls.map(
      (call: unknown[]) => call[0]
    );
    expect(registeredEvents).toContain('leaveNode');
    expect(registeredEvents).toContain('clickNode');
    expect(registeredEvents).toContain('doubleClickNode');
    expect(registeredEvents).toContain('rightClickNode');
    expect(registeredEvents).toContain('clickStage');
    expect(registeredEvents).toContain('downNode');
    expect(registeredEvents).toContain('moveBody');
    expect(registeredEvents).toContain('upNode');
    expect(registeredEvents).toContain('upStage');
  });
});

describe('KnowledgeGraphView sigma integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Configure window.kg.invoke to return sigma enabled
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(
      async (channel: string, payload?: Record<string, unknown>) => {
        if (channel === 'kg:settings:get') {
          if (payload?.key === 'experimental.sigmaGraph') {
            return { success: true, data: true };
          }
          if (payload?.key === 'experimental.sigmaGraphHintDismissed') {
            return { success: true, data: true };
          }
          return { success: true, data: null };
        }
        if (channel === 'kg:settings:update') {
          return { success: true, data: true };
        }
        return { success: true, data: {} };
      }
    );

    // Mock entity.getByType for useGraphSeed
    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    getByType.mockImplementation(async (opts: { type: string }) => {
      if (opts.type === 'Contact') {
        return {
          success: true,
          data: [
            {
              id: SEED_NODE_ID,
              name: 'Seed Contact',
              updated_at: '2026-01-01',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });

    // Mock relation.network for expand
    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
  });

  it('renders graph view and fetches seed nodes on mount', async () => {
    // Sigma is always active — no feature flag check required.
    // Verify that seed nodes are fetched via entity.getByType.
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(() => {
      expect(window.kg.entity.getByType).toHaveBeenCalled();
    });
  });

  it('switching filterByRelationType does not call relation.network', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    const { rerender } = render(
      <KnowledgeGraphView filterByRelationType={undefined} />
    );

    // Wait for initial mount and sigma setup
    await waitFor(
      () => {
        expect(window.kg.entity.getByType).toHaveBeenCalled();
      },
      { timeout: 3000 }
    );

    const networkCallsBefore = (
      window.kg.relation.network as ReturnType<typeof vi.fn>
    ).mock.calls.length;

    // Change the filter — this should only trigger a sigma.refresh(), not a network call
    // Note: using 'knows' (not 'works_at') to avoid changing seedViewMode, which would
    // trigger a re-fetch. The visual filter lens is applied in the Sigma edge reducer.
    rerender(<KnowledgeGraphView filterByRelationType={['knows']} />);

    // Allow any async side-effects to settle
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    const networkCallsAfter = (
      window.kg.relation.network as ReturnType<typeof vi.fn>
    ).mock.calls.length;

    // Changing filterByRelationType must NOT trigger any new network fetches
    expect(networkCallsAfter).toBe(networkCallsBefore);
  });

  it('refreshes sigma when filterOptions changes', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    mockSigmaRefresh.mockClear();

    const { rerender } = render(
      <KnowledgeGraphView filterByRelationType={undefined} />
    );

    // Wait for sigma to be created
    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'enterNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    const refreshCountBefore = mockSigmaRefresh.mock.calls.length;

    // Change filterByRelationType — should trigger sigma.refresh() via filterOptionsRef effect
    await act(async () => {
      rerender(<KnowledgeGraphView filterByRelationType={['works_at']} />);
    });

    // sigma.refresh() should have been called at least once more after the filter change
    expect(mockSigmaRefresh.mock.calls.length).toBeGreaterThan(
      refreshCountBefore
    );
  });
});

describe('KnowledgeGraphView focus-driven camera (Story 61.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMouseCaptor.isMouseDown = false;

    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockResolvedValue({ success: true, data: true });

    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    getByType.mockImplementation(async (opts: { type: string }) => {
      if (opts.type === 'Contact') {
        return {
          success: true,
          data: [
            {
              id: SEED_NODE_ID,
              name: 'Seed Contact',
              updated_at: '2026-01-01',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });

    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
  });

  it('binds the manual-gesture cancellation hooks to the mouse captor', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        expect(mockMouseCaptor.on).toHaveBeenCalled();
      },
      { timeout: 3000 }
    );

    const bound = mockMouseCaptor.on.mock.calls.map(([event]) => event);
    expect(bound).toContain('wheel');
    expect(bound).toContain('mousemovebody');
  });

  it('shows the focus chip naming the clicked node and animates the camera', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });

    const chip = await screen.findByTestId('graph-focus-chip');
    expect(chip.textContent).toContain('Seed Contact');
    expect(chip.textContent).toContain('Esc to exit');

    // Focus reaches the camera — immediately, or once the queue drains.
    await waitFor(
      () => {
        expect(mockCamera.animate).toHaveBeenCalled();
      },
      { timeout: 3000 }
    );
    const [target, opts] = mockCamera.animate.mock.calls[0];
    expect(target).toEqual({ x: 0.5, y: 0.5, ratio: 0.15 });
    expect(opts).toEqual({ duration: 300, easing: 'quadraticInOut' });
  });

  it('Escape clears the chip and animates back to the full visible extent', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    await screen.findByTestId('graph-focus-chip');

    mockCamera.animate.mockClear();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    await waitFor(() => {
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
    });
    expect(mockCamera.animate).toHaveBeenCalled();
  });

  it('an empty-canvas click clears the chip too', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickStage',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    await screen.findByTestId('graph-focus-chip');

    await act(async () => {
      fireSigmaEvent('clickStage', {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
    });
  });

  it('hovering a node never moves the camera', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'enterNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );

    await act(async () => {
      fireSigmaEvent('enterNode', { node: SEED_NODE_ID });
    });

    expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
    expect(mockCamera.animate).not.toHaveBeenCalled();
  });
});

describe('KnowledgeGraphView focus seam (Story 61.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetNodeDisplayData();

    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockResolvedValue({ success: true, data: true });

    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    getByType.mockImplementation(async (opts: { type: string }) => {
      if (opts.type === 'Contact') {
        return {
          success: true,
          data: [
            {
              id: SEED_NODE_ID,
              name: 'Seed Contact',
              updated_at: '2026-01-01',
            },
          ],
        };
      }
      return { success: true, data: [] };
    });

    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
  });

  /** Mount and wait until the canvas has filled the focus seam. */
  async function mountWithFocusRef() {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    type Handle =
      import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView').GraphFocusHandle;
    const graphFocusRef =
      React.createRef<Handle | null>() as React.MutableRefObject<Handle | null>;
    const revisions: number[] = [];

    render(
      <KnowledgeGraphView
        graphFocusRef={graphFocusRef}
        onGraphRevisionChange={(revision) => revisions.push(revision)}
      />
    );

    await waitFor(
      () => {
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        );
      },
      { timeout: 3000 }
    );
    return { graphFocusRef, revisions };
  }

  const networkCalls = () =>
    (window.kg.relation.network as ReturnType<typeof vi.fn>).mock.calls.length;

  it('routes a visible entity through the canvas own click path', async () => {
    const { graphFocusRef } = await mountWithFocusRef();
    expect(graphFocusRef.current).not.toBeNull();

    const callsBefore = networkCalls();
    mockCamera.animate.mockClear();

    await act(async () => {
      graphFocusRef.current?.focusEntity(SEED_NODE_ID);
    });

    // `expandCollapse.handleNodeClick` — and therefore kg:relation:network —
    // is reachable ONLY from SigmaGraphCanvas.handleNodeClick. Had focus been
    // re-implemented on top of `enrichedNodeClick` this would never fire.
    expect(networkCalls()).toBeGreaterThan(callsBefore);
    expect(window.kg.relation.network).toHaveBeenLastCalledWith(
      SEED_NODE_ID,
      1
    );

    // …and the outer half still runs: chip, panel and camera.
    const chip = await screen.findByTestId('graph-focus-chip');
    expect(chip.textContent).toContain('Seed Contact');
    await waitFor(() => {
      expect(mockCamera.animate).toHaveBeenCalled();
    });
  });

  it('refuses an entity that is hidden in the current view', async () => {
    const { graphFocusRef } = await mountWithFocusRef();

    // The reducer hid it — the ONLY visibility signal there is.
    setNodeDisplayData(() => ({ x: 0.5, y: 0.5, hidden: true }));
    const callsBefore = networkCalls();
    mockCamera.animate.mockClear();

    await act(async () => {
      graphFocusRef.current?.focusEntity(SEED_NODE_ID);
    });

    expect(graphFocusRef.current?.isEntityVisible(SEED_NODE_ID)).toBe(false);
    // Deliberate no-op: no click path, no camera, no chip.
    expect(networkCalls()).toBe(callsBefore);
    expect(mockCamera.animate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
  });

  it('refuses an entity with no node in the graph at all', async () => {
    const { graphFocusRef } = await mountWithFocusRef();

    setNodeDisplayData((id) =>
      id === SEED_NODE_ID ? { x: 0.5, y: 0.5, hidden: false } : undefined
    );
    const callsBefore = networkCalls();

    await act(async () => {
      graphFocusRef.current?.focusEntity(
        '00000000-0000-0000-0000-0000000000ff'
      );
    });

    expect(
      graphFocusRef.current?.isEntityVisible(
        '00000000-0000-0000-0000-0000000000ff'
      )
    ).toBe(false);
    expect(graphFocusRef.current?.isEntityVisible(SEED_NODE_ID)).toBe(true);
    expect(networkCalls()).toBe(callsBefore);
  });

  it('emits an incrementing graph revision so badges can re-render', async () => {
    const { revisions } = await mountWithFocusRef();

    expect(revisions.length).toBeGreaterThan(0);
    expect(revisions[0]).toBe(1);
    expect(revisions).toEqual([...revisions].sort((a, b) => a - b));
    expect(new Set(revisions).size).toBe(revisions.length);
  });
});

describe('SigmaGraphCanvas layoutVersion auto-reset (Story 61.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function mountCanvas(focusActive: boolean) {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const states: GraphMirrorState[] = [];

    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={FOCUS_SEED_NODES}
        focusActive={focusActive}
        onMirrorStateChange={(state) => states.push(state)}
      />
    );

    await waitFor(
      () => {
        expect(states.some((s) => s.layoutSettled)).toBe(true);
      },
      { timeout: 3000 }
    );
    return states;
  }

  it('resets the camera on a layoutVersion bump when no focus is active', async () => {
    await mountCanvas(false);

    const scheduled = mockSigmaOnce.mock.calls.map(([event]) => event);
    expect(scheduled).toContain('afterRender');
  });

  it('does not reset the camera while a focus is active or pending', async () => {
    await mountCanvas(true);

    const scheduled = mockSigmaOnce.mock.calls.map(([event]) => event);
    expect(scheduled).not.toContain('afterRender');
  });
});

describe('useExpandCollapseGraph', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
  });

  it('initializes with seed nodes visible', () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    expect(result.mirrorState.visibleNodeCount).toBe(1);
    expect(result.mirrorState.selectedNodeId).toBeNull();
    expect(result.mirrorState.expandedNodeIds.size).toBe(0);
    expect(result.graph.hasNode(SEED_NODE_ID)).toBe(true);
  });

  it('expand fires kg:relation:network and adds nodes', async () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    // Expand the seed node
    await act(async () => {
      await result.handleNodeClick(SEED_NODE_ID);
    });

    // Verify kg:relation:network was called
    expect(window.kg.relation.network).toHaveBeenCalledWith(SEED_NODE_ID, 1);

    // Verify neighbor was added to the graph
    expect(result.graph.hasNode(NEIGHBOR_NODE_ID)).toBe(true);
    expect(result.graph.getNodeAttribute(NEIGHBOR_NODE_ID, 'hidden')).toBe(
      false
    );
  });

  it('collapse hides orphaned nodes', async () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    // First expand, then collapse
    await act(async () => {
      await result.handleNodeClick(SEED_NODE_ID);
    });

    // Verify neighbor is visible after expand
    expect(result.graph.getNodeAttribute(NEIGHBOR_NODE_ID, 'hidden')).toBe(
      false
    );

    // Collapse (click again on expanded node)
    await act(async () => {
      await result.handleNodeClick(SEED_NODE_ID);
    });

    // After collapse, orphaned neighbor should be hidden
    expect(result.graph.getNodeAttribute(NEIGHBOR_NODE_ID, 'hidden')).toBe(
      true
    );
  });

  it('selectNode dims non-connected nodes', async () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
      {
        id: 'seed-2',
        label: 'Other Seed',
        x: 100,
        y: 100,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    // Select seed node 1 — seed node 2 is not connected and should be dimmed
    act(() => {
      result.selectNode(SEED_NODE_ID);
    });

    expect(result.graph.getNodeAttribute('seed-2', 'shouldDim')).toBe(true);
    expect(
      result.graph.getNodeAttribute(SEED_NODE_ID, 'shouldDim')
    ).toBeFalsy();
  });

  it('clearAllDimming removes dimming from all nodes', async () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
      {
        id: 'seed-2',
        label: 'Other Seed',
        x: 100,
        y: 100,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    // Select to dim, then clear
    act(() => {
      result.selectNode(SEED_NODE_ID);
    });
    expect(result.graph.getNodeAttribute('seed-2', 'shouldDim')).toBe(true);

    act(() => {
      result.clearAllDimming();
    });
    expect(result.graph.getNodeAttribute('seed-2', 'shouldDim')).toBe(false);
  });

  it('resetToSeedView hides all non-seed nodes', async () => {
    const seedNodes = [
      {
        id: SEED_NODE_ID,
        label: 'Seed Contact',
        x: 50,
        y: 50,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
        expanded: false,
        loadingNeighbors: false,
      },
    ];

    let result!: ReturnType<typeof useExpandCollapseGraph>;

    function TestComponent() {
      result = useExpandCollapseGraph({ seedNodes, minSeedConnections: 0 });
      return null;
    }

    render(<TestComponent />);

    // Expand first
    await act(async () => {
      await result.handleNodeClick(SEED_NODE_ID);
    });

    expect(result.graph.getNodeAttribute(NEIGHBOR_NODE_ID, 'hidden')).toBe(
      false
    );

    // Reset to seed view
    act(() => {
      result.resetToSeedView();
    });

    // Neighbor should be hidden, seed should remain visible
    expect(result.graph.getNodeAttribute(NEIGHBOR_NODE_ID, 'hidden')).toBe(
      true
    );
    expect(result.graph.getNodeAttribute(SEED_NODE_ID, 'hidden')).toBeFalsy();
    expect(result.graph.getNodeAttribute(SEED_NODE_ID, 'expanded')).toBe(false);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: KnowledgeGraphView with Sigma WebGL renderer
 * Tests: mounts with seed nodes, node-click dimming, focus seam, reset to seed view
 */
import React from 'react';
import {
  render,
  screen,
  waitFor,
  act,
  fireEvent,
  within,
} from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock react-router-dom before any imports that use it. No `useNavigate`:
// the graph reaches shell routes through `navigateClassic` (Story 86.9).
vi.mock('react-router-dom', () => ({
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
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  reset: vi.fn(),
  // Story 61.3 — the focus camera drives animate/getState/isAnimating.
  animate: vi.fn(),
  getState: vi.fn(() => mockCameraState),
  // Story 86.5 — a refresh rebuild restores the captured camera state.
  setState: vi.fn(),
  isAnimating: vi.fn(() => false),
  cancelAnimation: vi.fn(),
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
 * `undefined` (no node) or `{ visibility: 'hidden' }` here — never a second predicate.
 */
type MockDisplay =
  { x: number; y: number; visibility: 'visible' | 'hidden' } | undefined;
let displayDataImpl: (id: string) => MockDisplay = () => ({
  x: 0.5,
  y: 0.5,
  visibility: 'visible',
});
const mockGetNodeDisplayData = vi.fn((id: string) => displayDataImpl(id));
function setNodeDisplayData(impl: (id: string) => MockDisplay): void {
  displayDataImpl = impl;
}
function resetNodeDisplayData(): void {
  displayDataImpl = () => ({ x: 0.5, y: 0.5, visibility: 'visible' });
}

const mockSigmaOn = vi.fn();
const mockSigmaOff = vi.fn();
const mockSigmaOnce = vi.fn();
const mockSigmaRefresh = vi.fn();
const mockSigmaKill = vi.fn();
/** Story 86.7: set to make `new Sigma` throw, the way a WebGL failure does. */
const sigmaInit = { fail: false };
vi.mock('sigma', () => ({
  DEFAULT_STYLES: { nodes: {}, edges: {} },
  default: class MockSigma {
    constructor() {
      if (sigmaInit.fail) throw new Error('WebGL context unavailable');
    }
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
  // DW-79: the error shell.
  AlertTriangle: () => <span>AlertTriangle</span>,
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

// Mock uiStore. `mockGraphMode.current` is the graph slice a test can preset
// (Story 86.5: an open node detail); `closeNodeDetail` is observable.
// `mockShell.current` holds the modal signal the graph's Escape reads at
// event time through `getState()` (Story 86.10).
const {
  mockGraphMode,
  mockCloseNodeDetail,
  mockShell,
  mockNavigateClassic,
  mockSetGraphCenterEntity,
} = vi.hoisted(() => ({
  mockNavigateClassic: vi.fn(),
  mockSetGraphCenterEntity: vi.fn(),
  mockGraphMode: {
    current: { centerEntityId: null } as Record<string, unknown>,
  },
  mockCloseNodeDetail: vi.fn(),
  mockShell: {
    current: { modalCount: 0, layerCount: 0, commandPaletteOpen: false },
  },
}));
vi.mock('../../../src/renderer/src/stores/uiStore', () => {
  const state = () => ({
    setGraphStats: vi.fn(),
    setGraphCenterEntity: mockSetGraphCenterEntity,
    closeNodeDetail: mockCloseNodeDetail,
    navigateClassic: mockNavigateClassic,
    graphStats: {},
    graphMode: mockGraphMode.current,
    ...mockShell.current,
  });
  const useUIStore = Object.assign(
    (selector: (s: Record<string, unknown>) => unknown) => selector(state()),
    { getState: state }
  );
  return {
    useUIStore,
    selectGraphMode: (s: { graphMode: unknown }) => s.graphMode,
    selectModalOpen: (s: { modalCount: number; commandPaletteOpen: boolean }) =>
      s.modalCount > 0 || s.commandPaletteOpen,
    selectLayerOpen: (s: { layerCount: number }) => s.layerCount > 0,
  };
});

// Mock LoadingSpinner
vi.mock('../../../src/renderer/src/components/LoadingSpinner', () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner">Loading...</div>,
}));

// Mock relationship transformers
vi.mock('../../../src/renderer/src/utils/relationshipTransformers', () => ({
  transformRelationType: (t: string) => t,
  formatRelationLabel: (t: string) => t.replace(/_/g, ' '),
}));

// DW-155: the inferred (suggested co-attendance) connections a selected
// contact gets. Only the fetch is faked — the overlay sync into the real
// graphology graph and every clear path run for real. Off (no suggestions)
// unless a test fills `mockInferred.byContact`.
const { mockInferred } = vi.hoisted(() => ({
  mockInferred: {
    byContact: {} as Record<string, unknown[]>,
    refetch: () => {},
  },
}));
vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/hooks/useInferredConnections',
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useInferredConnections: (contactId: string | undefined) => ({
      connections: contactId ? mockInferred.byContact[contactId] : undefined,
      loading: false,
      refetch: mockInferred.refetch,
    }),
  })
);

// Import after mocks
import { useGraphModel } from '../../../src/renderer/src/hooks/domain/useGraphModel';
import type { GraphMirrorState } from '../../../src/renderer/src/hooks/domain/useGraphModel';
import type { SigmaCameraControls } from '../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas';
import { dataService } from '../../../src/renderer/src/services/UnifiedDataService';
import { inferredEdgeKey } from '../../../src/renderer/src/components/RelationshipGraph/inferredSigmaEdges';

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

// happy-dom performs no layout, so every element reports `offsetWidth === 0`.
// SigmaGraphCanvas's container width guard refuses to instantiate Sigma into a
// 0px container, so give the container a measurable width for every mount test
// here. The dedicated guard describe below overrides this to exercise the
// deferred-creation path.
let restoreOffsetWidth: PropertyDescriptor | undefined;
beforeEach(() => {
  restoreOffsetWidth = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'offsetWidth'
  );
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => 800,
  });
});
afterEach(() => {
  if (restoreOffsetWidth) {
    Object.defineProperty(
      HTMLElement.prototype,
      'offsetWidth',
      restoreOffsetWidth
    );
  } else {
    delete (HTMLElement.prototype as { offsetWidth?: number }).offsetWidth;
  }
});

describe('SigmaGraphCanvas container width guard', () => {
  let width: number;
  let roCallbacks: ResizeObserverCallback[];
  let RealResizeObserver: typeof ResizeObserver;

  function setupSeedMocks() {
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
    setupSeedMocks();
    width = 0; // container starts unmeasurable (hidden / mid-transition)
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get: () => width,
    });
    // Capture the guard's ResizeObserver so the test can fire it deterministically.
    roCallbacks = [];
    RealResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        roCallbacks.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = RealResizeObserver;
  });

  // First test in the file: it pays the cold dynamic import of the graph view
  // (sigma, graphology, the whole RelationshipGraph tree). Locally ~0.5s, but
  // under a loaded CI Tests job that import alone overran the 5s default.
  it(
    'defers Sigma creation until the container reports a width, then creates it',
    {
      timeout: 20_000,
    },
    async () => {
      const { KnowledgeGraphView } =
        await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
      render(<KnowledgeGraphView />);

      // Seeds load, but the 0px container must block Sigma instantiation — no
      // "Container has no width" throw, and no renderer wired up yet.
      await waitFor(() =>
        expect(window.kg.entity.getByType).toHaveBeenCalled()
      );
      expect(mockSigmaOn).not.toHaveBeenCalled();

      // Container becomes measurable → the guard's ResizeObserver fires → Sigma
      // is created and its listeners are wired.
      width = 800;
      await act(async () => {
        roCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
      });
      await waitFor(() =>
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        )
      );
    }
  );

  describe('container resize (Story 86.7)', () => {
    let height: number;
    let restoreOffsetHeight: PropertyDescriptor | undefined;

    beforeEach(() => {
      height = 600;
      restoreOffsetHeight = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetHeight'
      );
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get: () => height,
      });
    });

    afterEach(() => {
      if (restoreOffsetHeight) {
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetHeight',
          restoreOffsetHeight
        );
      } else {
        delete (HTMLElement.prototype as { offsetHeight?: number })
          .offsetHeight;
      }
    });

    const fireResize = () =>
      act(async () => {
        roCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
      });

    /** Refreshes the resize hook made: the empty-`partialGraph` kind. */
    const resizeRefreshes = () =>
      mockSigmaRefresh.mock.calls.filter(
        ([opts]: unknown[]) =>
          (opts as { partialGraph?: { nodes?: string[] } } | undefined)
            ?.partialGraph?.nodes?.length === 0
      ).length;

    /** Lets a pending animation frame run. */
    const nextFrames = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });

    it('refreshes Sigma, without re-indexing, when the container resizes, and never resets the view', async () => {
      const { KnowledgeGraphView } =
        await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
      render(<KnowledgeGraphView />);
      await waitFor(() =>
        expect(window.kg.entity.getByType).toHaveBeenCalled()
      );
      width = 800;
      await fireResize();
      await waitFor(() =>
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        )
      );
      await nextFrames();
      mockSigmaRefresh.mockClear();
      mockCamera.reset.mockClear();
      mockCamera.animate.mockClear();
      mockCamera.setState.mockClear();

      // The sidebar unpins: the graph container grows.
      width = 1040;
      await fireResize();

      await waitFor(() => expect(resizeRefreshes()).toBe(1));
      expect(mockCamera.reset).not.toHaveBeenCalled();
      expect(mockCamera.animate).not.toHaveBeenCalled();
      expect(mockCamera.setState).not.toHaveBeenCalled();

      // Same size again: nothing to do.
      await fireResize();
      await nextFrames();
      expect(resizeRefreshes()).toBe(1);
    });
  });
});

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

  describe('Sigma fails to initialise (Story 86.7)', () => {
    beforeEach(() => {
      sigmaInit.fail = true;
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      sigmaInit.fail = false;
      vi.mocked(console.error).mockRestore();
    });

    it('shows the host fallback in place of the canvas (Graph mode passes its load error)', async () => {
      const { KnowledgeGraphView } =
        await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

      render(
        <KnowledgeGraphView
          canvasErrorFallback={<div data-testid="host-fallback" />}
        />
      );

      expect(
        await screen.findByTestId('host-fallback', {}, { timeout: 3000 })
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('sigma-canvas-container')
      ).not.toBeInTheDocument();
    });

    it('keeps the default Sigma message without one (Classic /network)', async () => {
      const { KnowledgeGraphView } =
        await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

      render(<KnowledgeGraphView />);

      expect(
        await screen.findByText(
          /Graph visualization failed to load/,
          {},
          { timeout: 3000 }
        )
      ).toBeInTheDocument();
    });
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
    const onceBefore = mockSigmaOnce.mock.calls.length;

    // A node click also isolates the neighborhood (click-to-isolate). The
    // graph's one Escape handler (Story 86.10) clears isolation AND the focus
    // chip in a SINGLE press.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    await waitFor(() => {
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
    });
    // The full-extent frame lands once the reducer has restored the node
    // set (Sigma's next render).
    await act(async () => {
      for (const [e, cb] of mockSigmaOnce.mock.calls.slice(onceBefore)) {
        if (e === 'afterRender') (cb as () => void)();
      }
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

describe('KnowledgeGraphView graph Escape (Story 86.10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMouseCaptor.isMouseDown = false;
    mockGraphMode.current = { centerEntityId: null };
    mockShell.current = {
      modalCount: 0,
      layerCount: 0,
      commandPaletteOpen: false,
    };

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

  afterEach(() => {
    mockGraphMode.current = { centerEntityId: null };
    mockShell.current = {
      modalCount: 0,
      layerCount: 0,
      commandPaletteOpen: false,
    };
  });

  /** Mount the graph, click the seed node (isolate + focus), return the graph. */
  async function mountIsolatedAndFocused(props: Record<string, unknown> = {}) {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    render(<KnowledgeGraphView {...props} />);
    await waitFor(
      () =>
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        ),
      { timeout: 3000 }
    );
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    await screen.findByTestId('graph-focus-chip');
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graph?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    return graph!;
  }

  async function pressEscape(
    target: EventTarget = document.body
  ): Promise<KeyboardEvent> {
    const evt = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      target.dispatchEvent(evt);
    });
    return evt;
  }

  it('one press clears isolation, the focus camera and node detail, with one preventDefault', async () => {
    mockGraphMode.current = {
      centerEntityId: null,
      nodeDetailOpen: true,
      selectedNodeId: SEED_NODE_ID,
    };
    const graph = await mountIsolatedAndFocused();

    const evt = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    const preventDefault = vi.spyOn(evt, 'preventDefault');
    await act(async () => {
      document.body.dispatchEvent(evt);
    });

    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
    await waitFor(() =>
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull()
    );
    expect(mockCloseNodeDetail).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it('the one-press clear frames the full view once, after the reducer re-runs', async () => {
    mockGraphMode.current = {
      centerEntityId: null,
      nodeDetailOpen: true,
      selectedNodeId: SEED_NODE_ID,
    };
    await mountIsolatedAndFocused();
    mockCamera.animate.mockClear();
    const onceBefore = mockSigmaOnce.mock.calls.length;

    await pressEscape();

    // The focus reset clears isolation itself and defers its frame, so
    // nothing animates against the isolated remnant…
    expect(mockCamera.animate).not.toHaveBeenCalled();
    const deferred = mockSigmaOnce.mock.calls
      .slice(onceBefore)
      .filter(([e]) => e === 'afterRender');
    expect(deferred).toHaveLength(1);
    await act(async () => {
      for (const [, cb] of deferred) (cb as () => void)();
    });
    // …and the view is framed exactly once.
    expect(mockCamera.animate).toHaveBeenCalledTimes(1);
  });

  it('Escape clears isolation and focus in one press', async () => {
    const graph = await mountIsolatedAndFocused();

    const evt = await pressEscape();

    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
    await waitFor(() =>
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull()
    );
    // Node detail was closed already, so it is left alone.
    expect(mockCloseNodeDetail).not.toHaveBeenCalled();
    expect(evt.defaultPrevented).toBe(true);
  });

  it('palette open: the graph is untouched', async () => {
    const graph = await mountIsolatedAndFocused();
    mockShell.current = {
      modalCount: 0,
      layerCount: 0,
      commandPaletteOpen: true,
    };

    const evt = await pressEscape();

    expect(evt.defaultPrevented).toBe(false);
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-focus-chip')).toBeDefined();
  });

  it('nothing open and nothing selected: no preventDefault', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    render(<KnowledgeGraphView />);
    await waitFor(
      () =>
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        ),
      { timeout: 3000 }
    );

    const evt = await pressEscape();

    expect(evt.defaultPrevented).toBe(false);
    expect(mockCloseNodeDetail).not.toHaveBeenCalled();
  });

  it('context menu: Escape closes only the menu, restores focus and keeps the selection', async () => {
    const graph = await mountIsolatedAndFocused();
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();

    await act(async () => {
      fireSigmaEvent('rightClickNode', {
        node: SEED_NODE_ID,
        event: { original: new MouseEvent('contextmenu') },
      });
    });
    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);

    await pressEscape(menu);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-focus-chip')).toBeDefined();
    before.remove();
  });

  /** Let the graph's deferred focus fallback (one animation frame) run. */
  async function nextFrame() {
    await act(async () => {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    });
  }

  /** Right-click the seed node with focus on <body>; returns the open menu. */
  async function openMenuFromBody(): Promise<HTMLElement> {
    await mountIsolatedAndFocused();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => {
      fireSigmaEvent('rightClickNode', {
        node: SEED_NODE_ID,
        event: { original: new MouseEvent('contextmenu') },
      });
    });
    return screen.getByRole('menu');
  }

  it('context menu opened from <body>: choosing an item focuses the graph container (DW-247)', async () => {
    await openMenuFromBody();

    await act(async () => {
      fireEvent.click(screen.getAllByRole('menuitem')[0]);
    });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByTestId('sigma-canvas-container')
    );
  });

  it('context menu opened from <body>: Escape focuses the graph container (DW-247)', async () => {
    const menu = await openMenuFromBody();

    await pressEscape(menu);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByTestId('sigma-canvas-container')
    );
  });

  it('the canvas container is programmatically focusable and labelled (DW-247)', async () => {
    await mountIsolatedAndFocused();

    const container = screen.getByTestId('sigma-canvas-container');
    expect(container.getAttribute('tabindex')).toBe('-1');
    expect(container.getAttribute('aria-label')).toBe('Knowledge Graph Canvas');
  });

  it('Escape closing node detail moves focus left on <body> to the graph container (DW-247)', async () => {
    mockGraphMode.current = {
      centerEntityId: null,
      nodeDetailOpen: true,
      selectedNodeId: SEED_NODE_ID,
    };
    await mountIsolatedAndFocused();
    (document.activeElement as HTMLElement | null)?.blur();

    await pressEscape();
    await nextFrame();

    expect(mockCloseNodeDetail).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(
      screen.getByTestId('sigma-canvas-container')
    );
  });

  it('Escape closing node detail leaves focus alone when it is not on <body>', async () => {
    mockGraphMode.current = {
      centerEntityId: null,
      nodeDetailOpen: true,
      selectedNodeId: SEED_NODE_ID,
    };
    await mountIsolatedAndFocused();
    const elsewhere = document.createElement('button');
    document.body.appendChild(elsewhere);
    elsewhere.focus();

    await pressEscape(elsewhere);
    await nextFrame();

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('Escape in a text field outside the graph leaves the graph focus and isolation alone (DW-248)', async () => {
    const graph = await mountIsolatedAndFocused();
    const input = document.createElement('input');
    input.value = 'nora';
    document.body.appendChild(input);
    input.focus();

    const evt = await pressEscape(input);

    expect(evt.defaultPrevented).toBe(false);
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-focus-chip')).toBeDefined();
    expect(document.activeElement).toBe(input);
    input.remove();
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
            // A second, unconnected seed: the click path's dimming is only
            // observable when there is something to dim.
            {
              id: NEIGHBOR_NODE_ID,
              name: 'Neighbor Contact',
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

  /**
   * `isolateState === 'out'` on a non-neighbor node. `graphModel.isolateSelection`
   * is the only writer of it and is reachable ONLY from
   * `SigmaGraphCanvas.handleNodeClick` (non-ego-network branch), so this is
   * the inner half of the click path — a focus re-implemented on top of
   * `enrichedNodeClick` would leave it untouched.
   */
  const dimmedOf = (nodeId: string): boolean => {
    const graph = (
      window as unknown as {
        __pfGraph?: import('graphology').MultiGraph;
      }
    ).__pfGraph;
    // Throw rather than return undefined: the negative tests below assert this
    // is `false`, and a missing graph or a missing node would otherwise let
    // them pass vacuously while proving nothing about the refusal path.
    if (!graph) {
      throw new Error(
        '__pfGraph was never published — the canvas never mounted'
      );
    }
    if (!graph.hasNode(nodeId)) {
      throw new Error(`node ${nodeId} is absent from the graph`);
    }
    return graph.getNodeAttribute(nodeId, 'isolateState') === 'out';
  };

  it('routes a visible entity through the canvas own click path', async () => {
    const { graphFocusRef } = await mountWithFocusRef();
    expect(graphFocusRef.current).not.toBeNull();

    mockCamera.animate.mockClear();

    await act(async () => {
      graphFocusRef.current?.focusEntity(SEED_NODE_ID);
    });

    // The inner half ran: the unconnected seed is isolated out, the selected one is not.
    expect(dimmedOf(NEIGHBOR_NODE_ID)).toBe(true);
    expect(dimmedOf(SEED_NODE_ID)).toBe(false);

    // …and the outer half still runs: chip, panel and camera.
    const chip = await screen.findByTestId('graph-focus-chip');
    expect(chip.textContent).toContain('Seed Contact');
    await waitFor(() => {
      expect(mockCamera.animate).toHaveBeenCalled();
    });
  });

  it('context menu "View details" selects the right-clicked node through the real canvas (DW-331)', async () => {
    await mountWithFocusRef();
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph!;
    const shouldDim = (id: string) =>
      graph.getNodeAttribute(id, 'shouldDim') === true;
    expect(shouldDim(SEED_NODE_ID)).toBe(false);
    expect(shouldDim(NEIGHBOR_NODE_ID)).toBe(false);

    await act(async () => {
      fireSigmaEvent('rightClickNode', {
        node: NEIGHBOR_NODE_ID,
        event: { original: new MouseEvent('contextmenu') },
      });
    });
    await act(async () => {
      // The first item is "View details".
      fireEvent.click(screen.getAllByRole('menuitem')[0]);
    });

    // `selectNode(NEIGHBOR)` dims everything outside its neighborhood — the
    // unconnected seed — and leaves the selected node itself undimmed.
    expect(screen.queryByRole('menu')).toBeNull();
    expect(shouldDim(SEED_NODE_ID)).toBe(true);
    expect(shouldDim(NEIGHBOR_NODE_ID)).toBe(false);
  });

  it('refuses an entity that is hidden in the current view', async () => {
    const { graphFocusRef } = await mountWithFocusRef();

    // The reducer hid it — the ONLY visibility signal there is.
    setNodeDisplayData(() => ({ x: 0.5, y: 0.5, visibility: 'hidden' }));
    mockCamera.animate.mockClear();

    await act(async () => {
      graphFocusRef.current?.focusEntity(SEED_NODE_ID);
    });

    expect(graphFocusRef.current?.isEntityVisible(SEED_NODE_ID)).toBe(false);
    // Deliberate no-op: no click path, no camera, no chip.
    expect(dimmedOf(NEIGHBOR_NODE_ID)).toBe(false);
    expect(mockCamera.animate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
  });

  it('refuses an entity with no node in the graph at all', async () => {
    const { graphFocusRef } = await mountWithFocusRef();

    setNodeDisplayData((id) =>
      id === SEED_NODE_ID
        ? { x: 0.5, y: 0.5, visibility: 'visible' }
        : undefined
    );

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
    expect(dimmedOf(NEIGHBOR_NODE_ID)).toBe(false);
  });

  it('emits an incrementing graph revision so badges can re-render', async () => {
    const { revisions } = await mountWithFocusRef();

    expect(revisions.length).toBeGreaterThan(0);
    expect(revisions[0]).toBe(1);
    expect(revisions).toEqual([...revisions].sort((a, b) => a - b));
    expect(new Set(revisions).size).toBe(revisions.length);
  });

  /**
   * Story 61.6a-iii — a node click must never fetch neighbours again.
   *
   * The negative half alone would pass on a dead click path, so it is paired
   * with the three surviving behaviours a real click still owes: the inner
   * isolate half (`isolateSelection`), and the outer focus half (chip + camera).
   * If `handleNodeClick` stopped running, the positives go red first.
   */
  it('a node click issues no kg:relation:network request', async () => {
    await mountWithFocusRef();

    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    const networkCallsBefore = network.mock.calls.length;
    mockCamera.animate.mockClear();

    // The real production listener registered by SigmaGraphCanvas.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });

    // Let any async neighbour fetch a regression would schedule actually land.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // The refusal: clicking never expands, so it never fetches.
    expect(network.mock.calls).toHaveLength(networkCallsBefore);

    // Vacuity guards — the click path really did run end to end.
    expect(dimmedOf(NEIGHBOR_NODE_ID)).toBe(true);
    expect(dimmedOf(SEED_NODE_ID)).toBe(false);
    const chip = await screen.findByTestId('graph-focus-chip');
    expect(chip.textContent).toContain('Seed Contact');
    await waitFor(() => {
      expect(mockCamera.animate).toHaveBeenCalled();
    });

    // And no neighbour was added to the graph either.
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graph?.order).toBe(2);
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

describe('useGraphModel', () => {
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
      },
    ];

    let result!: ReturnType<typeof useGraphModel>;

    function TestComponent() {
      result = useGraphModel({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    expect(result.mirrorState.visibleNodeCount).toBe(1);
    expect(result.mirrorState.selectedNodeId).toBeNull();
    expect(result.graph.hasNode(SEED_NODE_ID)).toBe(true);
  });

  it('Company mode draws isolated contacts when no company exists (Story 90.8)', async () => {
    const contact = (id: string) => ({
      id,
      label: id,
      x: 0,
      y: 0,
      size: 10,
      color: '#3b82f6',
      entityType: 'Contact' as const,
      isSeed: true,
      hiddenNeighborCount: 0,
    });
    const seedNodes = [contact('iso-1'), contact('iso-2'), contact('iso-3')];

    let result!: ReturnType<typeof useGraphModel>;

    function TestComponent() {
      result = useGraphModel({ seedNodes, viewMode: 'workRelationships' });
      return null;
    }

    render(<TestComponent />);

    await waitFor(() => {
      expect(result.mirrorState.declutter).not.toBeNull();
    });
    expect(result.mirrorState.declutter).toMatchObject({
      mode: 'workRelationships',
      hubSurvivorCount: 0,
      contactSurvivorCount: 3,
    });
    for (const id of ['iso-1', 'iso-2', 'iso-3']) {
      expect(result.graph.getNodeAttribute(id, 'hidden')).toBe(false);
    }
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
      },
    ];

    let result!: ReturnType<typeof useGraphModel>;

    function TestComponent() {
      result = useGraphModel({ seedNodes });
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
      },
    ];

    let result!: ReturnType<typeof useGraphModel>;

    function TestComponent() {
      result = useGraphModel({ seedNodes });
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
      },
    ];

    let result!: ReturnType<typeof useGraphModel>;

    function TestComponent() {
      result = useGraphModel({ seedNodes });
      return null;
    }

    render(<TestComponent />);

    // Seed a non-seed node straight onto the graph the hook owns. Expansion
    // used to be the only writer of non-seed nodes and is gone (Story
    // 61.6a-ii), but reset must still clear whatever else put them there.
    // `await act` is load-bearing, but NOT because it orders the insertion
    // after the seed-edge effect — `addNode` is the first statement in the
    // callback, so it runs first either way. It matters because act's async
    // drain afterwards lets the seed-edge fetch settle, which flips
    // `seedEdgesCompleteRef`; with a synchronous `act` the declutter policy
    // still runs on reset and hides the lone seed Contact.
    await act(async () => {
      result.graph.addNode(NEIGHBOR_NODE_ID, {
        label: 'Neighbor Contact',
        x: 100,
        y: 100,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact',
        isSeed: false,
        hiddenNeighborCount: 0,
        hidden: false,
      });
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
  });
});

describe('click-to-isolate wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reuse the Phase 2 seed mocks by re-declaring them inline (see setupSigmaMocks).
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
    getByType.mockImplementation(async (opts: { type: string }) =>
      opts.type === 'Contact'
        ? {
            success: true,
            data: [
              { id: SEED_NODE_ID, name: 'Test', updated_at: '2026-01-01' },
            ],
          }
        : { success: true, data: [] }
    );
  });

  it('a node click frames the node via focusNode (isolate camera fit)', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    render(<KnowledgeGraphView />);
    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );

    // Fire a node click through sigma's own registered listener.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
      // focusNode schedules on afterRender — flush the once('afterRender') callback.
      const cb = mockSigmaOnce.mock.calls.find(
        ([e]) => e === 'afterRender'
      )?.[1];
      cb?.();
    });

    // The discriminating assertion: graphModel.isolateSelection is the only
    // writer of isolateState, and it is reachable only from handleNodeClick's
    // non-ego-network branch. If isolateSelection were removed from the click
    // path, this would fail (isolateState would stay undefined) even though
    // the focus-chip camera.animate() call below would still fire.
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graph).toBeDefined();
    expect(graph?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');

    // createFocusCameraOperations drives the camera via animate(); assert it moved.
    // (Secondary check — on its own this is also produced by the unrelated
    // focus-chip path, see 'shows the focus chip naming the clicked node…'.)
    expect(mockCamera.animate).toHaveBeenCalled();
  });

  it('Esc while isolated clears isolation WITHOUT stopping propagation (Story 86.10)', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    render(<KnowledgeGraphView />);
    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );

    // Isolate first.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graph?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');

    // A single Escape clears isolation, consumes the key and MUST NOT stop
    // propagation: the rest of the app still sees the event.
    const evt = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    const stopSpy = vi.spyOn(evt, 'stopImmediatePropagation');
    const stopPropagationSpy = vi.spyOn(evt, 'stopPropagation');
    await act(async () => {
      window.dispatchEvent(evt);
    });
    expect(stopSpy).not.toHaveBeenCalled();
    expect(stopPropagationSpy).not.toHaveBeenCalled();
    expect(evt.defaultPrevented).toBe(true);
    expect(graph?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
  });

  it('a graph-identity change (re-seed) clears the isolate state, so a stale isolation cannot linger', async () => {
    // Renders SigmaGraphCanvas directly (mirrors the layoutVersion auto-reset
    // describe above) so we can force a NEW graphology graph — via a fresh
    // `seedNodes` array reference — without depending on KnowledgeGraphView's
    // mode-persistence/centerEntityId plumbing, which this test file mocks as
    // static and cannot flip mid-test.
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');

    const { rerender } = render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={FOCUS_SEED_NODES}
      />
    );

    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );

    // Isolate the seed node — the isolate hint proves `isolateActive` is set.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
      const cb = mockSigmaOnce.mock.calls.find(
        ([e]) => e === 'afterRender'
      )?.[1];
      cb?.();
    });

    const graphBefore = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graphBefore?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe(
      'in'
    );
    expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();

    // Re-seed with a DIFFERENT node set (new array identity + new node id) —
    // this is the "navigate to a different entity / mode" transition. No
    // pane-click or Escape happens in between.
    const OTHER_SEED_NODES = [
      {
        id: '00000000-0000-0000-0000-000000000099',
        label: 'Other Contact',
        x: 10,
        y: 10,
        size: 10,
        color: '#3b82f6',
        entityType: 'Contact' as const,
        isSeed: true,
        hiddenNeighborCount: 0,
      },
    ];
    await act(async () => {
      rerender(
        <SigmaGraphCanvas
          data={{ nodes: [], edges: [] }}
          options={{ showLabels: true }}
          seedNodes={OTHER_SEED_NODES}
        />
      );
    });

    const graphAfter = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    // Sanity: the graph identity really did change (new node set).
    expect(graphAfter).not.toBe(graphBefore);
    expect(graphAfter?.hasNode(SEED_NODE_ID)).toBe(false);

    // The new-graph-identity effect reset the isolate state — the hint is gone,
    // so no stale isolation carries onto the fresh graph.
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();
  });

  it('shows an isolate hint while isolated and hides it after a background click', async () => {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    render(<KnowledgeGraphView />);
    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();

    await act(async () => {
      fireSigmaEvent('clickStage', {}); // background click
    });
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();
  });
});

// ── Epic 61 retro item 1: full-extent reset clears click-to-isolate ─────────
//
// `cameraRef.resetView` / `resetToSeedRef` are the one seam every full-extent
// reset caller goes through (zoom Reset button, clearFocus, resetGraphView,
// the mode handoff). These tests mount SigmaGraphCanvas directly and drive
// that seam, asserting REAL graph attributes / rendered DOM — never that a
// mock was called (the tautological-mock trap this suite was flagged for).
describe('full-extent reset clears isolation (Epic 61 retro 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    getByType.mockImplementation(async (opts: { type: string }) =>
      opts.type === 'Contact'
        ? {
            success: true,
            data: [
              { id: SEED_NODE_ID, name: 'Test', updated_at: '2026-01-01' },
            ],
          }
        : { success: true, data: [] }
    );
  });

  /** Mount SigmaGraphCanvas directly with reset seams exposed. */
  async function mountCanvas() {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const cameraRef: React.MutableRefObject<SigmaCameraControls | null> = {
      current: null,
    };
    const resetToSeedRef: React.MutableRefObject<(() => void) | null> = {
      current: null,
    };
    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={FOCUS_SEED_NODES}
        cameraRef={cameraRef}
        resetToSeedRef={resetToSeedRef}
      />
    );
    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );
    // Let any post-mount async seed work settle before the test acts.
    await act(async () => {});
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph;
    expect(graph).toBeDefined();
    return { cameraRef, resetToSeedRef, graph: graph! };
  }

  it('resetView under isolation clears isolateState and the hint BEFORE the camera math runs (matrix row 1)', async () => {
    const { cameraRef, graph } = await mountCanvas();

    // Arm isolation through sigma's own click path.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();

    const onceCallsBefore = mockSigmaOnce.mock.calls.length;
    mockCamera.animate.mockClear();

    // The seam under test: the wrapped full-extent reset.
    await act(async () => {
      cameraRef.current?.resetView();
    });

    // Isolation is cleared synchronously — real graph attrs, hint unmounted.
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();

    // The camera math was DEFERRED to afterRender (scheduleResetView), so it
    // frames the reducer's restored full node set — not the isolated remnant.
    expect(mockCamera.animate).not.toHaveBeenCalled();
    const deferred = mockSigmaOnce.mock.calls
      .slice(onceCallsBefore)
      .find(([e]) => e === 'afterRender');
    expect(deferred).toBeDefined();
    await act(async () => {
      (deferred?.[1] as () => void)();
    });
    expect(mockCamera.animate).toHaveBeenCalled();
  });

  it('resetView without isolation performs no graph writes and keeps the passthrough camera behavior (matrix row 2)', async () => {
    const { cameraRef, graph } = await mountCanvas();

    const attrsBefore = { ...graph.getNodeAttributes(SEED_NODE_ID) };
    // Every node-attribute write surface graphology offers — the "zero graph
    // writes" claim must cover merge/update, not just set/remove.
    const writeSpies = [
      vi.spyOn(graph, 'setNodeAttribute'),
      vi.spyOn(graph, 'removeNodeAttribute'),
      vi.spyOn(graph, 'mergeNodeAttributes'),
      vi.spyOn(graph, 'updateNodeAttribute'),
    ];
    mockCamera.animate.mockClear();

    await act(async () => {
      cameraRef.current?.resetView();
    });

    // The guard held: zero graph attribute writes, attrs bit-identical.
    for (const spy of writeSpies) expect(spy).not.toHaveBeenCalled();
    expect(graph.getNodeAttributes(SEED_NODE_ID)).toEqual(attrsBefore);
    // …and today's behavior is intact: focusOps.resetView ran synchronously.
    expect(mockCamera.animate).toHaveBeenCalled();
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();
  });

  it('clearIsolation under isolation clears isolateState and the hint, then frames after the reducer re-runs (Story 86.10)', async () => {
    const { cameraRef, graph } = await mountCanvas();

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');

    const onceCallsBefore = mockSigmaOnce.mock.calls.length;
    mockCamera.animate.mockClear();
    let cleared: boolean | undefined;
    await act(async () => {
      cleared = cameraRef.current?.clearIsolation();
    });

    expect(cleared).toBe(true);
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();
    // The full-extent frame waits for the reducer to restore the node set.
    expect(mockCamera.animate).not.toHaveBeenCalled();
    const deferred = mockSigmaOnce.mock.calls
      .slice(onceCallsBefore)
      .find(([e]) => e === 'afterRender');
    expect(deferred).toBeDefined();
    await act(async () => {
      (deferred?.[1] as () => void)();
    });
    expect(mockCamera.animate).toHaveBeenCalled();
  });

  it('the canvas binds no Escape of its own (Story 86.10)', async () => {
    const { graph } = await mountCanvas();

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    const evt = new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(evt);
    });

    // Without `KnowledgeGraphView` (which owns the graph Escape) nothing
    // clears: the isolation and its hint stay.
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();
    expect(evt.defaultPrevented).toBe(false);
  });

  it('resetToSeedView under isolation clears isolateState and the hint (matrix row 3)', async () => {
    const { resetToSeedRef, graph } = await mountCanvas();

    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
    expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();

    await act(async () => {
      resetToSeedRef.current?.();
    });

    // Isolation cleared before the re-layout — the seed node is back to a
    // plain visible seed with no isolate overlay, and the hint is gone.
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'hidden')).toBe(false);
    expect(screen.queryByTestId('graph-isolate-hint')).toBeNull();
  });

  it('clearIsolation after a Reset-cleared isolation reports false and schedules nothing (matrix row 4)', async () => {
    const { cameraRef, graph } = await mountCanvas();

    // Arm isolation, then clear it via the wrapped full-extent reset.
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    await act(async () => {
      cameraRef.current?.resetView();
    });
    expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();

    // Discriminator: reset must drop the REF `clearIsolation` (the graph's
    // Escape, Story 86.10) guards on, not only the hint state. A stale-true
    // ref would re-run the isolate clear + schedule another camera reset.
    const onceCallsBefore = mockSigmaOnce.mock.calls.length;
    mockCamera.animate.mockClear();
    let cleared: boolean | undefined;
    await act(async () => {
      cleared = cameraRef.current?.clearIsolation();
    });
    expect(cleared).toBe(false);
    expect(mockCamera.animate).not.toHaveBeenCalled();
    expect(
      mockSigmaOnce.mock.calls
        .slice(onceCallsBefore)
        .find(([e]) => e === 'afterRender')
    ).toBeUndefined();
  });
});

// ── DW-155 — Escape and Reset clear the inferred-edges overlay ──────────────
// Pane-click already dropped a selected contact's suggested co-attendance
// edges; Escape (`cameraRef.clearIsolation`) and Reset (`resetView`,
// `resetToSeedRef`) left them overlaid on the restored full extent. These
// assert the REAL graph: the dashed inferred edge is in it, then it is not.
describe('Escape and Reset clear the inferred-edges overlay (DW-155)', () => {
  const INFERRED_KEY = inferredEdgeKey(SEED_NODE_ID, NEIGHBOR_NODE_ID);
  const TWO_CONTACTS = [
    ...FOCUS_SEED_NODES,
    {
      ...FOCUS_SEED_NODES[0],
      id: NEIGHBOR_NODE_ID,
      label: 'Other Contact',
      x: 80,
      y: 80,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(
      async (channel: string, payload?: Record<string, unknown>) => {
        if (channel === 'kg:settings:get') {
          if (payload?.key === 'experimental.sigmaGraphHintDismissed')
            return { success: true, data: true };
        }
        return { success: true, data: null };
      }
    );
    mockInferred.byContact = {
      [SEED_NODE_ID]: [
        {
          fromEntityId: SEED_NODE_ID,
          toEntityId: NEIGHBOR_NODE_ID,
          signalType: 'co_attendance',
          confidence: 0.8,
          evidence: '3 shared meetings',
          breakdown: {
            coAttendance: {
              sharedMeetingCount: 3,
              mostRecentMeeting: { title: 'Sync', at: '2026-11-01' },
              organizerLink: false,
              recurringLink: true,
            },
          },
        },
      ],
    };
  });

  afterEach(() => {
    mockInferred.byContact = {};
  });

  async function mountAndSelect(isFocusedNetwork = false) {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const cameraRef: React.MutableRefObject<SigmaCameraControls | null> = {
      current: null,
    };
    const resetToSeedRef: React.MutableRefObject<(() => void) | null> = {
      current: null,
    };
    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={TWO_CONTACTS}
        isFocusedNetwork={isFocusedNetwork}
        cameraRef={cameraRef}
        resetToSeedRef={resetToSeedRef}
      />
    );
    await waitFor(() =>
      expect(mockSigmaOn).toHaveBeenCalledWith(
        'clickNode',
        expect.any(Function)
      )
    );
    await act(async () => {});
    const graph = (
      window as unknown as { __pfGraph?: import('graphology').MultiGraph }
    ).__pfGraph!;
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    // Precondition: the selected contact's suggestion is overlaid.
    await waitFor(() => expect(graph.hasEdge(INFERRED_KEY)).toBe(true));
    return { cameraRef, resetToSeedRef, graph };
  }

  it('Escape (cameraRef.clearIsolation) drops the overlay with the isolation', async () => {
    const { cameraRef, graph } = await mountAndSelect();

    let cleared: boolean | undefined;
    await act(async () => {
      cleared = cameraRef.current?.clearIsolation();
    });

    expect(cleared).toBe(true);
    expect(graph.hasEdge(INFERRED_KEY)).toBe(false);
  });

  it('Escape drops the overlay in a focused network, where a click selects without isolating', async () => {
    const { cameraRef, graph } = await mountAndSelect(true);

    let cleared: boolean | undefined;
    await act(async () => {
      cleared = cameraRef.current?.clearIsolation();
    });

    // No isolation was active, so Escape still reports nothing cleared…
    expect(cleared).toBe(false);
    // …but the overlay is gone all the same.
    expect(graph.hasEdge(INFERRED_KEY)).toBe(false);
  });

  it('Reset (cameraRef.resetView) drops the overlay', async () => {
    const { cameraRef, graph } = await mountAndSelect();

    await act(async () => {
      cameraRef.current?.resetView();
    });

    expect(graph.hasEdge(INFERRED_KEY)).toBe(false);
  });

  it('reset to seed view drops the overlay', async () => {
    const { resetToSeedRef, graph } = await mountAndSelect();

    await act(async () => {
      resetToSeedRef.current?.();
    });

    expect(graph.hasEdge(INFERRED_KEY)).toBe(false);
  });
});

// ── Story 86.5 — the graph stays current after a create ─────────────────────
// A `kg:change` refetches the seed and the canvas is rebuilt WITH the camera it
// had: the captured state is restored on the new renderer and the
// layoutVersion reframe (`once('afterRender') → camera.reset`) is skipped.
// The KnowledgeGraphView tests drive the REAL renderer change path —
// `dataService.notifyExternalChange` → the subscription manager's 150 ms
// debounce → the seed hook's 500 ms one — so they run on real timers.
describe('graph refresh after a kg:change (Story 86.5)', () => {
  const NEW_NODE_ID = '00000000-0000-0000-0000-000000000009';
  const VIEWED = { x: 0.31, y: 0.72, ratio: 0.4, angle: 0.1 };
  let contactRows: Array<{ id: string; name: string; updated_at: string }>;

  const row = (id: string, name: string) => ({
    id,
    name,
    updated_at: '2026-01-01',
  });
  const contactFetches = () =>
    (window.kg.entity.getByType as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([options]) => (options as { type: string }).type === 'Contact'
    ).length;
  const reframeScheduled = () =>
    mockSigmaOnce.mock.calls.some(([event]) => event === 'afterRender');
  const currentGraph = () =>
    (window as unknown as { __pfGraph?: import('graphology').MultiGraph })
      .__pfGraph;
  const layoutSettled = () =>
    (window as unknown as { __pfLayoutSettled?: boolean }).__pfLayoutSettled ===
    true;

  /** Wait `ms` of real time with React free to render (no act scope). */
  async function waitQuietly(ms: number) {
    const start = Date.now();
    await waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(ms), {
      timeout: ms + 2000,
    });
  }

  /** Pretend the user panned/zoomed away from the default camera. */
  function lookAway() {
    Object.assign(mockCameraState, VIEWED);
    mockSigmaOnce.mockClear();
    mockCamera.setState.mockClear();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    contactRows = [row(SEED_NODE_ID, 'Seed Contact')];
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
      async (channel: string, payload?: Record<string, unknown>) =>
        channel === 'kg:settings:get' &&
        payload?.key === 'experimental.sigmaGraphHintDismissed'
          ? { success: true, data: true }
          : { success: true, data: null }
    );
    (window.kg.entity.getByType as ReturnType<typeof vi.fn>).mockImplementation(
      async (options: { type: string }) => ({
        success: true,
        data: options.type === 'Contact' ? contactRows : [],
      })
    );
  });

  afterEach(() => {
    Object.assign(mockCameraState, { x: 0, y: 0, ratio: 1, angle: 0 });
    mockGraphMode.current = { centerEntityId: null };
  });

  describe('SigmaGraphCanvas rebuild', () => {
    const resetToSeedRef: React.MutableRefObject<(() => void) | null> = {
      current: null,
    };
    async function mountSettled() {
      const { SigmaGraphCanvas } =
        await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
      const states: GraphMirrorState[] = [];
      const canvas = (seedNodes: typeof FOCUS_SEED_NODES, keep: boolean) => (
        <SigmaGraphCanvas
          data={{ nodes: [], edges: [] }}
          options={{ showLabels: true }}
          seedNodes={seedNodes}
          viewMode="workRelationships"
          keepCamera={keep}
          resetToSeedRef={resetToSeedRef}
          onMirrorStateChange={(state) => states.push(state)}
        />
      );
      const view = render(canvas(FOCUS_SEED_NODES, false));
      await waitFor(() =>
        expect(states.some((s) => s.layoutSettled)).toBe(true)
      );
      // The initial load framed the graph, as before.
      expect(reframeScheduled()).toBe(true);
      expect(mockCamera.setState).not.toHaveBeenCalled();

      /** Re-seed with a NEW array of the same nodes and wait for it to settle. */
      const reseed = async (keep: boolean) => {
        lookAway();
        states.length = 0;
        view.rerender(canvas([...FOCUS_SEED_NODES], keep));
        await waitFor(() =>
          expect(states.some((s) => s.layoutSettled)).toBe(true)
        );
      };
      return reseed;
    }

    it('a refresh restores the captured camera and schedules no reframe', async () => {
      const reseed = await mountSettled();

      await reseed(true);

      expect(mockCamera.setState).toHaveBeenCalledWith(VIEWED);
      // The reframe is `once('afterRender') → camera.reset`; the mock never
      // runs the callback, so "not scheduled" is the pin.
      expect(reframeScheduled()).toBe(false);
    });

    it('reset-to-seed after a kept refresh reframes: the kept camera is released (DW-115/156)', async () => {
      const reseed = await mountSettled();
      await reseed(true);
      expect(reframeScheduled()).toBe(false);

      await act(async () => {
        resetToSeedRef.current?.();
      });

      expect(reframeScheduled()).toBe(true);
    });

    it('a load re-seed frames the graph as before', async () => {
      const reseed = await mountSettled();

      await reseed(false);

      expect(mockCamera.setState).not.toHaveBeenCalled();
      expect(reframeScheduled()).toBe(true);
    });
  });

  // Real timers: each refresh waits out the 150 ms + 500 ms debounces.
  describe('KnowledgeGraphView', { timeout: 15_000 }, () => {
    /** Mount, wait for the seed layout, look away; returns the fetch count. */
    async function mountViewed() {
      const { KnowledgeGraphView } =
        await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
      render(<KnowledgeGraphView />);
      await waitFor(
        () => {
          expect(currentGraph()?.hasNode(SEED_NODE_ID)).toBe(true);
          expect(layoutSettled()).toBe(true);
        },
        { timeout: 3000 }
      );
      lookAway();
      return { fetchesBefore: contactFetches(), graphBefore: currentGraph() };
    }

    /** Twenty `contact` changes within ~300 ms, through the real change path. */
    async function changeBurst() {
      for (let i = 0; i < 20; i += 1) {
        dataService.notifyExternalChange({
          entityType: 'contact',
          operation: 'created',
          entityId: NEW_NODE_ID,
        });
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }

    /** Wait for the refreshed graph to replace `graphBefore` and settle. */
    async function waitForRefresh(graphBefore: unknown) {
      await waitFor(
        () => {
          expect(currentGraph()).not.toBe(graphBefore);
          expect(layoutSettled()).toBe(true);
        },
        { timeout: 3000 }
      );
      // Let the rebuilt graph's seed pipeline finish (it may bump
      // layoutVersion) before asserting that nothing reframed the camera.
      await waitQuietly(300);
    }

    it('a burst of changes refetches the seed once and keeps the camera', async () => {
      const { fetchesBefore, graphBefore } = await mountViewed();
      contactRows = [...contactRows, row(NEW_NODE_ID, 'New Contact')];

      await changeBurst();
      await waitForRefresh(graphBefore);

      expect(currentGraph()?.hasNode(NEW_NODE_ID)).toBe(true);
      expect(contactFetches()).toBe(fetchesBefore + 1);
      expect(mockCamera.setState).toHaveBeenCalledWith(VIEWED);
      expect(reframeScheduled()).toBe(false);
    });

    it('a focused network (centerEntityId) refreshes through its own seed and keeps the camera', async () => {
      mockGraphMode.current = { centerEntityId: SEED_NODE_ID };
      const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
      network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
      const { graphBefore } = await mountViewed();
      const networkFetches = network.mock.calls.length;

      const grown = buildNetworkResponse(SEED_NODE_ID);
      grown.data.nodes.push({
        entity: {
          id: NEW_NODE_ID,
          name: 'New Contact',
          type: 'Contact',
          properties: {},
        },
        depth: 1,
      });
      network.mockResolvedValue(grown);
      await changeBurst();
      await waitForRefresh(graphBefore);

      expect(network.mock.calls).toHaveLength(networkFetches + 1);
      expect(currentGraph()?.hasNode(NEW_NODE_ID)).toBe(true);
      expect(mockCamera.setState).toHaveBeenCalledWith(VIEWED);
      expect(reframeScheduled()).toBe(false);
    });

    it('re-applies the isolation of a surviving clicked node on the rebuilt graph', async () => {
      const { graphBefore } = await mountViewed();
      await act(async () => {
        fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
      });
      expect(
        currentGraph()?.getNodeAttribute(SEED_NODE_ID, 'isolateState')
      ).toBe('in');

      contactRows = [...contactRows, row(NEW_NODE_ID, 'New Contact')];
      await changeBurst();
      await waitForRefresh(graphBefore);

      const rebuilt = currentGraph();
      expect(rebuilt).not.toBe(graphBefore);
      expect(rebuilt?.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe(
        'in'
      );
      expect(screen.getByTestId('graph-isolate-hint')).toBeDefined();
    });

    it('keeps node detail open when the selected node survives the refresh', async () => {
      mockGraphMode.current = {
        centerEntityId: null,
        nodeDetailOpen: true,
        selectedNodeId: SEED_NODE_ID,
      };
      const { graphBefore } = await mountViewed();
      contactRows = [...contactRows, row(NEW_NODE_ID, 'New Contact')];

      await changeBurst();
      await waitForRefresh(graphBefore);

      expect(mockCloseNodeDetail).not.toHaveBeenCalled();
    });

    it('closes node detail when the refresh removed the selected node', async () => {
      mockGraphMode.current = {
        centerEntityId: null,
        nodeDetailOpen: true,
        selectedNodeId: SEED_NODE_ID,
      };
      const { graphBefore } = await mountViewed();
      contactRows = [row(NEW_NODE_ID, 'New Contact')];

      await changeBurst();
      await waitForRefresh(graphBefore);

      expect(currentGraph()?.hasNode(SEED_NODE_ID)).toBe(false);
      expect(mockCloseNodeDetail).toHaveBeenCalledTimes(1);
      // The camera is still the one the user had.
      expect(mockCamera.setState).toHaveBeenCalledWith(VIEWED);
    });

    it('keeps the focus while the focused node survives, and drops it once a refresh removes it', async () => {
      const { graphBefore } = await mountViewed();
      await act(async () => {
        fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
      });
      expect(await screen.findByTestId('graph-focus-chip')).toBeDefined();

      contactRows = [...contactRows, row(NEW_NODE_ID, 'New Contact')];
      await changeBurst();
      await waitForRefresh(graphBefore);
      expect(screen.getByTestId('graph-focus-chip').textContent).toContain(
        'Seed Contact'
      );

      const graphWithSeed = currentGraph();
      mockCamera.animate.mockClear();
      contactRows = [row(NEW_NODE_ID, 'New Contact')];
      await changeBurst();
      await waitForRefresh(graphWithSeed);
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull();
      // Cleared through `clearFocus`: the camera is reset to the full extent.
      expect(mockCamera.animate).toHaveBeenCalled();
    });
  });
});

// ── Graph view fixes (DW-79, DW-115/156, DW-126) ─────────────────────────────
describe('KnowledgeGraphView graph view fixes', () => {
  let failing: boolean;
  let contactCount: number;

  beforeEach(() => {
    vi.clearAllMocks();
    mockMouseCaptor.isMouseDown = false;
    failing = false;
    contactCount = 1;

    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockResolvedValue({ success: true, data: true });

    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    getByType.mockImplementation(async (opts: { type: string }) => {
      if (failing) throw new Error('SQLITE_BUSY: database is locked');
      if (opts.type !== 'Contact') return { success: true, data: [] };
      const rows = Array.from({ length: contactCount }, (_, i) => ({
        id:
          i === 0
            ? SEED_NODE_ID
            : `00000000-0000-0000-0000-${String(1000 + i).padStart(12, '0')}`,
        name: i === 0 ? 'Seed Contact' : `Contact ${i}`,
        updated_at: '2026-01-01',
      }));
      return { success: true, data: rows };
    });

    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue(buildNetworkResponse(SEED_NODE_ID));
  });

  async function mountView(
    props: React.ComponentProps<
      typeof import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView').KnowledgeGraphView
    > = {}
  ) {
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');
    const view = render(<KnowledgeGraphView {...props} />);
    return { ...view, KnowledgeGraphView };
  }

  async function focusSeedNode() {
    await waitFor(
      () =>
        expect(mockSigmaOn).toHaveBeenCalledWith(
          'clickNode',
          expect.any(Function)
        ),
      { timeout: 3000 }
    );
    await waitFor(
      () =>
        expect(
          (window as unknown as { __pfLayoutSettled?: boolean })
            .__pfLayoutSettled
        ).toBe(true),
      { timeout: 3000 }
    );
    await act(async () => {
      fireSigmaEvent('clickNode', { node: SEED_NODE_ID });
    });
    expect(await screen.findByTestId('graph-focus-chip')).toBeDefined();
  }

  it('no contact at all: the generic shell renders the host noContactsContent (Story 90.8)', async () => {
    contactCount = 0;
    await mountView({ noContactsContent: <div data-testid="slot" /> });

    const shell = await screen.findByTestId(
      'graph-mode-empty-state-no-contacts',
      {},
      { timeout: 3000 }
    );
    expect(within(shell).getByTestId('slot')).toBeDefined();
    expect(screen.queryByTestId('sigma-canvas-container')).toBeNull();
  });

  it('a failed load shows the error shell with Retry, and Retry brings the graph back (DW-79)', async () => {
    failing = true;
    await mountView();

    const shell = await screen.findByTestId(
      'graph-mode-empty-state-error',
      {},
      { timeout: 3000 }
    );
    // Translated copy, never the raw error.
    expect(shell.textContent).not.toContain('SQLITE_BUSY');
    expect(screen.queryByTestId('sigma-canvas-container')).toBeNull();

    expect(screen.getByRole('alert').textContent).toContain(
      "Couldn't load the graph"
    );

    // The retry is in flight: the error shell stays, with Retry disabled.
    failing = false;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    const loaded = getByType.getMockImplementation()!;
    getByType.mockImplementation(async (opts: { type: string }) => {
      await gate;
      return loaded(opts);
    });
    const retry = screen.getByRole('button', { name: /retry/i });
    await act(async () => {
      fireEvent.click(retry);
    });
    expect(screen.queryByTestId('sigma-canvas-container')).toBeNull();
    expect(screen.getByTestId('graph-mode-empty-state-error')).toBeDefined();
    expect(
      (screen.getByRole('button', { name: /retry/i }) as HTMLButtonElement)
        .disabled
    ).toBe(true);

    await act(async () => {
      release();
    });

    await waitFor(
      () => expect(screen.getByTestId('sigma-canvas-container')).toBeDefined(),
      { timeout: 3000 }
    );
    expect(screen.queryByTestId('graph-mode-empty-state-error')).toBeNull();
  });

  // DW-322 — a failed focused (ego) load shows the error shell, not an empty
  // canvas, and its Retry refetches the focused network.
  it('a failed focused-network load shows the error shell, and Retry refetches the focused network', async () => {
    mockGraphMode.current = { centerEntityId: SEED_NODE_ID };
    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue({ success: false, error: 'SQLITE_BUSY' });
    try {
      await mountView();

      const shell = await screen.findByTestId(
        'graph-mode-empty-state-error',
        {},
        { timeout: 3000 }
      );
      expect(shell.textContent).not.toContain('SQLITE_BUSY');
      expect(screen.queryByTestId('sigma-canvas-container')).toBeNull();
      const callsBefore = network.mock.calls.length;
      // A way out of the focused view, besides Retry.
      expect(
        screen.getByRole('button', { name: 'Back to the full graph' })
      ).toBeDefined();

      // Retry in flight: the shell is held, Retry disabled.
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      network.mockImplementation(async () => {
        await gate;
        return buildNetworkResponse(SEED_NODE_ID);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /retry/i }));
      });
      expect(network.mock.calls).toHaveLength(callsBefore + 1);
      expect(network.mock.calls.at(-1)?.[0]).toBe(SEED_NODE_ID);
      expect(screen.getByTestId('graph-mode-empty-state-error')).toBeDefined();
      expect(
        (screen.getByRole('button', { name: /retry/i }) as HTMLButtonElement)
          .disabled
      ).toBe(true);

      await act(async () => {
        release();
      });
      await waitFor(
        () =>
          expect(screen.getByTestId('sigma-canvas-container')).toBeDefined(),
        { timeout: 3000 }
      );
      expect(screen.queryByTestId('graph-mode-empty-state-error')).toBeNull();
    } finally {
      mockGraphMode.current = { centerEntityId: null };
    }
  });

  it('the focused error shell leaves the focused view; the mode error shell has no such action (DW-322)', async () => {
    mockGraphMode.current = { centerEntityId: SEED_NODE_ID };
    const network = window.kg.relation.network as ReturnType<typeof vi.fn>;
    network.mockResolvedValue({ success: false, error: 'NOT_FOUND' });
    try {
      const view = await mountView();
      const exit = await screen.findByTestId(
        'graph-mode-empty-state-error-exit-focus',
        {},
        { timeout: 3000 }
      );
      fireEvent.click(exit);
      expect(mockSetGraphCenterEntity).toHaveBeenCalledWith(null);
      view.unmount();

      mockGraphMode.current = { centerEntityId: null };
      failing = true;
      await mountView();
      await screen.findByTestId(
        'graph-mode-empty-state-error',
        {},
        { timeout: 3000 }
      );
      expect(
        screen.queryByTestId('graph-mode-empty-state-error-exit-focus')
      ).toBeNull();
    } finally {
      mockGraphMode.current = { centerEntityId: null };
    }
  });

  it('Reset to seed view, while focused and isolated, clears both and reframes (DW-115/156)', async () => {
    // The reset button only shows above 25 visible nodes, and a focus click
    // isolates the node's 1-hop neighbourhood — so every contact knows the
    // seed, keeping 30 nodes visible under the isolation. A complete edge set
    // with no company would be the "no companies" empty state, so everyone
    // works at one.
    contactCount = 30;
    const COMPANY_ID = '00000000-0000-0000-0000-00000000c0c0';
    const getByType = window.kg.entity.getByType as ReturnType<typeof vi.fn>;
    const contactsOnly = getByType.getMockImplementation()!;
    getByType.mockImplementation(async (opts: { type: string }) =>
      opts.type === 'Company'
        ? {
            success: true,
            data: [{ id: COMPANY_ID, name: 'Acme', updated_at: '2026-01-01' }],
          }
        : contactsOnly(opts)
    );
    const edge = (from: string, to: string, type: string) => ({
      id: `rel-${from}-${to}-${type}`,
      from_entity_id: from,
      to_entity_id: to,
      relation_type: type,
      properties: { is_current: true },
    });
    const relation = window.kg.relation as unknown as Record<string, unknown>;
    relation.getGraphEdges = vi.fn(async (params: { entity_ids: string[] }) => {
      const contacts = params.entity_ids.filter((id) => id !== COMPANY_ID);
      return {
        success: true,
        data: [
          ...contacts.map((id) => edge(id, COMPANY_ID, 'works_at')),
          ...contacts
            .filter((id) => id !== SEED_NODE_ID)
            .map((id) => edge(SEED_NODE_ID, id, 'knows')),
        ],
      };
    });
    try {
      await mountView();
      await focusSeedNode();
      const graph = (
        window as unknown as { __pfGraph: import('graphology').MultiGraph }
      ).__pfGraph;
      expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBe('in');
      const resetButton = await screen.findByRole(
        'button',
        { name: /reset to seed view/i },
        { timeout: 3000 }
      );
      mockSigmaOnce.mockClear();
      mockCamera.animate.mockClear();
      mockCamera.reset.mockClear();

      await act(async () => {
        fireEvent.click(resetButton);
      });

      await waitFor(() =>
        expect(screen.queryByTestId('graph-focus-chip')).toBeNull()
      );
      expect(graph.getNodeAttribute(SEED_NODE_ID, 'isolateState')).toBeNull();
      // ONE camera animation: the layout bump's reframe. The focus clear does
      // not reset the camera on its own on this path.
      expect(
        mockSigmaOnce.mock.calls.filter(([event]) => event === 'afterRender')
      ).toHaveLength(1);
      expect(mockCamera.animate).not.toHaveBeenCalled();
      expect(mockCamera.reset).not.toHaveBeenCalled();
    } finally {
      delete relation.getGraphEdges;
    }
  });

  it('hiding past employment drops a focus whose node it hid (DW-126)', async () => {
    // The seed contact has no edges, so it is an orphan once past employment
    // is hidden.
    await mountView();
    await focusSeedNode();
    // A click focus isolates the node, and an isolated node stays drawn
    // whatever the filters say. The focus that CAN be hidden is one with no
    // isolation — the mode handoff's `requestFocus` — so drop the overlay.
    const graph = (
      window as unknown as { __pfGraph: import('graphology').MultiGraph }
    ).__pfGraph;
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'isolateState', null));
    mockCamera.animate.mockClear();
    mockSigmaOnce.mockClear();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /hide past employment/i })
      );
    });

    await waitFor(() =>
      expect(screen.queryByTestId('graph-focus-chip')).toBeNull()
    );
    // Cleared through `clearFocus`: the camera returns to the full extent
    // (directly, or framed after the reducer re-runs).
    const reframed =
      mockCamera.animate.mock.calls.length > 0 ||
      mockSigmaOnce.mock.calls.some(([event]) => event === 'afterRender');
    expect(reframed).toBe(true);
  });

  it('a filter change that keeps the focused node visible keeps the focus (DW-126)', async () => {
    const { rerender, KnowledgeGraphView } = await mountView();
    await focusSeedNode();

    // Seeds are exempt from the relation filter.
    await act(async () => {
      rerender(<KnowledgeGraphView filterByRelationType={['knows']} />);
    });

    expect(screen.getByTestId('graph-focus-chip')).toBeDefined();
  });
});

describe('SigmaGraphCanvas reset-to-seed reframe (DW-115/156)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reset-to-seed bumps layoutVersion and schedules a camera reframe', async () => {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const states: GraphMirrorState[] = [];
    const resetToSeedRef: React.MutableRefObject<(() => void) | null> = {
      current: null,
    };
    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={FOCUS_SEED_NODES}
        resetToSeedRef={resetToSeedRef}
        onMirrorStateChange={(state) => states.push(state)}
      />
    );
    await waitFor(
      () => expect(states.some((s) => s.layoutSettled)).toBe(true),
      { timeout: 3000 }
    );
    await act(async () => {});
    const versionBefore = states[states.length - 1]!.layoutVersion;
    mockSigmaOnce.mockClear();

    await act(async () => {
      resetToSeedRef.current?.();
    });

    expect(states[states.length - 1]!.layoutVersion).toBe(versionBefore + 1);
    expect(
      mockSigmaOnce.mock.calls.some(([event]) => event === 'afterRender')
    ).toBe(true);
  });

  it('a seed load schedules exactly one camera reframe (DW-116)', async () => {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const states: GraphMirrorState[] = [];
    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={FOCUS_SEED_NODES}
        onMirrorStateChange={(state) => states.push(state)}
      />
    );
    await waitFor(
      () => expect(states.some((s) => s.layoutSettled)).toBe(true),
      { timeout: 3000 }
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(Math.max(...states.map((s) => s.layoutVersion))).toBe(1);
    expect(
      mockSigmaOnce.mock.calls.filter(([event]) => event === 'afterRender')
    ).toHaveLength(1);
  });
});

describe('SigmaGraphCanvas Email/Phone navigation (DW-244)', () => {
  const CONTACT_ID = '00000000-0000-0000-0000-0000000000a1';
  const EMAIL_ID = '00000000-0000-0000-0000-0000000000e1';
  const ORPHAN_ID = '00000000-0000-0000-0000-0000000000e2';
  const seed = (id: string, label: string, entityType: string) => ({
    ...FOCUS_SEED_NODES[0]!,
    id,
    label,
    entityType,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    const relation = window.kg.relation as unknown as Record<string, unknown>;
    relation.getGraphEdges = vi.fn(async () => ({
      success: true,
      data: [
        {
          id: 'rel-owner',
          from_entity_id: CONTACT_ID,
          to_entity_id: EMAIL_ID,
          relation_type: 'has_email',
          properties: {},
        },
      ],
    }));
  });

  afterEach(() => {
    delete (window.kg.relation as unknown as Record<string, unknown>)
      .getGraphEdges;
  });

  async function mount() {
    const { SigmaGraphCanvas } =
      await import('../../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas');
    const states: GraphMirrorState[] = [];
    render(
      <SigmaGraphCanvas
        data={{ nodes: [], edges: [] }}
        options={{ showLabels: true }}
        seedNodes={[
          seed(CONTACT_ID, 'Ada', 'Contact'),
          seed(EMAIL_ID, 'ada@example.com', 'Email'),
          seed(ORPHAN_ID, 'nobody@example.com', 'Email'),
        ]}
        onMirrorStateChange={(state) => states.push(state)}
      />
    );
    await waitFor(
      () => expect(states.some((st) => st.layoutSettled)).toBe(true),
      { timeout: 3000 }
    );
  }

  const rightClick = (node: string) =>
    act(async () => {
      fireSigmaEvent('rightClickNode', {
        node,
        event: { original: new MouseEvent('contextmenu') },
      });
    });

  it('a double-click on an Email opens its owning contact (the canvas passes its graph)', async () => {
    await mount();

    await act(async () => {
      fireSigmaEvent('doubleClickNode', {
        node: EMAIL_ID,
        event: { preventSigmaDefault: vi.fn() },
      });
    });

    expect(mockNavigateClassic).toHaveBeenCalledWith(`/contacts/${CONTACT_ID}`);
  });

  it('a double-click on an orphan Email does nothing', async () => {
    await mount();

    await act(async () => {
      fireSigmaEvent('doubleClickNode', {
        node: ORPHAN_ID,
        event: { preventSigmaDefault: vi.fn() },
      });
    });

    expect(mockNavigateClassic).not.toHaveBeenCalled();
  });

  it('the context menu offers no navigate item on an orphan Email', async () => {
    await mount();

    await rightClick(ORPHAN_ID);

    expect(screen.getAllByRole('menuitem')).toHaveLength(1); // View details
  });

  it('the context menu navigates an owned Email to its owner, by node id', async () => {
    await mount();

    await rightClick(EMAIL_ID);
    const items = screen.getAllByRole('menuitem');
    expect(items).toHaveLength(2);
    await act(async () => {
      fireEvent.click(items[1]!);
    });

    expect(mockNavigateClassic).toHaveBeenCalledWith(`/contacts/${CONTACT_ID}`);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

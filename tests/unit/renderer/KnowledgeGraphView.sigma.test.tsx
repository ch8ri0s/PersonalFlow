// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: KnowledgeGraphView with experimental.sigmaGraph: true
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

// Mock @xyflow/react to avoid ReactFlow rendering
vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="react-flow-mock">{children}</div>
  ),
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  Panel: ({
    children,
    className,
  }: {
    children: React.ReactNode;
    className?: string;
  }) => <div className={className}>{children}</div>,
  Handle: () => null,
  Position: { Left: 'left', Right: 'right', Top: 'top', Bottom: 'bottom' },
  ConnectionMode: { Loose: 'loose' },
  useReactFlow: () => ({
    fitView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    setCenter: vi.fn(),
  }),
  useNodesState: (initial: unknown[]) => [initial, vi.fn(), vi.fn()],
  useEdgesState: (initial: unknown[]) => [initial, vi.fn(), vi.fn()],
}));

// Mock graphology-layout-force to avoid actual layout computation
vi.mock('graphology-layout-force', () => ({
  default: {
    assign: vi.fn(),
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
    selector({ setGraphStats: vi.fn(), graphStats: {} }),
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

// Mock knowledgeGraphHelpers
vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/knowledgeGraphHelpers',
  () => ({
    getMockGraphData: () => ({ nodes: [], edges: [] }),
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

  it('loads sigma setting on mount and renders graph view', async () => {
    // We test that KnowledgeGraphView calls kg:settings:get for sigma flag
    // Hook-level tests below cover the expand/collapse/dimming logic
    const { KnowledgeGraphView } =
      await import('../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView');

    render(<KnowledgeGraphView />);

    // Verify the sigma flag was checked
    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:get', {
        key: 'experimental.sigmaGraph',
      });
    });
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
      result = useExpandCollapseGraph({ seedNodes });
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

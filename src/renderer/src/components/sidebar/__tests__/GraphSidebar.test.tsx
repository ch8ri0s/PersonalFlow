// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Unit Tests
 *
 * Tests the collapsible graph sidebar component including:
 * - Collapsed state rendering with compact stats
 * - Expanded state rendering with full stats, view mode selector, degree selector, network stats
 * - View mode selector dispatches setGraphViewMode
 * - Degree selector dispatches setGraphDegrees
 * - Collapse/expand button interactions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GraphSidebar } from '../GraphSidebar';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSetGraphDegrees = vi.fn();
const mockSetGraphViewMode = vi.fn();
const mockSetMinSeedConnections = vi.fn();
const mockSwitchToClassic = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual =
    await vi.importActual<typeof import('react-router-dom')>(
      'react-router-dom'
    );
  return { ...actual, useNavigate: () => mockNavigate };
});

const DEFAULT_GRAPH_STATS = {
  nodeCount: 42,
  edgeCount: 78,
  entityTypeCounts: { Contact: 25, Company: 12, Tag: 5 },
  availableTags: [
    { id: 'tag-1', name: 'VIP' },
    { id: 'tag-2', name: 'Partner' },
  ],
};

let mockGraphModeState = {
  degrees: 2,
  graphViewMode: 'workRelationships' as string,
  selectedRelations: [] as string[],
  selectedTags: [] as string[],
  minSeedConnections: 2,
  graphStats: { ...DEFAULT_GRAPH_STATS },
};

vi.mock('../../../stores/uiStore', () => ({
  useUIStore: vi.fn((selector: (state: any) => any) => {
    const state = {
      graphMode: mockGraphModeState,
      setGraphDegrees: mockSetGraphDegrees,
      setGraphViewMode: mockSetGraphViewMode,
      setMinSeedConnections: mockSetMinSeedConnections,
      switchToClassic: mockSwitchToClassic,
    };
    return typeof selector === 'function' ? selector(state) : state;
  }),
  selectGraphMode: (state: any) => state.graphMode,
}));

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({
    tGraphMode: (key: string) => `graphMode.${key}`,
    tNavigation: (key: string) => `navigation.${key}`,
  }),
}));

// Mock the ui Button component to forward props
vi.mock('../../../ui', () => ({
  Button: ({
    children,
    onClick,
    variant,
    size,
    className,
    'data-testid': dataTestId,
  }: any) => (
    <button
      onClick={onClick}
      data-variant={variant}
      data-size={size}
      className={className}
      data-testid={dataTestId}
    >
      {children}
    </button>
  ),
}));

// Mock the sidebar shared components
vi.mock('../components', () => ({
  tid: (prefix: string | undefined, suffix: string, fallbackPrefix: string) =>
    prefix ? `${prefix}-${suffix}` : `${fallbackPrefix}-${suffix}`,
  SidebarLogo: ({ isDev, fallbackPrefix }: any) => (
    <div data-testid={`${fallbackPrefix}-logo`}>
      P{isDev && <span data-testid={`${fallbackPrefix}-dev-badge`}>DEV</span>}
    </div>
  ),
  BrandMark: () => (
    <div data-testid="graph-sidebar-logo">
      <button
        data-testid="graph-sidebar-expand-button"
        aria-label="graphMode.sidebar.expand"
      />
    </div>
  ),
  BrandLockup: () => (
    <div data-testid="graph-sidebar-logo">
      <span>Personal</span>
      <span>FLOW</span>
      <div>
        <span>graphMode.sidebar.title</span>
        <span>graphMode.sidebar.subtitle</span>
      </div>
      <button
        data-testid="graph-sidebar-collapse-button"
        aria-label="graphMode.sidebar.collapse"
      />
    </div>
  ),
  useDarkModeShadow: () =>
    '1px 0 3px rgba(0,0,0,0.04), 4px 0 16px rgba(0,0,0,0.04)',
}));

// Mock lucide-react icons (including Network and Tag used by ViewModeSelector)
vi.mock('lucide-react', () => ({
  ChevronsLeft: (props: any) => <svg data-testid="chevrons-left" {...props} />,
  ChevronsRight: (props: any) => (
    <svg data-testid="chevrons-right" {...props} />
  ),
  Globe: (props: any) => <svg data-testid="icon-globe" {...props} />,
  Network: (props: any) => <svg data-testid="icon-network" {...props} />,
  Tag: (props: any) => <svg data-testid="icon-tag" {...props} />,
  Settings: (props: any) => <svg data-testid="icon-settings" {...props} />,
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const defaultProps = {
  collapsed: false,
  onCollapse: vi.fn(),
};

function renderGraphSidebar(overrides: Partial<typeof defaultProps> = {}) {
  const props = { ...defaultProps, ...overrides };
  return render(
    <MemoryRouter>
      <GraphSidebar {...props} />
    </MemoryRouter>
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GraphSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGraphModeState = {
      degrees: 2,
      graphViewMode: 'workRelationships',
      selectedRelations: [],
      selectedTags: [],
      minSeedConnections: 2,
      graphStats: {
        ...DEFAULT_GRAPH_STATS,
        entityTypeCounts: { ...DEFAULT_GRAPH_STATS.entityTypeCounts },
        availableTags: [...DEFAULT_GRAPH_STATS.availableTags],
      },
    };
  });

  // -------------------------------------------------------------------------
  // 1. Collapsed sidebar rendering
  // -------------------------------------------------------------------------

  describe('collapsed state', () => {
    it('renders the collapsed sidebar container', () => {
      renderGraphSidebar({ collapsed: true });
      expect(screen.getByTestId('graph-sidebar-collapsed')).toBeInTheDocument();
    });

    it('does not render the expanded sidebar container', () => {
      renderGraphSidebar({ collapsed: true });
      expect(
        screen.queryByTestId('graph-sidebar-expanded')
      ).not.toBeInTheDocument();
    });

    it('displays the node count', () => {
      renderGraphSidebar({ collapsed: true });
      const nodeSection = screen.getByTestId('graph-sidebar-node-count');
      expect(nodeSection).toHaveTextContent('42');
    });

    it('displays the node label', () => {
      renderGraphSidebar({ collapsed: true });
      const nodeSection = screen.getByTestId('graph-sidebar-node-count');
      expect(nodeSection).toHaveTextContent('graphMode.sidebar.nodes');
    });

    it('displays the edge count', () => {
      renderGraphSidebar({ collapsed: true });
      const edgeSection = screen.getByTestId('graph-sidebar-edge-count');
      expect(edgeSection).toHaveTextContent('78');
    });

    it('displays the edge label', () => {
      renderGraphSidebar({ collapsed: true });
      const edgeSection = screen.getByTestId('graph-sidebar-edge-count');
      expect(edgeSection).toHaveTextContent('graphMode.sidebar.links');
    });

    it('renders the sidebar logo', () => {
      renderGraphSidebar({ collapsed: true });
      expect(screen.getByTestId('graph-sidebar-logo')).toBeInTheDocument();
    });

    it('renders the expand button with proper aria-label', () => {
      renderGraphSidebar({ collapsed: true });
      const expandBtn = screen.getByTestId('graph-sidebar-expand-button');
      expect(expandBtn).toBeInTheDocument();
      expect(expandBtn).toHaveAttribute(
        'aria-label',
        'graphMode.sidebar.expand'
      );
    });

    it('renders with updated stats when graphStats change', () => {
      mockGraphModeState.graphStats.nodeCount = 100;
      mockGraphModeState.graphStats.edgeCount = 200;
      renderGraphSidebar({ collapsed: true });

      expect(screen.getByTestId('graph-sidebar-node-count')).toHaveTextContent(
        '100'
      );
      expect(screen.getByTestId('graph-sidebar-edge-count')).toHaveTextContent(
        '200'
      );
    });

    it('switches to classic view before navigating to /settings when the settings button is clicked', () => {
      renderGraphSidebar({ collapsed: true });
      fireEvent.click(screen.getByLabelText('navigation.settings'));
      expect(mockSwitchToClassic).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/settings');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Expanded sidebar rendering
  // -------------------------------------------------------------------------

  describe('expanded state', () => {
    it('renders the expanded sidebar container', () => {
      renderGraphSidebar({ collapsed: false });
      expect(screen.getByTestId('graph-sidebar-expanded')).toBeInTheDocument();
    });

    it('does not render the collapsed sidebar container', () => {
      renderGraphSidebar({ collapsed: false });
      expect(
        screen.queryByTestId('graph-sidebar-collapsed')
      ).not.toBeInTheDocument();
    });

    it('displays node count in stats section', () => {
      renderGraphSidebar();
      const statNodes = screen.getByTestId('graph-sidebar-stat-nodes');
      expect(statNodes).toHaveTextContent('42');
      expect(statNodes).toHaveTextContent('graphMode.sidebar.nodes');
    });

    it('displays edge count in stats section', () => {
      renderGraphSidebar();
      const statLinks = screen.getByTestId('graph-sidebar-stat-links');
      expect(statLinks).toHaveTextContent('78');
      expect(statLinks).toHaveTextContent('graphMode.sidebar.links');
    });

    it('displays the network stats section label', () => {
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.networkStats')
      ).toBeInTheDocument();
    });

    it('renders the min-connections selector with all 3 options', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-minconn-0')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-minconn-1')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-minconn-2')).toBeInTheDocument();
    });

    it('renders the min-connections label', () => {
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.minConnectionsLabel')
      ).toBeInTheDocument();
    });

    it('highlights the currently selected min-connections button', () => {
      mockGraphModeState.minSeedConnections = 2;
      renderGraphSidebar();
      const btn2 = screen.getByTestId('graph-sidebar-minconn-2');
      expect(btn2).toHaveAttribute('data-variant', 'default');
      const btn0 = screen.getByTestId('graph-sidebar-minconn-0');
      expect(btn0).toHaveAttribute('data-variant', 'outline');
      const btn1 = screen.getByTestId('graph-sidebar-minconn-1');
      expect(btn1).toHaveAttribute('data-variant', 'outline');
    });

    it('renders the collapse button with proper aria-label', () => {
      renderGraphSidebar();
      const collapseBtn = screen.getByTestId('graph-sidebar-collapse-button');
      expect(collapseBtn).toBeInTheDocument();
      expect(collapseBtn).toHaveAttribute(
        'aria-label',
        'graphMode.sidebar.collapse'
      );
    });

    it('renders the sidebar logo', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-logo')).toBeInTheDocument();
    });

    it('renders the PersonalFLOW brand name', () => {
      renderGraphSidebar();
      expect(screen.getByText(/Personal/)).toBeInTheDocument();
      expect(screen.getByText('FLOW')).toBeInTheDocument();
    });

    it('renders the title and subtitle', () => {
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.title')).toBeInTheDocument();
      expect(
        screen.getByText('graphMode.sidebar.subtitle')
      ).toBeInTheDocument();
    });

    it('renders the min-connections description for the selected value', () => {
      mockGraphModeState.minSeedConnections = 1;
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.minConn1Desc')
      ).toBeInTheDocument();
    });

    it('switches to classic view before navigating to /settings when the settings button is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-settings'));
      expect(mockSwitchToClassic).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/settings');
    });
  });

  // -------------------------------------------------------------------------
  // 3. View mode selector
  // -------------------------------------------------------------------------

  describe('view mode selector', () => {
    it('renders the view mode section label', () => {
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.viewMode')
      ).toBeInTheDocument();
    });

    it('renders the work relationships view mode card', () => {
      renderGraphSidebar();
      expect(
        screen.getByTestId('graph-sidebar-viewmode-workRelationships')
      ).toBeInTheDocument();
    });

    it('renders the tag linked view mode card', () => {
      renderGraphSidebar();
      expect(
        screen.getByTestId('graph-sidebar-viewmode-tagLinked')
      ).toBeInTheDocument();
    });

    it('displays work relationships label and description', () => {
      renderGraphSidebar();
      const card = screen.getByTestId(
        'graph-sidebar-viewmode-workRelationships'
      );
      expect(card).toHaveTextContent('graphMode.sidebar.workRelationships');
      expect(card).toHaveTextContent('graphMode.sidebar.workRelationshipsDesc');
    });

    it('displays tag linked label and description', () => {
      renderGraphSidebar();
      const card = screen.getByTestId('graph-sidebar-viewmode-tagLinked');
      expect(card).toHaveTextContent('graphMode.sidebar.tagLinked');
      expect(card).toHaveTextContent('graphMode.sidebar.tagLinkedDesc');
    });

    it('calls setGraphViewMode with workRelationships when that card is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(
        screen.getByTestId('graph-sidebar-viewmode-workRelationships')
      );
      expect(mockSetGraphViewMode).toHaveBeenCalledTimes(1);
      expect(mockSetGraphViewMode).toHaveBeenCalledWith('workRelationships');
    });

    it('calls setGraphViewMode with tagLinked when that card is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-viewmode-tagLinked'));
      expect(mockSetGraphViewMode).toHaveBeenCalledTimes(1);
      expect(mockSetGraphViewMode).toHaveBeenCalledWith('tagLinked');
    });

    it('highlights the active view mode card with selected styling', () => {
      mockGraphModeState.graphViewMode = 'workRelationships';
      renderGraphSidebar();
      const workCard = screen.getByTestId(
        'graph-sidebar-viewmode-workRelationships'
      );
      expect(workCard.className).toContain('border-action-primary');
      const tagCard = screen.getByTestId('graph-sidebar-viewmode-tagLinked');
      expect(tagCard.className).not.toContain('border-action-primary');
    });

    it('highlights tagLinked card when it is the active view mode', () => {
      mockGraphModeState.graphViewMode = 'tagLinked';
      renderGraphSidebar();
      const tagCard = screen.getByTestId('graph-sidebar-viewmode-tagLinked');
      expect(tagCard.className).toContain('border-action-primary');
      const workCard = screen.getByTestId(
        'graph-sidebar-viewmode-workRelationships'
      );
      expect(workCard.className).not.toContain('border-action-primary');
    });
  });

  // -------------------------------------------------------------------------
  // 4. Min-connections button dispatches setMinSeedConnections
  // -------------------------------------------------------------------------

  describe('min-connections selector interactions', () => {
    it('calls setMinSeedConnections with 0 when All is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-minconn-0'));
      expect(mockSetMinSeedConnections).toHaveBeenCalledTimes(1);
      expect(mockSetMinSeedConnections).toHaveBeenCalledWith(0);
    });

    it('calls setMinSeedConnections with 1 when 1+ is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-minconn-1'));
      expect(mockSetMinSeedConnections).toHaveBeenCalledTimes(1);
      expect(mockSetMinSeedConnections).toHaveBeenCalledWith(1);
    });

    it('calls setMinSeedConnections with 2 when 2+ is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-minconn-2'));
      expect(mockSetMinSeedConnections).toHaveBeenCalledTimes(1);
      expect(mockSetMinSeedConnections).toHaveBeenCalledWith(2);
    });

    it('updates the description when a different value is active', () => {
      mockGraphModeState.minSeedConnections = 0;
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.minConn0Desc')
      ).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // 5. Collapse/expand state rendering
  // -------------------------------------------------------------------------

  describe('collapse and expand state', () => {
    it('renders the collapsed sidebar when collapsed=true', () => {
      renderGraphSidebar({ collapsed: true });
      expect(screen.getByTestId('graph-sidebar-collapsed')).toBeInTheDocument();
      expect(
        screen.queryByTestId('graph-sidebar-expanded')
      ).not.toBeInTheDocument();
    });

    it('renders the expanded sidebar when collapsed=false', () => {
      renderGraphSidebar({ collapsed: false });
      expect(screen.getByTestId('graph-sidebar-expanded')).toBeInTheDocument();
      expect(
        screen.queryByTestId('graph-sidebar-collapsed')
      ).not.toBeInTheDocument();
    });

    it('does not call store actions when simply rendering', () => {
      renderGraphSidebar({ collapsed: false });
      expect(mockSetMinSeedConnections).not.toHaveBeenCalled();
      expect(mockSetGraphViewMode).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // 6. Network stats card
  // -------------------------------------------------------------------------

  describe('network stats card', () => {
    it('renders the network stats section label', () => {
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.networkStats')
      ).toBeInTheDocument();
    });

    it('displays node count', () => {
      renderGraphSidebar();
      const statNodes = screen.getByTestId('graph-sidebar-stat-nodes');
      expect(statNodes).toHaveTextContent('42');
    });

    it('displays link count', () => {
      renderGraphSidebar();
      const statLinks = screen.getByTestId('graph-sidebar-stat-links');
      expect(statLinks).toHaveTextContent('78');
    });

    it('updates stats when graphStats change', () => {
      mockGraphModeState.graphStats.nodeCount = 100;
      mockGraphModeState.graphStats.edgeCount = 200;
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-stat-nodes')).toHaveTextContent(
        '100'
      );
      expect(screen.getByTestId('graph-sidebar-stat-links')).toHaveTextContent(
        '200'
      );
    });
  });
});

/**
 * GraphSidebar - Unit Tests
 *
 * Tests the collapsible graph sidebar component including:
 * - Collapsed state rendering with compact stats
 * - Expanded state rendering with full stats, degree selector, relation toggles, tag chips
 * - Degree selector dispatches setGraphDegrees
 * - Relation chip toggles dispatch setGraphRelations
 * - Tag chip toggles dispatch setGraphTags
 * - Collapse/expand button interactions
 * - Tag filter active indicator visibility
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { GraphSidebar } from '../GraphSidebar';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSetGraphDegrees = vi.fn();
const mockSetGraphRelations = vi.fn();
const mockSetGraphTags = vi.fn();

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
  selectedRelations: [] as string[],
  selectedTags: [] as string[],
  graphStats: { ...DEFAULT_GRAPH_STATS },
};

vi.mock('../../../stores/uiStore', () => ({
  useUIStore: vi.fn((selector: (state: any) => any) => {
    const state = {
      graphMode: mockGraphModeState,
      setGraphDegrees: mockSetGraphDegrees,
      setGraphRelations: mockSetGraphRelations,
      setGraphTags: mockSetGraphTags,
    };
    return typeof selector === 'function' ? selector(state) : state;
  }),
  selectGraphMode: (state: any) => state.graphMode,
}));

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({
    tGraphMode: (key: string) => `graphMode.${key}`,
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
}));

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  ChevronsLeft: (props: any) => (
    <svg data-testid="chevrons-left" {...props} />
  ),
  ChevronsRight: (props: any) => (
    <svg data-testid="chevrons-right" {...props} />
  ),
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
  return render(<GraphSidebar {...props} />);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GraphSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGraphModeState = {
      degrees: 2,
      selectedRelations: [],
      selectedTags: [],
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
      expect(screen.queryByTestId('graph-sidebar-expanded')).not.toBeInTheDocument();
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
      expect(expandBtn).toHaveAttribute('aria-label', 'graphMode.sidebar.expand');
    });

    it('renders with updated stats when graphStats change', () => {
      mockGraphModeState.graphStats.nodeCount = 100;
      mockGraphModeState.graphStats.edgeCount = 200;
      renderGraphSidebar({ collapsed: true });

      expect(screen.getByTestId('graph-sidebar-node-count')).toHaveTextContent('100');
      expect(screen.getByTestId('graph-sidebar-edge-count')).toHaveTextContent('200');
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
      expect(screen.queryByTestId('graph-sidebar-collapsed')).not.toBeInTheDocument();
    });

    it('displays node count in stats section', () => {
      renderGraphSidebar();
      const statNodes = screen.getByTestId('graph-sidebar-stat-nodes');
      expect(statNodes).toHaveTextContent('42');
      expect(statNodes).toHaveTextContent('graphMode.sidebar.nodes');
    });

    it('displays edge count in stats section', () => {
      renderGraphSidebar();
      const statEdges = screen.getByTestId('graph-sidebar-stat-edges');
      expect(statEdges).toHaveTextContent('78');
      expect(statEdges).toHaveTextContent('graphMode.sidebar.links');
    });

    it('displays the stats section label', () => {
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.stats')).toBeInTheDocument();
    });

    it('displays entity type breakdown for Contact', () => {
      renderGraphSidebar();
      const contactType = screen.getByTestId('graph-sidebar-type-Contact');
      expect(contactType).toHaveTextContent('Contact');
      expect(contactType).toHaveTextContent('25');
    });

    it('displays entity type breakdown for Company', () => {
      renderGraphSidebar();
      const companyType = screen.getByTestId('graph-sidebar-type-Company');
      expect(companyType).toHaveTextContent('Company');
      expect(companyType).toHaveTextContent('12');
    });

    it('displays entity type breakdown for Tag', () => {
      renderGraphSidebar();
      const tagType = screen.getByTestId('graph-sidebar-type-Tag');
      expect(tagType).toHaveTextContent('Tag');
      expect(tagType).toHaveTextContent('5');
    });

    it('renders the degree selector with all 3 options', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-degree-1')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-degree-2')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-degree-3')).toBeInTheDocument();
    });

    it('renders the degree label', () => {
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.degreeLabel')).toBeInTheDocument();
    });

    it('highlights the currently selected degree button', () => {
      mockGraphModeState.degrees = 2;
      renderGraphSidebar();
      const deg2 = screen.getByTestId('graph-sidebar-degree-2');
      expect(deg2).toHaveAttribute('data-variant', 'default');
      const deg1 = screen.getByTestId('graph-sidebar-degree-1');
      expect(deg1).toHaveAttribute('data-variant', 'outline');
      const deg3 = screen.getByTestId('graph-sidebar-degree-3');
      expect(deg3).toHaveAttribute('data-variant', 'outline');
    });

    it('renders all 7 relation type chips', () => {
      renderGraphSidebar();
      const expectedRelations = [
        'has_email',
        'has_phone',
        'works_at',
        'has_meeting',
        'has_note',
        'tagged_with',
        'knows',
      ];
      for (const rel of expectedRelations) {
        expect(screen.getByTestId(`graph-sidebar-relation-${rel}`)).toBeInTheDocument();
      }
    });

    it('displays relation types with underscores replaced by spaces', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-relation-has_email')).toHaveTextContent('has email');
      expect(screen.getByTestId('graph-sidebar-relation-works_at')).toHaveTextContent('works at');
      expect(screen.getByTestId('graph-sidebar-relation-tagged_with')).toHaveTextContent('tagged with');
    });

    it('renders the relation types section label', () => {
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.relationTypes')).toBeInTheDocument();
    });

    it('renders tag chips when availableTags is not empty', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-tag-VIP')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-tag-Partner')).toBeInTheDocument();
    });

    it('renders the tags section label', () => {
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.tags')).toBeInTheDocument();
    });

    it('does not render tag section when availableTags is empty', () => {
      mockGraphModeState.graphStats.availableTags = [];
      renderGraphSidebar();
      expect(screen.queryByText('graphMode.sidebar.tags')).not.toBeInTheDocument();
    });

    it('renders the collapse button with proper aria-label', () => {
      renderGraphSidebar();
      const collapseBtn = screen.getByTestId('graph-sidebar-collapse-button');
      expect(collapseBtn).toBeInTheDocument();
      expect(collapseBtn).toHaveAttribute('aria-label', 'graphMode.sidebar.collapse');
    });

    it('renders the sidebar logo', () => {
      renderGraphSidebar();
      expect(screen.getByTestId('graph-sidebar-logo')).toBeInTheDocument();
    });

    it('renders the PersonalFlow brand name', () => {
      renderGraphSidebar();
      expect(screen.getByText('PersonalFlow')).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // 3. Degree button dispatches setGraphDegrees
  // -------------------------------------------------------------------------

  describe('degree selector interactions', () => {
    it('calls setGraphDegrees with 1 when degree 1 is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-degree-1'));
      expect(mockSetGraphDegrees).toHaveBeenCalledTimes(1);
      expect(mockSetGraphDegrees).toHaveBeenCalledWith(1);
    });

    it('calls setGraphDegrees with 2 when degree 2 is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-degree-2'));
      expect(mockSetGraphDegrees).toHaveBeenCalledTimes(1);
      expect(mockSetGraphDegrees).toHaveBeenCalledWith(2);
    });

    it('calls setGraphDegrees with 3 when degree 3 is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-degree-3'));
      expect(mockSetGraphDegrees).toHaveBeenCalledTimes(1);
      expect(mockSetGraphDegrees).toHaveBeenCalledWith(3);
    });

    it('calls setGraphDegrees even when clicking the already-selected degree', () => {
      mockGraphModeState.degrees = 2;
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-degree-2'));
      expect(mockSetGraphDegrees).toHaveBeenCalledWith(2);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Relation chip toggles dispatch setGraphRelations
  // -------------------------------------------------------------------------

  describe('relation toggle interactions', () => {
    it('adds a relation when an unselected chip is clicked', () => {
      mockGraphModeState.selectedRelations = [];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-relation-has_email'));
      expect(mockSetGraphRelations).toHaveBeenCalledTimes(1);
      expect(mockSetGraphRelations).toHaveBeenCalledWith(['has_email']);
    });

    it('removes a relation when an already-selected chip is clicked', () => {
      mockGraphModeState.selectedRelations = ['has_email', 'works_at'];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-relation-has_email'));
      expect(mockSetGraphRelations).toHaveBeenCalledTimes(1);
      expect(mockSetGraphRelations).toHaveBeenCalledWith(['works_at']);
    });

    it('appends to existing selections when adding a new relation', () => {
      mockGraphModeState.selectedRelations = ['knows'];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-relation-has_phone'));
      expect(mockSetGraphRelations).toHaveBeenCalledWith(['knows', 'has_phone']);
    });

    it('shows the clear all button when relations are selected', () => {
      mockGraphModeState.selectedRelations = ['has_email'];
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.allRelations')).toBeInTheDocument();
    });

    it('does not show the clear all button when no relations are selected', () => {
      mockGraphModeState.selectedRelations = [];
      renderGraphSidebar();
      expect(screen.queryByText('graphMode.sidebar.allRelations')).not.toBeInTheDocument();
    });

    it('clears all relations when clear button is clicked', () => {
      mockGraphModeState.selectedRelations = ['has_email', 'works_at'];
      renderGraphSidebar();
      fireEvent.click(screen.getByText('graphMode.sidebar.allRelations'));
      expect(mockSetGraphRelations).toHaveBeenCalledWith([]);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Tag chip toggles dispatch setGraphTags
  // -------------------------------------------------------------------------

  describe('tag toggle interactions', () => {
    it('adds a tag when an unselected chip is clicked', () => {
      mockGraphModeState.selectedTags = [];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-tag-VIP'));
      expect(mockSetGraphTags).toHaveBeenCalledTimes(1);
      expect(mockSetGraphTags).toHaveBeenCalledWith(['VIP']);
    });

    it('removes a tag when an already-selected chip is clicked', () => {
      mockGraphModeState.selectedTags = ['VIP', 'Partner'];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-tag-VIP'));
      expect(mockSetGraphTags).toHaveBeenCalledTimes(1);
      expect(mockSetGraphTags).toHaveBeenCalledWith(['Partner']);
    });

    it('appends to existing tag selections when adding a new tag', () => {
      mockGraphModeState.selectedTags = ['VIP'];
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-tag-Partner'));
      expect(mockSetGraphTags).toHaveBeenCalledWith(['VIP', 'Partner']);
    });

    it('shows the clear all tags button when tags are selected', () => {
      mockGraphModeState.selectedTags = ['VIP'];
      renderGraphSidebar();
      expect(screen.getByText('graphMode.sidebar.allTags')).toBeInTheDocument();
    });

    it('does not show the clear all tags button when no tags are selected', () => {
      mockGraphModeState.selectedTags = [];
      renderGraphSidebar();
      expect(screen.queryByText('graphMode.sidebar.allTags')).not.toBeInTheDocument();
    });

    it('clears all tags when clear button is clicked', () => {
      mockGraphModeState.selectedTags = ['VIP', 'Partner'];
      renderGraphSidebar();
      fireEvent.click(screen.getByText('graphMode.sidebar.allTags'));
      expect(mockSetGraphTags).toHaveBeenCalledWith([]);
    });
  });

  // -------------------------------------------------------------------------
  // 6. Collapse/expand buttons call onCollapse
  // -------------------------------------------------------------------------

  describe('collapse and expand interactions', () => {
    it('calls onCollapse when the collapse button is clicked in expanded state', () => {
      const onCollapse = vi.fn();
      renderGraphSidebar({ collapsed: false, onCollapse });
      fireEvent.click(screen.getByTestId('graph-sidebar-collapse-button'));
      expect(onCollapse).toHaveBeenCalledTimes(1);
    });

    it('calls onCollapse when the expand button is clicked in collapsed state', () => {
      const onCollapse = vi.fn();
      renderGraphSidebar({ collapsed: true, onCollapse });
      fireEvent.click(screen.getByTestId('graph-sidebar-expand-button'));
      expect(onCollapse).toHaveBeenCalledTimes(1);
    });

    it('does not call other actions when collapse button is clicked', () => {
      renderGraphSidebar({ collapsed: false });
      fireEvent.click(screen.getByTestId('graph-sidebar-collapse-button'));
      expect(mockSetGraphDegrees).not.toHaveBeenCalled();
      expect(mockSetGraphRelations).not.toHaveBeenCalled();
      expect(mockSetGraphTags).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // 7. Tag filter active indicator
  // -------------------------------------------------------------------------

  describe('tag filter active indicator', () => {
    it('shows the tag active indicator dot in collapsed mode when tags are selected', () => {
      mockGraphModeState.selectedTags = ['VIP'];
      renderGraphSidebar({ collapsed: true });
      const collapsedSidebar = screen.getByTestId('graph-sidebar-collapsed');
      const indicator = within(collapsedSidebar).getByTitle('graphMode.sidebar.tagFilterActive');
      expect(indicator).toBeInTheDocument();
    });

    it('does not show the tag active indicator dot in collapsed mode when no tags are selected', () => {
      mockGraphModeState.selectedTags = [];
      renderGraphSidebar({ collapsed: true });
      const collapsedSidebar = screen.getByTestId('graph-sidebar-collapsed');
      expect(
        within(collapsedSidebar).queryByTitle('graphMode.sidebar.tagFilterActive')
      ).not.toBeInTheDocument();
    });

    it('shows the tag filter active label in expanded mode when tags are selected', () => {
      mockGraphModeState.selectedTags = ['VIP'];
      renderGraphSidebar({ collapsed: false });
      expect(screen.getByTestId('graph-sidebar-tag-active-label')).toBeInTheDocument();
      expect(screen.getByTestId('graph-sidebar-tag-active-label')).toHaveTextContent(
        'graphMode.sidebar.tagFilterActive'
      );
    });

    it('does not show the tag filter active label in expanded mode when no tags are selected', () => {
      mockGraphModeState.selectedTags = [];
      renderGraphSidebar({ collapsed: false });
      expect(screen.queryByTestId('graph-sidebar-tag-active-label')).not.toBeInTheDocument();
    });

    it('shows the indicator when multiple tags are selected', () => {
      mockGraphModeState.selectedTags = ['VIP', 'Partner'];
      renderGraphSidebar({ collapsed: true });
      const collapsedSidebar = screen.getByTestId('graph-sidebar-collapsed');
      expect(
        within(collapsedSidebar).getByTitle('graphMode.sidebar.tagFilterActive')
      ).toBeInTheDocument();
    });
  });
});

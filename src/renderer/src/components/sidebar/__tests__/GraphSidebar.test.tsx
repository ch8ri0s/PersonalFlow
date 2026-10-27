// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Unit Tests
 *
 * Tests the collapsible graph sidebar component including:
 * - Collapsed state rendering with compact stats
 * - Expanded state rendering with full stats, view mode selector, network stats
 * - View mode selector dispatches setGraphViewMode
 * - Collapse/expand button interactions
 * - Settings goes through `navigateClassic('/settings')`, the one way to a
 *   shell route (Story 86.9, AD-116)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GraphSidebar } from '../GraphSidebar';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSetGraphViewMode = vi.fn();
const mockNavigateClassic = vi.fn();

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
  graphViewMode: 'workRelationships' as string,
  graphStats: { ...DEFAULT_GRAPH_STATS },
};

vi.mock('../../../stores/uiStore', () => ({
  useUIStore: vi.fn((selector: (state: any) => any) => {
    const state = {
      graphMode: mockGraphModeState,
      setGraphViewMode: mockSetGraphViewMode,
      navigateClassic: mockNavigateClassic,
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

const defaultProps: {
  collapsed: boolean;
  navRailState: 'rail' | 'pinned';
  onCollapse: () => void;
} = {
  collapsed: false,
  navRailState: 'pinned',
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
      graphViewMode: 'workRelationships',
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
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      const root = screen.getByTestId('sidebar');
      expect(root).toHaveAttribute('data-state', 'rail');
      expect(root).toHaveClass('w-16');
    });

    it('does not render the expanded sidebar container', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      expect(screen.getAllByTestId('sidebar')).toHaveLength(1);
      expect(screen.getByTestId('sidebar')).not.toHaveClass('w-64');
    });

    it('renders the sidebar logo', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      expect(screen.getByTestId('graph-sidebar-logo')).toBeInTheDocument();
    });

    it('renders the expand button with proper aria-label', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      const expandBtn = screen.getByTestId('graph-sidebar-expand-button');
      expect(expandBtn).toBeInTheDocument();
      expect(expandBtn).toHaveAttribute(
        'aria-label',
        'graphMode.sidebar.expand'
      );
    });

    it('renders view mode toggle buttons', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      expect(
        screen.getByTestId('graph-sidebar-collapsed-workRelationships')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('graph-sidebar-collapsed-tagLinked')
      ).toBeInTheDocument();
    });

    it('highlights the active view mode button', () => {
      mockGraphModeState.graphViewMode = 'workRelationships';
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      const workBtn = screen.getByTestId(
        'graph-sidebar-collapsed-workRelationships'
      );
      expect(workBtn.className).toContain('action-primary');
      const tagBtn = screen.getByTestId('graph-sidebar-collapsed-tagLinked');
      expect(tagBtn.className).not.toContain('action-primary');
    });

    it('switches view mode when a button is clicked', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      fireEvent.click(screen.getByTestId('graph-sidebar-collapsed-tagLinked'));
      expect(mockSetGraphViewMode).toHaveBeenCalledWith('tagLinked');
    });

    it('opens /settings in Classic through navigateClassic when the settings button is clicked', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      fireEvent.click(screen.getByLabelText('navigation.settings'));
      expect(mockNavigateClassic).toHaveBeenCalledTimes(1);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/settings');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Expanded sidebar rendering
  // -------------------------------------------------------------------------

  describe('expanded state', () => {
    it('renders the expanded sidebar container', () => {
      renderGraphSidebar({ collapsed: false });
      const root = screen.getByTestId('sidebar');
      expect(root).toHaveAttribute('data-state', 'pinned');
      expect(root).toHaveClass('w-64');
    });

    it('does not render the collapsed sidebar container', () => {
      renderGraphSidebar({ collapsed: false });
      expect(screen.getAllByTestId('sidebar')).toHaveLength(1);
      expect(screen.getByTestId('sidebar')).not.toHaveClass('w-16');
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

    it('renders the stats numerals on shell tokens (nav-fg light, accent-orange dark)', () => {
      renderGraphSidebar();
      for (const id of [
        'graph-sidebar-stat-nodes',
        'graph-sidebar-stat-links',
      ]) {
        const tile = screen.getByTestId(id);
        expect(tile.className).toContain('bg-shell-status-track');
        const numeral = tile.firstElementChild as HTMLElement;
        expect(numeral.className).toContain('text-shell-nav-fg');
        expect(numeral.className).toContain('dark:text-shell-accent-orange');
        expect(numeral.className).not.toContain('text-action-primary');
      }
    });

    it('displays the network stats section label', () => {
      renderGraphSidebar();
      expect(
        screen.getByText('graphMode.sidebar.networkStats')
      ).toBeInTheDocument();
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

    it('opens /settings in Classic through navigateClassic when the settings button is clicked', () => {
      renderGraphSidebar();
      fireEvent.click(screen.getByTestId('graph-sidebar-settings'));
      expect(mockNavigateClassic).toHaveBeenCalledTimes(1);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/settings');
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
  // 4. Collapse/expand state rendering
  // -------------------------------------------------------------------------

  describe('collapse and expand state', () => {
    it('renders the collapsed sidebar when collapsed=true', () => {
      renderGraphSidebar({ collapsed: true, navRailState: 'rail' });
      const root = screen.getByTestId('sidebar');
      expect(root).toHaveAttribute('data-state', 'rail');
      expect(root).toHaveClass('w-16');
      expect(screen.getAllByTestId('sidebar')).toHaveLength(1);
      expect(screen.getByTestId('sidebar')).not.toHaveClass('w-64');
    });

    it('renders the expanded sidebar when collapsed=false', () => {
      renderGraphSidebar({ collapsed: false });
      const root = screen.getByTestId('sidebar');
      expect(root).toHaveAttribute('data-state', 'pinned');
      expect(root).toHaveClass('w-64');
      expect(screen.getAllByTestId('sidebar')).toHaveLength(1);
      expect(screen.getByTestId('sidebar')).not.toHaveClass('w-16');
    });

    it('does not call store actions when simply rendering', () => {
      renderGraphSidebar({ collapsed: false });
      expect(mockSetGraphViewMode).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // 4b. Stable root id + legacy ids (Story 87.2)
  // -------------------------------------------------------------------------

  describe.each([
    {
      collapsed: true,
      navRailState: 'rail' as const,
      legacy: 'graph-sidebar-collapsed',
    },
    {
      collapsed: false,
      navRailState: 'pinned' as const,
      legacy: 'graph-sidebar-expanded',
    },
  ])(
    'stable test ids ($navRailState)',
    ({ collapsed, navRailState, legacy }) => {
      it(`renders the root "sidebar" with data-state="${navRailState}"`, () => {
        const { container } = renderGraphSidebar({ collapsed, navRailState });
        const root = screen.getByTestId('sidebar');
        expect(root).toBe(container.firstElementChild);
        expect(root).toHaveAttribute('data-state', navRailState);
      });

      it('passes data-state through verbatim, never derived from collapsed', () => {
        const other = navRailState === 'rail' ? 'pinned' : 'rail';
        renderGraphSidebar({ collapsed, navRailState: other });
        expect(screen.getByTestId('sidebar')).toHaveAttribute(
          'data-state',
          other
        );
      });

      it(`keeps the legacy id "${legacy}" as a hidden inert first child of the root`, () => {
        renderGraphSidebar({ collapsed, navRailState });
        const legacyEl = screen.getByTestId(legacy);
        expect(screen.getByTestId('sidebar').firstElementChild).toBe(legacyEl);
        expect(legacyEl.tagName).toBe('SPAN');
        expect(legacyEl).toHaveAttribute('hidden');
        expect(legacyEl).toHaveAttribute('inert');
        expect(legacyEl).toBeEmptyDOMElement();
      });
    }
  );

  // -------------------------------------------------------------------------
  // 5. Network stats card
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

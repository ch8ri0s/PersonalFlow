// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.1 — sidebar state survives a mode switch.
 *
 * AppLayout (Classic) and GraphLayout (Graph) used to each hold their own
 * `useSidebar` copy, so a collapse in one mode was lost in the other. Both
 * now read `selectNavRailState` from the shared navRailSlice and the top-bar
 * Menu button calls `togglePinned`. This test mounts the same viewMode branch
 * AppRoutes uses and drives the real uiStore through a mode round trip.
 *
 * Heavy children are stubbed. The TopBar stub keeps the real test ids
 * (`sidebar-toggle-btn`, `view-mode-classic`, `view-mode-graph`) and calls the
 * props each layout passes, which is the wiring under test. The sidebar stubs
 * expose the `collapsed` prop they receive.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

// ── Hooks used by the layouts ──────────────────────────────────────────────
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({ tAccessibility: (key: string) => key }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/hooks/ui/useCommandPalette', () => ({
  useCommandPalette: () => ({ isOpen: false, setOpen: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/hooks/ui/useAiChatShortcut', () => ({
  useAiChatShortcut: vi.fn(),
}));

// ── Top bar stub: real test ids, wired to the layout's props ──────────────
vi.mock('../../../../src/renderer/src/components/TopBar', () => ({
  TopBar: ({
    onToggleSidebar,
    onViewModeChange,
  }: {
    onToggleSidebar: () => void;
    onViewModeChange?: (mode: 'classic' | 'graph') => void;
  }) => (
    <div data-testid="mock-topbar">
      <button
        type="button"
        data-testid="sidebar-toggle-btn"
        onClick={onToggleSidebar}
      >
        menu
      </button>
      <button
        type="button"
        data-testid="view-mode-classic"
        onClick={() => onViewModeChange?.('classic')}
      >
        classic
      </button>
      <button
        type="button"
        data-testid="view-mode-graph"
        onClick={() => onViewModeChange?.('graph')}
      >
        graph
      </button>
    </div>
  ),
}));

// ── Sidebar stubs: expose the `collapsed` prop each layout passes ─────────
vi.mock('../../../../src/renderer/src/components/sidebar', () => ({
  default: ({ collapsed }: { collapsed: boolean }) => (
    <div data-testid="classic-sidebar" data-collapsed={String(collapsed)} />
  ),
}));
vi.mock('../../../../src/renderer/src/components/sidebar/GraphSidebar', () => ({
  GraphSidebar: ({ collapsed }: { collapsed: boolean }) => (
    <div data-testid="graph-sidebar" data-collapsed={String(collapsed)} />
  ),
}));

// ── Heavy child components (stubs) ─────────────────────────────────────────
vi.mock('../../../../src/renderer/src/graph-mode/GraphModeCanvas', () => ({
  GraphModeCanvas: () => <div data-testid="mock-graph-canvas" />,
}));
vi.mock('../../../../src/renderer/src/components/AiChatSidebar', () => ({
  AiChatSidebar: () => <div data-testid="mock-ai-chat" />,
}));
vi.mock('../../../../src/renderer/src/components/Drawer', () => ({
  ContextualDrawer: () => <div data-testid="mock-drawer" />,
}));
vi.mock('../../../../src/renderer/src/components/CommandPalette', () => ({
  CommandPalette: () => <div data-testid="mock-command-palette" />,
}));
vi.mock('../../../../src/renderer/src/components/FeedbackWidget', () => ({
  default: () => <div data-testid="mock-feedback-widget" />,
}));
vi.mock('../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: () => <div data-testid="mock-contact-modal" />,
}));
vi.mock('../../../../src/renderer/src/components/CompanyModal', () => ({
  CompanyModal: () => <div data-testid="mock-company-modal" />,
}));
vi.mock('../../../../src/renderer/src/components/UpdateNotification', () => {
  const UpdateNotification = () => (
    <div data-testid="mock-update-notification" />
  );
  return { UpdateNotification, default: UpdateNotification };
});

import { AppLayout } from '../../../../src/renderer/src/layout/AppLayout';
import { GraphLayout } from '../../../../src/renderer/src/graph-mode/GraphLayout';
import {
  useUIStore,
  selectNavRailState,
  selectViewMode,
} from '../../../../src/renderer/src/stores/uiStore';

/** The same viewMode branch AppRoutes renders. */
const ModeSwitchHarness: React.FC = () => {
  const viewMode = useUIStore(selectViewMode);
  if (viewMode === 'graph') return <GraphLayout />;
  return (
    <AppLayout>
      <div data-testid="page-content" />
    </AppLayout>
  );
};

const renderHarness = () =>
  render(
    <MemoryRouter initialEntries={['/contacts']}>
      <ModeSwitchHarness />
    </MemoryRouter>
  );

const clickMenu = () =>
  fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));

describe('Sidebar state across a Classic ↔ Graph mode switch', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      viewMode: 'classic',
      lastClassicRoute: '/contacts',
      sidebarMode: 'pinned',
      aiAssistantOpen: false,
      drawerOpen: false,
      showGlobalAddModal: false,
      showGlobalAddCompanyModal: false,
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('a collapse in Classic is seen by the Graph sidebar and survives the round trip', () => {
    renderHarness();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );

    clickMenu();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    expect(selectNavRailState(useUIStore.getState())).toBe('rail');
    expect(localStorage.getItem('personalflow:sidebarMode')).toBe('rail');

    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.queryByTestId('classic-sidebar')).not.toBeInTheDocument();
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    fireEvent.click(screen.getByTestId('view-mode-classic'));
    expect(screen.queryByTestId('graph-sidebar')).not.toBeInTheDocument();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    // The Menu button still flips the shared state after the round trip.
    clickMenu();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );
    expect(selectNavRailState(useUIStore.getState())).toBe('pinned');
  });

  it('a toggle in Graph mode is seen by the Classic sidebar', () => {
    renderHarness();

    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );

    clickMenu();
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    fireEvent.click(screen.getByTestId('view-mode-classic'));
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    expect(localStorage.getItem('personalflow:sidebarMode')).toBe('rail');
  });

  it('renders a rail sidebarMode collapsed in both modes', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderHarness();

    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
  });
});

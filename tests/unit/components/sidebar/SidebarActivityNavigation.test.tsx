// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.9 (AD-116) — the Classic sidebar reaches shell routes only
 * through `navigateClassic`: the footer's activity cards (labels visible)
 * open their page through it (no `useNavigate`), and so does Settings
 * (Story 87.3).
 *
 * The real uiStore runs with a fake registered router standing in for
 * AppRoutes'; the activity section is a stub that fires `onNavigate` the way
 * a completed card's "view" link does, and the data hooks are stubbed.
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tNavigation: (key: string) => key,
    tSidebar: (key: string) => key,
  }),
}));
vi.mock('../../../../src/renderer/src/hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ count: 0 }),
}));
vi.mock(
  '../../../../src/renderer/src/hooks/activity/useActivityCenter',
  () => ({
    useActivityCenter: () => ({
      activities: [],
      activeCount: 0,
      cancelActivity: vi.fn(),
      retryActivity: vi.fn(),
      dismissActivity: vi.fn(),
      getStageTimestamps: vi.fn(() => []),
    }),
  })
);
vi.mock('../../../../src/renderer/src/components/OfflineIndicator', () => ({
  OfflineIndicator: () => null,
}));
vi.mock(
  '../../../../src/renderer/src/components/activity/ActivitySection',
  () => ({
    ActivitySection: ({
      onNavigate,
    }: {
      onNavigate?: (path: string) => void;
    }) => (
      <button
        type="button"
        data-testid="activity-view-contacts"
        onClick={() => onNavigate?.('/contacts')}
      >
        view
      </button>
    ),
  })
);

import { RailFooter } from '../../../../src/renderer/src/components/sidebar/RailFooter';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import type { ClassicRouter } from '../../../../src/renderer/src/stores/uiStore';

const routerNavigate = vi.fn<ClassicRouter['navigate']>();

describe('Classic sidebar navigation (Story 86.9)', () => {
  let unregister: () => void;

  beforeEach(() => {
    routerNavigate.mockClear();
    useUIStore.setState({ viewMode: 'classic' });
    unregister = useUIStore.getState().registerClassicRouter({
      navigate: routerNavigate,
      getPathname: () => '/settings',
    });
  });

  afterEach(() => {
    unregister();
    localStorage.clear();
  });

  it('opens an activity card’s page through navigateClassic', () => {
    useUIStore.setState({
      paginationState: {
        contacts: { pageIndex: 5, pageSize: 50, sort: null },
        companies: { pageIndex: 2, pageSize: 20, sort: null },
      },
    });
    render(
      <MemoryRouter>
        <RailFooter navRailState="pinned" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('activity-view-contacts'));

    expect(routerNavigate).toHaveBeenCalledExactlyOnceWith('/contacts');
    expect(useUIStore.getState().viewMode).toBe('classic');
    // Classic mode: the destination keeps its page.
    expect(useUIStore.getState().paginationState.contacts.pageIndex).toBe(5);
  });

  it('opens Settings through navigateClassic, in both sidebar states', () => {
    const { rerender } = render(
      <MemoryRouter>
        <RailFooter navRailState="rail" />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByTestId('sidebar-nav-link-settings'));
    rerender(
      <MemoryRouter>
        <RailFooter navRailState="pinned" />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByTestId('sidebar-nav-link-settings'));

    expect(routerNavigate).toHaveBeenCalledTimes(2);
    expect(routerNavigate).toHaveBeenNthCalledWith(1, '/settings');
    expect(routerNavigate).toHaveBeenNthCalledWith(2, '/settings');
  });
});

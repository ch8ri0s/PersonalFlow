// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * ClassicRail (Story 86.4, AD-112/AD-113): the real sidebar, fed the shell's
 * `activeNavRoute`, marks exactly the nav item of the current route with
 * `aria-current="page"` — pinned (Expanded) and rail (Collapsed) alike — and
 * a rail click navigates without moving focus off the clicked item.
 *
 * The sidebar's data hooks and its footer widgets are stubbed; the uiStore,
 * the router, the sidebar and its nav items are real.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

vi.mock('../../hooks', () => ({
  useTranslation: () => ({
    tNavigation: (key: string) => key,
    tSidebar: (key: string) => key,
    t: (key: string) => key,
  }),
}));
vi.mock('../../hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ count: 0 }),
}));
vi.mock('../../hooks/activity/useActivityCenter', () => ({
  useActivityCenter: () => ({
    activities: [],
    activeCount: 0,
    cancelActivity: vi.fn(),
    retryActivity: vi.fn(),
    dismissActivity: vi.fn(),
    getStageTimestamps: vi.fn(),
  }),
}));
vi.mock('../../components/OfflineIndicator', () => ({
  OfflineIndicator: () => null,
}));
vi.mock('../../components/activity/ActivitySection', () => ({
  ActivitySection: () => null,
}));

import { ClassicRail } from '../ClassicRail';
import Sidebar from '../../components/sidebar';
import { useUIStore } from '../../stores/uiStore';
import type { SidebarMode } from '../../stores/uiStore';

const LocationProbe: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="location" data-pathname={pathname} />;
};

const renderRail = (pathname: string) =>
  render(
    <MemoryRouter initialEntries={[pathname]}>
      <ClassicRail />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );

const currentItems = () =>
  Array.from(document.querySelectorAll('[aria-current]'));

const modes: Array<{
  sidebarMode: SidebarMode;
  legacyRoot: string;
  legacyLinkPrefix: string;
}> = [
  {
    sidebarMode: 'pinned',
    legacyRoot: 'sidebar-expanded',
    legacyLinkPrefix: 'sidebar-expanded-content',
  },
  {
    sidebarMode: 'rail',
    legacyRoot: 'sidebar-collapsed',
    legacyLinkPrefix: 'sidebar-collapsed-content',
  },
];

const NAV_ROUTES = [
  'contacts',
  'companies',
  'duplicates',
  'suggestions',
  'recheck-queue',
  'settings',
];

describe.each(modes)(
  'ClassicRail ($sidebarMode)',
  ({ sidebarMode, legacyRoot, legacyLinkPrefix }) => {
    const navLink = (route: string) =>
      screen.getByTestId(`sidebar-nav-link-${route}`);

    beforeEach(() => {
      localStorage.clear();
      useUIStore.setState({ viewMode: 'classic', sidebarMode });
    });

    it(`renders the stable root "sidebar" with data-state="${sidebarMode}" (Story 87.2)`, () => {
      const { container } = renderRail('/contacts');

      const root = screen.getByTestId('sidebar');
      expect(root).toHaveAttribute('data-state', sidebarMode);
      expect(container.firstElementChild).toBe(root);
    });

    it(`keeps the legacy root id "${legacyRoot}" as a hidden inert first child`, () => {
      renderRail('/contacts');

      const root = screen.getByTestId('sidebar');
      const legacy = screen.getByTestId(legacyRoot);
      expect(root.firstElementChild).toBe(legacy);
      expect(legacy.tagName).toBe('SPAN');
      expect(legacy).toHaveAttribute('hidden');
      expect(legacy).toHaveAttribute('inert');
      expect(legacy).toBeEmptyDOMElement();
    });

    it('gives every nav link a sidebar-nav-link-<segment> id with its legacy id as a hidden inert first child', () => {
      renderRail('/contacts');

      for (const route of NAV_ROUTES) {
        const link = navLink(route);
        expect(link.tagName).toBe('A');
        const legacy = screen.getByTestId(
          `${legacyLinkPrefix}-nav-link-${route}`
        );
        expect(link.firstElementChild).toBe(legacy);
        expect(legacy).toHaveAttribute('hidden');
        expect(legacy).toHaveAttribute('inert');
        // The page-object rule: a legacy id resolves to its parent.
        expect(legacy.parentElement).toBe(link);
      }
    });

    it('marks Contacts aria-current="page" on /contacts/42, and only it', () => {
      renderRail('/contacts/42');

      expect(navLink('contacts')).toHaveAttribute('aria-current', 'page');
      expect(navLink('contacts')).toHaveClass('bg-[var(--action-primary)]');
      expect(currentItems()).toEqual([navLink('contacts')]);
      expect(navLink('companies')).not.toHaveAttribute('aria-current');
    });

    it('marks no item current on /', () => {
      renderRail('/');

      expect(currentItems()).toHaveLength(0);
    });

    it('marks the bottom-section Settings item current on /settings', () => {
      renderRail('/settings');

      expect(currentItems()).toEqual([navLink('settings')]);
    });

    it('moves aria-current with a rail click, and focus stays on the clicked item', () => {
      renderRail('/contacts');
      const companies = navLink('companies');
      companies.focus();

      fireEvent.click(companies);

      expect(screen.getByTestId('location')).toHaveAttribute(
        'data-pathname',
        '/companies'
      );
      expect(navLink('companies')).toHaveAttribute('aria-current', 'page');
      expect(navLink('contacts')).not.toHaveAttribute('aria-current');
      expect(document.activeElement).toBe(companies);
    });
  }
);

describe('Sidebar data-state (Story 87.2)', () => {
  it('takes data-state from navRailState, never from collapsed', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Sidebar
          collapsed
          navRailState="pinned"
          activeNavRoute="/contacts"
          onCollapse={vi.fn()}
        />
      </MemoryRouter>
    );

    const root = screen.getByTestId('sidebar');
    expect(container.firstElementChild).toBe(root);
    expect(root).toHaveAttribute('data-state', 'pinned');
    // `collapsed` still picks the rendered branch (and its legacy id).
    expect(root.firstElementChild).toBe(
      screen.getByTestId('sidebar-collapsed')
    );
  });
});

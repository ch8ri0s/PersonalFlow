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

const modes: Array<{ sidebarMode: SidebarMode; prefix: string }> = [
  { sidebarMode: 'pinned', prefix: 'sidebar-expanded-content' },
  { sidebarMode: 'rail', prefix: 'sidebar-collapsed-content' },
];

describe.each(modes)(
  'ClassicRail ($sidebarMode)',
  ({ sidebarMode, prefix }) => {
    const navLink = (route: string) =>
      screen.getByTestId(`${prefix}-nav-link-${route}`);

    beforeEach(() => {
      localStorage.clear();
      useUIStore.setState({ viewMode: 'classic', sidebarMode });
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

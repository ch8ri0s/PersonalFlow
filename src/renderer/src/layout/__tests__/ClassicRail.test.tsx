// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * ClassicRail (Stories 86.4, 87.3; AD-112/AD-113): the `classic` registry
 * entry renders the three nav groups only — no root, brand or footer (the
 * sidebar frame owns them) — fed the shell's `activeNavRoute` and the
 * nav-rail state, so exactly the item of the current route carries
 * `aria-current="page"` and the legacy link ids follow the state.
 *
 * The data hook is stubbed; the uiStore, the router and the groups are real.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

vi.mock('../../hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ count: 0, isLoading: false }),
}));

import { ClassicRail } from '../ClassicRail';
import { useUIStore } from '../../stores/uiStore';
import type { SidebarMode } from '../../stores/uiStore';

const renderRail = (pathname: string) =>
  render(
    <MemoryRouter initialEntries={[pathname]}>
      <ClassicRail />
    </MemoryRouter>
  );

const currentItems = () =>
  Array.from(document.querySelectorAll('[aria-current]'));

describe.each<{ sidebarMode: SidebarMode; legacyPrefix: string }>([
  { sidebarMode: 'pinned', legacyPrefix: 'sidebar-expanded-content' },
  { sidebarMode: 'rail', legacyPrefix: 'sidebar-collapsed-content' },
])('ClassicRail ($sidebarMode)', ({ sidebarMode, legacyPrefix }) => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ viewMode: 'classic', sidebarMode });
  });

  it('renders only the nav groups: no sidebar root, brand or Settings', () => {
    const { container } = renderRail('/contacts');

    expect(container.firstElementChild).toBe(
      screen.getByTestId('sidebar-groups')
    );
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('sidebar-nav-link-settings')
    ).not.toBeInTheDocument();
  });

  it('keeps the legacy link id matching the state as a hidden inert first child', () => {
    renderRail('/contacts');

    const link = screen.getByTestId('sidebar-nav-link-contacts');
    expect(link.firstElementChild).toBe(
      screen.getByTestId(`${legacyPrefix}-nav-link-contacts`)
    );
  });

  it('marks Contacts current on /contacts/42, and only it', () => {
    renderRail('/contacts/42');

    expect(currentItems()).toEqual([
      screen.getByTestId('sidebar-nav-link-contacts'),
    ]);
  });

  it('marks Dashboard current on /', () => {
    renderRail('/');

    expect(currentItems()).toEqual([
      screen.getByTestId('sidebar-nav-link-dashboard'),
    ]);
  });
});

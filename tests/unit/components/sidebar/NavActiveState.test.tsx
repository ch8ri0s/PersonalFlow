// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.4 (AD-112, NFR-A1) — a sidebar nav item is active, and carries
 * `aria-current="page"`, iff its path's nav route equals the shell's
 * `activeNavRoute`. The active classes stay as they were; nothing else (no
 * `startsWith` on the pathname) decides the active item.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import {
  ExpandedNavItem,
  CollapsedNavItem,
} from '../../../../src/renderer/src/components/sidebar/components';
import type { NavItem } from '../../../../src/renderer/src/components/sidebar/components';
import { isNavItemActive } from '../../../../src/renderer/src/components/sidebar/navShared';

const ACTIVE_CLASS = 'bg-[var(--action-primary)]';

const navItem = (path: string, onClick?: () => void): NavItem => ({
  path,
  label: path.slice(1),
  icon: <span>icon</span>,
  section: 'views',
  onClick,
});

const tNavigation = (key: string) => key;

const variants = [
  { name: 'ExpandedNavItem', Item: ExpandedNavItem },
  { name: 'CollapsedNavItem', Item: CollapsedNavItem },
] as const;

describe.each(variants)('$name', ({ Item }) => {
  const renderItem = (item: NavItem, activeNavRoute: string | null) =>
    render(
      <MemoryRouter>
        <Item
          item={item}
          activeNavRoute={activeNavRoute}
          fallbackPrefix="test"
          tNavigation={tNavigation}
        />
      </MemoryRouter>
    );

  it('marks the item whose path is the active nav route current, with the active classes', () => {
    renderItem(navItem('/contacts'), '/contacts');

    const link = screen.getByTestId('test-nav-link-contacts');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass(ACTIVE_CLASS);
  });

  it('leaves another item without aria-current and without the active classes', () => {
    renderItem(navItem('/companies'), '/contacts');

    const link = screen.getByTestId('test-nav-link-companies');
    expect(link).not.toHaveAttribute('aria-current');
    expect(link).not.toHaveClass(ACTIVE_CLASS);
  });

  it('marks nothing current when there is no active nav route (/)', () => {
    renderItem(navItem('/contacts'), null);

    const link = screen.getByTestId('test-nav-link-contacts');
    expect(link).not.toHaveAttribute('aria-current');
    expect(link).not.toHaveClass(ACTIVE_CLASS);
  });

  it('matches by segment, not by prefix (/contacts is not current on /contacts-archive)', () => {
    renderItem(navItem('/contacts'), '/contacts-archive');

    expect(screen.getByTestId('test-nav-link-contacts')).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('compares the first segment of an item path that has more', () => {
    renderItem(navItem('/settings/profile'), '/settings');

    expect(
      screen.getByTestId('test-nav-link-settings/profile')
    ).toHaveAttribute('aria-current', 'page');
  });

  it('marks a click-handler item (button) current too', () => {
    renderItem(navItem('/network', vi.fn()), '/network');

    const button = screen.getByTestId('test-nav-link-network');
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('aria-current', 'page');
    expect(button).toHaveClass(ACTIVE_CLASS);
  });
});

describe('isNavItemActive', () => {
  it.each<[string, string | null, boolean]>([
    ['/contacts', '/contacts', true],
    ['/contacts', '/companies', false],
    ['/contacts', null, false],
    ['/contacts', '/contacts-archive', false],
    ['/settings/profile', '/settings', true],
    ['/', null, false],
  ])('%s with %s → %s', (itemPath, activeNavRoute, expected) => {
    expect(isNavItemActive(itemPath, activeNavRoute)).toBe(expected);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Stories 86.4 / 87.3 (AD-112, NFR-A1) — a sidebar row is current, carries
 * `aria-current="page"` and the `nav-item-active` treatment (tint, 2px bar,
 * bold label) iff its caller says so from `activeNavRoute`
 * (`isNavItemActive`); nothing else (no `startsWith` on the pathname)
 * decides the active item. The same row DOM in the rail and pinned states.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import { RailNavItem } from '../../../../src/renderer/src/components/sidebar/RailNavItem';
import { isNavItemActive } from '../../../../src/renderer/src/components/sidebar/navShared';
import type { NavRailState } from '../../../../src/renderer/src/stores/uiStore';

const ACTIVE_CLASS = 'bg-shell-nav-active-bg';

const renderItem = (
  path: string,
  activeNavRoute: string | null,
  navRailState: NavRailState = 'pinned',
  onSelect?: () => void
) =>
  render(
    <MemoryRouter>
      <RailNavItem
        path={path}
        label={path.slice(1)}
        icon={<svg data-testid="icon" />}
        isActive={isNavItemActive(path, activeNavRoute)}
        navRailState={navRailState}
        onSelect={onSelect}
      />
    </MemoryRouter>
  );

describe.each<NavRailState>(['rail', 'pinned'])('RailNavItem (%s)', (state) => {
  it('marks the item whose path is the active nav route current, with the active treatment', () => {
    renderItem('/contacts', '/contacts', state);

    const link = screen.getByTestId('sidebar-nav-link-contacts');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass(ACTIVE_CLASS);
    expect(
      within(link).getByTestId('sidebar-nav-active-bar')
    ).toBeInTheDocument();
    expect(within(link).getByText('contacts')).toHaveClass('font-bold');
  });

  it('leaves another item without aria-current and without the active treatment', () => {
    renderItem('/companies', '/contacts', state);

    const link = screen.getByTestId('sidebar-nav-link-companies');
    expect(link).not.toHaveAttribute('aria-current');
    expect(link).not.toHaveClass(ACTIVE_CLASS);
    expect(
      within(link).queryByTestId('sidebar-nav-active-bar')
    ).not.toBeInTheDocument();
  });

  it('marks nothing current when there is no active nav route', () => {
    renderItem('/contacts', null, state);

    expect(screen.getByTestId('sidebar-nav-link-contacts')).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('matches by segment, not by prefix (/contacts is not current on /contacts-archive)', () => {
    renderItem('/contacts', '/contacts-archive', state);

    expect(screen.getByTestId('sidebar-nav-link-contacts')).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('is named by its label and hides the label on the rail through the root data-state', () => {
    renderItem('/contacts', null, state);

    const link = screen.getByTestId('sidebar-nav-link-contacts');
    expect(link).toHaveAccessibleName('contacts');
    expect(within(link).getByText('contacts')).toHaveClass(
      'group-data-[state=rail]/sidebar:invisible',
      'group-data-[state=rail]/sidebar:opacity-0'
    );
    expect(link).toHaveClass('h-shell-nav-item-height', 'pl-3');
  });

  it('renders a button (never a link) when given onSelect', () => {
    const onSelect = vi.fn();
    renderItem('/network', null, state, onSelect);

    const button = screen.getByTestId('sidebar-nav-link-network');
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    button.click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

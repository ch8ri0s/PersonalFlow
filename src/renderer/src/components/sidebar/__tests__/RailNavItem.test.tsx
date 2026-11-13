// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.10 — `RailNavItem`'s `data-rail-item` opt-out (`railItem={false}`:
 * no attribute and its own Tab stop, for the button and the link) and the
 * `leadingAlias` slot (rendered as the row's first child).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import { RailNavItem } from '../RailNavItem';
import type { RailNavItemProps } from '../RailNavItem';

const renderItem = (props: Partial<RailNavItemProps> = {}) =>
  render(
    <MemoryRouter>
      <RailNavItem
        path="/settings"
        label="Settings"
        icon={<span />}
        isActive={false}
        navRailState="pinned"
        {...props}
      />
    </MemoryRouter>
  );

const row = () => screen.getByTestId('sidebar-nav-link-settings');

describe.each([
  ['button', { onSelect: vi.fn() }, 'BUTTON'],
  ['link', {}, 'A'],
] as const)('RailNavItem (%s)', (_kind, extra, tagName) => {
  it('is a rail item by default, with no tabindex of its own', () => {
    renderItem(extra);

    expect(row().tagName).toBe(tagName);
    expect(row()).toHaveAttribute('data-rail-item', '');
    expect(row()).not.toHaveAttribute('tabindex');
  });

  it('railItem={false}: no data-rail-item and tabIndex 0', () => {
    renderItem({ ...extra, railItem: false });

    expect(row().tagName).toBe(tagName);
    expect(row()).not.toHaveAttribute('data-rail-item');
    expect(row()).toHaveAttribute('tabindex', '0');
  });

  it('railItem={false} overrides a -1 the roving set left on the element', () => {
    const view = renderItem(extra);
    row().tabIndex = -1;

    view.rerender(
      <MemoryRouter>
        <RailNavItem
          path="/settings"
          label="Settings"
          icon={<span />}
          isActive={false}
          navRailState="pinned"
          railItem={false}
          {...extra}
        />
      </MemoryRouter>
    );

    expect(row().tabIndex).toBe(0);
  });

  it('renders leadingAlias as the first child, before the legacy alias', () => {
    renderItem({
      ...extra,
      leadingAlias: <span hidden data-testid="lead-alias" />,
    });

    const children = Array.from(row().children);
    expect(children[0]).toBe(screen.getByTestId('lead-alias'));
    expect(children[1]).toHaveAttribute(
      'data-testid',
      'sidebar-expanded-content-nav-link-settings'
    );
  });

  it('renders no alias without leadingAlias', () => {
    renderItem(extra);

    expect(row().firstElementChild).toHaveAttribute(
      'data-testid',
      'sidebar-expanded-content-nav-link-settings'
    );
  });
});

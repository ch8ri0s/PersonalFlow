// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Navigation badge (Story 87.3, DESIGN `nav-badge`): labels visible, a pill
 * with the count (`99+` above 99); on the rail, a dot ringed in the row's own
 * background and never a number; nothing at 0 or while the count loads.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom';
import {
  RailBadge,
  formatBadgeCount,
} from '../../../../src/renderer/src/components/sidebar/RailBadge';

const renderBadge = (
  count: number | undefined,
  isRail: boolean,
  isActive = false
) =>
  render(
    <RailBadge
      count={count}
      isRail={isRail}
      isActive={isActive}
      segment="duplicates"
    />
  );

const badge = () => screen.queryByTestId('sidebar-nav-badge-duplicates');

describe('formatBadgeCount', () => {
  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
    [150, '99+'],
  ])('%i → %s', (count, text) => {
    expect(formatBadgeCount(count)).toBe(text);
  });
});

describe.each([true, false])('RailBadge (isRail=%s)', (isRail) => {
  it('renders nothing while the count is unknown', () => {
    renderBadge(undefined, isRail);
    expect(badge()).not.toBeInTheDocument();
  });

  it('renders nothing at 0', () => {
    renderBadge(0, isRail);
    expect(badge()).not.toBeInTheDocument();
  });
});

describe('RailBadge pill (labels visible)', () => {
  it('shows the count', () => {
    renderBadge(5, false);
    expect(badge()).toHaveTextContent('5');
    expect(badge()).toHaveAttribute('data-variant', 'pill');
  });

  it('is hidden from assistive tech: the count names the row instead', () => {
    renderBadge(5, false);
    expect(badge()).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows 99+ above 99', () => {
    renderBadge(150, false);
    expect(badge()).toHaveTextContent('99+');
  });

  it('uses the badge tokens and no animation', () => {
    renderBadge(5, false);
    expect(badge()).toHaveClass('bg-shell-badge-bg', 'text-shell-badge-fg');
    // 20px tall and at least 20px wide: a single digit is a circle.
    expect(badge()).toHaveClass(
      'h-shell-badge-flyout-height',
      'min-w-shell-badge-flyout-height'
    );
    expect(badge()?.className).not.toMatch(/animate|transition/);
  });
});

describe('RailBadge dot (rail)', () => {
  it('shows a dot without a number, hidden from assistive tech', () => {
    renderBadge(150, true);
    expect(badge()).toHaveAttribute('data-variant', 'dot');
    expect(badge()).toBeEmptyDOMElement();
    expect(badge()).toHaveAttribute('aria-hidden', 'true');
    expect(badge()).toHaveClass('bg-shell-badge-dot', 'ring-shell-sidebar-bg');
  });

  it('rings the dot in the active tint on the active row', () => {
    renderBadge(3, true, true);
    expect(badge()).toHaveClass('ring-shell-nav-active-bg');
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * RailBadge — a nav item's pending-count badge (Story 87.3, DESIGN
 * `nav-badge`).
 *
 * - Labels visible: a 20px `badge-bg` / `badge-fg` pill with the count,
 *   `99+` above 99.
 * - On the rail: a 7px `badge-dot` dot near the row's top right, ringed in the
 *   row's own background so it stays legible over the icon; never a number.
 * - Zero (or no count yet) renders nothing: no empty pill, no skeleton. No
 *   animation.
 * - Both forms are `aria-hidden`: the count is part of the row's accessible
 *   name instead (`navigation.itemWithCount`, Story 87.4), never announced.
 */
import React from 'react';

/** The pill's text: the count, capped at `99+`. */
export const formatBadgeCount = (count: number): string =>
  count > 99 ? '99+' : String(count);

interface RailBadgeProps {
  /** The resolved count; `undefined` while it loads. */
  count: number | undefined;
  /** Rail state: the dot instead of the pill. */
  isRail: boolean;
  /** The row is active: the dot's ring takes the active tint. */
  isActive: boolean;
  /** The test-id segment of the item (`duplicates`). */
  segment: string;
}

export const RailBadge: React.FC<RailBadgeProps> = ({
  count,
  isRail,
  isActive,
  segment,
}) => {
  if (count === undefined || count <= 0) return null;
  const testId = `sidebar-nav-badge-${segment}`;

  if (isRail) {
    const ring = isActive
      ? 'ring-shell-nav-active-bg'
      : 'ring-shell-sidebar-bg';
    return (
      <span
        aria-hidden="true"
        data-testid={testId}
        data-variant="dot"
        className={`absolute right-1.5 top-shell-active-bar-inset-y size-shell-badge-dot-size rounded-shell-full bg-shell-badge-dot ring-[1.5px] ${ring}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      data-variant="pill"
      className="ml-auto inline-flex h-shell-badge-flyout-height min-w-shell-badge-flyout-height shrink-0 items-center justify-center rounded-shell-full bg-shell-badge-bg px-1.5 text-shell-badge-flyout text-shell-badge-fg tabular-nums"
    >
      {formatBadgeCount(count)}
    </span>
  );
};

export default RailBadge;

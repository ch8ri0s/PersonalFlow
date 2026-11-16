// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared top-bar classes and the macOS drag-region styles (Story 87.9,
 * DESIGN › topbar / topbar-icon-button / command-pill / skip-link).
 *
 * - Focus: no override — every top-bar control shows the global
 *   `:focus-visible` outline (2px `--color-ring`, 2px offset, `globals.css`),
 *   which forced-colors mode keeps (a box-shadow ring would be dropped).
 * - Drag: on macOS only the bar is a window drag region and every
 *   interactive element opts out; Windows / Linux keep the native frame and
 *   get no drag region at all, so both helpers return `undefined` there.
 */
import type React from 'react';
import { isMac } from '../../utils/platform';

/** A 32px ghost icon button: muted at rest, the nav hover pair on hover. */
export const TOPBAR_ICON_BUTTON_CLASS =
  'inline-flex size-shell-topbar-icon shrink-0 items-center justify-center rounded-shell-md text-shell-nav-fg-muted transition-colors hover:bg-shell-nav-hover-bg hover:text-shell-nav-fg';

const DRAG = { WebkitAppRegion: 'drag' } as React.CSSProperties;
const NO_DRAG = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

/** The bar's drag region — macOS only. */
export const topBarDragStyle = (): React.CSSProperties | undefined =>
  isMac() ? DRAG : undefined;

/** The opt-out for an interactive element inside the bar — macOS only. */
export const noDragStyle = (): React.CSSProperties | undefined =>
  isMac() ? NO_DRAG : undefined;

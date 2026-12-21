// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared class constants for the setup building blocks (Story 90.7, onboarding
 * DESIGN 2026-11-26). Every value maps to a `--setup-*` token exposed through
 * `@theme inline` in `styles/globals.css`. Dimensions are px: the app root is
 * 14px, so bare Tailwind spacing, `rounded-*` or `h-8` would give wrong values.
 */
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** The UX-DR4 type roles, each a `text-setup-<role>` utility. */
const SETUP_TYPE_ROLES = [
  'step-title',
  'step-lede',
  'step-count',
  'row-title',
  'row-detail',
  'privacy',
  'status-label',
  'graph-label',
  'graph-legend-count',
  'graph-legend',
  'graph-header',
] as const;

const SETUP_RADII = ['sm', 'md', 'lg', 'xl', 'full'] as const;

/**
 * tailwind-merge reads an unknown `text-setup-row-title` as a text colour, so a
 * plain `cn('text-setup-row-title', 'text-setup-nav-fg')` drops the type role.
 * This merger knows the setup type roles, radii and shadow.
 */
const setupTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: SETUP_TYPE_ROLES.map((role) => `setup-${role}`) }],
      rounded: [{ rounded: SETUP_RADII.map((radius) => `setup-${radius}`) }],
      shadow: [{ shadow: ['setup-row'] }],
    },
  },
});

/** `cn` for setup components: use it, not `lib/utils` `cn`, with setup classes. */
export function setupCn(...inputs: ClassValue[]): string {
  return setupTwMerge(clsx(inputs));
}

/**
 * The one focus treatment of every focusable setup part (DESIGN › Components):
 * a 2px `focus-ring` outline with a 2px offset, and no shadcn 3px ring.
 * `outline-solid` is needed because `outline-none` zeroes `--tw-outline-style`.
 */
export const setupFocusRing =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-setup-focus-ring focus-visible:ring-0';

/** Typography: role + colour, per DESIGN component slots. */
export const setupText = {
  rowTitle: 'text-setup-row-title text-setup-nav-fg',
  rowTitleMuted: 'text-setup-row-title font-medium text-setup-nav-fg-muted',
  rowDetail: 'text-setup-row-detail text-setup-nav-fg-muted',
  statusLabel: 'text-setup-status-label text-setup-nav-fg',
  link: 'text-setup-row-detail text-setup-nav-fg underline underline-offset-2',
} as const;

/**
 * A standalone underlined text link with a 24px hit height (DESIGN › Text
 * links): `SetupTextLink` and the onboarding footer's Skip. Add
 * `setupFocusRing` alongside it.
 */
export const setupTextLinkClass = `inline-flex min-h-setup-link-min-height items-center gap-[4px] rounded-setup-sm text-left ${setupText.link}`;

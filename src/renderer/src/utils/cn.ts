// SPDX-License-Identifier: EUPL-1.2
import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The shell's typography utilities (`--text-shell-*` in `globals.css`,
 * AD-114). tailwind-merge cannot tell `text-shell-tooltip` (a font size)
 * from `text-shell-tooltip-fg` (a colour), so without this it drops the size
 * whenever a colour follows. Registered in the font-size group, they only
 * conflict with other font sizes.
 */
export const SHELL_TEXT_SIZES = [
  'nav-label',
  'nav-label-active',
  'nav-section',
  'tooltip',
  'tooltip-kbd',
  'badge',
  'badge-flyout',
  'status-row',
  'status-row-strong',
  'brand-wordmark',
  'brand-wordmark-prefix',
  'toggle-label',
  'toggle-label-on',
  'pill-text',
].map((name) => `shell-${name}`);

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: SHELL_TEXT_SIZES }],
    },
  },
});

/**
 * Combines multiple class values into a single string and merges Tailwind CSS classes
 * @param inputs - The class values to combine
 * @returns The merged class names string
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

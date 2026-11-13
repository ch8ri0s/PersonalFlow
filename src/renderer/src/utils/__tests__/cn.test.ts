// SPDX-License-Identifier: EUPL-1.2
/**
 * `cn` keeps a shell typography class next to a shell colour class (Story
 * 87.9): the `--text-shell-*` sizes are registered as font sizes, so they
 * only conflict with other font sizes.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { cn, SHELL_TEXT_SIZES } from '../cn';

vi.unmock('fs');

describe('cn', () => {
  it.each([
    ['text-shell-tooltip', 'text-shell-tooltip-fg'],
    ['text-shell-toggle-label-on', 'text-shell-nav-fg'],
    ['text-shell-pill-text', 'text-shell-nav-fg-muted'],
  ])('keeps the size %s beside the colour %s', (size, colour) => {
    expect(cn(size, colour).split(' ')).toEqual([size, colour]);
  });

  it('keeps the inverted tooltip font size when a caller adds classes', () => {
    const merged = cn(
      'font-shell text-shell-tooltip text-shell-tooltip-fg',
      'text-shell-nav-fg'
    );
    expect(merged).toBe('font-shell text-shell-tooltip text-shell-nav-fg');
  });

  it('still merges a size against a size and a colour against a colour', () => {
    expect(cn('text-sm', 'text-shell-tooltip')).toBe('text-shell-tooltip');
    expect(cn('text-shell-toggle-label', 'text-shell-toggle-label-on')).toBe(
      'text-shell-toggle-label-on'
    );
    expect(cn('text-shell-nav-fg-muted', 'text-shell-nav-fg')).toBe(
      'text-shell-nav-fg'
    );
  });

  it('registers every --text-shell-* size defined in globals.css', () => {
    const css = readFileSync(
      join(__dirname, '../../styles/globals.css'),
      'utf8'
    );
    const defined = new Set(
      Array.from(css.matchAll(/--text-(shell-[a-z-]+):/g), (m) => m[1])
        // `--text-shell-x--line-height` etc. are the size's sub-properties.
        .filter((name) => !name.includes('--'))
    );
    expect(new Set(SHELL_TEXT_SIZES)).toEqual(defined);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * utils/platform (Story 87.8): `isMac` reads `window.electron.platform`,
 * never `navigator.platform`; `formatShortcut` renders "⌘B" / "Ctrl+B".
 */
import { afterEach, describe, expect, it } from 'vitest';

import { ariaShortcut, formatShortcut, isMac } from '../platform';

const original = Object.getOwnPropertyDescriptor(window, 'electron');

const setPlatform = (platform: string | undefined) => {
  Object.defineProperty(window, 'electron', {
    value: platform === undefined ? undefined : { platform },
    configurable: true,
    writable: true,
  });
};

afterEach(() => {
  if (original) Object.defineProperty(window, 'electron', original);
  else delete (window as { electron?: unknown }).electron;
});

describe('isMac', () => {
  it('is true only for darwin', () => {
    setPlatform('darwin');
    expect(isMac()).toBe(true);
    setPlatform('win32');
    expect(isMac()).toBe(false);
    setPlatform('linux');
    expect(isMac()).toBe(false);
  });

  it('ignores navigator.platform', () => {
    setPlatform('win32');
    Object.defineProperty(navigator, 'platform', {
      value: 'MacIntel',
      configurable: true,
    });
    expect(isMac()).toBe(false);
  });

  it('is false when the preload global is missing', () => {
    setPlatform(undefined);
    expect(isMac()).toBe(false);
  });
});

describe('formatShortcut', () => {
  it('renders ⌘B on macOS and Ctrl+B elsewhere', () => {
    setPlatform('darwin');
    expect(formatShortcut('B')).toBe('⌘B');
    expect(formatShortcut('b')).toBe('⌘B');
    setPlatform('win32');
    expect(formatShortcut('B')).toBe('Ctrl+B');
    setPlatform('linux');
    expect(formatShortcut('b')).toBe('Ctrl+B');
  });

  it('adds modifiers in each platform’s order', () => {
    setPlatform('darwin');
    expect(formatShortcut('A', ['shift'])).toBe('⇧⌘A');
    expect(formatShortcut('A', ['shift', 'alt'])).toBe('⌥⇧⌘A');
    setPlatform('win32');
    expect(formatShortcut('A', ['shift'])).toBe('Ctrl+Shift+A');
    expect(formatShortcut('A', ['alt', 'shift'])).toBe('Ctrl+Shift+Alt+A');
  });

  it('keeps a named key as written', () => {
    setPlatform('linux');
    expect(formatShortcut('Enter')).toBe('Ctrl+Enter');
  });
});

describe('ariaShortcut (Story 87.9)', () => {
  it('names the primary modifier Meta on macOS, Control elsewhere', () => {
    setPlatform('darwin');
    expect(ariaShortcut('K')).toBe('Meta+K');
    expect(ariaShortcut('A', ['shift'])).toBe('Meta+Shift+A');
    setPlatform('linux');
    expect(ariaShortcut('k')).toBe('Control+K');
    expect(ariaShortcut('A', ['shift'])).toBe('Control+Shift+A');
    expect(ariaShortcut('A', ['alt', 'shift'])).toBe('Control+Shift+Alt+A');
  });
});

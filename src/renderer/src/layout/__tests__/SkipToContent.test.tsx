// SPDX-License-Identifier: EUPL-1.2
/**
 * SkipToContent (Story 87.9) — hidden until focused, inverted tooltip
 * colours, the macOS traffic-light clearance, and activation focusing
 * `<main id="shell-main">` without touching the hash route.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { SkipToContent } from '../SkipToContent';
import { SHELL_MAIN_ID } from '../../config/shellIds';

const originalElectron = Object.getOwnPropertyDescriptor(window, 'electron');
const setPlatform = (platform: string) =>
  Object.defineProperty(window, 'electron', {
    value: { platform },
    configurable: true,
    writable: true,
  });

afterEach(() => {
  if (originalElectron) {
    Object.defineProperty(window, 'electron', originalElectron);
  } else {
    delete (window as { electron?: unknown }).electron;
  }
});

const renderWithMain = () =>
  render(
    <>
      <SkipToContent />
      <main id={SHELL_MAIN_ID} tabIndex={-1} data-testid="main" />
    </>
  );

describe('SkipToContent', () => {
  it('is a link named "Skip to content", sr-only until focused, in tooltip colours', () => {
    setPlatform('linux');
    renderWithMain();
    const link = screen.getByRole('link', { name: 'Skip to content' });
    expect(link).toBe(screen.getByTestId('skip-to-content'));
    expect(link).toHaveAttribute('href', `#${SHELL_MAIN_ID}`);
    expect(link).toHaveClass(
      'not-focus:sr-only',
      'fixed',
      'top-shell-skip-link-offset',
      'left-shell-skip-link-offset',
      'bg-shell-tooltip-bg',
      'text-shell-tooltip-fg',
      'text-shell-tooltip',
      'rounded-shell-sm'
    );
    // The global 2px :focus-visible outline applies: nothing overrides it.
    expect(link.className).not.toMatch(/outline-none|focus-visible:ring/);
  });

  it('clears the traffic lights on macOS', () => {
    setPlatform('darwin');
    renderWithMain();
    const link = screen.getByTestId('skip-to-content');
    expect(link).toHaveClass('left-shell-traffic-light-clearance');
    expect(link).not.toHaveClass('left-shell-skip-link-offset');
  });

  it('activation focuses <main> and never follows the hash', () => {
    setPlatform('linux');
    renderWithMain();
    const before = window.location.hash;
    const link = screen.getByTestId('skip-to-content');
    link.focus();
    const focus = vi.spyOn(screen.getByTestId('main'), 'focus');
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(screen.getByTestId('main'));
    expect(window.location.hash).toBe(before);
  });
});

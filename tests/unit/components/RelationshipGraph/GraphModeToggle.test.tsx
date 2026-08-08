// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for the segmented Companies|Tags mode toggle (Story 61.2).
 * Covers the AC's explicit keyboard + `aria-pressed` contract.
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GraphModeToggle } from '../../../../src/renderer/src/components/RelationshipGraph/GraphModeToggle';

function renderToggle(mode: 'workRelationships' | 'tagLinked') {
  const onModeChange = vi.fn();
  const view = render(
    <GraphModeToggle mode={mode} onModeChange={onModeChange} />
  );
  return {
    onModeChange,
    rerender: (next: 'workRelationships' | 'tagLinked') =>
      view.rerender(
        <GraphModeToggle mode={next} onModeChange={onModeChange} />
      ),
    companies: screen.getByTestId('graph-mode-toggle-companies'),
    tags: screen.getByTestId('graph-mode-toggle-tags'),
  };
}

describe('GraphModeToggle', () => {
  it('exposes exactly two options in a labelled toolbar', () => {
    renderToggle('workRelationships');
    // `toolbar` is what makes the roving tabindex below a valid pattern.
    const group = screen.getByRole('toolbar');
    expect(group).toHaveAttribute('aria-label');
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('reflects the active mode through aria-pressed on BOTH options', () => {
    const { companies, tags } = renderToggle('workRelationships');
    expect(companies).toHaveAttribute('aria-pressed', 'true');
    expect(tags).toHaveAttribute('aria-pressed', 'false');
  });

  it('reflects Tag mode through aria-pressed on BOTH options', () => {
    const { companies, tags } = renderToggle('tagLinked');
    expect(companies).toHaveAttribute('aria-pressed', 'false');
    expect(tags).toHaveAttribute('aria-pressed', 'true');
  });

  it('is reachable by Tab, landing on the active option', async () => {
    // Asserting the tabindex attributes alone would still pass if the roving
    // index were applied to the wrong element, so drive a real Tab traversal:
    // one Tab must reach the toggle, and it must stop on the ACTIVE option.
    const user = userEvent.setup();
    const { companies, tags } = renderToggle('workRelationships');

    await user.tab();
    expect(document.activeElement).toBe(companies);

    // Roving tabindex: the inactive option is not a second tab stop.
    await user.tab();
    expect(document.activeElement).not.toBe(tags);
  });

  it('moves the tab stop with the active mode', async () => {
    const user = userEvent.setup();
    const { companies, tags } = renderToggle('tagLinked');

    await user.tab();
    expect(document.activeElement).toBe(tags);
    expect(companies).toHaveAttribute('tabindex', '-1');
  });

  it('carries the single tab stop to whichever option the arrows focused', async () => {
    // A toolbar has ONE tab stop and it must follow focus. Pinning it to the
    // active option means a user who arrows to the other option and tabs away
    // cannot Shift+Tab back to where they were — they are returned to an
    // option they deliberately moved off.
    const user = userEvent.setup();
    const { companies, tags } = renderToggle('workRelationships');

    await user.tab();
    expect(document.activeElement).toBe(companies);

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tags);
    expect(tags).toHaveAttribute('tabindex', '0');
    expect(companies).toHaveAttribute('tabindex', '-1');
  });

  it('returns the tab stop to the active option once the mode changes', async () => {
    // Arrowing away is provisional; an actual mode change (from here, the
    // legacy sidebar, or the contact-table chip) re-anchors the tab stop.
    const user = userEvent.setup();
    const { companies, tags, rerender } = renderToggle('workRelationships');

    await user.tab();
    await user.keyboard('{ArrowRight}');
    expect(tags).toHaveAttribute('tabindex', '0');

    rerender('tagLinked');
    expect(tags).toHaveAttribute('tabindex', '0');
    expect(companies).toHaveAttribute('tabindex', '-1');
  });

  it('calls the setter with the clicked mode', () => {
    const { tags, onModeChange } = renderToggle('workRelationships');
    fireEvent.click(tags);
    expect(onModeChange).toHaveBeenCalledWith('tagLinked');
  });

  it('activates on Enter and on Space', async () => {
    // `userEvent` implements the HTML activation behaviour for keys (unlike a
    // bare `fireEvent.keyDown`), so this genuinely exercises the AC. A test
    // that fired keyDown AND click would pass on the clicks alone and would
    // survive an `onKeyDown` handler that swallowed the key.
    const user = userEvent.setup();
    const { tags, onModeChange } = renderToggle('workRelationships');

    tags.focus();
    await user.keyboard('{Enter}');
    expect(onModeChange).toHaveBeenCalledTimes(1);

    await user.keyboard(' ');
    expect(onModeChange).toHaveBeenCalledTimes(2);
    expect(onModeChange).toHaveBeenLastCalledWith('tagLinked');
  });

  it('moves focus between the options with Left/Right arrows', () => {
    const { companies, tags, onModeChange } = renderToggle('workRelationships');
    companies.focus();
    expect(document.activeElement).toBe(companies);

    fireEvent.keyDown(companies, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tags);

    fireEvent.keyDown(tags, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(companies);

    // Arrow keys move focus only — they never change the mode behind the
    // user's back.
    expect(onModeChange).not.toHaveBeenCalled();
  });

  it('wraps around at both ends', () => {
    const { companies, tags } = renderToggle('workRelationships');
    companies.focus();
    fireEvent.keyDown(companies, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tags);
    fireEvent.keyDown(tags, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(companies);
  });

  it('ignores unrelated keys', () => {
    const { companies, onModeChange } = renderToggle('workRelationships');
    companies.focus();
    fireEvent.keyDown(companies, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(companies);
    expect(onModeChange).not.toHaveBeenCalled();
  });
});

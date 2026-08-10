// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * GraphHiddenCountChip — Escape handling regression tests.
 *
 * The 2026-08 SonarCloud sweep moved the scoped-Escape handler from a JSX
 * `onKeyDown` to an imperative listener attached in a mount-time effect.
 * Because the component returns `null` until a hidden count becomes
 * positive (and its parent mounts it unconditionally with counts starting
 * at 0), the effect ran once with a null container ref and the listener
 * was NEVER attached: Escape stopped closing the disclosure and bubbled to
 * the window handlers this component exists to block (useFocusCamera /
 * useGraphModeKeyboard). The fix attaches via a callback ref that tracks
 * the element's real mount across conditional renders.
 *
 * Test 2 reproduces the exact shipped scenario: first render with zero
 * counts (component renders null), THEN counts become positive — the
 * pre-fix component fails it, the fixed one passes.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { GraphHiddenCountChip } from '../GraphHiddenCountChip';

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => key }),
}));

const goToClassicRoute = vi.fn();
vi.mock('../useGraphShellNavigation', () => ({
  useGraphShellNavigation: () => goToClassicRoute,
}));

function openDisclosure() {
  const trigger = screen.getByTestId('graph-hidden-count-trigger');
  fireEvent.click(trigger);
  expect(screen.getByTestId('graph-hidden-count-details')).toBeTruthy();
  return trigger;
}

function pressEscapeOnChip() {
  const container = screen.getByTestId('graph-hidden-count-chip');
  const stopped = !fireEvent.keyDown(container, {
    key: 'Escape',
    bubbles: true,
  });
  return stopped;
}

describe('GraphHiddenCountChip — Escape', () => {
  it('closes the open disclosure, refocuses the trigger, and stops propagation', () => {
    render(
      <GraphHiddenCountChip
        mode="workRelationships"
        hiddenContactCount={3}
        hiddenHubCount={0}
        filtersActive={false}
      />
    );
    const trigger = openDisclosure();

    const windowEscape = vi.fn();
    window.addEventListener('keydown', windowEscape);
    const stopped = pressEscapeOnChip();
    window.removeEventListener('keydown', windowEscape);

    expect(screen.queryByTestId('graph-hidden-count-details')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    // stopPropagation: the window-level graph handlers must not see it.
    expect(stopped).toBe(true);
    expect(windowEscape).not.toHaveBeenCalled();
  });

  it('still handles Escape when the chip first rendered with zero counts (shipped regression)', () => {
    // Mounted unconditionally with counts 0 — the component renders null,
    // exactly how KnowledgeGraphView mounts it before declutter runs.
    const { rerender } = render(
      <GraphHiddenCountChip
        mode="workRelationships"
        hiddenContactCount={0}
        hiddenHubCount={0}
        filtersActive={false}
      />
    );
    expect(screen.queryByTestId('graph-hidden-count-chip')).toBeNull();

    // Counts become positive — chip appears.
    rerender(
      <GraphHiddenCountChip
        mode="workRelationships"
        hiddenContactCount={5}
        hiddenHubCount={0}
        filtersActive={false}
      />
    );
    openDisclosure();

    pressEscapeOnChip();
    expect(screen.queryByTestId('graph-hidden-count-details')).toBeNull();
  });

  it('lets Escape propagate when the disclosure is closed (graph handlers keep working)', () => {
    render(
      <GraphHiddenCountChip
        mode="workRelationships"
        hiddenContactCount={2}
        hiddenHubCount={0}
        filtersActive={false}
      />
    );
    // Disclosure never opened: the chip must NOT swallow Escape.
    const stopped = pressEscapeOnChip();
    expect(stopped).toBe(false);
  });
});

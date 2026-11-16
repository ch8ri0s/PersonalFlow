// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.6 — useNavRailController with fake timers: the 150ms enter and
 * 300ms leave timers (149 / 150, 299 / 300), re-entry, the hold counter, the
 * focus latch (keyboard entry, never click), `Esc`, every guard (modal,
 * `expandOnHover` off, the LinkedIn column holding the rail), unpin in the
 * same tick, the narrow selector (1023 / 1024), the one resize listener and
 * the root-filtered width transition.
 *
 * The uiStore is real; parts are simulated by calling the intents.
 */
import React, { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

import {
  NAV_ENTER_DELAY_MS,
  NAV_LEAVE_DELAY_MS,
  NAV_TRANSITION_FALLBACK_MS,
  useNavRailController,
} from '../useNavRailController';
import { selectNavRailState, useUIStore } from '../../../stores/uiStore';
import { resetShellState } from '../../../../../../tests/unit/renderer/components/helpers/shellStore';

const Harness: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  useNavRailController(ref);
  return (
    <aside ref={ref} data-testid="root">
      <span data-testid="child" />
    </aside>
  );
};

const state = () => selectNavRailState(useUIStore.getState());
const intents = () => useUIStore.getState();
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const run = (fn: () => void) => act(fn);

const setWidth = (value: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, value });

const mountRail = (overrides = {}) => {
  resetShellState({ sidebarMode: 'rail', ...overrides });
  return render(<Harness />);
};

/** `prefers-reduced-motion: reduce` as `reduce`; other queries match nothing. */
const mockReducedMotion = (reduce: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('reduced-motion') ? reduce : false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};
const realMatchMedia = window.matchMedia;

/** Pointer rests long enough to open. */
const hoverOpen = () => {
  run(() => intents().pointerEntered());
  advance(NAV_ENTER_DELAY_MS);
};

beforeEach(() => {
  vi.useFakeTimers();
  setWidth(1600);
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetShellState();
});

describe('the enter timer', () => {
  it('opens after a 150ms rest, not at 149ms', () => {
    mountRail();
    run(() => intents().pointerEntered());
    advance(NAV_ENTER_DELAY_MS - 1);
    expect(state()).toBe('rail');
    advance(1);
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().hoverExpanded).toBe(true);
  });

  it('a pointer crossing without resting does not open', () => {
    mountRail();
    run(() => intents().pointerEntered());
    advance(100);
    run(() => intents().pointerLeft());
    advance(1000);
    expect(state()).toBe('rail');
  });

  it('is 150ms and the leave 300ms', () => {
    expect(NAV_ENTER_DELAY_MS).toBe(150);
    expect(NAV_LEAVE_DELAY_MS).toBe(300);
  });
});

describe('the leave timer', () => {
  it('collapses 300ms after the pointer leaves, not at 299ms', () => {
    mountRail();
    hoverOpen();
    run(() => intents().pointerLeft());
    advance(NAV_LEAVE_DELAY_MS - 1);
    expect(state()).toBe('hover-expanded');
    advance(1);
    expect(state()).toBe('rail');
  });

  it('re-entry resets it', () => {
    mountRail();
    hoverOpen();
    run(() => intents().pointerLeft());
    advance(200);
    run(() => intents().pointerEntered());
    advance(1000);
    expect(state()).toBe('hover-expanded');
    run(() => intents().pointerLeft());
    advance(NAV_LEAVE_DELAY_MS - 1);
    expect(state()).toBe('hover-expanded');
    advance(1);
    expect(state()).toBe('rail');
  });

  it('a hold (holdCount > 0) blocks the collapse; the release re-arms it', () => {
    mountRail();
    hoverOpen();
    run(() => intents().holdOpen());
    run(() => intents().pointerLeft());
    advance(1000);
    expect(state()).toBe('hover-expanded');
    run(() => intents().releaseHold());
    advance(NAV_LEAVE_DELAY_MS);
    expect(state()).toBe('rail');
  });

  it('the hold is a counter that never goes below 0', () => {
    mountRail();
    run(() => {
      intents().holdOpen();
      intents().holdOpen();
      intents().releaseHold();
    });
    expect(useUIStore.getState().holdCount).toBe(1);
    run(() => {
      intents().releaseHold();
      intents().releaseHold();
    });
    expect(useUIStore.getState().holdCount).toBe(0);
  });

  it('the focus latch blocks the collapse; focus leaving re-arms it', () => {
    mountRail();
    hoverOpen();
    run(() => intents().focusEntered(true, true));
    run(() => intents().pointerLeft());
    advance(1000);
    expect(state()).toBe('hover-expanded');
    run(() => intents().focusLeft());
    // The pointer had expanded it too: it closes after the leave delay.
    expect(state()).toBe('hover-expanded');
    advance(NAV_LEAVE_DELAY_MS);
    expect(state()).toBe('rail');
  });
});

describe('the focus latch', () => {
  it('keyboard entry from outside expands at once and latches', () => {
    mountRail();
    run(() => intents().focusEntered(true, true));
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().focusLatch).toBe(true);
  });

  it('a click focus (not :focus-visible) never latches', () => {
    mountRail();
    run(() => intents().focusEntered(true, false));
    expect(state()).toBe('rail');
    expect(useUIStore.getState().focusLatch).toBe(false);
    expect(useUIStore.getState().focusInside).toBe(true);
  });

  it('moves within never re-expand after Esc', () => {
    mountRail();
    run(() => intents().focusEntered(true, true));
    run(() => intents().escapePressed());
    expect(state()).toBe('rail');
    run(() => intents().focusEntered(false, true));
    expect(state()).toBe('rail');
    // Leaving and re-entering re-arms it.
    run(() => intents().focusLeft());
    run(() => intents().focusEntered(true, true));
    expect(state()).toBe('hover-expanded');
  });

  it('focus leaving clears it', () => {
    mountRail();
    run(() => intents().focusEntered(true, true));
    run(() => intents().focusLeft());
    expect(state()).toBe('rail');
    expect(useUIStore.getState().focusLatch).toBe(false);
  });
});

describe('escapePressed', () => {
  it('collapses a pointer-expanded rail and clears the latch, with no timer', () => {
    mountRail();
    hoverOpen();
    run(() => intents().focusEntered(true, true));
    run(() => intents().escapePressed());
    expect(state()).toBe('rail');
    expect(useUIStore.getState().focusLatch).toBe(false);
    // The resting pointer does not re-open it.
    advance(1000);
    expect(state()).toBe('rail');
  });
});

describe('guards', () => {
  it('a modal opening cancels a pending open and freezes the state', () => {
    mountRail();
    run(() => intents().pointerEntered());
    advance(100);
    run(() => useUIStore.setState({ modalCount: 1 }));
    advance(1000);
    expect(state()).toBe('rail');
  });

  it('a modal freezes a hover-expanded rail until it closes', () => {
    mountRail();
    hoverOpen();
    run(() => useUIStore.setState({ commandPaletteOpen: true }));
    run(() => intents().pointerLeft());
    advance(1000);
    expect(state()).toBe('hover-expanded');
    run(() => useUIStore.setState({ commandPaletteOpen: false }));
    advance(NAV_LEAVE_DELAY_MS);
    expect(state()).toBe('rail');
  });

  it('a modal blocks keyboard expansion', () => {
    mountRail({ modalCount: 1 });
    run(() => intents().focusEntered(true, true));
    expect(state()).toBe('rail');
  });

  it('expandOnHover off blocks pointer, hot-zone and focus expansion', () => {
    mountRail({ expandOnHover: false });
    hoverOpen();
    advance(1000);
    run(() => intents().focusEntered(true, true));
    expect(state()).toBe('rail');
  });

  it('expandOnHover turned off while the open timer runs blocks it', () => {
    mountRail();
    run(() => intents().pointerEntered());
    advance(100);
    run(() => intents().setExpandOnHover(false));
    advance(100);
    expect(state()).toBe('rail');
  });

  it('the LinkedIn column holding the rail blocks pointer but not focus expansion', () => {
    setWidth(1200);
    mountRail({ enhancementSidebarOpen: true });
    hoverOpen();
    advance(1000);
    expect(state()).toBe('rail');
    run(() => intents().focusEntered(true, true));
    expect(state()).toBe('hover-expanded');
  });

  it('the LinkedIn column withholds a stored pinned; closing re-applies it', () => {
    setWidth(1200);
    mountRail({ sidebarMode: 'pinned', enhancementSidebarOpen: true });
    expect(state()).toBe('rail');
    run(() => useUIStore.setState({ enhancementSidebarOpen: false }));
    expect(state()).toBe('pinned');
    expect(useUIStore.getState().sidebarMode).toBe('pinned');
  });

  it('below 1024px hover-expand still works', () => {
    setWidth(800);
    mountRail();
    expect(useUIStore.getState().viewportNarrow).toBe(true);
    hoverOpen();
    expect(state()).toBe('hover-expanded');
  });
});

describe('pinned', () => {
  it('unpin with the pointer inside commits hover-expanded in the same tick', () => {
    mountRail({ sidebarMode: 'pinned' });
    run(() => intents().pointerEntered());
    run(() => intents().togglePinned());
    expect(useUIStore.getState().hoverExpanded).toBe(true);
    expect(state()).toBe('hover-expanded');
  });

  it('unpin with nothing inside returns to the rail', () => {
    mountRail({ sidebarMode: 'pinned' });
    run(() => intents().togglePinned());
    expect(state()).toBe('rail');
  });

  it('unpin keeps a keyboard focus latch only while focus is :focus-visible', () => {
    mountRail({ sidebarMode: 'pinned' });
    render(<button type="button" data-testid="inside" />);
    screen.getByTestId('inside').focus();
    const matches = vi
      .spyOn(Element.prototype, 'matches')
      .mockImplementation((selector) => selector === ':focus-visible');
    run(() => intents().focusEntered(false, true));
    run(() => intents().togglePinned());
    expect(useUIStore.getState().focusLatch).toBe(true);
    expect(state()).toBe('hover-expanded');

    matches.mockImplementation(() => false);
    run(() => intents().togglePinned());
    run(() => intents().togglePinned());
    expect(useUIStore.getState().focusLatch).toBe(false);
  });

  it('pinned never collapses on pointer leave', () => {
    mountRail({ sidebarMode: 'pinned' });
    hoverOpen();
    run(() => intents().pointerLeft());
    advance(1000);
    expect(state()).toBe('pinned');
  });
});

describe('the viewport', () => {
  it('a stored pinned is rail at 1023px and pinned at 1024px; sidebarMode is kept', () => {
    mountRail({ sidebarMode: 'pinned' });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1023,
    });
    run(() => window.dispatchEvent(new Event('resize')));
    expect(useUIStore.getState().viewportNarrow).toBe(true);
    expect(state()).toBe('rail');
    expect(useUIStore.getState().sidebarMode).toBe('pinned');

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1024,
    });
    run(() => window.dispatchEvent(new Event('resize')));
    expect(useUIStore.getState().viewportNarrow).toBe(false);
    expect(useUIStore.getState().viewportCompact).toBe(true);
    expect(state()).toBe('pinned');
  });

  it('syncs the flags on mount and removes its one listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    resetShellState({ viewportCompact: true });
    const { unmount } = render(<Harness />);
    expect(useUIStore.getState().viewportCompact).toBe(false);
    const resizeAdds = add.mock.calls.filter(([type]) => type === 'resize');
    expect(resizeAdds).toHaveLength(1);
    unmount();
    expect(
      remove.mock.calls.filter(([type]) => type === 'resize')
    ).toHaveLength(1);
  });

  it('unmount cancels pending timers', () => {
    const { unmount } = mountRail();
    run(() => intents().pointerEntered());
    unmount();
    advance(1000);
    expect(state()).toBe('rail');
  });
});

describe('the width transition', () => {
  const fire = (target: Element, type: string, propertyName: string) => {
    const event = new Event(type, { bubbles: true }) as TransitionEvent;
    Object.defineProperty(event, 'propertyName', { value: propertyName });
    act(() => {
      target.dispatchEvent(event);
    });
  };

  it('mirrors the root’s own width transition only', () => {
    mountRail();
    const root = screen.getByTestId('root');
    fire(root, 'transitionstart', 'opacity');
    expect(useUIStore.getState().transitioning).toBe(false);
    fire(screen.getByTestId('child'), 'transitionstart', 'width');
    expect(useUIStore.getState().transitioning).toBe(false);
    fire(root, 'transitionstart', 'width');
    expect(useUIStore.getState().transitioning).toBe(true);
    fire(screen.getByTestId('child'), 'transitionend', 'width');
    expect(useUIStore.getState().transitioning).toBe(true);
    fire(root, 'transitionend', 'width');
    expect(useUIStore.getState().transitioning).toBe(false);
  });

  it('a cancelled transition ends it too', () => {
    mountRail();
    const root = screen.getByTestId('root');
    fire(root, 'transitionstart', 'width');
    fire(root, 'transitioncancel', 'width');
    expect(useUIStore.getState().transitioning).toBe(false);
  });

  it('a hover commit that changes the width marks the transition in the same tick', () => {
    mockReducedMotion(false);
    mountRail();
    hoverOpen();
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().transitioning).toBe(true);
    fire(screen.getByTestId('root'), 'transitionend', 'width');
    expect(useUIStore.getState().transitioning).toBe(false);
  });

  it('a mark with no transition event is cleared by the fallback', () => {
    mockReducedMotion(false);
    mountRail();
    hoverOpen();
    advance(NAV_TRANSITION_FALLBACK_MS - 1);
    expect(useUIStore.getState().transitioning).toBe(true);
    advance(1);
    expect(useUIStore.getState().transitioning).toBe(false);
  });

  it('unpin into hover-expanded marks no transition (no width change)', () => {
    mockReducedMotion(false);
    mountRail({ sidebarMode: 'pinned' });
    run(() => intents().pointerEntered());
    run(() => intents().togglePinned());
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().transitioning).toBe(false);
  });

  it('the reduced-motion path keeps the 150 / 300ms delays (no transition events)', () => {
    // With `prefers-reduced-motion: reduce` the width is instant, so no
    // transition is marked and elevation applies at once; the delays are
    // the controller's alone.
    mockReducedMotion(true);
    mountRail();
    run(() => intents().pointerEntered());
    advance(NAV_ENTER_DELAY_MS - 1);
    expect(state()).toBe('rail');
    advance(1);
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().transitioning).toBe(false);
    run(() => intents().pointerLeft());
    advance(NAV_LEAVE_DELAY_MS - 1);
    expect(state()).toBe('hover-expanded');
    advance(1);
    expect(state()).toBe('rail');
  });
});

describe('pinned is inert, and leaving it applies the unpin rule', () => {
  it('pinning clears hover and latch; intents commit nothing while pinned', () => {
    mountRail();
    hoverOpen();
    run(() => intents().focusEntered(true, true));
    run(() => intents().togglePinned());
    expect(state()).toBe('pinned');
    expect(useUIStore.getState().hoverExpanded).toBe(false);
    expect(useUIStore.getState().focusLatch).toBe(false);
    run(() => intents().focusLeft());
    run(() => intents().focusEntered(true, true));
    run(() => intents().pointerLeft());
    hoverOpen();
    expect(useUIStore.getState().hoverExpanded).toBe(false);
    expect(useUIStore.getState().focusLatch).toBe(false);
  });

  it('pin during a pending leave, then narrowing to 1023px with the pointer away, is rail', () => {
    mountRail();
    hoverOpen();
    run(() => intents().pointerLeft());
    advance(100);
    run(() => intents().togglePinned());
    advance(NAV_LEAVE_DELAY_MS);
    run(() => intents().viewportResized(1023));
    expect(state()).toBe('rail');
    advance(1000);
    expect(state()).toBe('rail');
  });

  it('the LinkedIn hold applies the unpin rule: pointer inside → hover-expanded, away → rail', () => {
    setWidth(1200);
    mountRail({ sidebarMode: 'pinned' });
    run(() => intents().pointerEntered());
    run(() => useUIStore.setState({ enhancementSidebarOpen: true }));
    // The hold blocks pointer expansion: the rail is held.
    expect(state()).toBe('rail');
    run(() => useUIStore.setState({ enhancementSidebarOpen: false }));
    expect(state()).toBe('pinned');

    // Narrowing below 1024px with the pointer inside opens under it.
    run(() => intents().viewportResized(1000));
    expect(state()).toBe('hover-expanded');
    run(() => intents().pointerLeft());
    advance(NAV_LEAVE_DELAY_MS);
    expect(state()).toBe('rail');
  });

  it('a keyboard focus inside survives the LinkedIn hold as a latch', () => {
    setWidth(1200);
    mountRail({ sidebarMode: 'pinned' });
    render(<button type="button" data-testid="inside" />);
    screen.getByTestId('inside').focus();
    vi.spyOn(Element.prototype, 'matches').mockImplementation(
      (selector) => selector === ':focus-visible'
    );
    run(() => intents().focusEntered(true, true));
    run(() => useUIStore.setState({ enhancementSidebarOpen: true }));
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().focusLatch).toBe(true);
  });

  it('unpin with expandOnHover off is rail, even with pointer and visible focus inside', () => {
    mountRail({ sidebarMode: 'pinned', expandOnHover: false });
    vi.spyOn(Element.prototype, 'matches').mockImplementation(
      (selector) => selector === ':focus-visible'
    );
    run(() => intents().pointerEntered());
    run(() => intents().focusEntered(true, true));
    run(() => intents().togglePinned());
    expect(state()).toBe('rail');
  });
});

describe('modals and expandOnHover', () => {
  it('a modal taking focus keeps the keyboard latch; closing clears it when focus is outside', () => {
    mountRail();
    run(() => intents().focusEntered(true, true));
    run(() => useUIStore.setState({ modalCount: 1 }));
    run(() => intents().focusLeft());
    expect(state()).toBe('hover-expanded');
    expect(useUIStore.getState().focusLatch).toBe(true);
    run(() => useUIStore.setState({ modalCount: 0 }));
    expect(useUIStore.getState().focusLatch).toBe(false);
    expect(state()).toBe('rail');
  });

  it('closing the modal keeps the latch when focus returned inside', () => {
    mountRail();
    run(() => intents().focusEntered(true, true));
    run(() => useUIStore.setState({ modalCount: 1 }));
    run(() => intents().focusLeft());
    run(() => intents().focusEntered(false, true));
    run(() => useUIStore.setState({ modalCount: 0 }));
    expect(useUIStore.getState().focusLatch).toBe(true);
    expect(state()).toBe('hover-expanded');
  });

  it('closing the modal under a resting pointer re-arms the enter timer', () => {
    mountRail({ modalCount: 1 });
    run(() => intents().pointerEntered());
    advance(1000);
    expect(state()).toBe('rail');
    run(() => useUIStore.setState({ modalCount: 0 }));
    advance(NAV_ENTER_DELAY_MS - 1);
    expect(state()).toBe('rail');
    advance(1);
    expect(state()).toBe('hover-expanded');
  });

  it('re-enabling expandOnHover under a resting pointer re-arms the enter timer', () => {
    mountRail({ expandOnHover: false });
    run(() => intents().pointerEntered());
    advance(1000);
    run(() => intents().setExpandOnHover(true));
    advance(NAV_ENTER_DELAY_MS);
    expect(state()).toBe('hover-expanded');
  });

  it('turning expandOnHover off collapses an open flyout and clears the latch', () => {
    mountRail();
    hoverOpen();
    run(() => intents().focusEntered(true, true));
    run(() => intents().setExpandOnHover(false));
    expect(useUIStore.getState().hoverExpanded).toBe(false);
    expect(useUIStore.getState().focusLatch).toBe(false);
    expect(state()).toBe('rail');
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.6 — hover and keyboard expand the rail by pushing content, on the
 * frame wired as `AppShell` wires it: one sidebar root ref shared by the
 * frame, `useNavRailController` and the shell shortcut listener.
 *
 * - `hover-expanded` has the expanded layout (264px, labels, lockup, legacy
 *   `expanded` id) and alone the flyout elevation, not while transitioning;
 * - only the width transitions, instant under reduced motion;
 * - the aside and the left-edge hot-zone call the pointer intents;
 * - one focusin / focusout pair: keyboard entry latches, a click does not, a
 *   shell popover counts as inside;
 * - `Esc` through the shell listener collapses with focus kept; ignored when
 *   pinned, with a modal or layer open, or after Graph's capture handler
 *   consumed it.
 */
import React, { useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  act,
  renderHook,
} from '@testing-library/react';
import { TooltipProvider } from '../../ui/Tooltip';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

vi.mock('../../hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ count: 0, isLoading: false, refresh: vi.fn() }),
}));
vi.mock('../../hooks/activity/useActivityCenter', () => ({
  useActivityCenter: () => ({
    activities: [],
    activeCount: 0,
    cancelActivity: vi.fn(),
    retryActivity: vi.fn(),
    dismissActivity: vi.fn(),
    getStageTimestamps: vi.fn(() => []),
  }),
}));
vi.mock('../../components/OfflineIndicator', () => ({
  OfflineIndicator: () => <span data-testid="offline-stub">offline</span>,
}));
vi.mock('../../components/activity/ActivitySection', () => ({
  ActivitySection: () => <div data-testid="activity-section" />,
}));

import {
  SidebarFrame,
  sidebarRootClass,
} from '../../components/sidebar/SidebarFrame';
import { LABEL_CLASS } from '../../components/sidebar/RailNavItem';
import {
  NAV_ENTER_DELAY_MS,
  NAV_LEAVE_DELAY_MS,
  useNavRailController,
} from '../../components/sidebar/useNavRailController';
import { isInsideSidebar } from '../../components/sidebar/useSidebarIntents';
import { useShellShortcuts } from '../../hooks/ui/useShellShortcuts';
import { useGraphEscape } from '../../components/RelationshipGraph/useGraphEscape';
import { RailBoundary } from '../RailBoundary';
import { ClassicRail } from '../ClassicRail';
import type { RailRegistry } from '../railRegistry';
import { selectNavRailState, useUIStore } from '../../stores/uiStore';
import { resetShellState } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const registry: RailRegistry = {
  classic: ClassicRail,
  graph: async () => ({ default: () => <div data-testid="graph-rail-stub" /> }),
};

/** The frame as `AppShell` composes it. */
const Shell: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  useShellShortcuts(ref);
  useNavRailController(ref);
  return (
    <>
      <SidebarFrame rootRef={ref}>
        <RailBoundary registry={registry} />
      </SidebarFrame>
      <button type="button" data-testid="content">
        content
      </button>
      <div data-shell-popover="">
        <button type="button" data-testid="popover-item">
          popover
        </button>
      </div>
    </>
  );
};

const renderShell = () =>
  render(
    <MemoryRouter initialEntries={['/contacts']}>
      <Shell />
    </MemoryRouter>,
    // The frame's pin (Story 87.8) has a tooltip; AppShell provides this.
    { wrapper: TooltipProvider }
  );

const sidebar = () => screen.getByTestId('sidebar');
const navLink = (segment: string) =>
  screen.getByTestId(`sidebar-nav-link-${segment}`);
const railState = () => selectNavRailState(useUIStore.getState());

/** `:focus-visible` as the browser would report it for a keyboard focus. */
const mockFocusVisible = (visible: boolean) => {
  const real = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string
  ) {
    if (selector === ':focus-visible') return visible;
    return real.call(this, selector);
  });
};

const pressEscape = (target: Element, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1200,
  });
  resetShellState({ sidebarMode: 'rail' });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetShellState();
});

describe('hover-expanded layout', () => {
  it('shows the expanded panel: 264px, lockup, legacy expanded id, elevated', () => {
    renderShell();
    act(() => useUIStore.setState({ hoverExpanded: true }));

    const root = sidebar();
    expect(root).toHaveAttribute('data-state', 'hover-expanded');
    expect(root).toHaveClass(
      'w-shell-pinned-width',
      'shadow-shell-flyout',
      'rounded-r-shell-lg'
    );
    expect(screen.getByTestId('sidebar-expanded')).toBeInTheDocument();
    expect(
      screen.getByTestId('sidebar-expanded-content-nav-link-contacts')
    ).toBeInTheDocument();
    expect(screen.getByTestId('activity-section')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-brand-mark')).toBeNull();
    expect(screen.getByTestId('sidebar-brand-lockup')).toBeInTheDocument();
  });

  it('elevates only hover-expanded, and not while its width transitions', () => {
    expect(sidebarRootClass('rail', false)).not.toMatch(/shadow/);
    expect(sidebarRootClass('pinned', false)).not.toMatch(/shadow/);
    expect(sidebarRootClass('hover-expanded', true)).not.toMatch(/shadow/);
    expect(sidebarRootClass('hover-expanded', false)).toMatch(
      /shadow-shell-flyout/
    );
  });

  it('exposes the slice’s transitioning as data-sidebar-transitioning', () => {
    renderShell();
    expect(sidebar()).not.toHaveAttribute('data-sidebar-transitioning');
    act(() => useUIStore.setState({ transitioning: true }));
    expect(sidebar()).toHaveAttribute('data-sidebar-transitioning');
  });

  it('transitions only the width, 180ms ease-out, instant under reduced motion', () => {
    renderShell();
    expect(sidebar()).toHaveClass(
      'transition-[width]',
      'duration-180',
      'ease-out',
      'motion-reduce:transition-none'
    );
    // Labels fade and slide over the same 180ms, instant under reduced motion.
    expect(LABEL_CLASS).toContain('duration-180');
    expect(LABEL_CLASS).toContain('motion-reduce:transition-none');
    expect(LABEL_CLASS).toContain(
      'group-data-[state=rail]/sidebar:-translate-x-2'
    );
    expect(LABEL_CLASS).toContain('group-data-[state=rail]/sidebar:opacity-0');
  });
});

describe('pointer intents', () => {
  it('the aside opens after a 150ms rest and closes 300ms after leaving', () => {
    renderShell();
    fireEvent.pointerEnter(sidebar());
    act(() => vi.advanceTimersByTime(NAV_ENTER_DELAY_MS));
    expect(sidebar()).toHaveAttribute('data-state', 'hover-expanded');

    fireEvent.pointerLeave(sidebar());
    act(() => vi.advanceTimersByTime(NAV_LEAVE_DELAY_MS));
    expect(sidebar()).toHaveAttribute('data-state', 'rail');
  });

  it('the left-edge hot-zone is a 6px strip in <body> with the same timer', () => {
    renderShell();
    const hotZone = screen.getByTestId('sidebar-hotzone');
    expect(hotZone.parentElement).toBe(document.body);
    expect(hotZone).toHaveClass('fixed', 'left-0', 'w-shell-edge-hotzone');
    expect(hotZone).toHaveAttribute('aria-hidden', 'true');

    fireEvent.pointerEnter(hotZone);
    act(() => vi.advanceTimersByTime(NAV_ENTER_DELAY_MS - 1));
    expect(railState()).toBe('rail');
    act(() => vi.advanceTimersByTime(1));
    expect(railState()).toBe('hover-expanded');
    fireEvent.pointerLeave(hotZone);
    expect(useUIStore.getState().pointerInside).toBe(false);
  });

  it('a pointerover reports the enter and leave React missed (the element left was replaced)', () => {
    renderShell();
    // No pointerenter arrives (no pointerout from the replaced element); the
    // pointerover on the rail item is the enter.
    fireEvent.pointerOver(navLink('contacts'));
    expect(useUIStore.getState().pointerInside).toBe(true);
    act(() => vi.advanceTimersByTime(NAV_ENTER_DELAY_MS));
    expect(railState()).toBe('hover-expanded');

    // Over the rail itself or the hot-zone: still inside.
    fireEvent.pointerOver(navLink('contacts'));
    fireEvent.pointerOver(screen.getByTestId('sidebar-hotzone'));
    expect(useUIStore.getState().pointerInside).toBe(true);

    // No pointerleave arrives; the next pointerover lands on the content.
    fireEvent.pointerOver(screen.getByTestId('content'));
    expect(useUIStore.getState().pointerInside).toBe(false);
    act(() => vi.advanceTimersByTime(NAV_LEAVE_DELAY_MS));
    expect(railState()).toBe('rail');
  });

  it('a pointer click on an item leaves it open until the leave timer fires', () => {
    renderShell();
    fireEvent.pointerEnter(sidebar());
    act(() => vi.advanceTimersByTime(NAV_ENTER_DELAY_MS));
    mockFocusVisible(false);
    act(() => {
      navLink('companies').focus();
    });
    fireEvent.click(navLink('companies'));
    expect(railState()).toBe('hover-expanded');
    expect(useUIStore.getState().focusLatch).toBe(false);
    fireEvent.pointerLeave(sidebar());
    act(() => vi.advanceTimersByTime(NAV_LEAVE_DELAY_MS));
    expect(railState()).toBe('rail');
  });
});

describe('the hot-zone renders only while it can expand', () => {
  it('is absent while pinned and while expandOnHover is off', () => {
    renderShell();
    expect(screen.getByTestId('sidebar-hotzone')).toBeInTheDocument();
    act(() => useUIStore.setState({ sidebarMode: 'pinned' }));
    expect(screen.queryByTestId('sidebar-hotzone')).toBeNull();
    act(() =>
      useUIStore.setState({ sidebarMode: 'rail', expandOnHover: false })
    );
    expect(screen.queryByTestId('sidebar-hotzone')).toBeNull();
  });

  it('unmounting under the pointer reports a leave', () => {
    renderShell();
    fireEvent.pointerEnter(screen.getByTestId('sidebar-hotzone'));
    expect(useUIStore.getState().pointerInside).toBe(true);
    act(() => useUIStore.setState({ sidebarMode: 'pinned' }));
    expect(useUIStore.getState().pointerInside).toBe(false);
  });
});

describe('focus intents', () => {
  it('an app switch (null relatedTarget, document unfocused) is not a leave', () => {
    renderShell();
    act(() => screen.getByTestId('content').focus());
    mockFocusVisible(true);
    act(() => navLink('contacts').focus());
    expect(useUIStore.getState().focusLatch).toBe(true);
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    fireEvent.focusOut(navLink('contacts'), { relatedTarget: null });
    expect(useUIStore.getState().focusInside).toBe(true);
    expect(railState()).toBe('hover-expanded');
    hasFocus.mockReturnValue(true);
    fireEvent.focusOut(navLink('contacts'), { relatedTarget: null });
    expect(railState()).toBe('rail');
  });

  it('keyboard entry from outside expands at once and latches', () => {
    renderShell();
    act(() => screen.getByTestId('content').focus());
    mockFocusVisible(true);
    act(() => navLink('contacts').focus());
    expect(sidebar()).toHaveAttribute('data-state', 'hover-expanded');
    expect(useUIStore.getState().focusLatch).toBe(true);

    // Moving within keeps it; leaving clears the latch.
    act(() => navLink('companies').focus());
    expect(railState()).toBe('hover-expanded');
    act(() => screen.getByTestId('content').focus());
    expect(railState()).toBe('rail');
  });

  it('focus restored from nowhere (a closing palette) never latches, even :focus-visible', () => {
    renderShell();
    act(() => screen.getByTestId('content').focus());
    // The palette's content unmounted: focus is lost to <body> before the
    // close returns it to the rail item that had it.
    act(() => screen.getByTestId('content').blur());
    mockFocusVisible(true);
    act(() => navLink('contacts').focus());
    expect(useUIStore.getState().focusInside).toBe(true);
    expect(useUIStore.getState().focusLatch).toBe(false);
    expect(railState()).toBe('rail');
  });

  it('a click focus (not :focus-visible) never latches', () => {
    renderShell();
    mockFocusVisible(false);
    act(() => navLink('contacts').focus());
    expect(useUIStore.getState().focusInside).toBe(true);
    expect(railState()).toBe('rail');
  });

  it('focus to and back from a shell popover is neither a leave nor an entry', () => {
    renderShell();
    mockFocusVisible(true);
    act(() => navLink('contacts').focus());
    act(() => useUIStore.getState().escapePressed());
    expect(railState()).toBe('rail');
    act(() => screen.getByTestId('popover-item').focus());
    expect(useUIStore.getState().focusInside).toBe(true);
    act(() => navLink('contacts').focus());
    expect(railState()).toBe('rail');
  });

  it('isInsideSidebar handles non-nodes, the root and popovers', () => {
    const root = document.createElement('aside');
    const child = document.createElement('span');
    root.appendChild(child);
    expect(isInsideSidebar(root, null)).toBe(false);
    expect(isInsideSidebar(root, window)).toBe(false);
    expect(isInsideSidebar(root, child)).toBe(true);
    expect(isInsideSidebar(null, child)).toBe(false);
    const popover = document.createElement('div');
    popover.setAttribute('data-shell-popover', '');
    const text = document.createTextNode('x');
    popover.appendChild(text);
    expect(isInsideSidebar(root, text)).toBe(true);
  });
});

describe('Esc through the shell listener', () => {
  const keyboardOpen = () => {
    renderShell();
    act(() => screen.getByTestId('content').focus());
    mockFocusVisible(true);
    act(() => navLink('contacts').focus());
    expect(railState()).toBe('hover-expanded');
  };

  it('collapses, clears the latch and keeps focus on the item', () => {
    keyboardOpen();
    const event = pressEscape(navLink('contacts'));
    expect(event.defaultPrevented).toBe(true);
    expect(railState()).toBe('rail');
    expect(useUIStore.getState().focusLatch).toBe(false);
    expect(navLink('contacts')).toHaveFocus();
    // The next move within does not re-expand.
    act(() => navLink('companies').focus());
    expect(railState()).toBe('rail');
  });

  it('is ignored when defaultPrevented, with a modifier, or from outside', () => {
    keyboardOpen();
    const prevented = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    act(() => {
      navLink('contacts').dispatchEvent(prevented);
    });
    pressEscape(navLink('contacts'), { shiftKey: true });
    pressEscape(navLink('contacts'), { repeat: true });
    pressEscape(navLink('contacts'), { isComposing: true });
    pressEscape(screen.getByTestId('content'));
    expect(railState()).toBe('hover-expanded');
  });

  it('is ignored with a modal or a layer open', () => {
    keyboardOpen();
    act(() => useUIStore.setState({ modalCount: 1 }));
    pressEscape(navLink('contacts'));
    expect(railState()).toBe('hover-expanded');
    act(() => useUIStore.setState({ modalCount: 0, layerCount: 1 }));
    pressEscape(navLink('contacts'));
    expect(railState()).toBe('hover-expanded');
  });

  it('never collapses pinned', () => {
    renderShell();
    act(() => useUIStore.setState({ sidebarMode: 'pinned' }));
    const event = pressEscape(navLink('contacts'));
    expect(event.defaultPrevented).toBe(false);
    expect(railState()).toBe('pinned');
  });

  it('Graph’s capture handler runs first: a consumed Esc leaves the sidebar open', () => {
    keyboardOpen();
    const clears = {
      clearIsolation: vi.fn(() => true),
      clearFocus: vi.fn(() => false),
      closeNodeDetail: vi.fn(() => false),
    };
    renderHook(() => useGraphEscape(clears));
    pressEscape(navLink('contacts'));
    expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
    expect(railState()).toBe('hover-expanded');

    // Nothing left to clear: the sidebar collapses on the next press.
    clears.clearIsolation.mockReturnValue(false);
    pressEscape(navLink('contacts'));
    expect(railState()).toBe('rail');
  });
});

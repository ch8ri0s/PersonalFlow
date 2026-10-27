// SPDX-License-Identifier: EUPL-1.2
/**
 * PinControl (Story 87.8) — the flyout pin and the top-bar Menu button:
 * `aria-pressed` from the stored intent, names by pressed state, the blocked
 * `aria-disabled` path (reason description and tooltip, activation is a
 * no-op), the pressed glyph treatment, and the inverted shell tooltip
 * (300ms hover delay, immediate on focus, Esc closes, no fade under reduced
 * motion, `aria-hidden` content).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { PinControl, pinControlClass } from '../PinControl';
import { SidebarFrame } from '../SidebarFrame';
import { TopBar } from '../../TopBar';
import { TooltipProvider, INVERTED_TOOLTIP_CLASS } from '../../../ui/Tooltip';
import { useUIStore } from '../../../stores/uiStore';
import { useShellShortcuts } from '../../../hooks/ui/useShellShortcuts';
import { useNavRailController } from '../useNavRailController';

vi.mock('../../../hooks/ui/useShellContext', () => ({
  useShellContext: () => ({ activeNavRoute: '/contacts' }),
}));

const originalElectron = Object.getOwnPropertyDescriptor(window, 'electron');
const setPlatform = (platform: string) =>
  Object.defineProperty(window, 'electron', {
    value: { platform },
    configurable: true,
    writable: true,
  });

const renderPin = (variant: 'pin' | 'menu' = 'pin') =>
  render(
    <TooltipProvider delayDuration={300}>
      <PinControl variant={variant} data-testid="control" />
    </TooltipProvider>
  );

const control = () => screen.getByTestId('control');
const tooltip = () => screen.queryByTestId('control-tooltip');

const setWidth = (width: number, columnOpen = false) =>
  act(() => {
    useUIStore.getState().viewportResized(width);
    useUIStore.setState({ enhancementSidebarOpen: columnOpen });
  });

beforeEach(() => {
  localStorage.clear();
  setPlatform('linux');
  useUIStore.setState({
    sidebarMode: 'rail',
    announcement: null,
    hoverExpanded: false,
    focusLatch: false,
    enhancementSidebarOpen: false,
    viewMode: 'classic',
    modalCount: 0,
    commandPaletteOpen: false,
  });
  useUIStore.getState().viewportResized(1200);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (originalElectron) {
    Object.defineProperty(window, 'electron', originalElectron);
  } else {
    delete (window as { electron?: unknown }).electron;
  }
});

describe('available', () => {
  it.each(['pin', 'menu'] as const)(
    '%s: a pressed toggle named by state that pins, unpins and announces',
    (variant) => {
      renderPin(variant);
      expect(control().tagName).toBe('BUTTON');
      expect(control()).toHaveAttribute('aria-pressed', 'false');
      expect(control()).toHaveAccessibleName('Pin sidebar');
      expect(control()).not.toHaveAttribute('aria-disabled');
      expect(control()).not.toHaveAttribute('aria-describedby');
      expect(control()).toHaveAttribute('aria-keyshortcuts', 'Control+B');

      fireEvent.click(control());
      expect(useUIStore.getState().sidebarMode).toBe('pinned');
      expect(useUIStore.getState().announcement?.key).toBe('sidebar.pinned');
      expect(control()).toHaveAttribute('aria-pressed', 'true');
      expect(control()).toHaveAccessibleName('Unpin sidebar');

      fireEvent.click(control());
      expect(useUIStore.getState().sidebarMode).toBe('rail');
      expect(useUIStore.getState().announcement?.key).toBe('sidebar.unpinned');
    }
  );

  it('pressed: filled glyph in nav-active-bar on nav-active-bg; unpressed: outline', () => {
    renderPin();
    const glyph = () => control().querySelector('svg');
    expect(glyph()).toHaveAttribute('data-glyph', 'outline');
    expect(control()).not.toHaveClass('bg-shell-nav-active-bg');
    fireEvent.click(control());
    expect(glyph()).toHaveAttribute('data-glyph', 'filled');
    expect(glyph()).toHaveAttribute('fill', 'currentColor');
    expect(control()).toHaveClass(
      'bg-shell-nav-active-bg',
      'text-shell-nav-active-bar'
    );
  });

  it('sizes: the pin is 26px, the Menu button 32px', () => {
    expect(pinControlClass('pin', false, true)).toContain('size-shell-pin');
    expect(pinControlClass('menu', false, true)).toContain(
      'size-shell-topbar-icon'
    );
  });

  it('labels the shortcut ⌘ on macOS', () => {
    setPlatform('darwin');
    renderPin();
    expect(control()).toHaveAttribute('aria-keyshortcuts', 'Meta+B');
  });
});

describe('blocked', () => {
  it.each([
    [1023, false, 'Window too narrow to pin'],
    [1200, true, 'Close the LinkedIn column to pin'],
    [1023, true, 'Window too narrow to pin'],
  ] as const)(
    'at %ipx (column open=%s): aria-disabled, described "%s", click is a no-op',
    (width, columnOpen, reason) => {
      setWidth(width, columnOpen);
      const toggle = vi.spyOn(useUIStore.getState(), 'togglePinned');
      renderPin();
      expect(control()).toHaveAttribute('aria-disabled', 'true');
      expect(control()).not.toBeDisabled();
      expect(control()).toHaveClass('opacity-50');
      expect(control()).toHaveAccessibleName('Pin sidebar');
      expect(control()).toHaveAccessibleDescription(reason);

      fireEvent.click(control());
      expect(toggle).not.toHaveBeenCalled();
      expect(useUIStore.getState().sidebarMode).toBe('rail');
      expect(useUIStore.getState().announcement).toBeNull();
    }
  );

  it('a withheld pinned still reads pressed and "Unpin sidebar"', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    setWidth(1023);
    renderPin('menu');
    expect(control()).toHaveAttribute('aria-pressed', 'true');
    expect(control()).toHaveAccessibleName('Unpin sidebar');
  });

  it('is still focusable, and its tooltip shows the reason', () => {
    setWidth(1023);
    renderPin();
    act(() => control().focus());
    expect(control()).toHaveFocus();
    expect(tooltip()).toHaveTextContent('Window too narrow to pin');
  });

  it('closing the column makes it available again', () => {
    setWidth(1200, true);
    renderPin();
    expect(control()).toHaveAttribute('aria-disabled', 'true');
    setWidth(1200, false);
    expect(control()).not.toHaveAttribute('aria-disabled');
  });
});

describe('the inverted shell tooltip', () => {
  it('opens after 300ms of hover, not at 299ms', () => {
    vi.useFakeTimers();
    renderPin();
    fireEvent.pointerMove(control());
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(tooltip()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(tooltip()).toBeInTheDocument();
  });

  it('opens at once on focus with the name and the kbd hint; Esc closes it', () => {
    renderPin();
    act(() => control().focus());
    const content = tooltip();
    expect(content).toHaveTextContent('Pin sidebar');
    expect(content?.querySelector('kbd')).toHaveTextContent('Ctrl+B');
    expect(content?.querySelector('kbd')).toHaveClass('opacity-70');
    expect(content).toHaveAttribute('aria-hidden', 'true');
    expect(content).toHaveAttribute('data-variant', 'inverted');
    expect(content).toHaveClass(
      'bg-shell-tooltip-bg',
      'text-shell-tooltip-fg',
      'rounded-shell-sm'
    );

    const esc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      control().dispatchEvent(esc);
    });
    expect(esc.defaultPrevented).toBe(true);
    expect(tooltip()).toBeNull();
  });

  it('closes on pointer leave', () => {
    vi.useFakeTimers();
    renderPin();
    fireEvent.pointerMove(control());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(tooltip()).toBeInTheDocument();
    // Radix keeps a grace area toward the content; moving away closes it.
    fireEvent.pointerLeave(control(), { clientX: 0, clientY: 0 });
    fireEvent.pointerMove(document, { clientX: 500, clientY: 500 });
    expect(tooltip()).toBeNull();
  });

  it('unlinks the aria-hidden tooltip from aria-describedby while open', () => {
    renderPin();
    act(() => control().focus());
    expect(tooltip()).toBeInTheDocument();
    expect(control()).not.toHaveAttribute('aria-describedby');
  });

  it('blocked and open, the description is the reason alone', () => {
    setWidth(1023);
    renderPin();
    act(() => control().focus());
    expect(tooltip()).toBeInTheDocument();
    const ids = control().getAttribute('aria-describedby')?.split(' ');
    expect(ids).toHaveLength(1);
    expect(control()).toHaveAccessibleDescription('Window too narrow to pin');
  });

  it('closes on blur', () => {
    renderPin();
    act(() => control().focus());
    expect(tooltip()).toBeInTheDocument();
    act(() => control().blur());
    expect(tooltip()).toBeNull();
  });

  it('places the pin tooltip to the right (10px), the Menu tooltip below', () => {
    const { unmount } = renderPin('pin');
    act(() => control().focus());
    expect(tooltip()).toHaveAttribute('data-side', 'right');
    unmount();
    renderPin('menu');
    act(() => control().focus());
    expect(tooltip()).toHaveAttribute('data-side', 'bottom');
  });

  it('fades 120ms only when motion is allowed; no shadow', () => {
    // Every animation class is behind `motion-safe:`, so under
    // `prefers-reduced-motion: reduce` it appears and disappears at once.
    const classes = INVERTED_TOOLTIP_CLASS.split(' ');
    const animations = classes.filter((name) => name.includes('animate'));
    expect(animations.length).toBeGreaterThan(0);
    for (const name of animations) expect(name).toMatch(/^motion-safe:/);
    expect(classes.some((name) => name.startsWith('shadow'))).toBe(false);
  });
});

describe('Esc order (decision 1)', () => {
  const Shell: React.FC = () => {
    const ref = React.useRef<HTMLElement>(null);
    useShellShortcuts(ref);
    useNavRailController(ref);
    return (
      <TooltipProvider>
        <SidebarFrame rootRef={ref}>
          <div />
        </SidebarFrame>
      </TooltipProvider>
    );
  };

  const escape = (target: Element) => {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  };

  it('the 1st Esc closes the pin tooltip only; the 2nd collapses', () => {
    useUIStore.setState({ hoverExpanded: true, escapeSeq: 0 });
    render(<Shell />);
    const pin = screen.getByTestId('sidebar-pin');
    act(() => pin.focus());
    expect(screen.getByTestId('sidebar-pin-tooltip')).toBeInTheDocument();

    escape(pin);
    expect(screen.queryByTestId('sidebar-pin-tooltip')).toBeNull();
    expect(useUIStore.getState().escapeSeq).toBe(0);

    escape(pin);
    expect(useUIStore.getState().escapeSeq).toBe(1);
  });

  it('collapsing under a focused pin moves focus to the nav’s tab stop', () => {
    render(<Shell />);
    act(() => useUIStore.setState({ hoverExpanded: true }));
    const pin = screen.getByTestId('sidebar-pin');
    act(() => pin.focus());
    expect(pin).toHaveFocus();

    act(() => useUIStore.setState({ hoverExpanded: false, focusLatch: false }));
    expect(pin.style.visibility).toBe('hidden');
    // The roving set's only stop (here footer Settings, a button at 0).
    const stop = Array.from(
      document.querySelectorAll<HTMLElement>('[data-rail-item]')
    ).find((item) => item.tabIndex === 0);
    expect(stop).toBeDefined();
    expect(stop).toHaveFocus();
  });

  it('unpinning with the pointer inside goes to hover-expanded', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    render(<Shell />);
    act(() => useUIStore.getState().pointerEntered());
    fireEvent.click(screen.getByTestId('sidebar-pin'));
    expect(useUIStore.getState().sidebarMode).toBe('rail');
    expect(screen.getByTestId('sidebar')).toHaveAttribute(
      'data-state',
      'hover-expanded'
    );
  });

  it('pinning from hover-expanded drops the elevation, the width unchanged', () => {
    render(<Shell />);
    act(() =>
      useUIStore.setState({ hoverExpanded: true, transitioning: false })
    );
    const frame = screen.getByTestId('sidebar');
    expect(frame).toHaveAttribute('data-state', 'hover-expanded');
    expect(frame).toHaveClass(
      'w-shell-pinned-width',
      'shadow-shell-flyout',
      'rounded-r-shell-lg'
    );

    fireEvent.click(screen.getByTestId('sidebar-pin'));
    expect(frame).toHaveAttribute('data-state', 'pinned');
    expect(frame).toHaveClass('w-shell-pinned-width');
    expect(frame).not.toHaveClass('shadow-shell-flyout');
    expect(frame).not.toHaveClass('rounded-r-shell-lg');
    expect(frame).not.toHaveAttribute('data-sidebar-transitioning');
  });
});

describe('placement in the shell', () => {
  it('passes the caller style through (the top bar’s no-drag region)', () => {
    // happy-dom drops `-webkit-app-region`, so a standard property stands in.
    render(
      <TooltipProvider>
        <PinControl variant="menu" data-testid="control" style={{ top: 3 }} />
      </TooltipProvider>
    );
    expect(control().style.top).toBe('3px');
  });

  it('the flyout pin stays mounted, hidden on the rail', () => {
    render(
      <TooltipProvider>
        <SidebarFrame>
          <div />
        </SidebarFrame>
      </TooltipProvider>
    );
    const pin = screen.getByTestId('sidebar-pin');
    expect(pin.style.visibility).toBe('hidden');
    act(() => useUIStore.setState({ hoverExpanded: true }));
    expect(screen.getByTestId('sidebar-pin')).toBe(pin);
    expect(pin.style.visibility).toBe('');
    fireEvent.click(pin);
    expect(screen.getByTestId('sidebar')).toHaveAttribute(
      'data-state',
      'pinned'
    );
    expect(screen.getByTestId('sidebar-pin')).toBe(pin);
  });

  it('top-bar tooltips are inverted, below and aria-hidden (they repeat the name)', () => {
    render(
      <TooltipProvider>
        <TopBar
          themeMode="light"
          setThemeMode={vi.fn()}
          onToggleAiAssistant={vi.fn()}
        />
      </TooltipProvider>
    );
    const openTooltipOf = (testId: string) => {
      const trigger = screen.getByTestId(testId);
      act(() => trigger.focus());
      const content = document.querySelector('[role="tooltip"]');
      expect(content).not.toBeNull();
      return { trigger, content: content as HTMLElement };
    };

    const bell = openTooltipOf('topbar-notifications');
    expect(bell.content).toHaveAttribute('data-variant', 'inverted');
    expect(bell.content).toHaveAttribute('data-side', 'bottom');
    expect(bell.content).toHaveAttribute('aria-hidden', 'true');
    expect(bell.trigger).not.toHaveAttribute('aria-describedby');
    act(() => bell.trigger.blur());

    const ai = openTooltipOf('topbar-ai-toggle');
    expect(ai.content).toHaveAttribute('data-variant', 'inverted');
    expect(ai.content).toHaveAttribute('data-side', 'bottom');
    // Story 87.9: the name plus the ⇧⌘A / Ctrl+Shift+A kbd.
    expect(ai.content).toHaveAttribute('aria-hidden', 'true');
    expect(ai.content).toHaveTextContent('AI AssistantCtrl+Shift+A');
    expect(ai.trigger).not.toHaveAttribute('aria-describedby');
  });

  it.each([
    ['darwin', 'ml-shell-traffic-light-clearance'],
    ['win32', 'ml-shell-topbar-edge'],
  ])('the Menu button on %s sits at %s', (platform, left) => {
    setPlatform(platform);
    render(
      <TooltipProvider>
        <TopBar themeMode="light" setThemeMode={vi.fn()} />
      </TooltipProvider>
    );
    const menu = screen.getByTestId('sidebar-toggle-btn');
    expect(menu).toHaveClass(left, 'size-shell-topbar-icon');
    expect(menu).toHaveAccessibleName('Pin sidebar');
  });
});

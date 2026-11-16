// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBar (Story 87.9) — the `<header>` banner and its three zones, the
 * command pill (opens the palette like ⌘K, legacy alias, kbd chip), the
 * macOS-only drag region, the icon buttons' tooltips and names, the AI
 * toggle's `aria-pressed`, and the DOM (= Tab) order of the bar.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

import { TopBar } from '../TopBar';
import { CommandPill, COMMAND_PILL_CLASS } from '../CommandPill';
import { TooltipProvider } from '../../../ui/Tooltip';
import { noDragStyle, topBarDragStyle } from '../topBarStyles';
import { useUIStore } from '../../../stores/uiStore';

const originalElectron = Object.getOwnPropertyDescriptor(window, 'electron');
const setPlatform = (platform: string) =>
  Object.defineProperty(window, 'electron', {
    value: { platform },
    configurable: true,
    writable: true,
  });

const renderBar = (props: Partial<React.ComponentProps<typeof TopBar>> = {}) =>
  render(
    <TooltipProvider>
      <TopBar
        themeMode="light"
        setThemeMode={vi.fn()}
        onToggleAiAssistant={vi.fn()}
        onViewModeChange={vi.fn()}
        {...props}
      />
    </TooltipProvider>
  );

beforeEach(() => {
  setPlatform('linux');
  useUIStore.setState({
    sidebarMode: 'rail',
    commandPaletteOpen: false,
    enhancementSidebarOpen: false,
    modalCount: 0,
  });
  useUIStore.getState().viewportResized(1440);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalElectron) {
    Object.defineProperty(window, 'electron', originalElectron);
  } else {
    delete (window as { electron?: unknown }).electron;
  }
});

describe('the header', () => {
  it('is the banner landmark, 52px on the top-bar tone, a dark-only bottom border', () => {
    renderBar();
    const header = screen.getByRole('banner');
    expect(header).toBe(screen.getByTestId('topbar-container'));
    expect(header.tagName).toBe('HEADER');
    expect(header).toHaveClass(
      'h-shell-topbar-height',
      'bg-shell-topbar-bg',
      'dark:border-b',
      'dark:border-shell-sidebar-border'
    );
    expect(header.className).not.toMatch(/(^|\s)border-b(\s|$)/);
    expect(header.className).not.toMatch(/\bpl-28\b/);
  });

  it('centres the pill + toggle cluster between equal side tracks', () => {
    renderBar();
    const header = screen.getByRole('banner');
    expect(header).toHaveClass(
      'grid',
      'grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]'
    );
    const centre = screen.getByTestId('topbar-centre');
    expect(centre).toHaveClass(
      'gap-shell-topbar-cluster-gap',
      'min-w-0',
      'justify-center'
    );
    const [pill, toggle] = Array.from(centre.children);
    expect(pill).toBe(screen.getByTestId('topbar-command-pill'));
    expect(toggle).toBe(screen.getByTestId('view-mode-toggle'));
    // The pill shrinks first; the toggle never does.
    expect(pill).toHaveClass('min-w-0', 'shrink', 'max-w-shell-pill-max-width');
    expect(toggle).toHaveClass('shrink-0');
    expect(screen.getByTestId('topbar-actions')).toHaveClass(
      'gap-shell-topbar-actions-gap'
    );
    expect(screen.getByTestId('topbar-actions').parentElement).toHaveClass(
      'pr-shell-topbar-edge'
    );
  });

  it('orders its controls Menu → pill → toggle → theme → notifications → AI', () => {
    renderBar();
    const order = Array.from(
      screen
        .getByRole('banner')
        .querySelectorAll<HTMLElement>('button[data-testid]')
    )
      .filter((button) => button.tabIndex === 0)
      .map((button) => button.dataset.testid);
    expect(order).toEqual([
      'sidebar-toggle-btn',
      'topbar-command-pill',
      'view-mode-classic',
      'topbar-theme-toggle',
      'topbar-notifications',
      'topbar-ai-toggle',
    ]);
  });

  it('shows the pill in Graph mode too', () => {
    renderBar({ viewMode: 'graph' });
    expect(screen.getByTestId('topbar-command-pill')).toBeInTheDocument();
    expect(screen.getByTestId('view-mode-graph')).toHaveAttribute(
      'tabindex',
      '0'
    );
  });
});

describe('platform', () => {
  it('darwin: the bar drags, every control opts out, the Menu button clears the traffic lights', () => {
    setPlatform('darwin');
    renderBar();
    // happy-dom drops `-webkit-app-region`, so the styles are read from the
    // helpers every control spreads.
    expect(topBarDragStyle()).toEqual({ WebkitAppRegion: 'drag' });
    expect(noDragStyle()).toEqual({ WebkitAppRegion: 'no-drag' });
    expect(screen.getByRole('banner')).toHaveAttribute('data-drag-region');
    expect(screen.getByTestId('sidebar-toggle-btn')).toHaveClass(
      'ml-shell-traffic-light-clearance'
    );
    expect(screen.getByTestId('topbar-command-pill')).toHaveTextContent('⌘K');
  });

  it('linux: no drag region at all, the Menu button 16px from the edge', () => {
    renderBar();
    expect(topBarDragStyle()).toBeUndefined();
    expect(noDragStyle()).toBeUndefined();
    const header = screen.getByRole('banner');
    expect(header.getAttribute('style') ?? '').not.toMatch(/app-region/i);
    expect(header).not.toHaveAttribute('data-drag-region');
    for (const element of header.querySelectorAll<HTMLElement>('*')) {
      expect(element.getAttribute('style') ?? '').not.toMatch(/app-region/i);
    }
    expect(screen.getByTestId('sidebar-toggle-btn')).toHaveClass(
      'ml-shell-topbar-edge'
    );
    expect(screen.getByTestId('topbar-command-pill')).toHaveTextContent(
      'Ctrl+K'
    );
  });
});

describe('the command pill', () => {
  it('is a named 36px button with the visible text and an aria-hidden kbd chip', () => {
    render(<CommandPill />);
    const pill = screen.getByTestId('topbar-command-pill');
    expect(pill.tagName).toBe('BUTTON');
    expect(pill).toHaveAttribute('type', 'button');
    expect(pill).toHaveAccessibleName('Open command palette');
    expect(pill).toHaveTextContent('Search or create…');
    expect(pill).toHaveClass(
      'h-shell-pill-height',
      'bg-shell-pill-bg',
      'border-shell-pill-border',
      'hover:bg-shell-toggle-track',
      'hover:text-shell-nav-fg'
    );
    // The global 2px :focus-visible outline applies: nothing overrides it.
    expect(pill.className).not.toMatch(/outline-none|focus-visible:ring/);
    expect(pill).toHaveAttribute('aria-keyshortcuts', 'Control+K');
    // Size and colour both survive the cn merge.
    expect(COMMAND_PILL_CLASS.split(' ')).toEqual(
      expect.arrayContaining([
        'text-shell-pill-text',
        'text-shell-nav-fg-muted',
      ])
    );
    const kbd = pill.querySelector('kbd');
    expect(kbd).toHaveAttribute('aria-hidden', 'true');
    expect(kbd).toHaveTextContent('Ctrl+K');
    expect(pill).not.toHaveAttribute('title');
  });

  it('keeps the legacy trigger id as a hidden inert first child', () => {
    render(<CommandPill />);
    const pill = screen.getByTestId('topbar-command-pill');
    const legacy = screen.getByTestId('content-command-palette-trigger');
    expect(pill.firstElementChild).toBe(legacy);
    expect(legacy).toHaveAttribute('hidden');
    expect(legacy).toHaveAttribute('inert');
  });

  it('opens the palette on click, like ⌘K', () => {
    render(<CommandPill />);
    fireEvent.click(screen.getByTestId('topbar-command-pill'));
    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
  });

  it('opens the palette on Enter, like ⌘K', async () => {
    const user = userEvent.setup();
    render(<CommandPill />);
    screen.getByTestId('topbar-command-pill').focus();
    await user.keyboard('{Enter}');
    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
  });
});

describe('the icon buttons', () => {
  const openTooltipOf = (testId: string) => {
    const trigger = screen.getByTestId(testId);
    act(() => trigger.focus());
    const content = screen.getByTestId(`${testId}-tooltip`);
    return { trigger, content };
  };

  it.each([
    ['topbar-theme-toggle', 'Toggle theme'],
    ['topbar-notifications', 'Notifications'],
    ['topbar-ai-toggle', 'AI Assistant'],
  ])(
    '%s is a 32px ghost button named "%s" with an inverted tooltip below',
    (testId, name) => {
      renderBar();
      const { trigger, content } = openTooltipOf(testId);
      expect(trigger).toHaveAccessibleName(name);
      expect(trigger).toHaveClass(
        'size-shell-topbar-icon',
        'text-shell-nav-fg-muted',
        'hover:bg-shell-nav-hover-bg'
      );
      expect(trigger.className).not.toMatch(/outline-none|focus-visible:ring/);
      expect(trigger).not.toHaveAttribute('title');
      expect(content).toHaveAttribute('data-variant', 'inverted');
      expect(content).toHaveAttribute('data-side', 'bottom');
      expect(content).toHaveAttribute('aria-hidden', 'true');
      expect(content).toHaveTextContent(name);
    }
  );

  it('the AI toggle tooltip carries the ⇧⌘A kbd on macOS', () => {
    setPlatform('darwin');
    renderBar();
    const { trigger, content } = openTooltipOf('topbar-ai-toggle');
    expect(within(content).getByText('⇧⌘A').tagName).toBe('KBD');
    expect(trigger).toHaveAttribute('aria-keyshortcuts', 'Meta+Shift+A');
  });

  it('the AI toggle is aria-pressed by the panel state and calls its handler', () => {
    const onToggle = vi.fn();
    const { rerender } = renderBar({ onToggleAiAssistant: onToggle });
    const toggle = screen.getByTestId('topbar-ai-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+A');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <TooltipProvider>
        <TopBar
          themeMode="light"
          setThemeMode={vi.fn()}
          onToggleAiAssistant={onToggle}
          aiAssistantOpen
        />
      </TooltipProvider>
    );
    expect(screen.getByTestId('topbar-ai-toggle')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('forwards the AI toggle ref so the chat panel can return focus', () => {
    const ref = React.createRef<HTMLButtonElement>();
    renderBar({ aiToggleRef: ref });
    expect(ref.current).toBe(screen.getByTestId('topbar-ai-toggle'));
  });

  it('the theme menu still sets the theme', () => {
    const setThemeMode = vi.fn();
    renderBar({ setThemeMode, themeMode: 'dark' });
    const trigger = screen.getByTestId('topbar-theme-toggle');
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId('topbar-theme-system'));
    expect(setThemeMode).toHaveBeenCalledWith('system');
  });

  it('renders no AI toggle without a handler', () => {
    renderBar({ onToggleAiAssistant: undefined });
    expect(screen.queryByTestId('topbar-ai-toggle')).not.toBeInTheDocument();
  });
});

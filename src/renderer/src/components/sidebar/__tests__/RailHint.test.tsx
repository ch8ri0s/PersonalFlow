// SPDX-License-Identifier: EUPL-1.2
/**
 * RailHint (Story 87.11) — the one-time first-run hint: the first-mount gate
 * (seen, `__E2E__`, pinned, hover-expanded, expandOnHover off, Graph mode),
 * waiting for the lazy rail items, the anchor and content, and every
 * dismissal (hover-expand, pin, Esc, 8s) through `dismissHint()`.
 */
import React, { createRef } from 'react';
import type { RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import i18n from 'i18next';

import {
  HintLine,
  RailHint,
  RAIL_HINT_TIMEOUT_MS,
  RAIL_HINT_MIN_WIDTH,
  RAIL_HINT_VIEWPORT_MARGIN,
  isRailHintEligible,
} from '../RailHint';
import { SidebarFrame } from '../SidebarFrame';
import { useUIStore } from '../../../stores/uiStore';
import { INVERTED_TOOLTIP_CLASS, TooltipProvider } from '../../../ui/Tooltip';

vi.mock('../../../hooks/ui/useShellContext', () => ({
  useShellContext: () => ({ activeNavRoute: '/dashboard' }),
}));

const SEEN_KEY = 'personalflow:railHintSeen';
const originalElectron = Object.getOwnPropertyDescriptor(window, 'electron');

const setPlatform = (platform: string) =>
  Object.defineProperty(window, 'electron', {
    value: { platform },
    configurable: true,
    writable: true,
  });

/** A stand-in sidebar root; `withItem` renders the first rail item now. */
const Harness: React.FC<{
  rootRef: RefObject<HTMLDivElement | null>;
  withItem?: boolean;
  itemDescribedBy?: string;
}> = ({ rootRef, withItem = true, itemDescribedBy }) => (
  <>
    <div ref={rootRef} data-testid="root">
      {withItem && (
        <a
          href="#dashboard"
          data-rail-item=""
          aria-describedby={itemDescribedBy}
        >
          Dashboard
        </a>
      )}
    </div>
    <RailHint rootRef={rootRef} />
  </>
);

const renderHint = (withItem = true) => {
  const rootRef = createRef<HTMLDivElement>();
  const utils = render(<Harness rootRef={rootRef} withItem={withItem} />);
  return { ...utils, rootRef };
};

const hint = () => screen.queryByTestId('rail-hint');

let hasFocus: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  localStorage.clear();
  setPlatform('linux');
  delete window.__E2E__;
  useUIStore.setState({
    railHintSeen: false,
    sidebarMode: 'rail',
    expandOnHover: true,
    viewMode: 'classic',
    hoverExpanded: false,
    focusLatch: false,
    viewportNarrow: false,
    viewportCompact: false,
    enhancementSidebarOpen: false,
    modalCount: 0,
    layerCount: 0,
    commandPaletteOpen: false,
  });
});

afterEach(() => {
  hasFocus.mockRestore();
  vi.useRealTimers();
  delete window.__E2E__;
  if (originalElectron) {
    Object.defineProperty(window, 'electron', originalElectron);
  }
  localStorage.clear();
});

describe('RailHint', () => {
  describe('shows', () => {
    it('beside the first rail item with the platform shortcut', () => {
      renderHint();

      const element = hint();
      expect(element).toBeInTheDocument();
      expect(element).toHaveAttribute('role', 'tooltip');
      expect(element).toHaveTextContent(
        'Hover the rail for labels · Pin with Ctrl+B'
      );
      expect(element?.querySelector('kbd')).toHaveTextContent('Ctrl+B');
      expect(element).toHaveClass(...INVERTED_TOOLTIP_CLASS.split(' '));
      // happy-dom rects are 0: the anchor is the item's right edge + 10px.
      expect(element?.style.left).toBe('10px');
      expect(element).toHaveClass('fixed');
      expect(localStorage.getItem(SEEN_KEY)).toBeNull();
      expect(useUIStore.getState().railHintSeen).toBe(false);
    });

    it('reads ⌘B on macOS', () => {
      setPlatform('darwin');
      renderHint();

      expect(hint()?.querySelector('kbd')).toHaveTextContent('⌘B');
    });

    it('waits for the lazy rail items', async () => {
      const { rootRef } = renderHint(false);
      expect(hint()).toBeNull();

      await act(async () => {
        const item = document.createElement('a');
        item.setAttribute('data-rail-item', '');
        rootRef.current?.appendChild(item);
        await Promise.resolve();
      });

      expect(hint()).toBeInTheDocument();
    });

    it('is mounted once by SidebarFrame', () => {
      render(
        <TooltipProvider>
          <SidebarFrame>
            <a href="#dashboard" data-rail-item="">
              Dashboard
            </a>
          </SidebarFrame>
        </TooltipProvider>
      );

      expect(screen.getAllByTestId('rail-hint')).toHaveLength(1);
    });
  });

  describe('the first-mount gate', () => {
    it.each([
      ['already seen', () => useUIStore.setState({ railHintSeen: true })],
      [
        'an e2e session',
        () => {
          window.__E2E__ = true;
        },
      ],
      ['pinned', () => useUIStore.setState({ sidebarMode: 'pinned' })],
      ['hover-expanded', () => useUIStore.setState({ hoverExpanded: true })],
      [
        'expandOnHover off',
        () => useUIStore.setState({ expandOnHover: false }),
      ],
      ['Graph mode', () => useUIStore.setState({ viewMode: 'graph' })],
    ])('%s: never shows and writes railHintSeen', (_label, arrange) => {
      arrange();
      renderHint();

      expect(hint()).toBeNull();
      expect(useUIStore.getState().railHintSeen).toBe(true);
      expect(isRailHintEligible(useUIStore.getState())).toBe(false);
    });

    it('does not rewrite an already-seen hint', () => {
      useUIStore.setState({ railHintSeen: true });
      renderHint();

      expect(localStorage.getItem(SEEN_KEY)).toBeNull();
    });

    it('evaluates once: a later pass of the gate does not show it', () => {
      useUIStore.setState({ sidebarMode: 'pinned' });
      renderHint();
      act(() => useUIStore.setState({ sidebarMode: 'rail' }));

      expect(hint()).toBeNull();
    });

    it('a pinned state the narrow window withholds still shows it', () => {
      useUIStore.setState({ sidebarMode: 'pinned', viewportNarrow: true });
      renderHint();

      expect(hint()).toBeInTheDocument();
    });
  });

  describe('dismisses for good', () => {
    const expectDismissed = () => {
      expect(hint()).toBeNull();
      expect(useUIStore.getState().railHintSeen).toBe(true);
      expect(localStorage.getItem(SEEN_KEY)).toBe('true');
    };

    it('on hover-expand', () => {
      renderHint();
      act(() => useUIStore.setState({ hoverExpanded: true }));
      expectDismissed();

      act(() => useUIStore.setState({ hoverExpanded: false }));
      expect(hint()).toBeNull();
    });

    it('on pin', () => {
      renderHint();
      act(() => useUIStore.getState().togglePinned());
      expectDismissed();

      act(() => useUIStore.getState().togglePinned());
      expect(hint()).toBeNull();
    });

    it('on a switch to Graph mode', () => {
      renderHint();
      act(() => useUIStore.setState({ viewMode: 'graph' }));
      expectDismissed();
    });

    it('on Esc', () => {
      renderHint();
      fireEvent.keyDown(window, { key: 'Escape' });
      expectDismissed();
    });

    it('ignores an Esc something else already handled', () => {
      renderHint();
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        cancelable: true,
      });
      event.preventDefault();
      act(() => {
        window.dispatchEvent(event);
      });

      expect(hint()).toBeInTheDocument();
      expect(useUIStore.getState().railHintSeen).toBe(false);
    });

    it.each([
      ['a modal', { modalCount: 1 }],
      ['the command palette', { commandPaletteOpen: true }],
      ['a layer', { layerCount: 1 }],
    ])('ignores Esc while %s is open', (_label, open) => {
      renderHint();
      act(() => useUIStore.setState(open));
      fireEvent.keyDown(window, { key: 'Escape' });

      expect(hint()).toBeInTheDocument();
    });

    it('ignores other keys', () => {
      renderHint();
      fireEvent.keyDown(window, { key: 'Enter' });

      expect(hint()).toBeInTheDocument();
    });

    it('after 8s — not at 7999ms', () => {
      renderHint();

      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS - 1));
      expect(hint()).toBeInTheDocument();
      expect(useUIStore.getState().railHintSeen).toBe(false);

      act(() => vi.advanceTimersByTime(1));
      expectDismissed();
    });

    it('counts the 8s from when it shows, not from mount', async () => {
      const { rootRef } = renderHint(false);
      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS));
      expect(useUIStore.getState().railHintSeen).toBe(false);

      await act(async () => {
        const item = document.createElement('a');
        item.setAttribute('data-rail-item', '');
        rootRef.current?.appendChild(item);
        await Promise.resolve();
      });
      expect(hint()).toBeInTheDocument();

      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS));
      expectDismissed();
    });
  });

  describe('review fixes', () => {
    const expectDismissed = () => {
      expect(hint()).toBeNull();
      expect(useUIStore.getState().railHintSeen).toBe(true);
    };

    it('an Esc that closes a modal does not dismiss it', () => {
      renderHint();
      act(() => useUIStore.setState({ modalCount: 1 }));
      // The modal's own Esc handler (before the window's bubble phase)
      // closes it, so the count is already 0 when the bubble listener runs.
      const closeModal = (event: KeyboardEvent) => {
        if (event.key === 'Escape') useUIStore.setState({ modalCount: 0 });
      };
      document.addEventListener('keydown', closeModal);
      fireEvent.keyDown(document.body, { key: 'Escape' });
      document.removeEventListener('keydown', closeModal);

      expect(hint()).toBeInTheDocument();
      expect(useUIStore.getState().railHintSeen).toBe(false);

      // The next Esc, with nothing open, dismisses it.
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expectDismissed();
    });

    it('dismisses when expandOnHover turns off while shown', () => {
      renderHint();
      act(() => useUIStore.getState().setExpandOnHover(false));
      expectDismissed();
    });

    it('re-measures the anchor on sidebar scroll and window resize', () => {
      const { rootRef } = renderHint();
      const item =
        rootRef.current!.querySelector<HTMLElement>('[data-rail-item]')!;
      const rect = (top: number, right: number) =>
        vi.spyOn(item, 'getBoundingClientRect').mockReturnValue({
          top,
          right,
          height: 40,
          bottom: top + 40,
          left: right - 40,
          width: 40,
          x: right - 40,
          y: top,
          toJSON: () => ({}),
        });

      rect(100, 52);
      fireEvent.scroll(rootRef.current!);
      expect(hint()?.style.top).toBe('120px');
      expect(hint()?.style.left).toBe('62px');

      rect(200, 52);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      expect(hint()?.style.top).toBe('220px');
    });

    it('retries when the root is not attached yet', () => {
      const rootRef: { current: HTMLDivElement | null } = { current: null };
      render(<RailHint rootRef={rootRef} />);
      expect(hint()).toBeNull();

      const root = document.createElement('div');
      const item = document.createElement('a');
      item.setAttribute('data-rail-item', '');
      root.appendChild(item);
      document.body.appendChild(root);
      rootRef.current = root;
      act(() => vi.advanceTimersByTime(50));

      expect(hint()).toBeInTheDocument();
      root.remove();
    });

    it('starts the 8s only once the window is focused', () => {
      hasFocus.mockReturnValue(false);
      renderHint();
      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS * 2));
      expect(hint()).toBeInTheDocument();

      hasFocus.mockReturnValue(true);
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS - 1));
      expect(hint()).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expectDismissed();
    });

    it('starts the 8s only once the document is visible', () => {
      const visibility = vi
        .spyOn(document, 'visibilityState', 'get')
        .mockReturnValue('hidden');
      renderHint();
      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS * 2));
      expect(hint()).toBeInTheDocument();

      visibility.mockReturnValue('visible');
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS));
      expectDismissed();
      visibility.mockRestore();
    });

    it('describes the first rail item while shown, and unlinks on dismiss', () => {
      const rootRef = createRef<HTMLDivElement>();
      render(<Harness rootRef={rootRef} itemDescribedBy="badge" />);
      const item = rootRef.current!.querySelector('[data-rail-item]')!;
      const id = hint()!.id;

      expect(id).not.toBe('');
      expect(item.getAttribute('aria-describedby')).toBe(`badge ${id}`);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(item.getAttribute('aria-describedby')).toBe('badge');
    });

    it('removes aria-describedby it added when the item had none', () => {
      const { rootRef } = renderHint();
      const item = rootRef.current!.querySelector('[data-rail-item]')!;
      expect(item).toHaveAttribute('aria-describedby', hint()!.id);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(item).not.toHaveAttribute('aria-describedby');
    });

    it('stays inside the viewport and may wrap', () => {
      const { rootRef } = renderHint();
      const item =
        rootRef.current!.querySelector<HTMLElement>('[data-rail-item]')!;
      vi.spyOn(item, 'getBoundingClientRect').mockReturnValue({
        top: window.innerHeight + 100,
        right: window.innerWidth + 100,
        height: 40,
        bottom: 0,
        left: 0,
        width: 40,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      const style = hint()!.style;
      const margin = RAIL_HINT_VIEWPORT_MARGIN;

      expect(style.left).toBe(
        `${window.innerWidth - margin - RAIL_HINT_MIN_WIDTH}px`
      );
      expect(style.top).toBe(`${window.innerHeight - margin}px`);
      expect(hint()).toHaveClass('whitespace-normal');
      expect(style.maxWidth).toBe(`${RAIL_HINT_MIN_WIDTH}px`);
    });

    it('a translation without {{shortcut}} still shows the kbd once', () => {
      const original = i18n.t('sidebar.firstRunHint');
      i18n.addResource('en', 'translation', 'sidebar.firstRunHint', 'Hover');
      try {
        const { container } = render(<HintLine />);
        expect(container.querySelectorAll('kbd')).toHaveLength(1);
        expect(container).toHaveTextContent('Hover Ctrl+B');
      } finally {
        i18n.addResource('en', 'translation', 'sidebar.firstRunHint', original);
      }
    });
  });

  it('cleans up its timer and listener on unmount', () => {
    const { unmount } = renderHint();
    unmount();

    act(() => vi.advanceTimersByTime(RAIL_HINT_TIMEOUT_MS));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useUIStore.getState().railHintSeen).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

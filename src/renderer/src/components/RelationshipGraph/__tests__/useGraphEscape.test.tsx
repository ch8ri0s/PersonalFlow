// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * useGraphEscape — the graph's one Escape handler (Story 86.10).
 *
 * One test per row of the story's I/O matrix that the hook decides on its
 * own: each yield case (modal, palette, store-counted layer, Radix layer,
 * an open tooltip — Story 87.8: its Esc comes first — shell side panel,
 * shell popover, menu, disclosure, non-graph dialog), the search overlay
 * taking the whole press, the one-press clear, "nothing to clear", and the
 * held / IME Escape, a text field outside the graph's overlays keeping its
 * Escape (DW-248), and the focus fallback after an overlay closes (DW-247).
 * The store is the real
 * `uiStore`; the clears are spies. The Radix rules are also checked against
 * the real `ui` primitives (an open `DropdownMenu`, an open `Tooltip`), so a
 * Radix upgrade that moves the popper wrapper or the hidden tooltip role
 * fails here.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';

import { useUIStore } from '../../../stores/uiStore';
import { useGraphEscape, type UseGraphEscapeOptions } from '../useGraphEscape';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../ui/shadcn/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../../ui/Tooltip';

type Clears = {
  [
    K in keyof Required<Omit<UseGraphEscapeOptions, 'focusFallback'>>
  ]: ReturnType<typeof vi.fn<() => boolean>>;
};

/** Clears that all report "there was something to clear". */
function makeClears(result = true): Clears {
  return {
    clearIsolation: vi.fn(() => result),
    clearFocus: vi.fn(() => result),
    closeNodeDetail: vi.fn(() => result),
    onEscapeOverlays: vi.fn(() => false),
  };
}

/** Hosts added by `mount`, removed after each test. */
const mounted: HTMLElement[] = [];

/** Mount markup in the body and return its `[data-target]` element. */
function mount(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  mounted.push(host);
  const target = host.querySelector<HTMLElement>('[data-target]');
  return target ?? host;
}

/** Dispatch a bubbling, cancelable Escape keydown from `target`. */
function pressEscape(
  target: EventTarget = document.body,
  init: KeyboardEventInit = {}
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function expectUntouched(clears: Clears, event: KeyboardEvent) {
  expect(clears.onEscapeOverlays).not.toHaveBeenCalled();
  expect(clears.clearIsolation).not.toHaveBeenCalled();
  expect(clears.clearFocus).not.toHaveBeenCalled();
  expect(clears.closeNodeDetail).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(false);
}

/**
 * Press Escape with a real Radix layer open: the graph is untouched and had
 * not consumed the key when the next listener ran (a `window` capture
 * listener registered after the hook's, so before Radix's `document` one).
 * Radix then consumes it itself.
 */
function expectGraphLeftItToTheLayer(clears: Clears) {
  let preventedBeforeRadix: boolean | undefined;
  const probe = (event: KeyboardEvent) => {
    preventedBeforeRadix = event.defaultPrevented;
  };
  window.addEventListener('keydown', probe, { capture: true });
  const event = pressEscape();
  window.removeEventListener('keydown', probe, { capture: true });

  expect(clears.onEscapeOverlays).not.toHaveBeenCalled();
  expect(clears.clearIsolation).not.toHaveBeenCalled();
  expect(clears.clearFocus).not.toHaveBeenCalled();
  expect(clears.closeNodeDetail).not.toHaveBeenCalled();
  expect(preventedBeforeRadix).toBe(false);
  // The layer's own Escape (Radix DismissableLayer) consumed it.
  expect(event.defaultPrevented).toBe(true);
}

describe('useGraphEscape', () => {
  beforeEach(() => {
    useUIStore.setState({
      modalCount: 0,
      layerCount: 0,
      commandPaletteOpen: false,
    });
  });

  afterEach(() => {
    for (const host of mounted.splice(0)) host.remove();
  });

  describe('one-press clear', () => {
    it('clears isolation, focus and node detail in one press, with one preventDefault', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      const preventDefault = vi.spyOn(event, 'preventDefault');
      const stopPropagation = vi.spyOn(event, 'stopPropagation');
      const stopImmediate = vi.spyOn(event, 'stopImmediatePropagation');
      document.body.dispatchEvent(event);

      expect(clears.onEscapeOverlays).toHaveBeenCalledTimes(1);
      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(clears.closeNodeDetail).toHaveBeenCalledTimes(1);
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
      // Never stops the key from reaching the rest of the app.
      expect(stopPropagation).not.toHaveBeenCalled();
      expect(stopImmediate).not.toHaveBeenCalled();
    });

    it('still runs every clear when only the last one had something to clear', () => {
      const clears = makeClears(false);
      clears.closeNodeDetail.mockReturnValue(true);
      renderHook(() => useGraphEscape(clears));

      const event = pressEscape();

      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(clears.closeNodeDetail).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it('calls preventDefault when only isolation was cleared', () => {
      const clears = makeClears(false);
      clears.clearIsolation.mockReturnValue(true);
      renderHook(() => useGraphEscape(clears));

      expect(pressEscape().defaultPrevented).toBe(true);
    });

    it('does not preventDefault when there was nothing to clear', () => {
      const clears = makeClears(false);
      renderHook(() => useGraphEscape(clears));

      const event = pressEscape();

      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(clears.closeNodeDetail).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(false);
    });

    it('clears the focus camera before isolation (its reset also clears isolation, so the view frames once)', () => {
      const order: string[] = [];
      const clears = makeClears();
      clears.clearFocus.mockImplementation(() => {
        order.push('focus');
        return true;
      });
      clears.clearIsolation.mockImplementation(() => {
        order.push('isolation');
        // Already cleared by the focus reset.
        return false;
      });
      clears.closeNodeDetail.mockImplementation(() => {
        order.push('detail');
        return false;
      });
      renderHook(() => useGraphEscape(clears));

      const event = pressEscape();

      expect(order).toEqual(['focus', 'isolation', 'detail']);
      expect(event.defaultPrevented).toBe(true);
    });

    it('acts on an Escape dispatched on the window or the document (no element target)', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expect(pressEscape(window).defaultPrevented).toBe(true);
      expect(pressEscape(document).defaultPrevented).toBe(true);
      expect(clears.clearIsolation).toHaveBeenCalledTimes(2);
    });

    it('works without an onEscapeOverlays (the Classic /network host)', () => {
      const { onEscapeOverlays: _none, ...clears } = makeClears();
      renderHook(() => useGraphEscape(clears));

      const event = pressEscape();

      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('search overlay', () => {
    it('closes only the search overlay when onEscapeOverlays reports it did', () => {
      const clears = makeClears();
      clears.onEscapeOverlays.mockReturnValue(true);
      renderHook(() => useGraphEscape(clears));
      // Focus sits in the overlay's input, inside its marked dialog.
      const input = mount(
        '<div role="dialog" data-graph-overlay><input data-target /></div>'
      );

      const event = pressEscape(input);

      expect(clears.onEscapeOverlays).toHaveBeenCalledTimes(1);
      expect(clears.clearIsolation).not.toHaveBeenCalled();
      expect(clears.clearFocus).not.toHaveBeenCalled();
      expect(clears.closeNodeDetail).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('text fields (DW-248)', () => {
    it.each([
      ['an input', '<input data-target />'],
      ['a textarea', '<textarea data-target></textarea>'],
      ['a contenteditable', '<div contenteditable="true" data-target></div>'],
    ])(
      '%s outside the graph overlays keeps its Escape: graph untouched',
      (_, html) => {
        const clears = makeClears();
        renderHook(() => useGraphEscape(clears));

        expectUntouched(clears, pressEscape(mount(html)));
      }
    );

    it('a text field inside a graph overlay does not yield: the press clears the graph', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));
      const input = mount(
        '<div data-graph-overlay><input data-target /></div>'
      );

      const event = pressEscape(input);

      expect(clears.onEscapeOverlays).toHaveBeenCalledTimes(1);
      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      'checkbox',
      'radio',
      'range',
      'button',
      'submit',
      'reset',
      'color',
      'file',
    ])(
      'a focused %s input outside the overlays does not yield: the press clears the graph',
      (type) => {
        const clears = makeClears();
        renderHook(() => useGraphEscape(clears));
        const input = mount(`<input type="${type}" data-target />`);
        input.focus();

        const event = pressEscape(input);

        expect(clears.clearFocus).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      }
    );

    it.each(['text', 'search', 'email'])(
      'a %s input outside the overlays keeps its Escape',
      (type) => {
        const clears = makeClears();
        renderHook(() => useGraphEscape(clears));

        expectUntouched(
          clears,
          pressEscape(mount(`<input type="${type}" data-target />`))
        );
      }
    );

    it.each([
      ['a select', '<select data-target><option>a</option></select>'],
      [
        'a button combobox trigger',
        '<button role="combobox" data-target>Pick</button>',
      ],
      ['an image input', '<input type="image" data-target />'],
    ])(
      '%s outside the overlays is not a text field: the press clears the graph',
      (_, html) => {
        const clears = makeClears();
        renderHook(() => useGraphEscape(clears));

        const event = pressEscape(mount(html));

        expect(clears.clearFocus).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      }
    );

    it('an input combobox outside the overlays keeps its Escape', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(
        clears,
        pressEscape(mount('<input role="combobox" data-target />'))
      );
    });

    it('a button outside the graph does not yield', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      pressEscape(mount('<button data-target>Go</button>'));

      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
    });
  });

  describe('focus fallback after an overlay closes (DW-247)', () => {
    /** Run the deferred fallback: one animation frame. */
    async function nextFrame() {
      await act(async () => {
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
      });
    }

    function blurAll() {
      (document.activeElement as HTMLElement | null)?.blur();
    }

    it('closing the search overlay calls focusFallback a frame later when focus is on <body>', async () => {
      const clears = makeClears();
      clears.onEscapeOverlays.mockReturnValue(true);
      const focusFallback = vi.fn();
      renderHook(() => useGraphEscape({ ...clears, focusFallback }));
      blurAll();

      pressEscape();
      expect(focusFallback).not.toHaveBeenCalled();
      await nextFrame();

      expect(focusFallback).toHaveBeenCalledTimes(1);
    });

    it('closing node detail calls focusFallback a frame later when focus is on <body>', async () => {
      const clears = makeClears(false);
      clears.closeNodeDetail.mockReturnValue(true);
      const focusFallback = vi.fn();
      renderHook(() => useGraphEscape({ ...clears, focusFallback }));
      blurAll();

      pressEscape();
      await nextFrame();

      expect(focusFallback).toHaveBeenCalledTimes(1);
    });

    it('a press that closed no overlay or node detail does not call it', async () => {
      const clears = makeClears();
      clears.closeNodeDetail.mockReturnValue(false);
      const focusFallback = vi.fn();
      renderHook(() => useGraphEscape({ ...clears, focusFallback }));
      blurAll();

      pressEscape();
      await nextFrame();

      expect(focusFallback).not.toHaveBeenCalled();
    });

    it('unmounting before the frame cancels the pending fallback', async () => {
      const clears = makeClears();
      clears.onEscapeOverlays.mockReturnValue(true);
      const focusFallback = vi.fn();
      const { unmount } = renderHook(() =>
        useGraphEscape({ ...clears, focusFallback })
      );
      blurAll();

      pressEscape();
      unmount();
      await nextFrame();

      expect(focusFallback).not.toHaveBeenCalled();
    });

    it('a newer press replaces the pending fallback: it runs once', async () => {
      const clears = makeClears();
      clears.onEscapeOverlays.mockReturnValue(true);
      const focusFallback = vi.fn();
      renderHook(() => useGraphEscape({ ...clears, focusFallback }));
      blurAll();

      pressEscape();
      pressEscape();
      await nextFrame();

      expect(focusFallback).toHaveBeenCalledTimes(1);
    });

    it('does not move focus that is already on an element', async () => {
      const clears = makeClears();
      clears.onEscapeOverlays.mockReturnValue(true);
      const focusFallback = vi.fn();
      renderHook(() => useGraphEscape({ ...clears, focusFallback }));
      const button = mount('<button data-target>Go</button>');
      button.focus();

      pressEscape(button);
      await nextFrame();

      expect(focusFallback).not.toHaveBeenCalled();
    });
  });

  describe('yields to what is in front of the graph', () => {
    it('palette open: graph untouched', () => {
      useUIStore.setState({ commandPaletteOpen: true });
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape());
    });

    it('a counted modal open: graph untouched', () => {
      useUIStore.setState({ modalCount: 1 });
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape());
    });

    it('a counted layer open (popover, menu — layerCount > 0): graph untouched', () => {
      useUIStore.setState({ layerCount: 1 });
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape());
    });

    it('a Radix layer (dropdown menu) open: graph untouched', () => {
      mount(
        '<div data-radix-popper-content-wrapper><div role="menu"></div></div>'
      );
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      // Focus is not even inside the layer — its presence is enough.
      expectUntouched(clears, pressEscape());
    });

    it('only a Radix tooltip open: the graph defers (Story 87.8)', () => {
      mount(
        '<div data-radix-popper-content-wrapper><div><span role="tooltip">Hint</span></div></div>'
      );
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape());
    });

    it('a tooltip fading out (data-state=closed) no longer holds the graph', () => {
      mount(
        '<div data-radix-popper-content-wrapper><span role="tooltip" data-state="closed">Hint</span></div>'
      );
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      const event = pressEscape();

      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it('a tooltip next to a non-tooltip Radix layer still yields', () => {
      mount(
        '<div data-radix-popper-content-wrapper><span role="tooltip">Hint</span></div>' +
          '<div data-radix-popper-content-wrapper><div role="listbox"></div></div>'
      );
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape());
    });

    it.each([
      [
        'a shell side panel (AI chat, drawer)',
        '<aside data-shell-panel><input data-target /></aside>',
      ],
      [
        'a shell popover',
        '<div data-shell-popover><button data-target>x</button></div>',
      ],
      ['a menu', '<div role="menu"><button data-target>x</button></div>'],
      [
        'the hidden-count disclosure',
        '<div data-graph-disclosure><button data-target>x</button></div>',
      ],
      ['a non-graph dialog', '<div role="dialog"><input data-target /></div>'],
      [
        'a native non-graph dialog',
        '<dialog open><input data-target /></dialog>',
      ],
    ])('target inside %s: graph untouched', (_label, html) => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape(mount(html)));
    });

    it.each([
      [
        'an ARIA',
        '<div role="dialog" data-graph-overlay><button data-target>x</button></div>',
      ],
      [
        'a native',
        '<dialog open data-graph-overlay><button data-target>x</button></dialog>',
      ],
    ])(
      'target inside %s graph overlay dialog: the graph clears',
      (_kind, html) => {
        const clears = makeClears();
        renderHook(() => useGraphEscape(clears));
        const button = mount(html);

        const event = pressEscape(button);

        expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
        expect(clears.closeNodeDetail).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      }
    );
  });

  describe('real ui primitives', () => {
    it('an open ui DropdownMenu: graph untouched, and the graph does not consume the key (Radix does)', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));
      const { unmount } = render(
        <DropdownMenu open>
          <DropdownMenuTrigger>open menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>menu item</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
      expect(
        document.querySelector('[data-radix-popper-content-wrapper]')
      ).not.toBeNull();

      expectGraphLeftItToTheLayer(clears);
      unmount();
    });

    it('the open DropdownMenu still yields through its popper wrapper alone', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));
      const { unmount } = render(
        <DropdownMenu open>
          <DropdownMenuTrigger>open menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>menu item</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
      // Isolate the DOM rule from the store signal.
      act(() => {
        useUIStore.setState({ layerCount: 0 });
      });

      expectGraphLeftItToTheLayer(clears);
      unmount();
    });

    it('an open ui Tooltip: the 1st Esc closes it only, the 2nd clears the graph', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));
      const { unmount } = render(
        <TooltipProvider>
          <Tooltip defaultOpen>
            <TooltipTrigger>hover me</TooltipTrigger>
            <TooltipContent>first-run hint</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      );
      const wrapper = document.querySelector(
        '[data-radix-popper-content-wrapper]'
      );
      expect(wrapper?.querySelector('[role="tooltip"]')).not.toBeNull();

      let first = new KeyboardEvent('keydown');
      act(() => {
        first = pressEscape();
      });

      expect(clears.clearFocus).not.toHaveBeenCalled();
      expect(clears.clearIsolation).not.toHaveBeenCalled();
      // Radix consumed it, closing the tooltip.
      expect(first.defaultPrevented).toBe(true);
      expect(document.querySelector('[role="tooltip"]')).toBeNull();

      const second = pressEscape();

      expect(clears.clearFocus).toHaveBeenCalledTimes(1);
      expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
      expect(second.defaultPrevented).toBe(true);
      unmount();
    });
  });

  describe('event filter', () => {
    it('ignores an auto-repeated Escape (a held key)', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(clears, pressEscape(document.body, { repeat: true }));
    });

    it('ignores an Escape that cancels an IME composition', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      expectUntouched(
        clears,
        pressEscape(document.body, { isComposing: true })
      );
    });

    it('ignores keys other than Escape', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(event);

      expectUntouched(clears, event);
    });

    it('ignores an Escape that is already defaultPrevented', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));

      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      event.preventDefault();
      window.dispatchEvent(event);

      expect(clears.clearIsolation).not.toHaveBeenCalled();
      expect(clears.clearFocus).not.toHaveBeenCalled();
    });

    it('runs in the capture phase, before a listener on the target', () => {
      const clears = makeClears();
      renderHook(() => useGraphEscape(clears));
      const button = mount('<button data-target>x</button>');
      const order: string[] = [];
      clears.clearIsolation.mockImplementation(() => {
        order.push('graph');
        return true;
      });
      button.addEventListener('keydown', () => order.push('target'));

      pressEscape(button);

      expect(order).toEqual(['graph', 'target']);
    });

    it('reads the latest clears after a re-render', () => {
      const first = makeClears();
      const second = makeClears();
      const { rerender } = renderHook(
        (clears: Clears) => useGraphEscape(clears),
        {
          initialProps: first,
        }
      );
      rerender(second);

      pressEscape();

      expect(first.clearIsolation).not.toHaveBeenCalled();
      expect(second.clearIsolation).toHaveBeenCalledTimes(1);
    });

    it('removes its listener on unmount', () => {
      const clears = makeClears();
      const { unmount } = renderHook(() => useGraphEscape(clears));
      unmount();

      pressEscape();

      expect(clears.clearIsolation).not.toHaveBeenCalled();
    });
  });
});

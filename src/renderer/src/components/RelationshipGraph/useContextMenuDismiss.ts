// SPDX-License-Identifier: EUPL-1.2
/**
 * useContextMenuDismiss — open, close and keyboard behaviour shared by the
 * graph's context menus (`EntityContextMenu`, `EdgeContextMenu`; Story 86.10,
 * DW-246/247).
 *
 * `menuRef` is the menu's positioned wrapper: it holds the non-item content
 * (header, evidence) and the inner `role="menu"`, which holds only items and
 * separators.
 *
 * - On open, focus moves to the first `menuitem`, so keyboard users land on
 *   its actions, and the graph's Escape handler yields to it (`[role="menu"]`).
 * - ArrowDown / ArrowUp move between items and wrap around; Home / End go to
 *   the first / last item (the arrow/Home/End subset of the WAI-ARIA menu
 *   keyboard model; no typeahead).
 * - When the open menu is re-targeted (`target` changes: a second right-click
 *   while it is open), focus moves into it again. The element to restore
 *   stays the one focused before it first opened.
 * - Items are `tabIndex={-1}` (roving focus is by arrow keys), so Tab from any
 *   item leaves the wrapper, and focus leaving the wrapper (Tab, or a click
 *   elsewhere) closes it — the menu pattern's Tab rule — so an open menu
 *   always holds focus. Navigation ignores Ctrl/Meta/Alt chords and keys
 *   already `defaultPrevented`.
 * - A click outside the wrapper closes it. Clicks inside (the header, the
 *   evidence) are ignored through a `contains` check, so the non-interactive
 *   wrapper needs no click handler (a11y).
 * - Escape closes only the menu and restores focus; the graph selection is
 *   kept. The key is consumed, so `preventDefault()` is called. An Escape a
 *   layer above the menu already consumed (`defaultPrevented`, e.g. the
 *   palette) leaves the menu open.
 * - `restoreFocus()` is for item actions: the item runs its action, then calls
 *   it. It closes the menu (once) and returns focus.
 *
 * Restoring focus targets the element focused before the menu first opened.
 * When that element is gone, was `<body>`, or refuses focus (disabled,
 * hidden, inert), it targets `getFocusFallback()` (the graph container).
 *
 * Each open closes once: the focus restore after Escape or an item action, or
 * an outside click that also moved focus, does not call `onClose` again.
 */

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

const MENU_ITEM = '[role="menuitem"]';

export interface ContextMenuDismiss {
  /** Close the menu (once) and return focus — call after an item action. */
  restoreFocus: () => void;
}

/** The menu's items, in DOM order. */
function menuItems(menu: HTMLElement): HTMLElement[] {
  return Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM));
}

/** Focus the first item, or the wrapper itself when there is none. */
function focusFirstItem(menu: HTMLElement): void {
  (menuItems(menu)[0] ?? menu).focus();
}

/** The item index a navigation key moves to, or null for any other key. */
function nextItemIndex(
  key: string,
  current: number,
  count: number
): number | null {
  switch (key) {
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return current <= 0 ? count - 1 : current - 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

export function useContextMenuDismiss(
  menuRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  target?: unknown,
  getFocusFallback?: () => HTMLElement | null
): ContextMenuDismiss {
  // Hosts pass inline closures; the latest ones are read at event time, so
  // the listeners and the focus capture run once per open.
  const onCloseRef = useRef(onClose);
  const fallbackRef = useRef(getFocusFallback);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
    fallbackRef.current = getFocusFallback;
  });

  /** The element focused before the menu first opened (`undefined`: not yet
   * captured). A ref, so StrictMode's effect replay cannot re-capture the
   * menu itself. */
  const previousFocusRef = useRef<Element | null | undefined>(undefined);
  /** Set once this open has closed; re-armed when the menu is re-targeted. */
  const closedRef = useRef(false);

  const close = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    onCloseRef.current();
  }, []);

  const restoreFocus = useCallback(() => {
    close();
    const previous = previousFocusRef.current;
    if (
      previous instanceof HTMLElement &&
      previous.isConnected &&
      previous !== document.body
    ) {
      previous.focus();
      // A disabled, hidden or inert element silently refuses focus.
      if (document.activeElement === previous) return;
    }
    fallbackRef.current?.()?.focus();
  }, [close]);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return undefined;
    if (previousFocusRef.current === undefined) {
      previousFocusRef.current = document.activeElement;
    }
    focusFirstItem(menu);

    const handleClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !menu.contains(event.target)) {
        close();
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      restoreFocus();
    };
    const handleNavigation = (event: KeyboardEvent) => {
      // Leave chords (Ctrl/Meta/Alt) and keys a deeper handler consumed alone.
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const items = menuItems(menu);
      if (items.length === 0) return;
      const active = document.activeElement;
      const current = items.findIndex((item) => item === active);
      const next = nextItemIndex(event.key, current, items.length);
      if (next === null) return;
      event.preventDefault();
      items[next].focus();
    };
    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && menu.contains(next)) return;
      close();
    };
    // A click on the header or the evidence focuses the wrapper, which sits
    // outside `role="menu"`: hand focus back to an item, so the graph's Escape
    // still yields to the menu and the arrow keys keep working.
    const handleFocusIn = (event: FocusEvent) => {
      if (event.target === menu) focusFirstItem(menu);
    };

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleEscape);
    menu.addEventListener('keydown', handleNavigation);
    menu.addEventListener('focusout', handleFocusOut);
    menu.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleEscape);
      menu.removeEventListener('keydown', handleNavigation);
      menu.removeEventListener('focusout', handleFocusOut);
      menu.removeEventListener('focusin', handleFocusIn);
    };
  }, [menuRef, close, restoreFocus]);

  // Re-targeted while open: re-arm and take focus again. The first run is the
  // open itself, which the effect above already focused.
  const targetSeenRef = useRef(false);
  useEffect(() => {
    if (!targetSeenRef.current) {
      targetSeenRef.current = true;
      return;
    }
    closedRef.current = false;
    const menu = menuRef.current;
    if (menu && !menu.contains(document.activeElement)) focusFirstItem(menu);
  }, [menuRef, target]);

  return { restoreFocus };
}

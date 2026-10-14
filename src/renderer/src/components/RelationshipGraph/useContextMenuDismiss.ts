// SPDX-License-Identifier: EUPL-1.2
/**
 * useContextMenuDismiss — open and close behaviour shared by the graph's
 * context menus (`EntityContextMenu`, `EdgeContextMenu`; Story 86.10).
 *
 * - On open, focus moves into the menu, so keyboard users land on its
 *   actions, and the graph's Escape handler yields to it (`[role="menu"]`).
 * - When the open menu is re-targeted (`target` changes: a second right-click
 *   while it is open), focus moves into it again. The element to restore
 *   stays the one focused before it first opened.
 * - Focus leaving the menu (Tab, or a click elsewhere) closes it — the menu
 *   pattern's Tab rule — so an open menu always holds focus.
 * - A click outside the menu closes it. Clicks inside are ignored through a
 *   `contains` check, so the non-interactive container needs no click
 *   handler (a11y).
 * - Escape closes only the menu: focus returns to the element that was focused
 *   before it opened, and the graph selection is kept. The key is consumed,
 *   so `preventDefault()` is called. An Escape a layer above the menu already
 *   consumed (`defaultPrevented`, e.g. the palette) leaves the menu open.
 *
 * Each open closes once: the focus restore after Escape, or an outside click
 * that also moved focus, does not call `onClose` a second time.
 */

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export function useContextMenuDismiss(
  menuRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  target?: unknown
): void {
  // Hosts pass inline closures; the latest one is read at event time, so the
  // listeners and the focus capture run once per open.
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  /** The element focused before the menu first opened (`undefined`: not yet
   * captured). A ref, so StrictMode's effect replay cannot re-capture the
   * menu itself. */
  const previousFocusRef = useRef<Element | null | undefined>(undefined);
  /** Set once this open has closed; re-armed when the menu is re-targeted. */
  const closedRef = useRef(false);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return undefined;
    if (previousFocusRef.current === undefined) {
      previousFocusRef.current = document.activeElement;
    }
    menu.focus();

    const close = () => {
      if (closedRef.current) return;
      closedRef.current = true;
      onCloseRef.current();
    };
    const handleClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !menu.contains(event.target)) {
        close();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
      const previousFocus = previousFocusRef.current;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && menu.contains(next)) return;
      close();
    };

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    menu.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
      menu.removeEventListener('focusout', handleFocusOut);
    };
  }, [menuRef]);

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
    if (menu && !menu.contains(document.activeElement)) menu.focus();
  }, [menuRef, target]);
}

// SPDX-License-Identifier: EUPL-1.2
/**
 * usePaletteCloseFocus — where focus goes when the command palette closes
 * (Story 86.4, AD-113, NFR-A4).
 *
 * - A close that navigated (an entity or a navigation command was selected):
 *   focus moves to the shell's `<main id="shell-main">`, the new page's
 *   landmark — in both modes, since the shell mounts it in Graph mode too
 *   (Story 86.7). Without `#shell-main` Radix's default applies.
 * - Any other close (Escape, an outside click, a create command that opens a
 *   modal): focus returns to the element that had it when the palette opened —
 *   the trigger, or the field ⌘K was pressed in. The palette opens without a
 *   Radix `Dialog.Trigger`, so Radix alone would leave focus on `<body>`. A
 *   modal the close opened keeps its focus: the return only happens while
 *   focus is lost to `<body>`.
 *
 * `markNavigated()` is called by the selection handlers, just before they
 * navigate; `handleCloseAutoFocus` is the palette's `onCloseAutoFocus`.
 */
import * as React from 'react';
import { SHELL_MAIN_ID } from '../../config/shellIds';

export interface PaletteCloseFocus {
  /** Records that the current close navigates. */
  markNavigated: () => void;
  /** The palette `DialogContent`'s `onCloseAutoFocus`. */
  handleCloseAutoFocus: (event: Event) => void;
}

/** Whether focus is lost — on `<body>` or nowhere — rather than held. */
function isFocusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

export function usePaletteCloseFocus(open: boolean): PaletteCloseFocus {
  const navigatedRef = React.useRef(false);
  const returnFocusRef = React.useRef<HTMLElement | null>(null);

  // A layout effect runs before the palette's portal content mounts and its
  // input autofocuses, so it still sees the element focused before opening.
  React.useLayoutEffect(() => {
    if (!open) return;
    navigatedRef.current = false;
    const active = document.activeElement;
    returnFocusRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
  }, [open]);

  const markNavigated = React.useCallback(() => {
    navigatedRef.current = true;
  }, []);

  const handleCloseAutoFocus = React.useCallback((event: Event) => {
    const navigated = navigatedRef.current;
    const returnTo = returnFocusRef.current;
    navigatedRef.current = false;
    returnFocusRef.current = null;

    if (navigated) {
      const main = document.getElementById(SHELL_MAIN_ID);
      if (!main) return;
      event.preventDefault();
      main.focus();
      return;
    }

    if (returnTo?.isConnected && isFocusLost()) {
      event.preventDefault();
      returnTo.focus();
    }
  }, []);

  return React.useMemo(
    () => ({ markNavigated, handleCloseAutoFocus }),
    [markNavigated, handleCloseAutoFocus]
  );
}

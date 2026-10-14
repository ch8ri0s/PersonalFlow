// SPDX-License-Identifier: EUPL-1.2
/**
 * useCommandPalette Hook
 *
 * The command palette's open state, read from and written to
 * `modalSlice.commandPaletteOpen` (Story 86.2) — every caller shares it, so
 * the Classic content-area trigger, the Graph-mode palette and ⌘K all drive
 * the same state. Also handles the keyboard shortcut (Cmd+K / Ctrl+K) until
 * Story 86.4 moves it to the shell.
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K (or Ctrl+K on Windows) opens command palette
 * - AC #4: Escape closes command palette
 */

import { useEffect, useCallback, useMemo } from 'react';

import { useUIStore } from '../../stores/uiStore';

export interface UseCommandPaletteReturn {
  /** Whether the command palette is open */
  isOpen: boolean;
  /** Open the command palette */
  open: () => void;
  /** Close the command palette */
  close: () => void;
  /** Toggle the command palette */
  toggle: () => void;
  /** Set the open state directly */
  setOpen: (open: boolean) => void;
}

/**
 * Hook for the shared command palette state and its keyboard shortcut.
 *
 * @example
 * ```tsx
 * // In a layout component
 * const { isOpen, setOpen } = useCommandPalette();
 *
 * return (
 *   <>
 *     <CommandPalette open={isOpen} onOpenChange={setOpen} />
 *     {children}
 *   </>
 * );
 * ```
 */
export function useCommandPalette(): UseCommandPaletteReturn {
  const isOpen = useUIStore((state) => state.commandPaletteOpen);
  const setOpen = useUIStore((state) => state.setCommandPaletteOpen);
  const toggle = useUIStore((state) => state.toggleCommandPalette);

  const open = useCallback(() => setOpen(true), [setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);

  // Global keyboard shortcut listener (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Cmd+K on Mac, Ctrl+K on Windows/Linux
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault();
        toggle();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggle]);

  return useMemo(
    () => ({
      isOpen,
      open,
      close,
      toggle,
      setOpen,
    }),
    [isOpen, open, close, toggle, setOpen]
  );
}

export default useCommandPalette;

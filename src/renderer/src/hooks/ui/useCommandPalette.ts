// SPDX-License-Identifier: EUPL-1.2
/**
 * useCommandPalette Hook
 *
 * The command palette's open state, read from and written to
 * `modalSlice.commandPaletteOpen` (Story 86.2) — every caller shares it, so
 * the Classic content-area trigger, the Graph-mode palette and ⌘K all drive
 * the same state. The ⌘K / Ctrl+K shortcut itself is the shell's
 * (`useShellShortcuts`, Story 86.4); this hook registers no listener.
 *
 * Story 3.3: Cmd+K Command Palette — the shortcut that opens it (AC #1) is
 * `useShellShortcuts`; Escape closes it (AC #4) through the Radix dialog.
 */

import { useCallback, useMemo } from 'react';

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
 * Hook for the shared command palette state.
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

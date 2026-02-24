// SPDX-License-Identifier: EUPL-1.2
/**
 * useCommandPalette Hook
 *
 * Global state management for the command palette.
 * Handles keyboard shortcut (Cmd+K / Ctrl+K) to open/close the palette.
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K (or Ctrl+K on Windows) opens command palette
 * - AC #4: Escape closes command palette
 */

import { useState, useEffect, useCallback, useMemo } from 'react';

export interface UseCommandPaletteOptions {
  /** Initial open state (default: false) */
  initialOpen?: boolean;
  /** Callback when palette opens */
  onOpen?: () => void;
  /** Callback when palette closes */
  onClose?: () => void;
}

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
 * Hook for managing command palette global state and keyboard shortcuts
 *
 * @example
 * ```tsx
 * // In App.tsx or layout component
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
export function useCommandPalette(
  options: UseCommandPaletteOptions = {}
): UseCommandPaletteReturn {
  const { initialOpen = false, onOpen, onClose } = options;
  const [isOpen, setIsOpenState] = useState(initialOpen);

  const open = useCallback(() => {
    setIsOpenState(true);
    onOpen?.();
  }, [onOpen]);

  const close = useCallback(() => {
    setIsOpenState(false);
    onClose?.();
  }, [onClose]);

  const toggle = useCallback(() => {
    setIsOpenState((prev) => {
      const next = !prev;
      if (next) {
        onOpen?.();
      } else {
        onClose?.();
      }
      return next;
    });
  }, [onOpen, onClose]);

  const setOpen = useCallback(
    (open: boolean) => {
      setIsOpenState(open);
      if (open) {
        onOpen?.();
      } else {
        onClose?.();
      }
    },
    [onOpen, onClose]
  );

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

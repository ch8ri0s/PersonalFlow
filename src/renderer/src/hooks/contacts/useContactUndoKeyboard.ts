// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactUndoKeyboard Hook
 * Listens for Cmd+Z (Mac) / Ctrl+Z (Windows) keyboard shortcut
 * and triggers undo for contact inline edits.
 *
 * Must be used in conjunction with useContactInlineEdit to get
 * the canUndo and undo functions.
 */

import { useEffect, useCallback } from 'react';
import { useToast } from '../app/useToast';

interface UseContactUndoKeyboardOptions {
  /** Whether undo is currently available */
  canUndo: () => boolean;
  /** Function to execute undo */
  undo: () => Promise<boolean>;
  /** Whether the keyboard listener is enabled (default: true) */
  enabled?: boolean;
}

/**
 * Hook to listen for Cmd+Z / Ctrl+Z keyboard shortcut and trigger undo.
 *
 * @example
 * ```tsx
 * const { updateField, canUndo, undo } = useContactInlineEdit({
 *   contact,
 *   setContact,
 * });
 *
 * // Enable keyboard shortcut
 * useContactUndoKeyboard({ canUndo, undo });
 * ```
 */
export function useContactUndoKeyboard(
  options: UseContactUndoKeyboardOptions
): void {
  const { canUndo, undo, enabled = true } = options;
  const toast = useToast();

  const handleKeyDown = useCallback(
    async (event: KeyboardEvent) => {
      // Check for Cmd+Z (Mac) or Ctrl+Z (Windows/Linux)
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isUndoShortcut = isMac
        ? event.metaKey && event.key === 'z' && !event.shiftKey
        : event.ctrlKey && event.key === 'z' && !event.shiftKey;

      if (!isUndoShortcut) {
        return;
      }

      // Check if we're in an input/textarea - don't intercept native undo there
      const activeElement = document.activeElement;
      if (
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement
      ) {
        // Allow native browser undo in input fields
        return;
      }

      // Check if undo is available
      if (!canUndo()) {
        return;
      }

      // Prevent default browser behavior and stop propagation
      event.preventDefault();
      event.stopPropagation();

      // Execute undo
      try {
        const success = await undo();
        if (!success) {
          toast.warning('Nothing to undo');
        }
      } catch (_error) {
        // Error already handled in useContactInlineEdit
      }
    },
    [canUndo, undo, toast]
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Use capture phase to intercept before any other handlers
    document.addEventListener('keydown', handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [enabled, handleKeyDown]);
}

export default useContactUndoKeyboard;

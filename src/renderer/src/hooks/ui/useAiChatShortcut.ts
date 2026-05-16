// SPDX-License-Identifier: EUPL-1.2
/**
 * useAiChatShortcut - Global keyboard shortcut for the AI chat panel.
 *
 * Story 38.5 AC #4: toggles the right-rail chat panel via ⌘⇧A on
 * macOS / Ctrl+Shift+A on Windows/Linux.
 *
 * The shortcut is intentionally different from the existing ⌘K
 * (command palette) so the two don't fight for focus. We chose
 * ⌘⇧A (Assistant) rather than re-using ⌘/ or anything that would
 * clash with input-field behaviours.
 */

import { useEffect } from 'react';
import { useUIStore } from '../../stores/uiStore';

export function useAiChatShortcut(): void {
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // ⌘⇧A on Mac, Ctrl+Shift+A elsewhere. Normalise case in the
      // key comparison so CapsLock doesn't break the binding.
      const isChord = event.metaKey || event.ctrlKey;
      const isShift = event.shiftKey;
      const isA = event.key === 'A' || event.key === 'a';
      if (!isChord || !isShift || !isA) return;
      event.preventDefault();
      toggleAiAssistant();
    };
    globalThis.addEventListener('keydown', handler);
    return () => globalThis.removeEventListener('keydown', handler);
  }, [toggleAiAssistant]);
}

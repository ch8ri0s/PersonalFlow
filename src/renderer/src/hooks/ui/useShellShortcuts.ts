// SPDX-License-Identifier: EUPL-1.2
/**
 * useShellShortcuts — the shell's one keyboard-shortcut listener
 * (Story 86.4, AD-107/AD-115, AR7, FR74, NFR-A1).
 *
 * One `window` `keydown` listener in the bubble phase, mounted by `AppShell`,
 * which renders in both view modes (Story 86.7), so exactly one listener
 * exists:
 *
 * - ⌘K / Ctrl+K (no Shift, no Alt) toggles the command palette.
 * - ⌘⇧A / Ctrl+Shift+A toggles the AI chat panel.
 * - Plain `t` opens the task composer (M9) — the one non-chord shortcut, so it
 *   is skipped in text entry and while a modal or the palette is open.
 *
 * Keys match case-insensitively (CapsLock, Shift); an auto-repeat (a held
 * chord) is ignored. Both fire from any target, text fields included — there
 * is deliberately no text-entry guard — and call `preventDefault()` when they
 * act. An event content already handled (`defaultPrevented`) is left alone,
 * so content never depends on listener order — the open palette closes itself
 * on ⌘K / Ctrl+K and prevents the default, so one press toggles once.
 */
import { useEffect } from 'react';
import { selectModalOpen, useUIStore } from '../../stores/uiStore';

export type ShellShortcut = 'commandPalette' | 'aiAssistant';

/** The shell shortcut a keydown event is, or `null`. */
export function matchShellShortcut(event: KeyboardEvent): ShellShortcut | null {
  if (event.defaultPrevented) return null;
  // A held chord toggles once, not at the OS key-repeat rate.
  if (event.repeat) return null;
  if (!event.metaKey && !event.ctrlKey) return null;
  if (typeof event.key !== 'string') return null;

  const key = event.key.toLowerCase();
  if (key === 'k' && !event.shiftKey && !event.altKey) return 'commandPalette';
  if (key === 'a' && event.shiftKey) return 'aiAssistant';
  return null;
}

/** True when the event target is somewhere the user is typing. */
function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.getAttribute('contenteditable') === 'true') return true;
  if (target.getAttribute('role') === 'textbox') return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Plain `t` opens the task composer (M9). Unlike the chords above it must not
 * steal a letter from text entry, so it is skipped while typing, while any
 * modal or the command palette is open, and for any modifier or key repeat.
 */
export function matchNewTaskShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat) return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return false;
  }
  if (typeof event.key !== 'string' || event.key.toLowerCase() !== 't') {
    return false;
  }
  return !isTextEntryTarget(event.target);
}

export function useShellShortcuts(): void {
  const toggleCommandPalette = useUIStore(
    (state) => state.toggleCommandPalette
  );
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);
  const openTaskComposer = useUIStore((state) => state.openTaskComposer);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = matchShellShortcut(event);
      if (shortcut === null) {
        if (
          matchNewTaskShortcut(event) &&
          !selectModalOpen(useUIStore.getState())
        ) {
          event.preventDefault();
          openTaskComposer();
        }
        return;
      }
      event.preventDefault();
      if (shortcut === 'commandPalette') {
        toggleCommandPalette();
      } else {
        toggleAiAssistant();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleCommandPalette, toggleAiAssistant, openTaskComposer]);
}

export default useShellShortcuts;

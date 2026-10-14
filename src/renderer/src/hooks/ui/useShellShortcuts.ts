// SPDX-License-Identifier: EUPL-1.2
/**
 * useShellShortcuts — the shell's one keyboard-shortcut listener
 * (Story 86.4, AD-107/AD-115, AR7, FR74, NFR-A1).
 *
 * One `window` `keydown` listener in the bubble phase, mounted by `AppShell`
 * (and by `GraphLayout` until Story 86.7 — `AppRoutes` renders one or the
 * other, never both, so exactly one listener exists):
 *
 * - ⌘K / Ctrl+K (no Shift, no Alt) toggles the command palette.
 * - ⌘⇧A / Ctrl+Shift+A toggles the AI chat panel.
 *
 * Keys match case-insensitively (CapsLock, Shift); an auto-repeat (a held
 * chord) is ignored. Both fire from any target, text fields included — there
 * is deliberately no text-entry guard — and call `preventDefault()` when they
 * act. An event content already handled (`defaultPrevented`) is left alone,
 * so content never depends on listener order — the open palette closes itself
 * on ⌘K / Ctrl+K and prevents the default, so one press toggles once.
 */
import { useEffect } from 'react';
import { useUIStore } from '../../stores/uiStore';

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

export function useShellShortcuts(): void {
  const toggleCommandPalette = useUIStore(
    (state) => state.toggleCommandPalette
  );
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = matchShellShortcut(event);
      if (shortcut === null) return;
      event.preventDefault();
      if (shortcut === 'commandPalette') {
        toggleCommandPalette();
      } else {
        toggleAiAssistant();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleCommandPalette, toggleAiAssistant]);
}

export default useShellShortcuts;

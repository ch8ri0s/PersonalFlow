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
 *
 * - `Esc` (no modifier) with focus inside the sidebar, no modal or layer
 *   open and the sidebar `hover-expanded` calls `escapePressed` (Story 87.6,
 *   AD-107): the controller collapses it and clears the focus latch; focus
 *   stays on the item. `pinned` never collapses on `Esc`. There is no
 *   sidebar-local `Esc` handler, and Graph's capture-phase handler runs
 *   first — an `Esc` it consumed (`defaultPrevented`) is ignored.
 *
 * Keys match case-insensitively (CapsLock, Shift); an auto-repeat (a held
 * chord) is ignored. Both fire from any target, text fields included — there
 * is deliberately no text-entry guard — and call `preventDefault()` when they
 * act. An event content already handled (`defaultPrevented`) is left alone,
 * so content never depends on listener order — the open palette closes itself
 * on ⌘K / Ctrl+K and prevents the default, so one press toggles once.
 */
import { useEffect } from 'react';
import type React from 'react';
import {
  useUIStore,
  selectLayerOpen,
  selectModalOpen,
  selectNavRailState,
} from '../../stores/uiStore';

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

/**
 * The keydown is the sidebar `Esc` collapse: a bare `Escape` nothing handled,
 * from inside `sidebar`, with no modal or layer open, while `hover-expanded`.
 */
export function isSidebarEscape(
  event: KeyboardEvent,
  sidebar: HTMLElement | null
): boolean {
  if (event.defaultPrevented || event.key !== 'Escape') return false;
  if (event.repeat || event.isComposing) return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return false;
  }
  const target = event.target;
  if (!sidebar || !(target instanceof Node) || !sidebar.contains(target)) {
    return false;
  }
  const state = useUIStore.getState();
  return (
    !selectModalOpen(state) &&
    !selectLayerOpen(state) &&
    selectNavRailState(state) === 'hover-expanded'
  );
}

export function useShellShortcuts(
  sidebarRef?: React.RefObject<HTMLElement | null>
): void {
  const toggleCommandPalette = useUIStore(
    (state) => state.toggleCommandPalette
  );
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isSidebarEscape(event, sidebarRef?.current ?? null)) {
        event.preventDefault();
        useUIStore.getState().escapePressed();
        return;
      }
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
  }, [toggleCommandPalette, toggleAiAssistant, sidebarRef]);
}

export default useShellShortcuts;

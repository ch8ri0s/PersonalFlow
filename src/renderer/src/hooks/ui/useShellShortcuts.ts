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
 * - ⌘B / Ctrl+B toggles the sidebar pin (Story 87.8, `isPinShortcut`):
 *   exactly one of Meta / Ctrl, no Alt or Shift, not a repeat, not during
 *   an IME composition, not from a text entry (a rich-text editor still
 *   bolds), no modal open, and not already handled. It calls
 *   `togglePinned`, which announces instead of pinning while the pin is
 *   blocked. There is no Electron accelerator.
 *
 * - `Esc` (no modifier) with focus inside the sidebar, no modal or layer
 *   open and the sidebar `hover-expanded` calls `escapePressed` (Story 87.6,
 *   AD-107): the controller collapses it and clears the focus latch; focus
 *   stays on the item. `pinned` never collapses on `Esc`. There is no
 *   sidebar-local `Esc` handler, and Graph's capture-phase handler runs
 *   first — an `Esc` it consumed (`defaultPrevented`) is ignored.
 * - Plain `t` opens the task composer (M9) — the one non-chord shortcut, so it
 *   is skipped in text entry and while a modal or the palette is open.
 *
 * Keys match case-insensitively (CapsLock, Shift); an auto-repeat (a held
 * chord) is ignored. ⌘K and ⌘⇧A fire from any target, text fields included
 * — they deliberately have no text-entry guard (⌘B does). Every shortcut
 * calls `preventDefault()` when it acts, and none acts on an event that
 * content already handled (`defaultPrevented`), so content never depends on
 * listener order: the open palette closes itself on ⌘K / Ctrl+K and
 * prevents the default, so one press toggles once.
 */
import { useEffect } from 'react';
import type React from 'react';
import { isTextEntryTarget } from './isTextEntryTarget';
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
 * The keydown is ⌘B / Ctrl+B, the sidebar pin (Story 87.8, AD-107): nothing
 * handled it, not from a text entry, not part of an IME composition, exactly
 * one of Meta / Ctrl with no Alt or Shift, not a repeat, the `b` key, and no
 * modal open.
 */
export function isPinShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || event.isComposing) {
    return false;
  }
  if (event.metaKey === event.ctrlKey) return false;
  if (event.altKey || event.shiftKey) return false;
  if (typeof event.key !== 'string' || event.key.toLowerCase() !== 'b') {
    return false;
  }
  if (isTextEntryTarget(event.target)) return false;
  return !selectModalOpen(useUIStore.getState());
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

export function useShellShortcuts(
  sidebarRef?: React.RefObject<HTMLElement | null>
): void {
  const toggleCommandPalette = useUIStore(
    (state) => state.toggleCommandPalette
  );
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);
  const openTaskComposer = useUIStore((state) => state.openTaskComposer);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isSidebarEscape(event, sidebarRef?.current ?? null)) {
        event.preventDefault();
        useUIStore.getState().escapePressed();
        return;
      }
      if (isPinShortcut(event)) {
        event.preventDefault();
        useUIStore.getState().togglePinned();
        return;
      }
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
  }, [toggleCommandPalette, toggleAiAssistant, openTaskComposer, sidebarRef]);
}

export default useShellShortcuts;

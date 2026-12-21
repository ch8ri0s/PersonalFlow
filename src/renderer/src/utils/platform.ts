// SPDX-License-Identifier: EUPL-1.2
/**
 * Platform helpers for the shell (Story 87.8, AR18).
 *
 * `isMac()` reads the preload-exposed `window.electron.platform` — never
 * `navigator.platform`. `formatShortcut` renders a shortcut label: "⌘B" on
 * macOS, "Ctrl+B" elsewhere. Key glyphs live here only; no translation
 * contains one.
 */

/** Extra modifiers a shortcut holds besides the primary ⌘ / Ctrl. */
export type ShortcutModifier = 'shift' | 'alt';

/** True when the app runs on macOS (`window.electron.platform === 'darwin'`). */
export function isMac(): boolean {
  return globalThis.window?.electron?.platform === 'darwin';
}

/**
 * The renderer's platform (`window.electron.platform`, e.g. `darwin`,
 * `win32`, `linux`), or `''` when the preload global is absent. Used for
 * platform wording such as the assistant picker's "needs" lines (UX-DR10).
 */
export function getPlatform(): string {
  return globalThis.window?.electron?.platform ?? '';
}

/** macOS glyphs, in Apple's canonical order (⌥ before ⇧ before ⌘). */
const MAC_GLYPH: Record<ShortcutModifier, string> = { alt: '⌥', shift: '⇧' };
const MAC_ORDER: readonly ShortcutModifier[] = ['alt', 'shift'];

/** Windows / Linux labels, in the conventional Ctrl+Shift+Alt order. */
const OTHER_LABEL: Record<ShortcutModifier, string> = {
  shift: 'Shift',
  alt: 'Alt',
};
const OTHER_ORDER: readonly ShortcutModifier[] = ['shift', 'alt'];

/**
 * The label of the primary-modifier shortcut `key` (⌘ on macOS, Ctrl
 * elsewhere) plus `mods`: `formatShortcut('B')` → "⌘B" / "Ctrl+B",
 * `formatShortcut('A', ['shift'])` → "⇧⌘A" / "Ctrl+Shift+A".
 */
export function formatShortcut(
  key: string,
  mods: readonly ShortcutModifier[] = []
): string {
  const label = key.length === 1 ? key.toUpperCase() : key;
  if (isMac()) {
    const glyphs = MAC_ORDER.filter((mod) => mods.includes(mod))
      .map((mod) => MAC_GLYPH[mod])
      .join('');
    return `${glyphs}⌘${label}`;
  }
  const parts = [
    'Ctrl',
    ...OTHER_ORDER.filter((mod) => mods.includes(mod)).map(
      (mod) => OTHER_LABEL[mod]
    ),
    label,
  ];
  return parts.join('+');
}

/** `aria-keyshortcuts` names, in the order the spec lists modifiers. */
const ARIA_MODIFIER: Record<ShortcutModifier, string> = {
  shift: 'Shift',
  alt: 'Alt',
};

/**
 * The `aria-keyshortcuts` value of the primary-modifier shortcut `key` plus
 * `mods`: `ariaShortcut('K')` → "Meta+K" / "Control+K",
 * `ariaShortcut('A', ['shift'])` → "Meta+Shift+A" / "Control+Shift+A".
 */
export function ariaShortcut(
  key: string,
  mods: readonly ShortcutModifier[] = []
): string {
  const label = key.length === 1 ? key.toUpperCase() : key;
  return [
    isMac() ? 'Meta' : 'Control',
    ...OTHER_ORDER.filter((mod) => mods.includes(mod)).map(
      (mod) => ARIA_MODIFIER[mod]
    ),
    label,
  ].join('+');
}

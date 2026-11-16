// SPDX-License-Identifier: EUPL-1.2
/**
 * CommandPill — the ⌘K "Search or create…" pill in the top bar (Story 87.9,
 * DESIGN › command-pill).
 *
 * - A 36px `<button>`, at most 420px wide, that shrinks (`min-w-0`) before
 *   the view-mode toggle beside it does. Rendered in Classic and Graph mode.
 * - Opens the palette exactly like ⌘K: `setCommandPaletteOpen(true)`.
 * - Accessible name `accessibility.openCommandPalette`; the visible text is
 *   `accessibility.searchOrCreate` and the kbd chip (`formatShortcut('K')`)
 *   is `aria-hidden`; `aria-keyshortcuts` names ⌘K / Ctrl+K. Focus-visible
 *   is the global 2px outline.
 * - The pre-87.9 content-area trigger id survives one release as a hidden
 *   inert first child (`content-command-palette-trigger`).
 */
import React, { useCallback } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { useUIStore } from '../../stores/uiStore';
import { cn } from '../../utils/cn';
import { ariaShortcut, formatShortcut } from '../../utils/platform';
import { noDragStyle } from './topBarStyles';

export const COMMAND_PILL_CLASS = cn(
  'group flex h-shell-pill-height w-shell-pill-max-width min-w-0 max-w-shell-pill-max-width shrink items-center gap-2 rounded-shell-md border border-shell-pill-border bg-shell-pill-bg px-3 font-shell text-shell-pill-text text-shell-nav-fg-muted transition-colors',
  'hover:bg-shell-toggle-track hover:text-shell-nav-fg hover:shadow-xs dark:hover:shadow-none'
);

export const CommandPill: React.FC = () => {
  const { tAccessibility } = useTranslation();
  const setCommandPaletteOpen = useUIStore(
    (state) => state.setCommandPaletteOpen
  );
  const openPalette = useCallback(
    () => setCommandPaletteOpen(true),
    [setCommandPaletteOpen]
  );

  return (
    <button
      type="button"
      onClick={openPalette}
      aria-label={tAccessibility('openCommandPalette')}
      aria-keyshortcuts={ariaShortcut('K')}
      data-testid="topbar-command-pill"
      className={COMMAND_PILL_CLASS}
      style={noDragStyle()}
    >
      {/* Legacy id (pre-87.9 content-area trigger), one release. */}
      <span hidden inert data-testid="content-command-palette-trigger" />
      <Search size={14} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">
        {tAccessibility('searchOrCreate')}
      </span>
      <kbd
        aria-hidden="true"
        className="shrink-0 rounded-shell-sm border border-shell-pill-border bg-shell-topbar-bg px-1.5 py-0.5 font-shell text-shell-tooltip-kbd"
      >
        {formatShortcut('K')}
      </kbd>
    </button>
  );
};

export default CommandPill;

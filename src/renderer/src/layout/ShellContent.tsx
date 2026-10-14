// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellContent — `<main id="shell-main">` and the Classic content slot
 * (Story 86.3, AD-102).
 *
 * `<main>` carries no padding. The content-area palette trigger sits inside
 * it, above the slot, until Story 87.9 moves it into the top bar; its
 * `px-4 pt-4` plus the slot's `p-4` reproduce the spacing `<main>`'s old
 * padding gave. The Classic slot wraps the routed page (`<Outlet />`) in a
 * wrapper carrying today's `p-4` and `data-slot-mode="classic"` — a
 * `flex-1 min-h-0` item of the column-flex `<main>`, so it fills the height
 * left under the trigger (a short page does not scroll) and a page's own
 * `h-full` / `min-h-full` (the contacts table, contact detail) still resolves
 * — and in the `SlotBoundary`, so a page that throws or is still loading never
 * replaces the chrome. Pages render no `<main>` of their own.
 */
import React from 'react';
import { Outlet } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import { useUIStore } from '../stores/uiStore';
import { SlotBoundary } from './SlotBoundary';

const PaletteTrigger: React.FC = () => {
  const { tAccessibility } = useTranslation();
  const setCommandPaletteOpen = useUIStore(
    (state) => state.setCommandPaletteOpen
  );

  return (
    <div className="flex items-center justify-center px-4 pt-4">
      <button
        onClick={() => setCommandPaletteOpen(true)}
        className="flex items-center gap-2 h-[36px] w-full max-w-md px-4 rounded-lg border border-border bg-muted/50 text-muted-foreground text-sm hover:text-foreground hover:bg-muted hover:border-border/80 transition-colors"
        data-testid="content-command-palette-trigger"
        aria-label={tAccessibility('openCommandPalette')}
      >
        <Search size={14} aria-hidden="true" />
        <span className="flex-1 text-left">
          {tAccessibility('searchOrCreate')}
        </span>
        <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-background text-[10px] font-medium text-muted-foreground border border-border">
          {navigator.platform?.startsWith('Mac') ? (
            <>
              <span className="text-[11px]">&#8984;</span>K
            </>
          ) : (
            'Ctrl+K'
          )}
        </kbd>
      </button>
    </div>
  );
};

export const ShellContent: React.FC = () => (
  <div className="flex flex-1 flex-col min-w-0">
    <main
      id="shell-main"
      tabIndex={-1}
      className="flex flex-col flex-1 overflow-auto text-foreground bg-background rounded-b-2xl"
    >
      <PaletteTrigger />
      <div data-slot-mode="classic" className="flex-1 min-h-0 p-4">
        <SlotBoundary>
          <Outlet />
        </SlotBoundary>
      </div>
    </main>
  </div>
);

export default ShellContent;

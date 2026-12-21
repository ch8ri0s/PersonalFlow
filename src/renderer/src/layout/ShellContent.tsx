// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellContent — `<main id="shell-main">` and the content slot
 * (Stories 86.3, 86.7; AD-102).
 *
 * The slot's content is what the view mode switches (the shell's rail frame
 * stays and only its content swaps, see `AppShell`):
 *
 * - Classic: the routed page (`<Outlet />`) in a wrapper carrying today's
 *   `p-4` and `data-slot-mode="classic"` — a `flex-1 min-h-0` item of the
 *   column-flex `<main>`, so it fills `<main>`'s height (a short page does
 *   not scroll) and a page's own `h-full` / `min-h-full` (the contacts
 *   table, contact detail) still resolves.
 * - Graph: `GraphModeSlot` — the lazy graph canvas behind its load boundary —
 *   in an unpadded `data-slot-mode="graph"` wrapper that fills the slot. No
 *   Classic page is mounted.
 *
 * Each sits in its own `SlotBoundary`, so content that throws or is still
 * loading never replaces the chrome. The wrapper is keyed by the view mode:
 * a switch unmounts the other mode's content at once, and the new boundary's
 * Suspense — fresh, so it has nothing on screen to hide — shows the slot
 * spinner while lazy content loads. A shared boundary would instead keep the
 * outgoing content mounted but hidden until the new content loaded (a hidden
 * Sigma keeps rendering into a 0px container and throws). `<main>` carries no
 * padding and stays mounted across a mode switch; it is the content landmark
 * in both modes, and the skip link (`SkipToContent`) focuses it. The palette
 * trigger lives in the top bar (`CommandPill`, Story 87.9). Pages render no
 * `<main>` of their own.
 */
import React from 'react';
import { Outlet } from 'react-router-dom';
import { useUIStore, selectViewMode } from '../stores/uiStore';
import { GraphModeSlot } from '../graph-mode/GraphModeSlot';
import { SlotBoundary } from './SlotBoundary';
import { SHELL_MAIN_ID } from '../config/shellIds';

export const ShellContent: React.FC = () => {
  const isGraph = useUIStore(selectViewMode) === 'graph';

  return (
    <div className="flex flex-1 flex-col min-w-0">
      <main
        id={SHELL_MAIN_ID}
        tabIndex={-1}
        className="flex flex-col flex-1 overflow-auto text-foreground bg-background rounded-b-2xl"
      >
        {/* Keyed: a mode switch unmounts the other mode's content at once. */}
        <div
          key={isGraph ? 'graph' : 'classic'}
          data-slot-mode={isGraph ? 'graph' : 'classic'}
          className={
            isGraph
              ? 'relative flex flex-1 flex-col min-h-0 overflow-hidden'
              : 'flex-1 min-h-0 p-4'
          }
        >
          <SlotBoundary>
            {isGraph ? <GraphModeSlot /> : <Outlet />}
          </SlotBoundary>
        </div>
      </main>
    </div>
  );
};

export default ShellContent;

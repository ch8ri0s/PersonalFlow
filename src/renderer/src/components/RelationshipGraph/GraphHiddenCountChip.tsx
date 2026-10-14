// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphHiddenCountChip — discloses what the declutter policy (and the render
 * layer) is keeping off screen, and offers the per-mode remedy (Story 61.5).
 *
 * Deliberately NOT built on the shared `ui/Popover`: that component portals its
 * content to the end of `document.body` with no role, no accessible name and no
 * focus management (so the remedy CTA is only reachable after tabbing through
 * the entire app), its trigger hard-codes `setOpen(true)` (so a second
 * activation cannot close it), and its Escape handler sits on `document`, so
 * the graph's Escape would also clear the focused node.
 *
 * The disclosure here is inline: the panel is the trigger's next sibling, so it
 * is in the natural tab order, and Escape is handled on the chip's own subtree
 * and stopped there — scoped, never swallowed app-wide (a capture-phase
 * `document` listener would eat every Escape in the application). While the
 * disclosure is open its container carries `data-graph-disclosure`, so the
 * graph's one Escape handler (`useGraphEscape`, a `window` capture listener
 * that runs first) yields and the focused node is kept (Story 86.10). The
 * marker is absent while closed, so a focused trigger does not block the
 * graph's Escape.
 */

import React, { useCallback, useRef, useState } from 'react';
import { EyeOff } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { useGraphShellNavigation } from './useGraphShellNavigation';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';

export interface GraphHiddenCountChipProps {
  /** The mode the counts were taken under. */
  mode: GraphNodeMode;
  /** Seed Contacts not on screen right now (Sigma truth, all hide layers). */
  hiddenContactCount: number;
  /** Seed hub nodes (Company / Tag) not on screen right now. */
  hiddenHubCount: number;
  /**
   * True when a render-layer filter is also narrowing the view. The count comes
   * from Sigma and therefore includes legend / relation-filter /
   * past-employment hides, so attributing all of it to the mode's single policy
   * reason would read "412 contacts not shown — no employer info" about
   * contacts who all have employers.
   */
  filtersActive: boolean;
}

/** Where a hidden contact should go to stop being hidden. */
const REMEDY_ROUTE = '/contacts';

export const GraphHiddenCountChip: React.FC<GraphHiddenCountChipProps> = ({
  mode,
  hiddenContactCount,
  hiddenHubCount,
  filtersActive,
}) => {
  const { tGraphMode } = useTranslation();
  const goToClassicRoute = useGraphShellNavigation();
  const [open, setOpen] = useState(false);
  // Unique per instance: two live KnowledgeGraphView mounts (e.g. the classic
  // /network page plus a graph-mode shell, or multiple in a test) must not
  // emit the same details id.
  const detailsId = React.useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** Mirrors `open` so the handlers below stay pure (no side effects inside a
   * state updater, which React re-invokes in StrictMode). */
  const openRef = useRef(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const setOpenState = useCallback((next: boolean) => {
    openRef.current = next;
    setOpen(next);
  }, []);

  // Escape closes the disclosure, scoped to this subtree. Attached imperatively
  // (not via a `<div onKeyDown>`, which trips the "non-native interactive
  // element" a11y rule): the container is a plain grouping element with no ARIA
  // role of its own — the trigger `<button>` and panel own the interactions —
  // so it must not advertise itself as interactive. Closing must not also
  // clear the focused node (the graph yields to `data-graph-disclosure`), and
  // `stopPropagation` keeps the bubble-phase listeners from seeing the key.
  const onContainerKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !openRef.current) return;
      event.stopPropagation();
      event.preventDefault();
      setOpenState(false);
      triggerRef.current?.focus();
    },
    [setOpenState]
  );

  // Callback ref, NOT a mount-time effect: the component returns `null` until
  // a hidden count becomes positive, so a `useEffect` with stable deps runs
  // once with a null containerRef and the listener is never attached (shipped
  // regression, 2026-08 — Escape then bubbled to the window handlers this
  // component exists to block). The callback ref tracks the element's real
  // mount/unmount across those conditional renders.
  const setContainerRef = useCallback(
    (el: HTMLDivElement | null) => {
      containerRef.current?.removeEventListener('keydown', onContainerKeyDown);
      containerRef.current = el;
      el?.addEventListener('keydown', onContainerKeyDown);
    },
    [onContainerKeyDown]
  );

  if (hiddenContactCount <= 0 && hiddenHubCount <= 0) return null;

  const hasHiddenContacts = hiddenContactCount > 0;
  const hubsPruned = mode === 'tagLinked' && hiddenHubCount > 0;

  /**
   * Reason for the hidden CONTACTS. A contact whose only tag was pruned for
   * having a single member is not "untagged" — "no shared tags" is true both
   * for them and for genuinely untagged contacts.
   */
  const reasonKey = hubsPruned ? 'reason.tagLinkedPruned' : `reason.${mode}`;
  const ctaKey = hubsPruned ? 'cta.tagLinkedPruned' : `cta.${mode}`;

  /** Hub-only wording is gated on the mode: an ungated branch would render
   * "N tags hidden" while Company mode is active, on a graph with no tags. */
  const hubOnlyLabel = hubsPruned
    ? tGraphMode('declutter.tagsPruned', { count: hiddenHubCount })
    : tGraphMode('declutter.companiesHidden', { count: hiddenHubCount });

  const label = hasHiddenContacts
    ? tGraphMode('declutter.summary', {
        label: tGraphMode('declutter.contactsHidden', {
          count: hiddenContactCount,
        }),
        reason: filtersActive
          ? tGraphMode('declutter.reason.filtered')
          : tGraphMode(`declutter.${reasonKey}`),
      })
    : hubOnlyLabel;

  return (
    <div
      ref={setContainerRef}
      data-testid="graph-hidden-count-chip"
      data-graph-disclosure={open ? '' : undefined}
      className="absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2 select-none"
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        data-testid="graph-hidden-count-trigger"
        onClick={() => setOpenState(!openRef.current)}
        className="flex items-center gap-2 rounded-full border bg-background/95 backdrop-blur-sm px-3 py-1.5 shadow-lg text-sm text-foreground u-focus-ring"
      >
        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          id={detailsId}
          data-testid="graph-hidden-count-details"
          className="w-72 rounded-md border bg-popover text-popover-foreground shadow-lg p-3 text-sm space-y-2"
        >
          <p className="font-medium">{tGraphMode('declutter.explainTitle')}</p>
          {filtersActive && (
            <p className="text-muted-foreground text-xs">
              {tGraphMode('declutter.filtersActive')}
            </p>
          )}
          {hubsPruned && (
            <p className="text-muted-foreground text-xs">
              {tGraphMode('declutter.tagsPruned', { count: hiddenHubCount })}
            </p>
          )}
          {hasHiddenContacts && !filtersActive && (
            <button
              type="button"
              data-testid="graph-hidden-count-cta"
              onClick={() => goToClassicRoute(REMEDY_ROUTE)}
              className="text-primary hover:underline font-medium text-left u-focus-ring"
            >
              {tGraphMode(`declutter.${ctaKey}`)}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

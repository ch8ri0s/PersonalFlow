// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapFocusKeeper — Story 49.3 (AC11); also each row of the Story 49.5
 * "What to Fix" list.
 *
 * Keeps keyboard focus inside the Profile Gaps panel (or a list row) when the focused gap's
 * action unmounts, and never takes focus the user put somewhere else:
 * - the focused gap resolves → its next survivor (else previous, else heading);
 * - the focused gap survives but its action remounted (orphan appearing or
 *   resolving moves items between the top-level and nested lists) → the same
 *   gap's new action;
 * - focus left the action for the page (a click on blank space) → forgotten,
 *   so a later resolution does not pull focus back;
 * - focus left for a dialog opened from the action → remembered, and the host
 *   hands it out through `focusFallback` when that dialog closes.
 */
import React, { useCallback, useLayoutEffect, useRef } from 'react';
import type { GapType } from '../../ipc/operations/intelligenceOperations';

/** Focus target after `removed` unmounts: next survivor, else previous, else null. */
export function nextFocusTarget(
  previousOrder: GapType[],
  removed: GapType,
  survivors: Set<GapType>
): GapType | null {
  const index = previousOrder.indexOf(removed);
  const after = previousOrder.slice(index + 1).find((g) => survivors.has(g));
  if (after) return after;
  const before = previousOrder
    .slice(0, Math.max(index, 0))
    .reverse()
    .find((g) => survivors.has(g));
  return before ?? null;
}

const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]';

/** True when nothing holds focus, i.e. an unmount dropped it to <body>. */
function focusWasDropped(): boolean {
  const active = document.activeElement;
  return !active || active === document.body;
}

interface UseGapFocusKeeperOptions {
  order: GapType[];
  /** Where focus lands when no gap action survives (a heading, or a row's name). */
  headingRef: React.RefObject<HTMLElement | null>;
  /** The container whose focus `focusFallback` leaves alone. */
  panelRef: React.RefObject<HTMLElement | null>;
}

export function useGapFocusKeeper({
  order,
  headingRef,
  panelRef,
}: UseGapFocusKeeperOptions) {
  const actionRefs = useRef(new Map<GapType, HTMLButtonElement>());
  const lastFocused = useRef<GapType | null>(null);
  const previousOrder = useRef<GapType[]>(order);
  // Next action owed focus after the focused gap resolved while a dialog held
  // focus; handed out by `focusFallback` when that dialog closes.
  const pendingTarget = useRef<GapType | null>(null);

  const registerAction = useCallback(
    (gapType: GapType, el: HTMLButtonElement | null) => {
      if (el) actionRefs.current.set(gapType, el);
      else actionRefs.current.delete(gapType);
    },
    []
  );

  const onActionFocus = useCallback((gapType: GapType) => {
    lastFocused.current = gapType;
    pendingTarget.current = null;
  }, []);

  const onActionBlur = useCallback(
    (gapType: GapType, event: React.FocusEvent<HTMLButtonElement>) => {
      // A blur fired by the button's own removal is the case to rescue.
      if (!event.currentTarget.isConnected) return;
      // An app switch blurs the window, not the action: keep it.
      if (!document.hasFocus()) return;
      const next = event.relatedTarget as Element | null;
      // A dialog opened from this action: the host's fallback still needs it.
      if (next?.closest(DIALOG_SELECTOR)) return;
      if (lastFocused.current === gapType) lastFocused.current = null;
    },
    []
  );

  const orderKey = order.join('|');
  useLayoutEffect(() => {
    const before = previousOrder.current;
    previousOrder.current = order;
    const focused = lastFocused.current;
    if (!focused) return;

    if (order.includes(focused)) {
      // Same gap, possibly a new button (reparented): restore dropped focus.
      if (focusWasDropped()) actionRefs.current.get(focused)?.focus();
      return;
    }

    lastFocused.current = null;
    const target = nextFocusTarget(before, focused, new Set(order));
    // Only rescue focus that the unmount dropped; never steal it. If focus is
    // elsewhere (an open dialog), remember the target for focusFallback.
    if (!focusWasDropped()) {
      pendingTarget.current = target;
      return;
    }
    const el = target ? actionRefs.current.get(target) : null;
    (el ?? headingRef.current)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the order string
  }, [orderKey]);

  const focusFallback = useCallback(() => {
    const pending = pendingTarget.current;
    pendingTarget.current = null;
    // A gap result that committed first may already have placed focus.
    if (panelRef.current?.contains(document.activeElement)) return;
    const survivor =
      lastFocused.current && previousOrder.current.includes(lastFocused.current)
        ? lastFocused.current
        : null;
    const first = previousOrder.current[0];
    const el =
      (pending && actionRefs.current.get(pending)) ||
      (survivor && actionRefs.current.get(survivor)) ||
      (first && actionRefs.current.get(first));
    (el || headingRef.current)?.focus();
  }, [headingRef, panelRef]);

  return { registerAction, onActionFocus, onActionBlur, focusFallback };
}

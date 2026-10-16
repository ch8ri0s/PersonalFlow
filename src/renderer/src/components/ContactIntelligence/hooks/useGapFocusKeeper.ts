// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapFocusKeeper — Story 49.3, shared with Story 49.5. Keeps keyboard focus
 * on the next gap's action when the focused gap resolves and its item
 * unmounts, falling back to `fallbackRef` (the panel heading, or a list row's
 * name).
 */
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import type { GapType } from '../../../ipc/operations/intelligenceOperations';

/** Focus target after `removed` unmounts: next survivor, else previous, else null. */
function nextFocusTarget(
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

/** Keeps keyboard focus inside the panel when the focused gap's item unmounts. */
export function useGapFocusKeeper(
  order: GapType[],
  headingRef: RefObject<HTMLElement | null>
) {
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
  }, []);

  const orderKey = order.join('|');
  useLayoutEffect(() => {
    const before = previousOrder.current;
    previousOrder.current = order;
    const removed = lastFocused.current;
    if (!removed || order.includes(removed)) return;
    lastFocused.current = null;
    const target = nextFocusTarget(before, removed, new Set(order));
    const active = document.activeElement;
    // Only rescue focus that the unmount dropped; never steal it. If focus is
    // elsewhere (an open dialog), remember the target for focusFallback.
    if (active && active !== document.body) {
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
    const first = previousOrder.current[0];
    const el =
      (pending && actionRefs.current.get(pending)) ||
      (first && actionRefs.current.get(first));
    (el || headingRef.current)?.focus();
  }, [headingRef]);

  return { registerAction, onActionFocus, focusFallback };
}

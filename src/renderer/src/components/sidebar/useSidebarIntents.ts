// SPDX-License-Identifier: EUPL-1.2
/**
 * useSidebarIntents — the sidebar frame's pointer and focus handlers
 * (Story 87.6, AD-105). They call `navRailSlice` intents only: no timer, no
 * commit — `useNavRailController` decides what the facts mean.
 *
 * - Pointer enter / leave on the `<aside>` and on the left-edge hot-zone.
 * - One `focusin` and one `focusout` handler on the root: `focusEntered`
 *   with `fromOutside` (the previously focused element is outside the
 *   sidebar) and `focusVisible` (the target matches `:focus-visible` and
 *   focus came from an element, not restored from nowhere);
 *   `focusLeft` when focus moves to an outside target. A `relatedTarget`
 *   inside `[data-shell-popover]` counts as inside, so popover focus return
 *   never arms the latch. A `focusout` with no `relatedTarget` while the
 *   document has lost focus (an app switch) is not a leave.
 * - A capture `pointerover` reports the enter or leave React can miss: inside
 *   the rail or hot-zone an enter, elsewhere a leave.
 */
import { useCallback, useEffect } from 'react';
import type React from 'react';
import { useUIStore } from '../../stores/uiStore';

const SHELL_POPOVER_SELECTOR = '[data-shell-popover]';
const HOT_ZONE_SELECTOR = '[data-rail-hotzone]';

/** `node` is the left-edge hot-zone strip, the rail's other pointer target. */
const isInsideHotZone = (node: EventTarget | null): boolean =>
  node instanceof Element && node.closest(HOT_ZONE_SELECTOR) != null;

/** `node` is inside the sidebar root or a shell popover. */
export const isInsideSidebar = (
  root: HTMLElement | null,
  node: EventTarget | null
): boolean => {
  if (!(node instanceof Node)) return false;
  if (root?.contains(node)) return true;
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest(SHELL_POPOVER_SELECTOR) != null;
};

const matchesFocusVisible = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  try {
    return target.matches(':focus-visible');
  } catch {
    return false;
  }
};

export interface SidebarIntentHandlers {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocus: React.FocusEventHandler<HTMLElement>;
  onBlur: React.FocusEventHandler<HTMLElement>;
}

export const useSidebarIntents = (
  rootRef: React.RefObject<HTMLElement | null>
): SidebarIntentHandlers => {
  const pointerEntered = useUIStore((state) => state.pointerEntered);
  const pointerLeft = useUIStore((state) => state.pointerLeft);
  const focusEntered = useUIStore((state) => state.focusEntered);
  const focusLeft = useUIStore((state) => state.focusLeft);

  // React derives pointer enter / leave from `pointerout` with a
  // `relatedTarget`. When the element the pointer leaves was replaced under
  // it (a mode switch swaps the rail content, or the page re-renders the
  // content), the browser sends no `pointerout` and React reports neither
  // the leave nor the enter. The capture `pointerover` on the new target
  // always arrives: inside the rail or hot-zone it is an enter, elsewhere a
  // leave. Both intents are idempotent, so React's own events still agree.
  useEffect(() => {
    const handleOver = (event: PointerEvent) => {
      const inside =
        isInsideSidebar(rootRef.current, event.target) ||
        isInsideHotZone(event.target);
      if (inside) pointerEntered();
      else pointerLeft();
    };
    globalThis.document.addEventListener('pointerover', handleOver, true);
    return () =>
      globalThis.document.removeEventListener('pointerover', handleOver, true);
  }, [rootRef, pointerEntered, pointerLeft]);

  const onFocus = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      const fromOutside = !isInsideSidebar(
        rootRef.current,
        event.relatedTarget
      );
      // Focus arriving from nowhere is restored, not entered: a closing
      // palette or dialog returns it after its content unmounted, and a
      // window refocus brings it back. Both still match `:focus-visible`
      // after a key press, but neither is keyboard entry, so they never latch.
      const restored = event.relatedTarget === null;
      focusEntered(
        fromOutside,
        !restored && matchesFocusVisible(event.target)
      );
    },
    [rootRef, focusEntered]
  );

  const onBlur = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      // An app switch blurs the window, not the sidebar: focus comes back.
      if (event.relatedTarget === null && !globalThis.document.hasFocus()) {
        return;
      }
      if (!isInsideSidebar(rootRef.current, event.relatedTarget)) focusLeft();
    },
    [rootRef, focusLeft]
  );

  return {
    onPointerEnter: pointerEntered,
    onPointerLeave: pointerLeft,
    onFocus,
    onBlur,
  };
};

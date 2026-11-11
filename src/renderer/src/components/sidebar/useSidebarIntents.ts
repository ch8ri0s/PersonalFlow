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
 * - While the pointer counts as inside, a capture `pointerover` outside the
 *   rail and hot-zone reports the leave React can miss.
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
  const pointerInside = useUIStore((state) => state.pointerInside);

  // React derives pointer leave from `pointerout`/`pointerover` pairs. When
  // the element under a resting pointer is replaced (a mode switch swaps the
  // rail content), the browser's next `pointerover` has no `relatedTarget`
  // and React reports no leave, so the rail would stay open. While the
  // pointer counts as inside, any `pointerover` outside the rail is a leave.
  useEffect(() => {
    if (!pointerInside) return undefined;
    const handleOver = (event: PointerEvent) => {
      if (isInsideSidebar(rootRef.current, event.target)) return;
      if (isInsideHotZone(event.target)) return;
      pointerLeft();
    };
    globalThis.document.addEventListener('pointerover', handleOver, true);
    return () =>
      globalThis.document.removeEventListener('pointerover', handleOver, true);
  }, [pointerInside, rootRef, pointerLeft]);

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

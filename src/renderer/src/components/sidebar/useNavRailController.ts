// SPDX-License-Identifier: EUPL-1.2
/**
 * useNavRailController — the one controller of the sidebar's transient state
 * (Story 87.6; AD-104, AD-105, AD-115). Mounted once, by `AppShell`, with the
 * sidebar root ref it shares with the frame.
 *
 * Parts call the `navRailSlice` intents, which record facts only. This hook
 * reacts to those facts and is the only caller of `commitHoverExpanded`,
 * `commitFocusLatch` and `commitTransitioning`. It owns:
 *
 * - the 150ms enter timer (pointer rest on the rail or the hot-zone) and the
 *   300ms leave timer; pointer re-entry cancels the leave timer;
 * - the single `window` `resize` listener, calling `viewportResized`;
 * - `transitionstart` / `transitionend` / `transitioncancel` on the root,
 *   filtered to the root's own `width`, mirrored as `transitioning`.
 *
 * Guards, re-checked when a timer fires:
 * - a modal open (`selectModalOpen`) freezes the state: a pending open is
 *   cancelled, nothing commits; once it closes, a pending leave re-arms;
 * - `expandOnHover` off blocks pointer, hot-zone and focus expansion;
 * - the LinkedIn column holding the rail blocks pointer and hot-zone, not
 *   focus expansion;
 * - `holdCount > 0` or `focusLatch` blocks the leave collapse.
 *
 * Keyboard entry from outside (`:focus-visible`) latches at once; focus
 * leaving clears the latch (not while a modal holds focus); `escapePressed`
 * and turning `expandOnHover` off collapse and clear it. A lifted guard
 * (modal closed, `expandOnHover` back on, LinkedIn hold released) re-arms the
 * enter timer under a resting pointer.
 *
 * While the effective state is `pinned` nothing commits, and entering it
 * clears `hoverExpanded` and `focusLatch`. Any effective pinned → not-pinned
 * change (unpin, narrowing below 1024px, the LinkedIn hold) commits, in the
 * same tick, `hoverExpanded = pointerInside && pointer guards pass` and
 * `focusLatch = focusInside && :focus-visible && expandOnHover`, so it never
 * snaps shut under the pointer nor leaves a flyout open with nothing inside.
 *
 * A commit that changes the width also commits `transitioning` in the same
 * tick (not under reduced motion), so the flyout shadow waits for the root's
 * `transitionend`.
 */
import { useEffect } from 'react';
import type React from 'react';
import {
  useUIStore,
  selectLinkedInHoldsRail,
  selectModalOpen,
  selectNavRailState,
} from '../../stores/uiStore';
import type { UIStore } from '../../stores/uiStore';

/** Pointer rest before the rail opens. */
export const NAV_ENTER_DELAY_MS = 150;
/** Pointer absence before a hover-expanded rail closes. */
export const NAV_LEAVE_DELAY_MS = 300;
/**
 * Clears a committed `transitioning` should the root's `transitionend`
 * never arrive (180ms width transition plus slack).
 */
export const NAV_TRANSITION_FALLBACK_MS = 400;

const isFocusVisible = (): boolean => {
  const active = globalThis.document.activeElement;
  if (!active) return false;
  try {
    return active.matches(':focus-visible');
  } catch {
    return false;
  }
};

/** Pointer or hot-zone expansion is allowed right now. */
const canPointerExpand = (state: UIStore): boolean =>
  state.expandOnHover &&
  !selectModalOpen(state) &&
  !selectLinkedInHoldsRail(state);

/** Nothing holds a hover-expanded rail open once the pointer is out. */
const canCollapse = (state: UIStore): boolean =>
  !state.pointerInside &&
  state.holdCount === 0 &&
  !state.focusLatch &&
  !selectModalOpen(state);

/** The stored `pinned` applies (not narrow, no LinkedIn hold). */
const isEffectivelyPinned = (state: UIStore): boolean =>
  selectNavRailState(state) === 'pinned';

const isRailWidth = (state: UIStore): boolean =>
  selectNavRailState(state) === 'rail';

const prefersReducedMotion = (): boolean => {
  const win = globalThis.window;
  return (
    typeof win.matchMedia === 'function' &&
    win.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
};

/** Focus is inside the sidebar, by the fact or by the live DOM. */
const isFocusInside = (state: UIStore, root: HTMLElement | null): boolean =>
  state.focusInside ||
  (root?.contains(globalThis.document.activeElement) ?? false);

/** A hold, the latch or a modal ended between `prev` and `latest`. */
const wasReleased = (prev: UIStore, latest: UIStore): boolean =>
  (prev.holdCount > 0 && latest.holdCount === 0) ||
  (prev.focusLatch && !latest.focusLatch) ||
  (selectModalOpen(prev) && !selectModalOpen(latest));

/** A guard on pointer expansion lifted between `prev` and `state`. */
const pointerGuardLifted = (state: UIStore, prev: UIStore): boolean =>
  (selectModalOpen(prev) && !selectModalOpen(state)) ||
  (!prev.expandOnHover && state.expandOnHover) ||
  (selectLinkedInHoldsRail(prev) && !selectLinkedInHoldsRail(state));

type Timer = ReturnType<typeof setTimeout>;

/**
 * Marks the push transition: `commitExpansion(commit)` runs `commit`; when
 * it changes the sidebar's width it commits `transitioning` in the same tick
 * (so elevation waits for the end), unless motion is reduced (the width is
 * instant). The root's `transitionend` clears it; a fallback timer clears it
 * should no transition event ever arrive.
 */
const createTransitionMarker = () => {
  const store = useUIStore;
  let transitionTimer: Timer | null = null;
  const commitExpansion = (commit: () => void) => {
    const wasRail = isRailWidth(store.getState());
    commit();
    if (wasRail === isRailWidth(store.getState()) || prefersReducedMotion()) {
      return;
    }
    store.getState().commitTransitioning(true);
    if (transitionTimer !== null) clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
      transitionTimer = null;
      store.getState().commitTransitioning(false);
    }, NAV_TRANSITION_FALLBACK_MS);
  };
  const dispose = () => {
    if (transitionTimer !== null) clearTimeout(transitionTimer);
    transitionTimer = null;
  };
  return { commitExpansion, dispose };
};

/**
 * The timers and the store reaction, outside React (one per mount).
 * `getRoot` returns the sidebar root, to tell whether focus is inside it.
 */
export const createNavRailReactor = (
  getRoot: () => HTMLElement | null = () => null
) => {
  const store = useUIStore;
  let enterTimer: Timer | null = null;
  let leaveTimer: Timer | null = null;
  const marker = createTransitionMarker();
  const { commitExpansion } = marker;

  const cancelEnter = () => {
    if (enterTimer !== null) clearTimeout(enterTimer);
    enterTimer = null;
  };
  const cancelLeave = () => {
    if (leaveTimer !== null) clearTimeout(leaveTimer);
    leaveTimer = null;
  };
  const cancelAll = () => {
    cancelEnter();
    cancelLeave();
  };

  const commitHover = (expanded: boolean) =>
    commitExpansion(() => store.getState().commitHoverExpanded(expanded));
  const commitLatch = (latched: boolean) =>
    commitExpansion(() => store.getState().commitFocusLatch(latched));
  const collapse = () =>
    commitExpansion(() => {
      store.getState().commitHoverExpanded(false);
      store.getState().commitFocusLatch(false);
    });

  const scheduleEnter = () => {
    cancelEnter();
    enterTimer = setTimeout(() => {
      enterTimer = null;
      const state = store.getState();
      if (
        state.pointerInside &&
        canPointerExpand(state) &&
        !isEffectivelyPinned(state)
      ) {
        commitHover(true);
      }
    }, NAV_ENTER_DELAY_MS);
  };

  const scheduleLeave = () => {
    cancelLeave();
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      const state = store.getState();
      if (state.hoverExpanded && canCollapse(state)) commitHover(false);
    }, NAV_LEAVE_DELAY_MS);
  };

  /**
   * Leaving `pinned` (unpin, narrowing below 1024px, the LinkedIn hold), in
   * the same tick: open under the pointer or a visible focus, guards
   * permitting.
   */
  const onUnpin = (state: UIStore) => {
    cancelAll();
    // No width change into hover-expanded (264 → 264): no transition mark.
    const latest = store.getState();
    latest.commitHoverExpanded(state.pointerInside && canPointerExpand(state));
    store
      .getState()
      .commitFocusLatch(
        state.focusInside && isFocusVisible() && state.expandOnHover
      );
  };

  const onPointerChange = (state: UIStore) => {
    if (state.pointerInside) {
      cancelLeave();
      if (!state.hoverExpanded && canPointerExpand(state)) scheduleEnter();
      return;
    }
    cancelEnter();
    if (state.hoverExpanded) scheduleLeave();
  };

  /**
   * Keyboard entry latches at once (guards permitting); focus leaving
   * unlatches — except while a modal is open (it took focus, the rail stays
   * frozen); once it closes, the latch survives only if focus is inside.
   */
  const reactToFocus = (state: UIStore, prev: UIStore) => {
    const modalOpen = selectModalOpen(state);
    if (
      state.keyboardEntrySeq !== prev.keyboardEntrySeq &&
      state.expandOnHover &&
      !modalOpen
    ) {
      commitLatch(true);
    }
    const left = !state.focusInside && prev.focusInside;
    const modalClosed = selectModalOpen(prev) && !modalOpen;
    if (
      !modalOpen &&
      store.getState().focusLatch &&
      (left || (modalClosed && !isFocusInside(store.getState(), getRoot())))
    ) {
      commitLatch(false);
    }
  };

  /** A hold, latch or modal ended: a pointer already out arms the leave. */
  const rearmLeave = (prev: UIStore) => {
    const latest = store.getState();
    if (!wasReleased(prev, latest) || leaveTimer !== null) return;
    if (latest.hoverExpanded && !latest.pointerInside) scheduleLeave();
  };

  /** A guard lifted under a resting pointer: arm the enter timer again. */
  const rearmEnter = (state: UIStore, prev: UIStore) => {
    const latest = store.getState();
    if (
      pointerGuardLifted(state, prev) &&
      enterTimer === null &&
      latest.pointerInside &&
      !latest.hoverExpanded &&
      canPointerExpand(latest)
    ) {
      scheduleEnter();
    }
  };

  /** While effectively pinned nothing commits; entering it clears both. */
  const reactToPinned = (state: UIStore, prev: UIStore): boolean => {
    const pinned = isEffectivelyPinned(state);
    const wasPinned = isEffectivelyPinned(prev);
    if (pinned) {
      if (!wasPinned) cancelAll();
      store.getState().commitHoverExpanded(false);
      store.getState().commitFocusLatch(false);
      return true;
    }
    if (wasPinned) {
      onUnpin(state);
      return true;
    }
    return false;
  };

  const react = (state: UIStore, prev: UIStore) => {
    if (reactToPinned(state, prev)) return;
    if (selectModalOpen(state) && !selectModalOpen(prev)) cancelEnter();
    if (prev.expandOnHover && !state.expandOnHover) {
      cancelAll();
      return collapse();
    }
    if (state.escapeSeq !== prev.escapeSeq) {
      cancelAll();
      return collapse();
    }
    if (state.pointerInside !== prev.pointerInside) onPointerChange(state);
    reactToFocus(state, prev);
    rearmLeave(prev);
    rearmEnter(state, prev);
  };

  const dispose = () => {
    cancelAll();
    marker.dispose();
  };

  return { react, dispose };
};

export function useNavRailController(
  rootRef: React.RefObject<HTMLElement | null>
): void {
  // Timers, the store reaction and the resize listener.
  useEffect(() => {
    const store = useUIStore;
    const reactor = createNavRailReactor(() => rootRef.current);
    const unsubscribe = store.subscribe(reactor.react);

    const handleResize = () =>
      store.getState().viewportResized(globalThis.window.innerWidth);
    handleResize();
    globalThis.window.addEventListener('resize', handleResize);

    return () => {
      unsubscribe();
      reactor.dispose();
      globalThis.window.removeEventListener('resize', handleResize);
    };
  }, [rootRef]);

  // The root's own width transition, mirrored as `transitioning`.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const commit = useUIStore.getState().commitTransitioning;
    const isOwnWidth = (event: TransitionEvent) =>
      event.target === root && event.propertyName === 'width';
    const handleStart = (event: TransitionEvent) => {
      if (isOwnWidth(event)) commit(true);
    };
    const handleEnd = (event: TransitionEvent) => {
      if (isOwnWidth(event)) commit(false);
    };
    root.addEventListener('transitionstart', handleStart);
    root.addEventListener('transitionend', handleEnd);
    root.addEventListener('transitioncancel', handleEnd);
    return () => {
      root.removeEventListener('transitionstart', handleStart);
      root.removeEventListener('transitionend', handleEnd);
      root.removeEventListener('transitioncancel', handleEnd);
      commit(false);
    };
  }, [rootRef]);
}

export default useNavRailController;

// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding graph pane's motion rules (Story 93.2, UX-DR17), pure so a
 * fake clock can prove them:
 *
 * - data is applied at most every 333ms (1000ms with reduced motion), the
 *   latest value winning;
 * - each applied batch grows its new nodes in one transition of at most
 *   300ms, and no transition runs past 5s after the first contact appeared;
 * - with `prefers-reduced-motion` there is never a transition.
 */

/** At most three redraws a second. */
export const APPLY_INTERVAL_MS = 333;
/** Reduced motion: at most one redraw a second. */
export const APPLY_INTERVAL_REDUCED_MS = 1000;
/** The longest a batch's grow transition lasts. */
export const MAX_TRANSITION_MS = 300;
/** No motion that starts by itself lasts past this (WCAG 2.2.2). */
export const MOTION_CUTOFF_MS = 5000;

/** Runs `fn` after `delayMs`; returns a cancel. */
export type Schedule = (fn: () => void, delayMs: number) => () => void;

export interface ApplyGateOptions<T> {
  minIntervalMs: number;
  now: () => number;
  schedule: Schedule;
  apply: (value: T) => void;
}

export interface ApplyGate<T> {
  /** Offer a value: applied now, or at the next free slot if a newer one does not replace it. */
  offer: (value: T) => void;
  /** Drop a pending value and its timer. */
  dispose: () => void;
}

/**
 * A latest-wins gate: the first value applies at once; later values apply no
 * sooner than `minIntervalMs` after the previous apply, and a value still
 * waiting is replaced by a newer one.
 */
export function createApplyGate<T>({
  minIntervalMs,
  now,
  schedule,
  apply,
}: ApplyGateOptions<T>): ApplyGate<T> {
  let lastAppliedAt = Number.NEGATIVE_INFINITY;
  let pending: { value: T } | null = null;
  let cancelTimer: (() => void) | null = null;

  const flush = () => {
    cancelTimer = null;
    if (!pending) return;
    const { value } = pending;
    pending = null;
    lastAppliedAt = now();
    apply(value);
  };

  return {
    offer(value) {
      pending = { value };
      if (cancelTimer) return; // the waiting slot takes the newer value
      const wait = lastAppliedAt + minIntervalMs - now();
      if (wait <= 0) {
        flush();
        return;
      }
      cancelTimer = schedule(flush, wait);
    },
    dispose() {
      pending = null;
      cancelTimer?.();
      cancelTimer = null;
    },
  };
}

export interface TransitionInput {
  /** When the first contact appeared in the pane; null before. */
  firstContactAt: number | null;
  now: number;
  reducedMotion: boolean;
}

/**
 * The grow transition for a batch applied at `now`, in ms; 0 means the batch
 * appears in one step. Clipped so it never runs past the 5s cutoff.
 */
export function transitionFor({
  firstContactAt,
  now,
  reducedMotion,
}: TransitionInput): number {
  if (reducedMotion || firstContactAt === null) return 0;
  const left = firstContactAt + MOTION_CUTOFF_MS - now;
  if (left <= 0) return 0;
  return Math.min(MAX_TRANSITION_MS, left);
}

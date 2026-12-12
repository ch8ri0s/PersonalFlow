// SPDX-License-Identifier: EUPL-1.2
/**
 * The helper pills over the graph pane (Story 93.8, UX-DR19): each helper's
 * full name in a pill centred on its anchor. Card fill, 2px accent-orange
 * stroke, 600 label in nav-fg, and a 2px navy ring outside the stroke in
 * light only (dark draws no ring, like "You"). Never truncated (no wrap, no
 * max width), not focusable, `aria-hidden` (the caption carries the text),
 * no transition.
 *
 * Positions are pane pixels relative to the overlay. The canvas moves the
 * pills on every sigma render through `data-helper-id` (no React render per
 * frame); `place` gives each pill its first position. Every placement keeps
 * the whole pill inside the overlay (the pane clips its overflow), so a long
 * name near the right edge is shifted in, never cut.
 */
import React, { useCallback, useLayoutEffect, useRef } from 'react';
import type { GraphHelper, Point } from './onboardingGraphModel';

export const HELPER_PILL_ATTRIBUTE = 'data-helper-id';

/** `value` kept at least `half` from both ends of `[0, length]`. */
function clampCentre(value: number, half: number, length: number): number {
  if (half * 2 >= length) return length / 2;
  return Math.min(Math.max(value, half), length - half);
}

/**
 * Moves one pill's centre to a pane pixel point, clamped so the whole pill
 * stays inside its overlay; the raw point while the overlay is unmeasured.
 */
export function placePill(pill: HTMLElement, point: Point): void {
  const overlay = pill.parentElement;
  const width = overlay?.clientWidth ?? 0;
  const height = overlay?.clientHeight ?? 0;
  const measured = width > 0 && height > 0;
  const x = measured
    ? clampCentre(point.x, pill.offsetWidth / 2, width)
    : point.x;
  const y = measured
    ? clampCentre(point.y, pill.offsetHeight / 2, height)
    : point.y;
  pill.style.left = `${x}px`;
  pill.style.top = `${y}px`;
}

export interface OnboardingHelperPillsProps {
  helpers: readonly GraphHelper[];
  /** A helper's pane pixel point, or `null` before the pane is measured. */
  place: (id: string) => Point | null;
  overlayRef?: React.Ref<HTMLDivElement>;
}

export const OnboardingHelperPills: React.FC<OnboardingHelperPillsProps> = ({
  helpers,
  place,
  overlayRef,
}) => {
  const localRef = useRef<HTMLDivElement | null>(null);
  const setOverlay = useCallback(
    (element: HTMLDivElement | null) => {
      localRef.current = element;
      if (typeof overlayRef === 'function') overlayRef(element);
      else if (overlayRef) {
        (overlayRef as React.MutableRefObject<HTMLDivElement | null>).current =
          element;
      }
    },
    [overlayRef]
  );

  // The first placement clamps too (React's inline style is the raw point).
  useLayoutEffect(() => {
    localRef.current
      ?.querySelectorAll<HTMLElement>(`[${HELPER_PILL_ATTRIBUTE}]`)
      .forEach((pill) => {
        const point = place(pill.getAttribute(HELPER_PILL_ATTRIBUTE) ?? '');
        if (point) placePill(pill, point);
      });
  });

  return (
    <div
      ref={setOverlay}
      data-testid="onboarding-graph-helpers"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
    >
      {helpers.map((helper) => {
        const point = place(helper.id) ?? { x: 0, y: 0 };
        return (
          <span
            key={helper.id}
            {...{ [HELPER_PILL_ATTRIBUTE]: helper.id }}
            data-testid={`onboarding-graph-helper-${helper.id}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-setup-accent-orange bg-setup-card px-[10px] py-[2px] whitespace-nowrap text-setup-graph-label text-setup-nav-fg shadow-[0_0_0_2px_var(--setup-graph-ring)] dark:shadow-none"
            style={{ left: point.x, top: point.y, fontWeight: 600 }}
          >
            {helper.name}
          </span>
        );
      })}
    </div>
  );
};

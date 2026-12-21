// SPDX-License-Identifier: EUPL-1.2
/**
 * useRailRovingFocus — the Classic nav as one Tab stop (Story 87.4, FR5,
 * NFR-A1/A2; EXPERIENCE › Tab order).
 *
 * The roving set is every `[data-rail-item]` inside the sidebar root, in DOM
 * order: the three groups, then footer Settings. Graph-mode content carries
 * no `data-rail-item`, so in Graph mode the set is empty and nothing is
 * touched.
 *
 * - Tabindex: exactly one item is `tabIndex=0` — the `aria-current="page"`
 *   item, else the first (Dashboard) — the rest `-1`. Recomputed when
 *   `activeNavRoute` changes and whenever the nav subtree mutates (items
 *   arrive after the rail boundary's Suspense, `aria-current` moves). Never
 *   written inside a `radiogroup`.
 * - Keys (one handler on the root, acting only on a `[data-rail-item]` target
 *   whose event is not already `defaultPrevented`, with no Ctrl/Meta/Alt):
 *   ↓ / ↑ move to the next / previous item, no wrap; Home / End to the first
 *   / last. Moving focus leaves `tabIndex` alone, so Tab entry stays on the
 *   current item. Enter keeps native activation; Space on a link clicks it
 *   (a button activates natively); a held
 *   Space's auto-repeat keydowns click nothing more. Focus stays on the activated item.
 */
import { useCallback, useEffect } from 'react';
import type React from 'react';

const RAIL_ITEM_SELECTOR = '[data-rail-item]';

/** The roving set inside `root`, in DOM order, outside any `radiogroup`. */
const getRailItems = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(RAIL_ITEM_SELECTOR)).filter(
    (item) => !item.closest('[role="radiogroup"]')
  );

/** Makes the current item (else the first) the set's only Tab stop. */
export const syncRailTabStops = (root: HTMLElement): void => {
  const items = getRailItems(root);
  if (items.length === 0) return;
  const entry =
    items.find((item) => item.getAttribute('aria-current') === 'page') ??
    items[0];
  for (const item of items) {
    const tabIndex = item === entry ? 0 : -1;
    if (item.tabIndex !== tabIndex) item.tabIndex = tabIndex;
  }
};

/** The index focus moves to for `key`, or `null` if the key isn't ours. */
const targetIndex = (
  key: string,
  index: number,
  count: number
): number | null => {
  switch (key) {
    case 'ArrowDown':
      return Math.min(index + 1, count - 1);
    case 'ArrowUp':
      return Math.max(index - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
};

export const useRailRovingFocus = (
  rootRef: React.RefObject<HTMLElement | null>,
  activeNavRoute: string | null
): React.KeyboardEventHandler<HTMLElement> => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    syncRailTabStops(root);
    const observer = new MutationObserver(() => syncRailTabStops(root));
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current', 'data-rail-item'],
    });
    return () => observer.disconnect();
  }, [rootRef, activeNavRoute]);

  return useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      const root = rootRef.current;
      const target = event.target;
      if (
        !root ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(target instanceof HTMLElement) ||
        !target.matches(RAIL_ITEM_SELECTOR)
      ) {
        return;
      }
      if (event.key === ' ' && target.tagName === 'A') {
        event.preventDefault();
        // A held Space auto-repeats: activate once, on the first keydown.
        if (!event.repeat) target.click();
        return;
      }
      const items = getRailItems(root);
      const index = items.indexOf(target);
      if (index < 0) return;
      const next = targetIndex(event.key, index, items.length);
      if (next === null) return;
      event.preventDefault();
      items[next].focus();
    },
    [rootRef]
  );
};

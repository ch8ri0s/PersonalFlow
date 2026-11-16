// SPDX-License-Identifier: EUPL-1.2
/**
 * RailHint — the one-time first-run hint beside the rail's first item
 * (Story 87.11; AD-106, AD-117; EXPERIENCE › State Patterns › First run).
 *
 * - On first mount it evaluates once (`isRailHintEligible`, through the
 *   store's selectors): the hint was not seen, `window.__E2E__` is not true,
 *   the state is `rail`, `expandOnHover` is on and the mode is Classic. If
 *   any check fails it calls `dismissHint()` and renders nothing, ever.
 * - Otherwise it waits for the sidebar root and its first `[data-rail-item]`
 *   (the rail content is lazy) and shows the inverted shell tooltip 10px to
 *   its right, kept inside the viewport: `sidebar.firstRunHint` with
 *   `formatShortcut('B')` in a `TooltipKbd`. It is a positioned portal over
 *   the measured rect (re-measured on item resize, sidebar scroll and window
 *   resize) — no new focusable trigger; while shown the item is
 *   `aria-describedby` it.
 * - It dismisses through `dismissHint()` (the only writer of
 *   `railHintSeen`) when the state leaves `rail` (hover-expand or pin), the
 *   mode leaves Classic or `expandOnHover` turns off; on an `Esc` nothing
 *   else handled while no modal or layer was open when the key went down; or
 *   `RAIL_HINT_TIMEOUT_MS` after it is shown in a visible, focused window.
 * - Reduced motion: the inverted tooltip's fade is `motion-safe` only.
 */
import React, { useCallback, useEffect, useId, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../hooks';
import {
  useUIStore,
  selectExpandOnHover,
  selectLayerOpen,
  selectModalOpen,
  selectNavRailState,
  selectRailHintSeen,
  selectViewMode,
} from '../../stores/uiStore';
import type { UIStore } from '../../stores/uiStore';
import {
  INVERTED_TOOLTIP_CLASS,
  SHELL_TOOLTIP_OFFSET,
  TooltipKbd,
} from '../../ui/Tooltip';
import { cn } from '../../utils/cn';
import { formatShortcut } from '../../utils/platform';

/** How long the hint stays (in a visible, focused window) before it goes. */
export const RAIL_HINT_TIMEOUT_MS = 8000;

/** The hint never comes closer than this to a viewport edge. */
export const RAIL_HINT_VIEWPORT_MARGIN = 8;

/** The narrowest the hint gets (it wraps) before it shifts left instead. */
export const RAIL_HINT_MIN_WIDTH = 160;

const RAIL_ITEM_SELECTOR = '[data-rail-item]';

/** Stands in for `{{shortcut}}` so the kbd can replace it in the line. */
const SHORTCUT_SLOT = '';

/** The first-mount gate: every condition under which the hint may show. */
export const isRailHintEligible = (state: UIStore): boolean =>
  !selectRailHintSeen(state) &&
  globalThis.window?.__E2E__ !== true &&
  selectNavRailState(state) === 'rail' &&
  selectExpandOnHover(state) &&
  selectViewMode(state) === 'classic';

interface Anchor {
  item: HTMLElement;
  top: number;
  right: number;
  height: number;
}

const measure = (item: HTMLElement): Anchor => {
  const { top, right, height } = item.getBoundingClientRect();
  return { item, top, right, height };
};

/**
 * Watch `root` for its first rail item, then keep its rect current (item
 * resize, scroll inside the sidebar, window resize). Returns the cleanup.
 */
function trackFirstItem(
  root: HTMLElement,
  onAnchor: (anchor: Anchor) => void
): () => void {
  const cleanups: Array<() => void> = [];
  const track = (item: HTMLElement) => {
    const update = () => onAnchor(measure(item));
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(update);
      resizeObserver.observe(item);
      cleanups.push(() => resizeObserver.disconnect());
    }
    root.addEventListener('scroll', update, true);
    globalThis.window.addEventListener('resize', update);
    cleanups.push(() => {
      root.removeEventListener('scroll', update, true);
      globalThis.window.removeEventListener('resize', update);
    });
  };
  const find = () => root.querySelector<HTMLElement>(RAIL_ITEM_SELECTOR);
  const first = find();
  if (first) {
    track(first);
  } else {
    const observer = new MutationObserver(() => {
      const item = find();
      if (!item) return;
      observer.disconnect();
      track(item);
    });
    observer.observe(root, { childList: true, subtree: true });
    cleanups.push(() => observer.disconnect());
  }
  return () => cleanups.forEach((cleanup) => cleanup());
}

/**
 * The first `[data-rail-item]` in `rootRef` and its rect while `enabled`;
 * `null` until both the root and the lazy item exist. A root not attached
 * yet is retried each animation frame.
 */
function useRailItemAnchor(
  rootRef: RefObject<HTMLElement | null>,
  enabled: boolean
): Anchor | null {
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let stopTracking: (() => void) | null = null;
    let frame = 0;
    const start = () => {
      const root = rootRef.current;
      if (root) stopTracking = trackFirstItem(root, setAnchor);
      else frame = globalThis.requestAnimationFrame(start);
    };
    start();
    return () => {
      globalThis.cancelAnimationFrame(frame);
      stopTracking?.();
    };
  }, [rootRef, enabled]);

  return enabled ? anchor : null;
}

const windowAttended = (): boolean =>
  globalThis.document.visibilityState === 'visible' &&
  globalThis.document.hasFocus();

/** Calls `onElapsed` `RAIL_HINT_TIMEOUT_MS` after the window is attended. */
function useAttendedTimeout(active: boolean, onElapsed: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startWhenAttended = () => {
      if (timer !== null || !windowAttended()) return;
      timer = globalThis.setTimeout(onElapsed, RAIL_HINT_TIMEOUT_MS);
      unlisten();
    };
    const unlisten = () => {
      globalThis.window.removeEventListener('focus', startWhenAttended);
      globalThis.document.removeEventListener(
        'visibilitychange',
        startWhenAttended
      );
    };
    globalThis.window.addEventListener('focus', startWhenAttended);
    globalThis.document.addEventListener('visibilitychange', startWhenAttended);
    startWhenAttended();
    return () => {
      unlisten();
      if (timer !== null) globalThis.clearTimeout(timer);
    };
  }, [active, onElapsed]);
}

/**
 * Esc dismisses unless something else handled it or a modal / layer was
 * open when it went down. The modal or layer state is snapshot in the
 * capture phase, before an Esc that closes a modal lowers its count.
 */
function useEscapeDismiss(active: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    const blocked = new WeakSet<KeyboardEvent>();
    const onCapture = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const state = useUIStore.getState();
      if (selectModalOpen(state) || selectLayerOpen(state)) blocked.add(event);
    };
    const onBubble = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (blocked.has(event)) return;
      onEscape();
    };
    globalThis.window.addEventListener('keydown', onCapture, true);
    globalThis.window.addEventListener('keydown', onBubble);
    return () => {
      globalThis.window.removeEventListener('keydown', onCapture, true);
      globalThis.window.removeEventListener('keydown', onBubble);
    };
  }, [active, onEscape]);
}

/** Points `item`'s `aria-describedby` at `id` until cleanup. */
function useDescribedBy(item: HTMLElement | null, id: string): void {
  useEffect(() => {
    if (!item) return undefined;
    const tokens = (item.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((token) => token !== '' && token !== id);
    item.setAttribute('aria-describedby', [...tokens, id].join(' '));
    return () => {
      const rest = (item.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter((token) => token !== '' && token !== id);
      if (rest.length > 0)
        item.setAttribute('aria-describedby', rest.join(' '));
      else item.removeAttribute('aria-describedby');
    };
  }, [item, id]);
}

/**
 * `sidebar.firstRunHint` with its `{{shortcut}}` rendered as a kbd. A
 * translation without the placeholder gets the kbd once, after the text.
 */
export const HintLine: React.FC = () => {
  const { tSidebar } = useTranslation();
  const [before, ...rest] = tSidebar('firstRunHint', {
    shortcut: SHORTCUT_SLOT,
  }).split(SHORTCUT_SLOT);
  const kbd = <TooltipKbd>{formatShortcut('B')}</TooltipKbd>;
  if (rest.length === 0) {
    return (
      <span>
        {before} {kbd}
      </span>
    );
  }
  return (
    <span>
      {before}
      {kbd}
      {rest.join('')}
    </span>
  );
};

/** The hint's fixed position, kept inside the viewport. */
const hintStyle = (anchor: Anchor): React.CSSProperties => {
  const margin = RAIL_HINT_VIEWPORT_MARGIN;
  const { innerWidth, innerHeight } = globalThis.window;
  const left = Math.max(
    margin,
    Math.min(
      anchor.right + SHELL_TOOLTIP_OFFSET,
      innerWidth - margin - RAIL_HINT_MIN_WIDTH
    )
  );
  const top = Math.max(
    margin,
    Math.min(anchor.top + anchor.height / 2, innerHeight - margin)
  );
  return {
    top,
    left,
    maxWidth: innerWidth - left - margin,
    transform: 'translateY(-50%)',
  };
};

interface RailHintProps {
  /** The sidebar root, which holds the rail items. */
  rootRef: RefObject<HTMLElement | null>;
}

export const RailHint: React.FC<RailHintProps> = ({ rootRef }) => {
  const [eligible] = useState(() => isRailHintEligible(useUIStore.getState()));
  const [dismissed, setDismissed] = useState(false);
  const navRailState = useUIStore(selectNavRailState);
  const viewMode = useUIStore(selectViewMode);
  const expandOnHover = useUIStore(selectExpandOnHover);
  const dismissHint = useUIStore((state) => state.dismissHint);
  const hintId = useId();
  const active = eligible && !dismissed;
  const anchor = useRailItemAnchor(rootRef, active);
  const visible = anchor !== null;

  const dismiss = useCallback(() => {
    setDismissed(true);
    dismissHint();
  }, [dismissHint]);

  // The gate failed: rule the hint out for good.
  useEffect(() => {
    if (!eligible) dismissHint();
  }, [eligible, dismissHint]);

  // Hover-expand, pin, a switch to Graph mode or expand-on-hover turned off.
  useEffect(() => {
    if (
      active &&
      (navRailState !== 'rail' || viewMode !== 'classic' || !expandOnHover)
    ) {
      dismiss();
    }
  }, [active, navRailState, viewMode, expandOnHover, dismiss]);

  useAttendedTimeout(visible, dismiss);
  useEscapeDismiss(visible, dismiss);
  useDescribedBy(anchor?.item ?? null, hintId);

  if (!anchor) return null;
  return createPortal(
    <div
      id={hintId}
      role="tooltip"
      data-testid="rail-hint"
      data-variant="inverted"
      data-side="right"
      data-state="instant-open"
      className={cn(
        INVERTED_TOOLTIP_CLASS,
        'pointer-events-none fixed flex-wrap whitespace-normal'
      )}
      style={hintStyle(anchor)}
    >
      <HintLine />
    </div>,
    globalThis.document.body
  );
};

export default RailHint;

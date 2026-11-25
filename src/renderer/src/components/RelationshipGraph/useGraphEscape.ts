// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphEscape — the graph's one Escape handler (Story 86.10, AR7, NFR-A1,
 * AD-107).
 *
 * `KnowledgeGraphView` registers it, so it runs on both graph hosts: the
 * Graph-mode canvas and the Classic `/network` page. It is a single `window`
 * `keydown` listener in the capture phase, so it runs before any listener
 * further down the tree, including Radix's own Escape listener (a `document`
 * capture listener). A layer's `stopPropagation()` therefore cannot shield
 * the graph, which is why the handler first checks what is in front of the
 * graph, and returns without acting when any of these is true:
 *
 * - the event target is a text field outside the graph's overlays (DW-248):
 *   the field keeps its Escape (e.g. the Classic `/network` search box clears
 *   itself). A text field inside `[data-graph-overlay]` — the graph search
 *   overlay's input — does not yield, nor does a non-text `input` (checkbox,
 *   radio, range, button types, color, file, image), a `<select>` or a
 *   combobox trigger that is not an `input` / `textarea`;
 * - a modal or the command palette is open (`selectModalOpen`);
 * - a non-modal layer is open: a popover or menu counted in the store
 *   (`selectLayerOpen`), or a Radix layer other than a tooltip (a popper
 *   wrapper without `[role="tooltip"]`: dropdown menu, select, popover);
 * - a shell tooltip is open (Story 87.8): Radix closes it on this Escape,
 *   and the graph acts only on the next press;
 * - the event target is inside a shell side panel (the AI chat, the
 *   contextual drawer), a shell popover, a menu, the hidden-count disclosure
 *   or a dialog that is not a graph overlay.
 *
 * It also ignores an auto-repeated Escape (a held key) and one that cancels
 * an IME composition.
 *
 * Otherwise one press does one of two things. If the host's
 * `onEscapeOverlays` closed the graph search overlay, it stops there.
 * Otherwise it clears the focus camera, isolation and node detail together.
 * It calls `preventDefault()` only when something was closed or cleared, and
 * it never stops propagation.
 *
 * When the press closed the search overlay or node detail, focus would drop
 * to `<body>` with the unmounted overlay (DW-247). After the next frame, once
 * the overlay is gone, the host's `focusFallback` moves it to the graph — but
 * only if focus is still on `<body>` (or nowhere). The pending frame is
 * cancelled on unmount and when a newer press schedules another.
 */

import { useEffect, useLayoutEffect, useRef } from 'react';

import { isTextEntryTarget } from '../../hooks/ui/isTextEntryTarget';

import {
  selectLayerOpen,
  selectModalOpen,
  useUIStore,
} from '../../stores/uiStore';

/** A Radix popper layer — dropdown menu, select, popover or tooltip. */
const RADIX_POPPER_WRAPPER = '[data-radix-popper-content-wrapper]';

/** Inside a tooltip's popper wrapper (Radix renders a hidden `role="tooltip"`). */
const TOOLTIP = '[role="tooltip"]';

/**
 * Layers in front of the graph that own an Escape pressed inside them.
 * `data-shell-panel` marks the shell's side panels; `data-shell-popover` is
 * set by Story 88.3; graph overlays mark their dialog with
 * `data-graph-overlay`, so only non-graph dialogs match (ARIA or native
 * `<dialog>`).
 */
const FRONT_LAYER = [
  '[data-shell-panel]',
  '[data-shell-popover]',
  '[role="menu"]',
  '[data-graph-disclosure]',
  '[role="dialog"]:not([data-graph-overlay])',
  'dialog:not([data-graph-overlay])',
].join(', ');

/** Graph overlays (search, node detail): their text fields do not yield. */
const GRAPH_OVERLAY = '[data-graph-overlay]';

export interface UseGraphEscapeOptions {
  /** Clears the canvas isolation; true when isolation was active. */
  clearIsolation: () => boolean;
  /** Clears the focus camera; true when a node was focused or queued. */
  clearFocus: () => boolean;
  /** Closes node detail; true when it was open. */
  closeNodeDetail: () => boolean;
  /**
   * Graph mode only: closes the graph search overlay and returns true when it
   * did. A true result ends the press: isolation, focus and node detail stay.
   */
  onEscapeOverlays?: () => boolean;
  /**
   * Moves focus to the graph. Called a frame after a press that closed the
   * search overlay or node detail, only when focus was left on `<body>`.
   */
  focusFallback?: () => void;
}

/** True while a Radix layer other than a tooltip is open. */
function isNonTooltipRadixLayerOpen(): boolean {
  return Array.from(document.querySelectorAll(RADIX_POPPER_WRAPPER)).some(
    (wrapper) => wrapper.querySelector(TOOLTIP) === null
  );
}

/**
 * True while a Radix tooltip is open (not fading out): its own Escape closes
 * it first, so the graph defers to the next press (Story 87.8).
 */
function isTooltipOpen(): boolean {
  return (
    document.querySelector(
      `${RADIX_POPPER_WRAPPER} ${TOOLTIP}:not([data-state="closed"])`
    ) !== null
  );
}

/** True when `target` sits inside a layer that owns its own Escape. */
function isInFrontLayer(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FRONT_LAYER) !== null;
}

/**
 * `input` types that are not text: Escape on them is not "the user typing",
 * so the graph still acts (`isTextEntryTarget` matches every `input`).
 */
const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'range',
  'button',
  'submit',
  'reset',
  'color',
  'file',
  'image',
]);

/** True when the target is a text field that is not in a graph overlay. */
function isTextFieldOutsideGraphOverlay(target: EventTarget | null): boolean {
  if (!isTextEntryTarget(target) || !(target instanceof Element)) return false;
  if (
    target instanceof HTMLInputElement &&
    NON_TEXT_INPUT_TYPES.has(target.type)
  ) {
    return false;
  }
  // A `<select>` or a combobox trigger (e.g. Radix Select's
  // `<button role="combobox">`) is not a text field.
  if (target instanceof HTMLSelectElement) return false;
  if (
    target.closest('[role="combobox"]') !== null &&
    !(target instanceof HTMLInputElement) &&
    !(target instanceof HTMLTextAreaElement)
  ) {
    return false;
  }
  return target.closest(GRAPH_OVERLAY) === null;
}

/**
 * A frame later (the closed overlay has unmounted), focus left on `<body>`
 * moves to the graph through the host's `focusFallback`. Returns the frame
 * handle, so the caller can cancel it (unmount, or a newer press).
 */
function scheduleFocusFallback(
  focusFallback: (() => void) | undefined
): number | null {
  if (!focusFallback) return null;
  return globalThis.requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) focusFallback();
  });
}

/** True when the Escape belongs to something in front of the graph. */
function escapeBelongsToFrontLayer(event: KeyboardEvent): boolean {
  const state = useUIStore.getState();
  return (
    selectModalOpen(state) ||
    selectLayerOpen(state) ||
    isNonTooltipRadixLayerOpen() ||
    isTooltipOpen() ||
    isInFrontLayer(event.target)
  );
}

export function useGraphEscape(options: UseGraphEscapeOptions): void {
  // The latest options, so the listener is registered once per mount and
  // never reads a stale closure — updated before the browser can deliver the
  // next keypress.
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    /** The pending focus-fallback frame, cancelled on unmount or re-press. */
    let fallbackFrame: number | null = null;
    const cancelFallback = () => {
      if (fallbackFrame !== null)
        globalThis.cancelAnimationFrame(fallbackFrame);
      fallbackFrame = null;
    };
    const fallBackLater = (focusFallback: (() => void) | undefined) => {
      cancelFallback();
      fallbackFrame = scheduleFocusFallback(focusFallback);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.repeat || event.isComposing) return;
      if (isTextFieldOutsideGraphOverlay(event.target)) return;
      if (escapeBelongsToFrontLayer(event)) return;

      const {
        onEscapeOverlays,
        clearIsolation,
        clearFocus,
        closeNodeDetail,
        focusFallback,
      } = optionsRef.current;
      if (onEscapeOverlays?.() === true) {
        event.preventDefault();
        fallBackLater(focusFallback);
        return;
      }

      // All three run on every press (no short-circuit): one Escape is one
      // state transition. Focus first: its full-extent reset also clears an
      // active isolation and frames the view once, so `clearIsolation` then
      // only has work when nothing was focused.
      const focusCleared = clearFocus();
      const isolationCleared = clearIsolation();
      const detailClosed = closeNodeDetail();
      if (focusCleared || isolationCleared || detailClosed) {
        event.preventDefault();
      }
      if (detailClosed) fallBackLater(focusFallback);
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      cancelFallback();
    };
  }, []);
}

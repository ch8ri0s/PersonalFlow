// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInProfileStop — keyboard into and out of the LinkedIn column's
 * native profile view (Story 87.12; AR20, AD-4, AD-115).
 *
 * - Into: activating the "LinkedIn profile" stop invokes
 *   `kg:linkedin-tab:focus`, which focuses the view's webContents in main.
 *   Success records that the view holds focus; the next `focusin` in the app
 *   document or a forwarded key clears it.
 * - Out: main forwards only Esc, ⌘K and ⌘⇧A (after refocusing the app
 *   webContents) over `linkedin-tab:key-forwarded`. The column — the only
 *   subscriber while mounted — runs the action directly, never through a
 *   synthetic `keydown`: `escape` focuses the stop (a second Esc there closes
 *   the column through `useColumnEscape`); `cmd-k` focuses the stop and opens
 *   the palette; `cmd-shift-a` focuses the stop and toggles the AI panel. The
 *   stop is focused first so the overlay's own focus-restore lands on it.
 * - Detach while the view holds focus (modal, palette, popover, menu,
 *   review, offline, sign-out): focus moves to the stop, never `<body>` —
 *   unless something outside the column already took focus (an overlay's
 *   own focus trap). Where the stop is not rendered (review, offline, not
 *   connected), the column heading (`tabindex="-1"`) takes focus instead,
 *   for forwarded keys too.
 */
import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { useUIStore } from '../../../stores/uiStore';
import { logger } from '../../../utils/logger';
import {
  focusLinkedInTab,
  onLinkedInTabKeyForwarded,
} from '../../../ipc/operations/linkedinTabOperations';
import {
  LINKEDIN_COLUMN_ID,
  LINKEDIN_COLUMN_TITLE_ID,
} from '../../../config/shellIds';

export interface LinkedInProfileStopApi {
  stopRef: React.RefObject<HTMLButtonElement | null>;
  /** Enter / Space / click on the stop: move focus into the native view. */
  activate: () => void;
}

/**
 * Whether focusing the stop now would take focus from something that
 * legitimately holds it (an overlay outside the column).
 */
const focusHeldElsewhere = (target: HTMLElement): boolean => {
  const doc = globalThis.document;
  const active = doc.activeElement;
  if (!active || active === doc.body) return false;
  const column =
    target.closest(`#${LINKEDIN_COLUMN_ID}`) ?? target.parentElement;
  return !(column?.contains(active) ?? false);
};

/** The stop, or the column heading when the stop is not rendered. */
const findFocusTarget = (
  stopRef: React.RefObject<HTMLButtonElement | null>
): HTMLElement | null =>
  stopRef.current ??
  globalThis.document.getElementById(LINKEDIN_COLUMN_TITLE_ID);

/**
 * Tracks whether the native view holds keyboard focus. Set when the focus
 * invoke succeeds (unless focus came back meanwhile — a sequence token) or
 * when the app window blurs while the view is attached (a click into the
 * view); cleared by any `focusin` in the document or window `focus`.
 */
const useViewFocusTracking = (isViewAttached: boolean) => {
  const viewFocusedRef = useRef(false);
  const activateSeqRef = useRef(0);
  const attachedRef = useRef(isViewAttached);

  useEffect(() => {
    const doc = globalThis.document;
    const win = globalThis.window;
    const focusCameBack = () => {
      viewFocusedRef.current = false;
      activateSeqRef.current += 1;
    };
    const onWindowBlur = () => {
      if (attachedRef.current) viewFocusedRef.current = true;
    };
    doc.addEventListener('focusin', focusCameBack);
    win.addEventListener('focus', focusCameBack);
    win.addEventListener('blur', onWindowBlur);
    return () => {
      doc.removeEventListener('focusin', focusCameBack);
      win.removeEventListener('focus', focusCameBack);
      win.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  const activate = useCallback(() => {
    activateSeqRef.current += 1;
    const seq = activateSeqRef.current;
    void focusLinkedInTab().then((result) => {
      // A focusin / window focus since the invoke went out wins.
      if (seq !== activateSeqRef.current) return;
      if (result.success) {
        viewFocusedRef.current = true;
        return;
      }
      // Not attached: focus stays on the stop.
      logger.debug('LinkedInTab: focus into the view failed', {
        error: result.error,
      });
    });
  }, []);

  return { viewFocusedRef, attachedRef, activate };
};

/**
 * @param isViewAttached the view is attachable and connected; leaving that
 *   state (modal, palette, layer, review, offline, sign-out) is a detach.
 */
export function useLinkedInProfileStop(
  isViewAttached: boolean
): LinkedInProfileStopApi {
  const stopRef = useRef<HTMLButtonElement | null>(null);
  const { viewFocusedRef, attachedRef, activate } =
    useViewFocusTracking(isViewAttached);
  const setCommandPaletteOpen = useUIStore(
    (state) => state.setCommandPaletteOpen
  );
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);

  // The column's single subscription to the forwarded keys.
  useEffect(
    () =>
      onLinkedInTabKeyForwarded(({ key }) => {
        viewFocusedRef.current = false;
        findFocusTarget(stopRef)?.focus();
        if (key === 'cmd-k') setCommandPaletteOpen(true);
        else if (key === 'cmd-shift-a') toggleAiAssistant();
      }),
    [viewFocusedRef, setCommandPaletteOpen, toggleAiAssistant]
  );

  // A detach while the view holds focus.
  useEffect(() => {
    const wasAttached = attachedRef.current;
    attachedRef.current = isViewAttached;
    if (!wasAttached || isViewAttached || !viewFocusedRef.current) return;
    viewFocusedRef.current = false;
    const target = findFocusTarget(stopRef);
    if (target && !focusHeldElsewhere(target)) target.focus();
  }, [isViewAttached, attachedRef, viewFocusedRef]);

  return { stopRef, activate };
}

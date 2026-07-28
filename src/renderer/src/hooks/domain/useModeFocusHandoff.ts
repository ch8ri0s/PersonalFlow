// SPDX-License-Identifier: EUPL-1.2
/**
 * useModeFocusHandoff — carries focus across a graph node mode switch
 * (Story 61.4).
 *
 * ## Why this is a two-phase machine
 *
 * At the instant `graphNodeMode` changes the OUTGOING graph is still on
 * screen and still reports `layoutSettled === true` (the mode-switch cleanup
 * bumps `layoutVersion` but never touches `layoutSettled`), while
 * `cameraRef.current` is transiently `null` during Sigma's re-creation. A
 * `requestFocus` fired there would take `useFocusCamera`'s settled branch,
 * call `focusNode` on a null ref, and set focus state with no queue left to
 * drain — a silently focused graph that never moves.
 *
 * So the intent is captured on the mode change, **armed** only once the NEW
 * graph reports `layoutSettled === false`, and fired on its `false → true`
 * transition.
 *
 * ## Why the decision comes from a ref
 *
 * `useFocusCamera` nulls its focus on any new `graphKey` and deliberately
 * bypasses `clearFocus`, so `onFocusCleared` never fires and `focusedNodeId`
 * is already `null` by the time the new graph arrives. The focused node's id
 * AND entity type must therefore be captured into a ref at focus time.
 *
 * Leaf module by design: it knows a two-method camera contract and nothing
 * about `SigmaGraphCanvas` (import-cycle budget).
 */

import { useEffect, useRef } from 'react';
import {
  decideModeSwitchFocus,
  type ModeFocusDecision,
} from './modeFocusHandoff';

/** What `KnowledgeGraphView` records in `enrichedNodeClick`. */
export interface FocusedEntitySnapshot {
  nodeId: string;
  entityType?: string;
}

export interface UseModeFocusHandoffOptions {
  /** Active graph node mode; a change is what starts a handoff. */
  graphNodeMode: string;
  /** The CURRENT graph's settle flag — see `GraphMirrorState`. */
  layoutSettled: boolean;
  /** Snapshot written at focus time, before the graph is replaced. */
  focusedEntityRef: { current: FocusedEntitySnapshot | null };
  /** Post-`nodeReducer` visibility probe for the graph that is now mounted. */
  isEntityVisible: (nodeId: string) => boolean;
  /** Re-focus entry point — the same one a click uses. */
  requestFocus: (nodeId: string) => void;
  /** Frame the new mode's full visible extent. */
  resetView: () => void;
  /** Called immediately on a `reset` decision, before the new layout settles. */
  onResetDecision?: () => void;
}

/** Intents worth waiting for; `none` never becomes one. */
type PendingIntent = Exclude<ModeFocusDecision, { action: 'none' }>;

export function useModeFocusHandoff({
  graphNodeMode,
  layoutSettled,
  focusedEntityRef,
  isEntityVisible,
  requestFocus,
  resetView,
  onResetDecision,
}: UseModeFocusHandoffOptions): void {
  const intentRef = useRef<PendingIntent | null>(null);
  const armedRef = useRef(false);
  const modeRef = useRef(graphNodeMode);

  // ── Phase 1: capture the intent. Deliberately never fires anything. ──
  useEffect(() => {
    if (modeRef.current === graphNodeMode) return;
    modeRef.current = graphNodeMode;

    const focused = focusedEntityRef.current;
    const decision = decideModeSwitchFocus({
      focusedNodeId: focused?.nodeId ?? null,
      focusedEntityType: focused?.entityType,
    });

    // A previous, undrained intent is dropped: only the latest switch counts.
    //
    // Arming here when the layout is ALREADY unsettled is not a shortcut — it
    // is the only way a second switch landing mid-layout ever fires. Phase 2
    // is keyed on `layoutSettled`, so a `false` that never changes value
    // produces no effect run and therefore no arming.
    armedRef.current = !layoutSettled;
    intentRef.current = decision.action === 'none' ? null : decision;

    // Selection and the details panel clear straight away — the camera part
    // of a `reset` still waits for the new layout.
    if (decision.action === 'reset') onResetDecision?.();
    // `layoutSettled` is a dep only so the arm-on-capture read above is fresh;
    // the effect early-returns on every change that is not a mode change.
  }, [graphNodeMode, layoutSettled, focusedEntityRef, onResetDecision]);

  // ── Phase 2: arm on the NEW graph's `false`, fire on its `true`. ──
  useEffect(() => {
    const intent = intentRef.current;
    if (intent === null) return;

    if (!layoutSettled) {
      armedRef.current = true;
      return;
    }
    // Still `true` from the outgoing graph — not our transition.
    if (!armedRef.current) return;

    armedRef.current = false;
    intentRef.current = null;

    if (intent.action === 'refocus' && isEntityVisible(intent.nodeId)) {
      requestFocus(intent.nodeId);
      return;
    }
    // Degraded `refocus` (target hidden in the new mode) and plain `reset`
    // both land on the one shared "full visible extent" definition.
    resetView();
  }, [layoutSettled, isEntityVisible, requestFocus, resetView]);

  // Unmount drops the intent — nothing may fire into a dead renderer.
  useEffect(
    () => () => {
      intentRef.current = null;
      armedRef.current = false;
    },
    []
  );
}

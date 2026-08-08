// SPDX-License-Identifier: EUPL-1.2
/**
 * useFocusCamera — owns focus state for the focus-driven camera (Story 61.3).
 *
 * Responsibilities:
 * - which node is focused (drives the chip and the camera call);
 * - queueing a focus click that lands before the seed layout has frozen, and
 *   draining it once `layoutSettled` flips;
 * - discarding that queue on graph-identity change and on unmount — the
 *   chunked layout runner's `cancel()` never fires `onComplete`, so a queue
 *   left pending would hang forever;
 * - Escape as the keyboard exit from focus.
 *
 * Deliberately a leaf module: it only knows a two-method camera contract, so
 * it never imports `SigmaGraphCanvas` (import-cycle budget).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/** Structural subset of `SigmaCameraControls` this hook drives. */
export interface FocusCameraController {
  focusNode: (nodeId: string) => void;
  resetView: () => void;
}

export interface UseFocusCameraOptions {
  /** Ref filled by `SigmaGraphCanvas` once the renderer exists. */
  cameraRef: { current: FocusCameraController | null };
  /** True once the seed layout has frozen — see `GraphMirrorState`. */
  layoutSettled: boolean;
  /** Identity token for the current graph; a change discards focus + queue. */
  graphKey?: unknown;
  /** Graph mode's search overlay owns Escape while it is open. */
  searchOverlayOpen?: boolean;
  /** Called when focus actually clears (Escape, pane click, reset button). */
  onFocusCleared?: () => void;
}

export interface UseFocusCameraReturn {
  focusedNodeId: string | null;
  /** True while a focus click is waiting for the layout to settle. */
  hasPendingFocus: boolean;
  requestFocus: (nodeId: string) => void;
  /** Clears focus; returns whether anything was focused or pending. */
  clearFocus: () => boolean;
}

export function useFocusCamera({
  cameraRef,
  layoutSettled,
  graphKey,
  searchOverlayOpen = false,
  onFocusCleared,
}: UseFocusCameraOptions): UseFocusCameraReturn {
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [hasPendingFocus, setHasPendingFocus] = useState(false);

  // Refs mirror the state so the window-level Escape listener and the
  // queue-drain effect never read a stale closure.
  const focusedRef = useRef<string | null>(null);
  const pendingRef = useRef<string | null>(null);

  const requestFocus = useCallback(
    (nodeId: string) => {
      focusedRef.current = nodeId;
      setFocusedNodeId(nodeId);

      if (layoutSettled) {
        pendingRef.current = null;
        setHasPendingFocus(false);
        cameraRef.current?.focusNode(nodeId);
        return;
      }

      pendingRef.current = nodeId;
      setHasPendingFocus(true);
    },
    [cameraRef, layoutSettled]
  );

  const clearFocus = useCallback((): boolean => {
    const hadFocus = focusedRef.current !== null || pendingRef.current !== null;

    focusedRef.current = null;
    pendingRef.current = null;
    setFocusedNodeId(null);
    setHasPendingFocus(false);

    if (hadFocus) {
      cameraRef.current?.resetView();
      onFocusCleared?.();
    }
    return hadFocus;
  }, [cameraRef, onFocusCleared]);

  // Drain the queue once the seed layout has frozen.
  useEffect(() => {
    if (!layoutSettled) return;
    const pending = pendingRef.current;
    if (pending === null) return;
    pendingRef.current = null;
    setHasPendingFocus(false);
    cameraRef.current?.focusNode(pending);
  }, [layoutSettled, cameraRef]);

  // A new graph identity invalidates both the focus and any queued click.
  const graphKeyInitialisedRef = useRef(false);
  useEffect(() => {
    if (!graphKeyInitialisedRef.current) {
      graphKeyInitialisedRef.current = true;
      return;
    }
    focusedRef.current = null;
    pendingRef.current = null;
    setFocusedNodeId(null);
    setHasPendingFocus(false);
  }, [graphKey]);

  // Unmount: drop the queue so nothing can drain into a dead renderer.
  useEffect(
    () => () => {
      focusedRef.current = null;
      pendingRef.current = null;
    },
    []
  );

  // Escape exits focus. It deliberately does NOT preventDefault or stop
  // propagation: graph mode's own Escape chain still needs to close the node
  // detail overlay, so the two clear as one state transition.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (searchOverlayOpen) return;
      if (focusedRef.current === null && pendingRef.current === null) return;
      clearFocus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOverlayOpen, clearFocus]);

  return { focusedNodeId, hasPendingFocus, requestFocus, clearFocus };
}

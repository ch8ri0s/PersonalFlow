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
 *   left pending would hang forever.
 *
 * Escape is not handled here: the graph's one Escape handler
 * (`useGraphEscape`, Story 86.10) calls `clearFocus`.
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
  /** Called when focus actually clears (Escape, pane click, reset button). */
  onFocusCleared?: () => void;
}

export interface UseFocusCameraReturn {
  focusedNodeId: string | null;
  /** True while a focus click is waiting for the layout to settle. */
  hasPendingFocus: boolean;
  requestFocus: (nodeId: string) => void;
  /**
   * Clears focus; returns whether anything was focused or pending.
   * `skipCamera` leaves the camera alone — for a caller that reframes it
   * itself (reset-to-seed's layout bump), so only one animation runs.
   */
  clearFocus: (options?: ClearFocusOptions) => boolean;
}

export interface ClearFocusOptions {
  skipCamera?: boolean;
}

export function useFocusCamera({
  cameraRef,
  layoutSettled,
  graphKey,
  onFocusCleared,
}: UseFocusCameraOptions): UseFocusCameraReturn {
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [hasPendingFocus, setHasPendingFocus] = useState(false);

  // Refs mirror the state so `clearFocus` and the queue-drain effect never
  // read a stale closure.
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

  const clearFocus = useCallback(
    (options?: ClearFocusOptions): boolean => {
      const hadFocus =
        focusedRef.current !== null || pendingRef.current !== null;

      focusedRef.current = null;
      pendingRef.current = null;
      setFocusedNodeId(null);
      setHasPendingFocus(false);

      if (hadFocus) {
        if (options?.skipCamera !== true) cameraRef.current?.resetView();
        onFocusCleared?.();
      }
      return hadFocus;
    },
    [cameraRef, onFocusCleared]
  );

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

  return { focusedNodeId, hasPendingFocus, requestFocus, clearFocus };
}

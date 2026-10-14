// SPDX-License-Identifier: EUPL-1.2
/**
 * useSeedRefreshFrame — what a new seed means for the camera, the focus and
 * the selection (Story 86.5; AR8 / AD-108).
 *
 * `KnowledgeGraphView` shows one of two seed sources — the mode seed or the
 * focused-entity network — and each stamps its own `SeedOrigin`. Only the
 * view knows which source was on screen before, so the decision lives here:
 *
 * - a `refresh` of the SAME source keeps the camera (`keepCamera`) and the
 *   focus (`focusKey` is unchanged) and closes node detail when the selected
 *   node is gone; when the focused node is gone (`focusLost`) focus is
 *   cleared the usual way — camera reset included — once the rebuilt graph
 *   has settled;
 * - anything else — the first seed, a mode switch, entering or leaving a
 *   focused network — is a load: the canvas frames the graph as before and
 *   `focusKey` changes, which discards focus (`useFocusCamera`'s `graphKey`).
 *
 * Leaf module: it knows node ids and nothing about Sigma.
 */

import { useEffect, useRef } from 'react';
import type { SeedOrigin } from './useGraphSeed';

/** The only seed-node field these decisions read. */
interface SeedNodeId {
  id: string;
}

export interface SeedFrameInput {
  seedNodes: readonly SeedNodeId[];
  origin: SeedOrigin;
  /** Which source produced `seedNodes`: the seeded mode, or the focused entity. */
  sourceKey: string;
}

export interface SeedFrame {
  seedNodes: readonly SeedNodeId[];
  sourceKey: string;
  /** The rebuilt canvas restores the previous camera instead of framing. */
  keepCamera: boolean;
  /** Focus identity token — pass it to `useFocusCamera` as `graphKey`. */
  focusKey: unknown;
  /** This refresh no longer seeds the focused node. */
  focusLost: boolean;
}

function isSeeded(seedNodes: readonly SeedNodeId[], nodeId: string): boolean {
  return seedNodes.some((node) => node.id === nodeId);
}

/** The frame for a new `seedNodes` array, given the one on screen. */
export function nextSeedFrame(
  previous: SeedFrame | null,
  input: SeedFrameInput,
  focusedNodeId: string | null
): SeedFrame {
  const keepCamera =
    previous !== null &&
    input.origin === 'refresh' &&
    previous.sourceKey === input.sourceKey;
  return {
    seedNodes: input.seedNodes,
    sourceKey: input.sourceKey,
    keepCamera,
    focusKey: keepCamera ? previous.focusKey : input.seedNodes,
    focusLost:
      keepCamera &&
      focusedNodeId !== null &&
      !isSeeded(input.seedNodes, focusedNodeId),
  };
}

/** Did this refresh drop the node whose detail is open? */
export function isSelectionLost(
  frame: SeedFrame,
  selectedNodeId: string | null
): boolean {
  return (
    frame.keepCamera &&
    selectedNodeId !== null &&
    !isSeeded(frame.seedNodes, selectedNodeId)
  );
}

export interface UseSeedRefreshFrameOptions extends SeedFrameInput {
  /** The node focus is on (or queued for), or `null`. */
  focusedNodeId: string | null;
  /** The node whose detail is open, or `null` when node detail is closed. */
  selectedNodeId: string | null;
  /** Close node detail — a refresh removed the selected node. */
  onSelectionLost: () => void;
  /**
   * The canvas's latest mirror state (`GraphMirrorState`). The rebuilt graph
   * is ready once a NEWER state than the one current when the frame landed
   * reports `layoutSettled` — it may never report `false` on the way.
   */
  graphLayout: { layoutSettled: boolean } | null;
  /** Clear focus — a refresh removed the focused node; fires once settled. */
  onFocusLost: () => void;
}

export function useSeedRefreshFrame({
  seedNodes,
  origin,
  sourceKey,
  focusedNodeId,
  selectedNodeId,
  onSelectionLost,
  graphLayout,
  onFocusLost,
}: UseSeedRefreshFrameOptions): SeedFrame {
  // One frame per `seedNodes` array, computed during render so the canvas
  // and the focus hook see the decision in the same commit as the new seed.
  const frameRef = useRef<SeedFrame | null>(null);
  if (frameRef.current?.seedNodes !== seedNodes) {
    frameRef.current = nextSeedFrame(
      frameRef.current,
      { seedNodes, origin, sourceKey },
      focusedNodeId
    );
  }
  const frame = frameRef.current;

  // Read on a new frame only: a selection made on the same frame is the
  // user's own and never closes here.
  const latest = { selectedNodeId, onSelectionLost, onFocusLost, graphLayout };
  const latestRef = useRef(latest);
  latestRef.current = latest;
  // The mirror state current when the frame landed still describes the
  // outgoing graph; focus clears on the first newer one that has settled.
  const focusLostRef = useRef<{ since: unknown } | null>(null);
  useEffect(() => {
    const current = latestRef.current;
    if (isSelectionLost(frame, current.selectedNodeId)) {
      current.onSelectionLost();
    }
    focusLostRef.current = frame.focusLost
      ? { since: current.graphLayout }
      : null;
  }, [frame]);

  useEffect(() => {
    const pending = focusLostRef.current;
    if (pending === null || graphLayout === pending.since) return;
    if (graphLayout?.layoutSettled !== true) return;
    focusLostRef.current = null;
    latestRef.current.onFocusLost();
  }, [frame, graphLayout]);

  return frame;
}

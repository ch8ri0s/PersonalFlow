// SPDX-License-Identifier: EUPL-1.2
/**
 * sigmaCameraCarryOver — keeps the Sigma camera across the graph rebuild a
 * seed refresh causes (Story 86.5; AR8 / AD-108).
 *
 * A refreshed seed is a new array, so `useExpandCollapseGraph` builds a new
 * `MultiGraph` and `SigmaGraphCanvas` a new renderer. That renderer's camera
 * starts at the default state, and the new graph's seed pipeline bumps
 * `layoutVersion`, which normally reframes the whole graph
 * (`animatedReset`). For a refresh the user keeps looking at what they were
 * looking at: the camera is captured from the outgoing renderer, set on the
 * incoming one, and the `layoutVersion` reframe is skipped for that graph
 * while its mode stays the same.
 *
 * Everything else is untouched: the first seed and a view-mode switch are
 * loads and frame the graph as before (so does a mode switch on a kept
 * graph), and explicit resets call the camera directly. Reset-to-seed is
 * an explicit full-extent reset that goes through a `layoutVersion` bump, so
 * it `release`s the kept graph first (DW-115/156).
 *
 * It also carries the outgoing selection — the isolated node, or the dimmed
 * one on a focused network — so the canvas can re-apply it once the kept
 * graph has settled (`takeSelection`).
 *
 * Kept out of `SigmaGraphCanvas.tsx`, which is coverage-excluded: the
 * restore-vs-reset decision is testable here against plain fakes.
 */

/** The camera fields a refresh carries over (Sigma's `CameraState`). */
export interface CameraSnapshot {
  x: number;
  y: number;
  ratio: number;
  angle: number;
}

/** Structural subset of a Sigma renderer. */
export interface CameraHost {
  getCamera: () => {
    getState: () => CameraSnapshot;
    setState: (state: Partial<CameraSnapshot>) => unknown;
  };
}

export interface CameraRestoreTarget {
  /** The graph the new renderer draws. */
  graph: object;
  /** The graph node mode it was created under. */
  mode: string | undefined;
  /** True when this graph comes from a refresh of the seed on screen. */
  keepCamera: boolean;
}

export interface CameraCarryOver {
  /** Record the outgoing renderer's camera, just before it is killed. */
  capture: (renderer: CameraHost) => void;
  /**
   * Called on each new renderer. Restores the captured camera when the
   * target asks for it; returns whether it did. Either way the capture is
   * consumed, so it can never leak into a later renderer.
   */
  restore: (renderer: CameraHost, target: CameraRestoreTarget) => boolean;
  /** May a `layoutVersion` bump on `graph`, under `mode`, reframe the camera? */
  mayReframe: (graph: object, mode: string | undefined) => boolean;
  /** Record the outgoing graph's selected node (or `null`) as it is replaced. */
  noteSelection: (nodeId: string | null) => void;
  /** The noted selection, once, when `graph` is the kept graph; else `null`. */
  takeSelection: (graph: object) => string | null;
  /** The renderer died with no replacement: forget the capture and selection. */
  discard: () => void;
  /**
   * The user asked for the full extent (reset-to-seed): the kept graph's
   * camera no longer wins, so the next `layoutVersion` bump may reframe, and
   * the carried selection is dropped (the reset clears it anyway).
   */
  release: () => void;
}

export function createCameraCarryOver(): CameraCarryOver {
  let captured: CameraSnapshot | null = null;
  let kept: { graph: object; mode: string | undefined } | null = null;
  let selection: string | null = null;
  // Two names on purpose: `release` forgets the kept graph and selection but
  // keeps a pending capture (the renderer lives on); `discard` is a release
  // that also drops the capture (the renderer died).
  const release = () => {
    kept = null;
    selection = null;
  };

  return {
    capture: (renderer) => {
      const { x, y, ratio, angle } = renderer.getCamera().getState();
      captured = { x, y, ratio, angle };
    },
    restore: (renderer, { graph, mode, keepCamera }) => {
      const snapshot = captured;
      captured = null;
      kept = null;
      if (!keepCamera || snapshot === null) {
        selection = null;
        return false;
      }
      renderer.getCamera().setState(snapshot);
      kept = { graph, mode };
      return true;
    },
    mayReframe: (graph, mode) => kept?.graph !== graph || kept.mode !== mode,
    noteSelection: (nodeId) => {
      selection = nodeId;
    },
    takeSelection: (graph) => {
      if (kept?.graph !== graph) return null;
      const nodeId = selection;
      selection = null;
      return nodeId;
    },
    discard: () => {
      captured = null;
      release();
    },
    release,
  };
}

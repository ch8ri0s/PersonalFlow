// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for {@link SigmaGraphCanvas}.
 *
 * Split out of the component to keep it under the 500-line file limit enforced
 * by `npm run check:components`. `SigmaGraphCanvas` re-exports
 * `SigmaCameraControls`, so existing importers keep resolving unchanged.
 */
import type { ReactNode, RefObject } from 'react';
import type { MultiGraph } from 'graphology';

import type { SigmaNodeAttributes } from '../../hooks/domain/useGraphSeed';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';
import type { GraphData, GraphOptions } from './types';
import type {
  GraphFilterOptions,
  GraphMirrorState,
} from '../../hooks/domain/useExpandCollapseGraph';

/** Camera controls interface exposed to parent via ref. */
export interface SigmaCameraControls {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  /** Frame a node plus its visible direct neighbors (Story 61.3). */
  focusNode: (nodeId: string) => void;
  /** Frame the full visible extent (Story 61.3). */
  resetView: () => void;
  /**
   * Clear click-to-isolate and frame the restored full extent. Returns
   * whether isolation was active; a no-op otherwise. The graph's Escape
   * handler calls it (Story 86.10).
   */
  clearIsolation: () => boolean;
  /**
   * Run the canvas's OWN node-click path — dimming, the inferred-edge overlay
   * and `onNodeClick` (Story 61.4). Search results and member lists call this
   * so their focus is structurally identical to a real click.
   */
  selectNode: (nodeId: string) => void;
  /** Post-`nodeReducer` visibility of `nodeId` (Story 61.4). */
  isNodeVisible: (nodeId: string) => boolean;
  /** Off-screen seed nodes bucketed by `entityType` (Story 61.5). */
  countHiddenSeedsByType: () => Record<string, number>;
}

/** Fallback rendered when the Sigma canvas crashes (needs hooks, so not in the class). */
export interface SigmaGraphCanvasProps {
  data: GraphData;
  options: GraphOptions;
  seedNodes?: SigmaNodeAttributes[];
  filterOptions?: GraphFilterOptions;
  /** Active graph node mode (Story 61.2) — authoritative over `filterOptions`. */
  viewMode?: GraphNodeMode;
  /** Whether this graph may use the per-mode position cache (Story 61.2).
   * False for the focused-entity 2-hop network, which shares the mode but is
   * not the mode's full seed. */
  layoutCacheEnabled?: boolean;
  /** True while this graph is the focused-entity 2-hop network (Story 61.5) —
   * the declutter policy never runs on a curated ego network. */
  isFocusedNetwork?: boolean;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Empty-canvas click — clears focus/selection in the parent (Story 61.3). */
  onPaneClick?: () => void;
  /**
   * True while a focus is active or queued. Suppresses the `layoutVersion`
   * auto-`animatedReset` below, which would otherwise fight the focus
   * animation (Story 61.3).
   */
  focusActive?: boolean;
  /**
   * True when `seedNodes` is a `kg:change` refresh of the seed on screen
   * (Story 86.5): the rebuilt renderer restores the previous camera instead
   * of reframing the graph.
   */
  keepCamera?: boolean;
  onMirrorStateChange?: (mirrorState: GraphMirrorState) => void;
  /** Ref callback to receive the resetToSeedView function from the graph hook */
  resetToSeedRef?: RefObject<(() => void) | null>;
  /** Ref callback to receive sigma camera controls */
  cameraRef?: RefObject<SigmaCameraControls | null>;
  /** Ref callback to expose the graphology graph for reading bridge/community attrs */
  graphRef?: RefObject<MultiGraph | null>;
  /**
   * Receives the canvas container element, the graph's focus fallback
   * (DW-247/331). Null while the canvas is not mounted.
   */
  canvasContainerRef?: RefObject<HTMLElement | null>;
  /**
   * Shown instead of the default message when Sigma fails (Story 86.7):
   * Graph mode passes its load-error panel; `/network` keeps the message.
   */
  errorFallback?: ReactNode;
}

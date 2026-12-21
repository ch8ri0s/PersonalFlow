// SPDX-License-Identifier: EUPL-1.2
/**
 * Construction options for the relationship graph's Sigma renderer.
 *
 * Sigma 4 split the old flat settings bag into `settings` (behaviour) and
 * `styles` (appearance), and changed several defaults. This module keeps the
 * graph looking and behaving as it did on sigma 3:
 *
 * - `itemSizesReference: 'screen'` — v4 defaults to `'positions'`, which reads
 *   node sizes in layout units instead of pixels at the default zoom.
 * - `enableCameraMouseRotation: false` — v4 rotates the camera on right-drag;
 *   right-click opens the entity context menu here.
 * - Label font/size and the node/edge fallback colours were settings in v3
 *   (`labelFont`, `labelSize`, `defaultNodeColor`, `defaultEdgeColor`,
 *   `labelColor`); in v4 they are style properties layered on top of sigma's
 *   `DEFAULT_STYLES` (kept, so hover still lifts and labels its node).
 */
import { DEFAULT_STYLES } from 'sigma';
import type { SigmaOptions } from 'sigma/types';

/** sigma 3's default label font and size. */
const LABEL_FONT = 'Arial';
const LABEL_SIZE = 14;
const NODE_FALLBACK_COLOR = '#3b82f6';
const EDGE_FALLBACK_COLOR = '#94a3b8';

/** Label colour on the WebGL canvas (CSS classes do not reach it). */
export function graphLabelColor(isDark: boolean): string {
  return isDark ? '#e2e8f0' : '#1e293b';
}

export function createSigmaRendererOptions({
  isDark,
  nodeReducer,
  edgeReducer,
}: {
  isDark: boolean;
  nodeReducer: NonNullable<SigmaOptions['nodeReducer']>;
  edgeReducer: NonNullable<SigmaOptions['edgeReducer']>;
}): SigmaOptions {
  return {
    settings: {
      minCameraRatio: 0.05,
      maxCameraRatio: 20,
      renderEdgeLabels: false,
      itemSizesReference: 'screen',
      enableCameraMouseRotation: false,
    },
    styles: {
      nodes: [
        DEFAULT_STYLES.nodes,
        {
          color: { attribute: 'color', defaultValue: NODE_FALLBACK_COLOR },
          labelColor: graphLabelColor(isDark),
          labelFont: LABEL_FONT,
          labelSize: LABEL_SIZE,
        },
      ],
      edges: [
        DEFAULT_STYLES.edges,
        { color: { attribute: 'color', defaultValue: EDGE_FALLBACK_COLOR } },
      ],
    },
    // Frame-time appearance rules live in ./sigmaReducers.
    nodeReducer,
    edgeReducer,
  };
}

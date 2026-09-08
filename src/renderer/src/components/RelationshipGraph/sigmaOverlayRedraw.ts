// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the per-frame overlay redraw for the relationship graph.
 *
 * Community halos (SVG) and dashed edges (2D canvas) are drawn on layers above
 * the WebGL canvas, so they have to be repainted on every Sigma `afterRender`.
 * Split out of the Sigma-lifecycle effect in `SigmaGraphCanvas`, which was over
 * the 500-line file limit enforced by `npm run check:components`.
 *
 * PERF-01: keep an indexed list of overlay edge keys (invalidated when the
 * edge set / attributes change) so dashed painting does not scan solid edges.
 */
import type { RefObject } from 'react';
import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';

import { drawCommunityHalos } from './drawCommunityHalos';
import { collectOverlayEdgeKeys, drawDashedEdges } from './drawDashedEdges';
import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph';

export interface OverlayRedrawContext {
  graph: MultiGraph;
  renderer: Sigma;
  halosRef: RefObject<SVGSVGElement | null>;
  dashCanvasRef: RefObject<HTMLCanvasElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  filterOptionsRef: { current: GraphFilterOptions | undefined };
}

export interface OverlayRedrawHandle {
  redraw: () => void;
  dispose: () => void;
}

/**
 * @returns redraw + dispose. The halo size cache and overlay-edge index are
 * closed over so they survive across frames.
 */
export function createOverlayRedraw({
  graph,
  renderer,
  halosRef,
  dashCanvasRef,
  containerRef,
  filterOptionsRef,
}: OverlayRedrawContext): OverlayRedrawHandle {
  const haloSizeCache = { w: 0, h: 0 };
  let overlayEdgeKeys = collectOverlayEdgeKeys(graph);
  let indexGeneration = 0;
  let cachedGeneration = 0;

  const bumpIndex = () => {
    indexGeneration += 1;
  };

  graph.on('edgeAdded', bumpIndex);
  graph.on('edgeDropped', bumpIndex);
  graph.on('edgeAttributesUpdated', bumpIndex);

  const redraw = () => {
    if (indexGeneration !== cachedGeneration) {
      overlayEdgeKeys = collectOverlayEdgeKeys(graph);
      cachedGeneration = indexGeneration;
    }

    drawCommunityHalos({
      svg: halosRef.current,
      container: containerRef.current,
      graph,
      renderer,
      filterByRelationType: filterOptionsRef.current?.filterByRelationType,
      sizeCache: haloSizeCache,
    });
    drawDashedEdges({
      canvas: dashCanvasRef.current,
      container: containerRef.current,
      graph,
      renderer,
      filterByRelationType: filterOptionsRef.current?.filterByRelationType,
      hideFormerEmployment: filterOptionsRef.current?.showOnlyCurrentEmployment,
      edgeKeys: overlayEdgeKeys,
    });
  };

  const dispose = () => {
    graph.off('edgeAdded', bumpIndex);
    graph.off('edgeDropped', bumpIndex);
    graph.off('edgeAttributesUpdated', bumpIndex);
  };

  return { redraw, dispose };
}

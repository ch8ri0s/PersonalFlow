// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the per-frame overlay redraw for the relationship graph.
 *
 * Community halos (SVG) and dashed edges (2D canvas) are drawn on layers above
 * the WebGL canvas, so they have to be repainted on every Sigma `afterRender`.
 * Split out of the Sigma-lifecycle effect in `SigmaGraphCanvas`, which was over
 * the 500-line file limit enforced by `npm run check:components`.
 */
import type { RefObject } from 'react';
import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';

import { drawCommunityHalos } from './drawCommunityHalos';
import { drawDashedEdges } from './drawDashedEdges';
import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph';

export interface OverlayRedrawContext {
  graph: MultiGraph;
  renderer: Sigma;
  halosRef: RefObject<SVGSVGElement | null>;
  dashCanvasRef: RefObject<HTMLCanvasElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  filterOptionsRef: { current: GraphFilterOptions | undefined };
}

/**
 * @returns the `afterRender` handler. The halo size cache is closed over so it
 * survives across frames -- recreating it per frame would defeat it.
 */
export function createOverlayRedraw({
  graph,
  renderer,
  halosRef,
  dashCanvasRef,
  containerRef,
  filterOptionsRef,
}: OverlayRedrawContext): () => void {
  const haloSizeCache = { w: 0, h: 0 };

  return () => {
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
    });
  };
}

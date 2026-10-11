// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the per-frame overlay redraw for the relationship graph.
 *
 * Community halos (SVG) and dashed edges (2D canvas) are drawn on layers above
 * the WebGL canvas, so they have to be repainted on every Sigma `afterRender`.
 * Split out of the Sigma-lifecycle effect in `SigmaGraphCanvas`, which was over
 * the 500-line file limit enforced by `npm run check:components`.
 *
 * PERF-01: everything that does not change on a camera pan or a layout tick is
 * cached across frames and invalidated from graph events —
 *  - the overlay-edge key list (edge set / edge attributes), and
 *  - the halo grouping (node set, or any non-position node attribute).
 * Frame dimensions come from Sigma's cached size, not `offsetWidth`, so the
 * redraw never forces a synchronous layout.
 */
import type { RefObject } from 'react';
import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';

import {
  collectHaloGroups,
  drawCommunityHalos,
  isPositionOnlyNodeUpdate,
  type HaloGroups,
  type NodeUpdatePayload,
} from './drawCommunityHalos';
import { collectOverlayEdgeKeys, drawDashedEdges } from './drawDashedEdges';
import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph';

export interface OverlayRedrawContext {
  graph: MultiGraph;
  renderer: Sigma;
  halosRef: RefObject<SVGSVGElement | null>;
  dashCanvasRef: RefObject<HTMLCanvasElement | null>;
  filterOptionsRef: { current: GraphFilterOptions | undefined };
}

export interface OverlayRedrawHandle {
  redraw: () => void;
  dispose: () => void;
}

/** Generation-stamped cache: `get()` recomputes only after `invalidate()`. */
function frameCache<T>(compute: () => T): {
  get: () => T;
  invalidate: () => void;
} {
  let generation = 0;
  let cachedGeneration = -1;
  let value: T | undefined;
  return {
    get: () => {
      if (generation !== cachedGeneration) {
        value = compute();
        cachedGeneration = generation;
      }
      return value as T;
    },
    invalidate: () => {
      generation += 1;
    },
  };
}

/**
 * @returns redraw + dispose. The halo size cache, overlay-edge index and halo
 * grouping are closed over so they survive across frames.
 */
export function createOverlayRedraw({
  graph,
  renderer,
  halosRef,
  dashCanvasRef,
  filterOptionsRef,
}: OverlayRedrawContext): OverlayRedrawHandle {
  const haloSizeCache = { w: 0, h: 0 };
  const edgeKeys = frameCache(() => collectOverlayEdgeKeys(graph));
  const haloGroups = frameCache<HaloGroups>(() => collectHaloGroups(graph));

  const onNodeAttributesUpdated = (payload: NodeUpdatePayload) => {
    if (!isPositionOnlyNodeUpdate(payload)) haloGroups.invalidate();
  };
  const invalidateAll = () => {
    edgeKeys.invalidate();
    haloGroups.invalidate();
  };

  graph.on('edgeAdded', edgeKeys.invalidate);
  graph.on('edgeDropped', edgeKeys.invalidate);
  graph.on('edgeAttributesUpdated', edgeKeys.invalidate);
  graph.on('nodeAdded', haloGroups.invalidate);
  graph.on('nodeDropped', haloGroups.invalidate);
  graph.on('nodeAttributesUpdated', onNodeAttributesUpdated);
  graph.on('eachNodeAttributesUpdated', haloGroups.invalidate);
  graph.on('cleared', invalidateAll);
  graph.on('edgesCleared', edgeKeys.invalidate);

  const redraw = () => {
    const dimensions = renderer.getDimensions();
    const filterByRelationType = filterOptionsRef.current?.filterByRelationType;

    drawCommunityHalos({
      svg: halosRef.current,
      dimensions,
      graph,
      renderer,
      filterByRelationType,
      sizeCache: haloSizeCache,
      groups: haloGroups.get(),
    });
    drawDashedEdges({
      canvas: dashCanvasRef.current,
      dimensions,
      graph,
      renderer,
      filterByRelationType,
      hideFormerEmployment: filterOptionsRef.current?.showOnlyCurrentEmployment,
      edgeKeys: edgeKeys.get(),
    });
  };

  const dispose = () => {
    graph.off('edgeAdded', edgeKeys.invalidate);
    graph.off('edgeDropped', edgeKeys.invalidate);
    graph.off('edgeAttributesUpdated', edgeKeys.invalidate);
    graph.off('nodeAdded', haloGroups.invalidate);
    graph.off('nodeDropped', haloGroups.invalidate);
    graph.off('nodeAttributesUpdated', onNodeAttributesUpdated);
    graph.off('eachNodeAttributesUpdated', haloGroups.invalidate);
    graph.off('cleared', invalidateAll);
    graph.off('edgesCleared', edgeKeys.invalidate);
  };

  return { redraw, dispose };
}

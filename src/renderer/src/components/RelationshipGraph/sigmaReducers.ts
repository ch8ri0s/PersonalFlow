// SPDX-License-Identifier: EUPL-1.2
/**
 * Sigma node/edge reducers for the relationship graph.
 *
 * These decide, per frame, what each node and edge looks like: isolate
 * overrides, relation-type filtering, hover dimming, click-selection dimming,
 * and the colour/weight encoding by relation type.
 *
 * Built as factories over the three things they close on (the graph, the
 * transient hover state, and a ref to the live filter options) so they can live
 * outside the 330-line Sigma-lifecycle effect in `SigmaGraphCanvas`, which put
 * that file over the 500-line limit enforced by `npm run check:components`.
 *
 * The reducers run on every render frame -- keep them allocation-light and free
 * of React state reads. `filterOptionsRef` is a ref precisely so a filter change
 * does not force the Sigma instance to be rebuilt.
 *
 * Sigma 4 contract: a reducer receives the style-computed display data and the
 * raw graphology attributes as separate arguments, and its result is merged
 * onto the display data. Every rule below therefore reads the raw attributes,
 * and hides through `visibility` (v4 dropped the `hidden` display field and no
 * longer honours a graphology `hidden` attribute on its own).
 */
import type { MultiGraph } from 'graphology';
import type { Attributes } from 'graphology-types';
import type { NodeDisplayData, EdgeDisplayData } from 'sigma/types';

import type { IsolateState } from '../../hooks/domain/useGraphModel.helpers';
import type { GraphFilterOptions } from '../../hooks/domain/useGraphModel';
import {
  applyIsolateOverride,
  hasVisibleNonFormerEmploymentEdge,
} from './sigmaNodeReducerHelpers';
import { INFERRED_EDGE_TYPE } from './hooks/useInferredConnections';

/** Transient hover state -- kept outside the graph so it never fights shouldDim. */
export interface HoverState {
  hoveredNode?: string;
  hoveredNeighbors?: Set<string>;
}

interface ReducerContext {
  graph: MultiGraph;
  hoverState: HoverState;
  filterOptionsRef: { current: GraphFilterOptions | undefined };
}

/** A graphology `hidden` attribute (declutter, carry-over) hides the item. */
function baseVisibility(attrs: Attributes): NodeDisplayData['visibility'] {
  return attrs.hidden === true ? 'hidden' : 'visible';
}

export const createNodeReducer =
  ({ graph, hoverState, filterOptionsRef }: ReducerContext) =>
  (
    node: string,
    _data: NodeDisplayData,
    nodeData: Attributes
  ): Partial<NodeDisplayData> => {
    const res: Partial<NodeDisplayData> = {
      visibility: baseVisibility(nodeData),
    };

    // A node being dragged (`highlighted`, set by attachNodeDrag) keeps its
    // label and backdrop on screen, as sigma 3's hover renderer drew it.
    if (nodeData.highlighted === true) {
      res.labelVisibility = 'visible';
      res.backdropVisibility = 'visible';
    }

    // Isolate overlay (click-to-isolate) — takes precedence over every
    // other visibility rule below. 'in' forces visible, 'out' forces
    // hidden; an absent isolateState falls through to existing logic.
    if (applyIsolateOverride(nodeData.isolateState as IsolateState, res)) {
      return res;
    }

    // Visual filter — hide nodes that don't belong to the active mode
    const activeFilter = filterOptionsRef.current?.filterByRelationType;
    const isTagMode = activeFilter?.includes('tagged_with') === true;

    // In tag mode: hide Email/Phone nodes (not Contact, Tag, or Company)
    // Company nodes appear in the bottom Y-band of the layered layout
    if (isTagMode) {
      const entityType = nodeData.entityType as string | undefined;
      if (entityType === 'Email' || entityType === 'Phone') {
        res.visibility = 'hidden';
        res.label = '';
        return res;
      }
    }

    // "Show past employment" toggle off (Story 61.1, AC6) — hide a Contact
    // left with no OTHER visible edge once its only edge(s) were former
    // employment. Unlike the relation-type-filter exemption below, seed
    // nodes ARE hidden here: in full-load Company mode every node is a
    // seed, so the exemption would otherwise defeat the whole point of
    // the toggle.
    if (
      filterOptionsRef.current?.showOnlyCurrentEmployment &&
      nodeData.entityType === 'Contact' &&
      !hasVisibleNonFormerEmploymentEdge(graph, node)
    ) {
      res.visibility = 'hidden';
      res.label = '';
      return res;
    }

    // Hide nodes with no visible edges matching the active relation type filter.
    // Seed nodes are always visible — they are anchor points and should never
    // be hidden by the relation type filter (they may still be dimmed by hover/selection).
    if (activeFilter && activeFilter.length > 0 && !nodeData.isSeed) {
      let hasVisibleEdge = false;
      graph.forEachEdge(node, (_edge, edgeAttrs) => {
        if (!hasVisibleEdge) {
          const relationType = edgeAttrs.relationType as string | undefined;
          if (relationType && activeFilter.includes(relationType)) {
            hasVisibleEdge = true;
          }
        }
      });
      if (!hasVisibleEdge) {
        res.visibility = 'hidden';
        res.label = '';
        return res;
      }
    }

    // Hover dimming — transient, not stored in graph
    if (
      hoverState.hoveredNode &&
      node !== hoverState.hoveredNode &&
      !hoverState.hoveredNeighbors?.has(node)
    ) {
      res.color = '#cccccc';
      res.label = '';
      res.zIndex = 0;
      return res;
    }

    // Click-selection dimming — stored in graph as shouldDim
    if (nodeData.shouldDim) {
      res.color = '#cccccc';
      res.label = '';
      res.zIndex = 0;
      return res;
    }

    // Badge label decoration (hidden neighbor count)
    const hiddenCount = (nodeData.hiddenNeighborCount as number) || 0;
    if (hiddenCount > 0) {
      res.label = `${nodeData.label} (+${hiddenCount})`;
    }

    return res;
  };

/** Edge types drawn on the 2D canvas overlay instead of in WebGL. */
const OVERLAY_DRAWN_EDGE_TYPES = new Set<string>([
  'tagged_with',
  'knows',
  INFERRED_EDGE_TYPE,
]);

/**
 * Applies colour/weight for an edge's relation type.
 *
 * Split from the edge reducer to keep it under the sonarjs cognitive-complexity
 * limit.
 *
 * @returns true when the edge is hidden from WebGL and the caller should return
 * immediately -- former employment and the overlay-drawn types are painted on
 * the canvas layer instead.
 */
function applyRelationTypeStyle(
  res: Partial<EdgeDisplayData>,
  edgeData: Attributes
): boolean {
  const relationType = edgeData.relationType as string | undefined;

  if (relationType === 'works_at') {
    const isCurrent = (edgeData.isCurrent as boolean | undefined) ?? true;
    if (!isCurrent) {
      res.visibility = 'hidden';
      return true;
    }
    res.color = '#10b981'; // teal for current employment
    res.size = 2.5;
    return false;
  }

  if (relationType && OVERLAY_DRAWN_EDGE_TYPES.has(relationType)) {
    res.visibility = 'hidden';
    return true;
  }

  res.color = '#64748b';
  res.size = 1.0;
  return false;
}

export const createEdgeReducer =
  ({ graph, hoverState, filterOptionsRef }: ReducerContext) =>
  (
    edge: string,
    _data: EdgeDisplayData,
    edgeData: Attributes
  ): Partial<EdgeDisplayData> => {
    const res: Partial<EdgeDisplayData> = {};

    // Visual filter — hide edges not matching active relation type filter
    const activeFilter = filterOptionsRef.current?.filterByRelationType;
    if (activeFilter && activeFilter.length > 0) {
      const relationType = edgeData.relationType as string | undefined;
      if (!relationType || !activeFilter.includes(relationType)) {
        res.visibility = 'hidden';
        return res;
      }
    }

    // Hoist extremities — used by both hover isolation and bridge override below
    const [src, tgt] = graph.extremities(edge);

    // Hover isolation hides every edge not touching the hovered node;
    // otherwise the edge's own graphology `hidden` attribute decides.
    const hoverHidden =
      hoverState.hoveredNode !== undefined &&
      src !== hoverState.hoveredNode &&
      tgt !== hoverState.hoveredNode;
    res.visibility = hoverHidden ? 'hidden' : baseVisibility(edgeData);

    // Color + weight encoding by relation type
    if (applyRelationTypeStyle(res, edgeData)) {
      return res;
    }

    // Bridge edge override — amber if either endpoint is a bridge
    if (res.visibility !== 'hidden') {
      const srcBridge = graph.getNodeAttribute(src, 'isBridge') === true;
      const tgtBridge = graph.getNodeAttribute(tgt, 'isBridge') === true;
      if (srcBridge || tgtBridge) {
        res.color = '#f59e0b';
      }
    }

    return res;
  };

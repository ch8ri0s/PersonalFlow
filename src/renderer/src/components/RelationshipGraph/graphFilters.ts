// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph filtering utilities for KnowledgeGraphView.
 *
 * Extracted to reduce cognitive complexity and file size of the main component.
 * Handles relation type and employment status filters.
 */

import { isCompany, isTag } from '../../../../services/kg/entityType';

import type { GraphNode, GraphEdge } from './types';

export interface GraphFilterOptions {
  filterByRelationType?: string[];
  showOnlyCurrentEmployment?: boolean;
}

/**
 * Apply all edge/node filters to graph data.
 */
export function applyGraphFilters(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: GraphFilterOptions
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  let filteredEdges = edges;
  let filteredNodes = nodes;

  filteredEdges = applyRelationTypeFilter(
    filteredEdges,
    options.filterByRelationType
  );
  filteredNodes = applyNodeTypeFilterForViewMode(
    filteredNodes,
    options.filterByRelationType
  );
  filteredEdges = applyEmploymentStatusFilter(
    filteredEdges,
    options.showOnlyCurrentEmployment
  );

  return { nodes: filteredNodes, edges: filteredEdges };
}

// ── Individual filter functions ──────────────────────────────────────────────

function applyRelationTypeFilter(
  edges: GraphEdge[],
  filterByRelationType?: string[]
): GraphEdge[] {
  if (!filterByRelationType || filterByRelationType.length === 0) {
    return edges;
  }
  return edges.filter((edge) => filterByRelationType.includes(edge.type));
}

/**
 * Hide irrelevant node types based on the active view-mode relation filter.
 * - works_at only → hide Tag nodes (they have no works_at edges)
 * - tagged_with only → hide Company nodes (they have no tagged_with edges)
 */
function applyNodeTypeFilterForViewMode(
  nodes: GraphNode[],
  filterByRelationType?: string[]
): GraphNode[] {
  if (!filterByRelationType || filterByRelationType.length === 0) {
    return nodes;
  }

  const hasOnlyWorksAt =
    filterByRelationType.length === 1 && filterByRelationType[0] === 'works_at';
  const hasOnlyTaggedWith =
    filterByRelationType.length === 1 &&
    filterByRelationType[0] === 'tagged_with';

  if (hasOnlyWorksAt) {
    return nodes.filter((n) => !isTag(n));
  }
  if (hasOnlyTaggedWith) {
    return nodes.filter((n) => !isCompany(n));
  }
  return nodes;
}

function applyEmploymentStatusFilter(
  edges: GraphEdge[],
  showOnlyCurrentEmployment?: boolean
): GraphEdge[] {
  if (!showOnlyCurrentEmployment) {
    return edges;
  }
  return edges.filter((edge) => {
    if (edge.type === 'works_at' || edge.type === 'employee_of') {
      return edge.data?.isCurrent === true;
    }
    return true;
  });
}

/**
 * Alias of {@link applyGraphFilters}. It once preserved a center node through
 * the tag filter; that filter is gone, so the two are identical.
 *
 * There are no call sites — this module has had no production importer since
 * Story 61.6a-ii, and is retained only because Story 61.6d's contract forbids
 * deleting it. Whole-module retirement is ledgered for `61-6f`.
 */
export function applyGraphFiltersWithCenter(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: GraphFilterOptions
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  return applyGraphFilters(nodes, edges, options);
}

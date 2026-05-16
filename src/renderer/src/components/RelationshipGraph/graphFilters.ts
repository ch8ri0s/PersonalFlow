// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph filtering utilities for KnowledgeGraphView.
 *
 * Extracted to reduce cognitive complexity and file size of the main component.
 * Handles relation type, employment status, job title, company, and tag filters.
 */

import { isCompany, isTag } from '../../../../services/kg/entityType';

import type { GraphNode, GraphEdge } from './types';

export interface GraphFilterOptions {
  filterByRelationType?: string[];
  showOnlyCurrentEmployment?: boolean;
  filterByJobTitle?: string;
  filterByCompany?: string;
  filterByTag?: string[];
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
  filteredEdges = applyJobTitleFilter(filteredEdges, options.filterByJobTitle);
  filteredEdges = applyCompanyFilter(
    filteredEdges,
    filteredNodes,
    options.filterByCompany
  );

  if (options.filterByTag && options.filterByTag.length > 0) {
    const result = applyTagFilter(
      filteredNodes,
      filteredEdges,
      options.filterByTag
    );
    filteredNodes = result.nodes;
    filteredEdges = result.edges;
  }

  return { nodes: filteredNodes, edges: filteredEdges };
}

/**
 * Remove Company and Tag nodes that have fewer than `minConnections` edges.
 * These "dead-end" hub nodes add visual clutter without revealing relationships.
 * Contact nodes are never removed by this filter.
 */
export function removeInsignificantHubs(
  nodes: GraphNode[],
  edges: GraphEdge[],
  minConnections = 2
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const HUB_TYPES = new Set(['Company', 'Tag']);

  // Count edges per node
  const edgeCount = new Map<string, number>();
  edges.forEach((edge) => {
    edgeCount.set(edge.source, (edgeCount.get(edge.source) || 0) + 1);
    edgeCount.set(edge.target, (edgeCount.get(edge.target) || 0) + 1);
  });

  // Find hub nodes to remove
  const removedIds = new Set<string>();
  nodes.forEach((node) => {
    if (
      HUB_TYPES.has(node.type) &&
      (edgeCount.get(node.id) || 0) < minConnections
    ) {
      removedIds.add(node.id);
    }
  });

  if (removedIds.size === 0) {
    return { nodes, edges };
  }

  return {
    nodes: nodes.filter((n) => !removedIds.has(n.id)),
    edges: edges.filter(
      (e) => !removedIds.has(e.source) && !removedIds.has(e.target)
    ),
  };
}

/**
 * Remove orphaned nodes that have no connections after filtering.
 * Optionally preserves specific node IDs (e.g. the center node).
 */
export function removeOrphanedNodes(
  nodes: GraphNode[],
  edges: GraphEdge[],
  preserveNodeIds?: Set<string>
): GraphNode[] {
  const connectedNodeIds = new Set<string>();
  edges.forEach((edge) => {
    connectedNodeIds.add(edge.source);
    connectedNodeIds.add(edge.target);
  });

  if (preserveNodeIds) {
    preserveNodeIds.forEach((id) => connectedNodeIds.add(id));
  }

  return nodes.filter((node) => connectedNodeIds.has(node.id));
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

function applyJobTitleFilter(
  edges: GraphEdge[],
  filterByJobTitle?: string
): GraphEdge[] {
  if (!filterByJobTitle) {
    return edges;
  }
  const titleLower = filterByJobTitle.toLowerCase();
  return edges.filter((edge) => {
    if (edge.type === 'works_at' || edge.type === 'employee_of') {
      const jobTitle = edge.data?.employmentDetails?.jobTitle?.toLowerCase();
      return jobTitle?.includes(titleLower);
    }
    return true;
  });
}

function applyCompanyFilter(
  edges: GraphEdge[],
  nodes: GraphNode[],
  filterByCompany?: string
): GraphEdge[] {
  if (!filterByCompany) {
    return edges;
  }
  const companyLower = filterByCompany.toLowerCase();
  const companyNodes = nodes.filter(
    (n) => isCompany(n) && n.label.toLowerCase().includes(companyLower)
  );
  const companyIds = new Set(companyNodes.map((n) => n.id));

  return edges.filter((edge) => {
    if (edge.type === 'works_at' || edge.type === 'employee_of') {
      return companyIds.has(edge.target);
    }
    return true;
  });
}

function applyTagFilter(
  nodes: GraphNode[],
  edges: GraphEdge[],
  filterByTag: string[],
  preserveNodeIds?: Set<string>
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const tagNodes = nodes.filter(
    (n) =>
      isTag(n) &&
      filterByTag.some((tagName) =>
        n.label.toLowerCase().includes(tagName.toLowerCase())
      )
  );
  const tagIds = new Set(tagNodes.map((n) => n.id));

  const taggedEntityIds = new Set<string>();
  edges.forEach((edge) => {
    if (edge.type === 'tagged_with' && tagIds.has(edge.target)) {
      taggedEntityIds.add(edge.source);
    }
  });

  const filteredNodeIds = new Set([...taggedEntityIds, ...tagIds]);
  if (preserveNodeIds) {
    preserveNodeIds.forEach((id) => filteredNodeIds.add(id));
  }

  return {
    nodes: nodes.filter((n) => filteredNodeIds.has(n.id)),
    edges: edges.filter(
      (edge) =>
        edge.type === 'tagged_with' &&
        filteredNodeIds.has(edge.source) &&
        filteredNodeIds.has(edge.target)
    ),
  };
}

/**
 * Apply tag filter with additional preserved node IDs.
 * Used in regular (non-showAll) mode to keep the center node visible.
 */
export function applyGraphFiltersWithCenter(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: GraphFilterOptions,
  centerNodeId: string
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
  filteredEdges = applyJobTitleFilter(filteredEdges, options.filterByJobTitle);
  filteredEdges = applyCompanyFilter(
    filteredEdges,
    filteredNodes,
    options.filterByCompany
  );

  if (options.filterByTag && options.filterByTag.length > 0) {
    const result = applyTagFilter(
      filteredNodes,
      filteredEdges,
      options.filterByTag,
      new Set([centerNodeId])
    );
    filteredNodes = result.nodes;
    filteredEdges = result.edges;
  }

  return { nodes: filteredNodes, edges: filteredEdges };
}

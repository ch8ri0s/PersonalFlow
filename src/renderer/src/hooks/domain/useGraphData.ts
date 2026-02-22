/**
 * useGraphData Hook
 *
 * Transforms PersonalFlow GraphData to React Flow format with enriched metadata.
 * Handles relationship mapping for employment, tags, and other entity connections.
 *
 * Performance optimizations:
 * - Memoized relationship maps (O(1) lookups)
 * - Separate memoization for different data aspects
 * - Efficient Set operations for filtering
 */

import { useMemo } from 'react';
import type { Node, Edge } from '@xyflow/react';
import type { GraphData, GraphOptions } from '../../../../types/graph';

/**
 * Entity node data for React Flow
 */
export interface EntityNodeData extends Record<string, unknown> {
  label: string;
  entityType: string;
  properties?: Record<string, any>;
  relationCount?: number;
  isCenter?: boolean;
  worksAt?: string;
  jobTitle?: string;
  employmentStatus?: 'current' | 'former';
  employees?: string[];
  employeesWithTitles?: Array<{
    name: string;
    title?: string;
    isCurrent?: boolean;
  }>;
  tags?: string[];
  shouldDim?: boolean;
  entityId?: string;
}

/**
 * Relationship enrichment maps
 */
interface RelationshipMaps {
  worksAtMap: Map<string, string>;
  jobTitleMap: Map<string, string>;
  employmentStatusMap: Map<string, 'current' | 'former'>;
  employeesMap: Map<string, string[]>;
  employeesDetailedMap: Map<
    string,
    Array<{ name: string; title?: string; isCurrent?: boolean }>
  >;
  tagsMap: Map<string, string[]>;
}

/**
 * Build relationship enrichment maps from graph edges
 *
 * PERFORMANCE: Uses O(1) Map lookups instead of O(n) Array.find()
 * Complexity: O(n + m) instead of O(n*m)
 */
function buildRelationshipMaps(
  data: GraphData
): RelationshipMaps & { relationCountMap: Map<string, number> } {
  const worksAtMap = new Map<string, string>();
  const jobTitleMap = new Map<string, string>();
  const employmentStatusMap = new Map<string, 'current' | 'former'>();
  const employeesMap = new Map<string, string[]>();
  const employeesDetailedMap = new Map<
    string,
    Array<{ name: string; title?: string; isCurrent?: boolean }>
  >();
  const tagsMap = new Map<string, string[]>();
  const relationCountMap = new Map<string, number>();

  // CRITICAL FIX: Create O(1) node lookup map first
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));

  // Pre-calculate relation counts (PERFORMANCE FIX)
  data.edges.forEach((edge) => {
    relationCountMap.set(
      edge.source,
      (relationCountMap.get(edge.source) || 0) + 1
    );
    relationCountMap.set(
      edge.target,
      (relationCountMap.get(edge.target) || 0) + 1
    );
  });

  data.edges.forEach((edge) => {
    // Process employment relationships
    if (edge.type === 'employee_of' || edge.type === 'works_at') {
      const contactNode = nodeMap.get(edge.source); // O(1) lookup instead of O(n)
      const companyNode = nodeMap.get(edge.target); // O(1) lookup instead of O(n)

      if (contactNode && companyNode) {
        worksAtMap.set(contactNode.id, companyNode.label);

        const jobTitle = edge.data?.employmentDetails?.jobTitle;
        const isCurrent = edge.data?.isCurrent !== false;

        if (jobTitle) {
          jobTitleMap.set(contactNode.id, jobTitle);
        }

        employmentStatusMap.set(
          contactNode.id,
          isCurrent ? 'current' : 'former'
        );

        const employeesDetailed =
          employeesDetailedMap.get(companyNode.id) || [];
        employeesDetailed.push({
          name: contactNode.label,
          title: jobTitle,
          isCurrent,
        });
        employeesDetailedMap.set(companyNode.id, employeesDetailed);

        const employees = employeesMap.get(companyNode.id) || [];
        employees.push(contactNode.label);
        employeesMap.set(companyNode.id, employees);
      }
    }

    // Process tag relationships
    if (edge.type === 'tagged_with') {
      const entityNode = nodeMap.get(edge.source); // O(1) lookup instead of O(n)
      const tagNode = nodeMap.get(edge.target); // O(1) lookup instead of O(n)

      if (entityNode && tagNode) {
        const tags = tagsMap.get(entityNode.id) || [];
        tags.push(tagNode.label);
        tagsMap.set(entityNode.id, tags);
      }
    }
  });

  return {
    worksAtMap,
    jobTitleMap,
    employmentStatusMap,
    employeesMap,
    employeesDetailedMap,
    tagsMap,
    relationCountMap, // Return pre-calculated counts
  };
}

/**
 * Calculate initial node position for circular layout
 */
export function calculateInitialPosition(
  index: number,
  total: number,
  isCenter: boolean = false
): { x: number; y: number } {
  if (isCenter) {
    return { x: 400, y: 300 };
  }

  const radius = 200;
  const angle = (index / total) * 2 * Math.PI;

  return {
    x: 400 + radius * Math.cos(angle),
    y: 300 + radius * Math.sin(angle),
  };
}

/**
 * Calculate clustered layout: hub nodes (e.g. Companies) at center of their
 * connected nodes (e.g. Contacts). Clusters are arranged in a grid pattern.
 *
 * @param data - GraphData with nodes and edges
 * @param hubType - The node type to place at hub centers (e.g. 'Company')
 * @param edgeTypes - Edge types that define the hub-spoke relationship
 * @param centerNodeId - Optional node ID to place at absolute center
 */
export function calculateClusteredPositions(
  data: GraphData,
  hubType: string,
  edgeTypes: string[],
  centerNodeId?: string
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const edgeTypeSet = new Set(edgeTypes);

  // Build hub → spokes map from relevant edges
  // works_at edges: source = Contact, target = Company
  const hubSpokes = new Map<string, string[]>();

  data.nodes.forEach((node) => {
    if (node.type === hubType) {
      hubSpokes.set(node.id, []);
    }
  });

  data.edges.forEach((edge) => {
    if (!edgeTypeSet.has(edge.type)) return;
    // Determine which end is the hub
    if (hubSpokes.has(edge.target)) {
      hubSpokes.get(edge.target)!.push(edge.source);
    } else if (hubSpokes.has(edge.source)) {
      hubSpokes.get(edge.source)!.push(edge.target);
    }
  });

  // Collect orphans (nodes not in any hub-spoke relationship)
  const assignedNodes = new Set<string>();
  hubSpokes.forEach((spokes, hubId) => {
    assignedNodes.add(hubId);
    spokes.forEach((s) => assignedNodes.add(s));
  });
  const orphans = data.nodes
    .filter((n) => !assignedNodes.has(n.id))
    .map((n) => n.id);

  // Remove empty hubs that have no spokes — treat them as orphans
  const nonEmptyHubs: string[] = [];
  hubSpokes.forEach((spokes, hubId) => {
    if (spokes.length === 0) {
      orphans.push(hubId);
      assignedNodes.delete(hubId);
    } else {
      nonEmptyHubs.push(hubId);
    }
  });

  // Arrange clusters in a grid
  const clusterCount = nonEmptyHubs.length;
  const cols = Math.max(1, Math.ceil(Math.sqrt(clusterCount)));
  const clusterSpacing = 400;

  nonEmptyHubs.forEach((hubId, clusterIndex) => {
    const col = clusterIndex % cols;
    const row = Math.floor(clusterIndex / cols);
    const cx = col * clusterSpacing;
    const cy = row * clusterSpacing;

    // Place hub at cluster center
    positions.set(hubId, { x: cx, y: cy });

    // Place spokes in a circle around hub
    const spokes = hubSpokes.get(hubId) || [];
    const spokeRadius = Math.max(120, spokes.length * 20);
    spokes.forEach((spokeId, i) => {
      const angle = (i / spokes.length) * 2 * Math.PI - Math.PI / 2;
      positions.set(spokeId, {
        x: cx + spokeRadius * Math.cos(angle),
        y: cy + spokeRadius * Math.sin(angle),
      });
    });
  });

  // Place orphans in a line below the clusters
  if (orphans.length > 0) {
    const rows = Math.ceil(clusterCount / cols) || 1;
    const orphanStartY = rows * clusterSpacing + 100;
    const orphanCols = Math.max(1, Math.ceil(Math.sqrt(orphans.length)));
    orphans.forEach((id, i) => {
      positions.set(id, {
        x: (i % orphanCols) * 100,
        y: orphanStartY + Math.floor(i / orphanCols) * 100,
      });
    });
  }

  // If a centerNodeId is specified, shift everything so it's at origin
  if (centerNodeId && positions.has(centerNodeId)) {
    const center = positions.get(centerNodeId)!;
    const dx = 400 - center.x;
    const dy = 300 - center.y;
    positions.forEach((pos, id) => {
      positions.set(id, { x: pos.x + dx, y: pos.y + dy });
    });
  }

  return positions;
}

/**
 * Check if a node type is the hub type for the current edge set.
 * works_at-only → Company is hub; tagged_with-only → Tag is hub.
 */
function isHubNode(nodeType: string, edges: GraphData['edges']): boolean {
  if (edges.length === 0) return false;
  const allWorksAt = edges.every((e) => e.type === 'works_at');
  if (allWorksAt) return nodeType === 'Company';
  const allTagged = edges.every((e) => e.type === 'tagged_with');
  if (allTagged) return nodeType === 'Tag';
  return false;
}

/**
 * useGraphData Hook
 *
 * @param data - PersonalFlow GraphData
 * @param options - Graph visualization options
 * @returns Transformed nodes and edges for React Flow
 */
export function useGraphData(data: GraphData, options: GraphOptions = {}) {
  // Memoize relationship maps separately for better performance
  const relationshipMaps = useMemo(
    () => buildRelationshipMaps(data),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.edges, data.nodes] // Re-build only when edges or nodes change
  );

  // Detect layout mode from edge types
  const clusteredPositions = useMemo(() => {
    if (options.useForceLayout) return null;
    // Check if all edges are works_at — use company-centered cluster layout
    const hasWorksAt = data.edges.some((e) => e.type === 'works_at');
    const hasOnlyWorksAt = hasWorksAt && data.edges.every((e) => e.type === 'works_at');
    if (hasOnlyWorksAt && data.edges.length > 0) {
      return calculateClusteredPositions(data, 'Company', ['works_at'], options.centerNodeId);
    }
    // Check if all edges are tagged_with — use tag-centered cluster layout
    const hasTagged = data.edges.some((e) => e.type === 'tagged_with');
    const hasOnlyTagged = hasTagged && data.edges.every((e) => e.type === 'tagged_with');
    if (hasOnlyTagged && data.edges.length > 0) {
      return calculateClusteredPositions(data, 'Tag', ['tagged_with'], options.centerNodeId);
    }
    return null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.nodes, data.edges, options.useForceLayout, options.centerNodeId]);

  // Transform nodes with enriched data
  const nodes: Node<EntityNodeData>[] = useMemo(() => {
    const {
      worksAtMap,
      jobTitleMap,
      employmentStatusMap,
      employeesMap,
      employeesDetailedMap,
      tagsMap,
      relationCountMap,
    } = relationshipMaps;

    return data.nodes.map((node, index) => ({
      id: node.id,
      type: 'entity',
      position: options.useForceLayout
        ? { x: Math.random() * 800, y: Math.random() * 600 }
        : clusteredPositions?.get(node.id) ||
          calculateInitialPosition(
            index,
            data.nodes.length,
            options.centerNodeId === node.id
          ),
      data: {
        label: node.label || `${node.type} ${node.id.slice(0, 8)}`,
        entityType: node.type,
        properties: node.data?.entity?.properties || {},
        relationCount: relationCountMap.get(node.id) || 0,
        isCenter: options.centerNodeId === node.id ||
          (clusteredPositions !== null && isHubNode(node.type, data.edges)),
        worksAt: worksAtMap.get(node.id),
        jobTitle: jobTitleMap.get(node.id),
        employmentStatus: employmentStatusMap.get(node.id),
        employees: employeesMap.get(node.id),
        employeesWithTitles: employeesDetailedMap.get(node.id),
        tags: tagsMap.get(node.id),
        shouldDim: false,
        entityId: node.id,
      } as EntityNodeData,
      style: {
        zIndex: (options.centerNodeId === node.id ||
          (clusteredPositions !== null && isHubNode(node.type, data.edges)))
          ? 10 : 1,
      },
    }));
  }, [
    data.nodes,
    data.edges,
    relationshipMaps,
    clusteredPositions,
    options.centerNodeId,
    options.useForceLayout,
  ]);

  // Transform edges with visual styling
  const edges: Edge[] = useMemo(() => {
    return data.edges.map((edge) => {
      const isEmployment =
        edge.type === 'employee_of' || edge.type === 'works_at';
      const isCurrent = edge.data?.isCurrent !== false;

      let edgeOpacity = edge.strength ? 0.3 + edge.strength * 0.4 : 0.4;

      if (isEmployment && !isCurrent) {
        edgeOpacity = edgeOpacity * 0.5;
      }

      const strokeDasharray = isEmployment && !isCurrent ? '5,5' : undefined;
      const strokeWidth = edge.strength ? 1 + edge.strength * 2 : 1.5;

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: options.showLabels
          ? edge.label || edge.type.replace(/_/g, ' ')
          : undefined,
        type: 'straight',
        animated: false,
        style: {
          stroke: 'var(--muted-foreground)',
          strokeWidth,
          opacity: edgeOpacity,
          strokeDasharray,
        },
        labelStyle: {
          fontSize: 9,
          fill: 'var(--muted-foreground)',
          fontWeight: 500,
          opacity: isEmployment && !isCurrent ? 0.6 : 1,
        },
        labelBgStyle: {
          fill: 'var(--background)',
          fillOpacity: 0.9,
        },
      };
    });
  }, [data.edges, options.showLabels]);

  // Calculate relation counts memoized separately
  const relationCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    data.edges.forEach((edge) => {
      const type = edge.type;
      counts[type] = (counts[type] || 0) + 1;
    });

    return counts;
  }, [data.edges]);

  return {
    nodes,
    edges,
    relationCounts,
    relationshipMaps,
  };
}

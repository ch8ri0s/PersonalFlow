// SPDX-License-Identifier: EUPL-1.2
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
import { useTranslation } from 'react-i18next';
import type { Node, Edge } from '@xyflow/react';
import type { GraphData, GraphOptions } from '../../../types/graph';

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
 * useGraphData Hook
 *
 * @param data - PersonalFlow GraphData
 * @param options - Graph visualization options
 * @returns Transformed nodes and edges for React Flow
 */
export function useGraphData(data: GraphData, options: GraphOptions = {}) {
  const { t } = useTranslation();

  // Memoize relationship maps separately for better performance
  const relationshipMaps = useMemo(
    () => buildRelationshipMaps(data),
    [data] // Re-build only when data changes
  );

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
        : calculateInitialPosition(
            index,
            data.nodes.length,
            options.centerNodeId === node.id
          ),
      data: {
        label: node.label || `${node.type} ${node.id.slice(0, 8)}`,
        entityType: node.type,
        properties: node.data?.entity?.properties || {},
        relationCount: relationCountMap.get(node.id) || 0, // PERFORMANCE FIX: O(1) instead of O(m)
        isCenter: options.centerNodeId === node.id,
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
        zIndex: options.centerNodeId === node.id ? 10 : 1,
      },
    }));
  }, [
    data.nodes,
    relationshipMaps,
    options.centerNodeId,
    options.useForceLayout,
  ]); // FIXED: Removed data.edges dependency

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
          ? isEmployment
            ? t(isCurrent ? 'network.worksAt' : 'network.workedAt')
            : edge.label || edge.type.replace(/_/g, ' ')
          : undefined,
        type: 'straight',
        animated: false,
        style: {
          stroke: 'hsl(var(--muted-foreground))',
          strokeWidth,
          opacity: edgeOpacity,
          strokeDasharray,
        },
        labelStyle: {
          fontSize: 9,
          fill: 'hsl(var(--muted-foreground))',
          fontWeight: 500,
          opacity: isEmployment && !isCurrent ? 0.6 : 1,
        },
        labelBgStyle: {
          fill: 'hsl(var(--background))',
          fillOpacity: 0.9,
        },
      };
    });
  }, [data.edges, options.showLabels, t]);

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

// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphLayout Hook
 *
 * Transforms PersonalFlow GraphData into positioned React Flow nodes/edges
 * with enriched metadata. This is the LAYOUT stage — distinct from the
 * data-fetching `useGraphData` in `components/RelationshipGraph/hooks`,
 * which acquires the GraphData this hook then lays out. Renamed from
 * `useGraphData` to remove that name collision.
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
import type { GraphData, GraphOptions } from '../../../../types/graph';
import { INFERRED_EDGE_TYPE } from '../../components/RelationshipGraph/hooks/useInferredConnections';

/** Inferred (suggested) edges render dashed in this accent. */
const INFERRED_EDGE_COLOR = '#6366f1';

/**
 * Build the dashed "suggested" edge for an inferred co-attendance connection,
 * or return `null` if the edge is not an inferred one. Extracted from the edge
 * transform so that hook's `map` callback stays under the complexity budget.
 */
function buildInferredEdge(
  edge: GraphData['edges'][number],
  label: Edge['label']
): Edge | null {
  const inferred = (
    edge.data as { inferred?: { confidence?: number } } | undefined
  )?.inferred;
  if (edge.type !== INFERRED_EDGE_TYPE && !inferred) return null;
  const confidence = inferred?.confidence ?? edge.strength ?? 0.4;
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label,
    type: 'straight',
    animated: false,
    data: { inferred },
    style: {
      stroke: INFERRED_EDGE_COLOR,
      strokeWidth: 1.5,
      opacity: 0.35 + confidence * 0.45,
      strokeDasharray: '4,4',
    },
    labelStyle: {
      fontSize: 9,
      fill: INFERRED_EDGE_COLOR,
      fontWeight: 500,
    },
    labelBgStyle: { fill: 'var(--background)', fillOpacity: 0.9 },
  };
}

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
  const angle = total > 0 ? (index / total) * 2 * Math.PI : 0;

  return {
    x: 400 + radius * Math.cos(angle),
    y: 300 + radius * Math.sin(angle),
  };
}

/**
 * Calculate the spoke radius for a cluster based on how many spokes it has.
 * Uses a formula that keeps small clusters tight and scales gently.
 */
function spokeRadius(spokeCount: number): number {
  if (spokeCount <= 1) return 80;
  if (spokeCount <= 3) return 100;
  // Aim for ~60px between adjacent spokes on the circumference
  return Math.max(120, (spokeCount * 60) / (2 * Math.PI));
}

/**
 * Calculate clustered layout: hub nodes (e.g. Companies or Tags) at center
 * of their connected nodes. Clusters are arranged to minimize edge crossings:
 *
 * 1. Hubs sorted by size (largest first → center of grid)
 * 2. Adaptive spacing based on actual cluster radii
 * 3. Shared spokes placed between their hubs to reduce crossings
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

  // Build hub → spokes map
  const hubSpokes = new Map<string, Set<string>>();
  data.nodes.forEach((node) => {
    if (node.type === hubType) {
      hubSpokes.set(node.id, new Set());
    }
  });

  data.edges.forEach((edge) => {
    if (!edgeTypeSet.has(edge.type)) return;
    if (hubSpokes.has(edge.target)) {
      hubSpokes.get(edge.target)!.add(edge.source);
    } else if (hubSpokes.has(edge.source)) {
      hubSpokes.get(edge.source)!.add(edge.target);
    }
  });

  // Track which spokes belong to multiple hubs (shared nodes)
  const spokeToHubs = new Map<string, string[]>();
  hubSpokes.forEach((spokes, hubId) => {
    spokes.forEach((spokeId) => {
      const hubs = spokeToHubs.get(spokeId) || [];
      hubs.push(hubId);
      spokeToHubs.set(spokeId, hubs);
    });
  });

  // Collect orphans and separate empty hubs
  const assignedNodes = new Set<string>();
  hubSpokes.forEach((spokes, hubId) => {
    assignedNodes.add(hubId);
    spokes.forEach((s) => assignedNodes.add(s));
  });
  const orphans = data.nodes
    .filter((n) => !assignedNodes.has(n.id))
    .map((n) => n.id);

  // Sort hubs by spoke count descending (largest clusters first → center)
  const sortedHubs: string[] = [];
  hubSpokes.forEach((spokes, hubId) => {
    if (spokes.size === 0) {
      orphans.push(hubId);
    } else {
      sortedHubs.push(hubId);
    }
  });
  sortedHubs.sort(
    (a, b) => (hubSpokes.get(b)?.size || 0) - (hubSpokes.get(a)?.size || 0)
  );

  // Calculate per-cluster radii for adaptive spacing
  const hubRadii = new Map<string, number>();
  sortedHubs.forEach((hubId) => {
    hubRadii.set(hubId, spokeRadius(hubSpokes.get(hubId)?.size || 0));
  });

  // Arrange clusters in a grid with adaptive spacing
  const cols = Math.max(1, Math.ceil(Math.sqrt(sortedHubs.length)));
  const padding = 80; // gap between cluster edges

  // Calculate column widths and row heights from max radii in each
  const colWidths: number[] = [];
  const rowHeights: number[] = [];
  sortedHubs.forEach((hubId, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const r = hubRadii.get(hubId)! * 2 + padding;
    colWidths[col] = Math.max(colWidths[col] || 0, r);
    rowHeights[row] = Math.max(rowHeights[row] || 0, r);
  });

  // Compute cumulative offsets
  const colX: number[] = [0];
  for (let i = 1; i < colWidths.length; i++) {
    colX[i] = colX[i - 1] + colWidths[i - 1];
  }
  const rowY: number[] = [0];
  for (let i = 1; i < rowHeights.length; i++) {
    rowY[i] = rowY[i - 1] + rowHeights[i - 1];
  }

  // Place hub centers
  const hubPositions = new Map<string, { x: number; y: number }>();
  sortedHubs.forEach((hubId, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = colX[col] + colWidths[col] / 2;
    const cy = rowY[row] + rowHeights[row] / 2;
    hubPositions.set(hubId, { x: cx, y: cy });
    positions.set(hubId, { x: cx, y: cy });
  });

  // Place spokes around their hubs
  // For shared spokes (connected to multiple hubs), position them between
  // their hubs to minimize edge crossings
  const placedSpokes = new Set<string>();

  sortedHubs.forEach((hubId) => {
    const spokes = hubSpokes.get(hubId)!;
    const hub = hubPositions.get(hubId)!;
    const r = hubRadii.get(hubId)!;

    // Separate exclusive vs shared spokes
    const exclusive: string[] = [];
    const shared: string[] = [];
    spokes.forEach((spokeId) => {
      if (placedSpokes.has(spokeId)) return; // already placed by another hub
      const hubs = spokeToHubs.get(spokeId) || [];
      if (hubs.length > 1) {
        shared.push(spokeId);
      } else {
        exclusive.push(spokeId);
      }
    });

    // Place exclusive spokes in a circle around the hub
    exclusive.forEach((spokeId, i) => {
      const angle =
        (i / Math.max(exclusive.length, 1)) * 2 * Math.PI - Math.PI / 2;
      positions.set(spokeId, {
        x: hub.x + r * Math.cos(angle),
        y: hub.y + r * Math.sin(angle),
      });
      placedSpokes.add(spokeId);
    });

    // Place shared spokes between this hub and their other hub
    shared.forEach((spokeId) => {
      const otherHubIds = (spokeToHubs.get(spokeId) || []).filter(
        (h) => h !== hubId
      );
      if (otherHubIds.length > 0 && hubPositions.has(otherHubIds[0])) {
        const other = hubPositions.get(otherHubIds[0])!;
        // Place at midpoint, offset slightly to avoid overlap
        const mx = (hub.x + other.x) / 2;
        const my = (hub.y + other.y) / 2;
        // Offset perpendicular to the hub-hub line
        const dx = other.x - hub.x;
        const dy = other.y - hub.y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const offsetIdx = [...shared].indexOf(spokeId);
        const perpOffset = (offsetIdx - (shared.length - 1) / 2) * 40;
        positions.set(spokeId, {
          x: mx + (-dy / len) * perpOffset,
          y: my + (dx / len) * perpOffset,
        });
      } else {
        // Other hub not yet placed — put on circle like exclusive
        const angle =
          ((exclusive.length + [...shared].indexOf(spokeId)) /
            Math.max(exclusive.length + shared.length, 1)) *
            2 *
            Math.PI -
          Math.PI / 2;
        positions.set(spokeId, {
          x: hub.x + r * Math.cos(angle),
          y: hub.y + r * Math.sin(angle),
        });
      }
      placedSpokes.add(spokeId);
    });
  });

  // Place orphans in a row below the clusters
  if (orphans.length > 0) {
    const totalRows = rowY.length;
    const lastRowBottom =
      totalRows > 0 ? rowY[totalRows - 1] + rowHeights[totalRows - 1] : 0;
    const orphanStartY = lastRowBottom + 120;
    const orphanCols = Math.max(1, Math.ceil(Math.sqrt(orphans.length)));
    orphans.forEach((id, i) => {
      positions.set(id, {
        x: (i % orphanCols) * 100,
        y: orphanStartY + Math.floor(i / orphanCols) * 100,
      });
    });
  }

  // If a centerNodeId is specified, shift everything so it's at viewport center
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
 * Calculate multi-hub layout for mixed edge types.
 * Places company hubs and tag hubs in separate zones, then positions
 * contacts near their primary hub while keeping tag connections short.
 */
export function calculateMultiHubPositions(
  data: GraphData,
  centerNodeId?: string
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();

  // Classify nodes
  const companies: string[] = [];
  const tags: string[] = [];
  const contacts: string[] = [];
  const others: string[] = [];

  data.nodes.forEach((node) => {
    switch (node.type) {
      case 'Company':
        companies.push(node.id);
        break;
      case 'Tag':
        tags.push(node.id);
        break;
      case 'Contact':
        contacts.push(node.id);
        break;
      default:
        others.push(node.id);
    }
  });

  // Build adjacency for contacts → companies and contacts → tags
  const contactCompanies = new Map<string, string[]>();
  const contactTags = new Map<string, string[]>();
  const companyContacts = new Map<string, string[]>();
  const tagContacts = new Map<string, string[]>();

  data.edges.forEach((edge) => {
    if (edge.type === 'works_at') {
      const cc = contactCompanies.get(edge.source) || [];
      cc.push(edge.target);
      contactCompanies.set(edge.source, cc);
      const ce = companyContacts.get(edge.target) || [];
      ce.push(edge.source);
      companyContacts.set(edge.target, ce);
    }
    if (edge.type === 'tagged_with') {
      const ct = contactTags.get(edge.source) || [];
      ct.push(edge.target);
      contactTags.set(edge.source, ct);
      const tc = tagContacts.get(edge.target) || [];
      tc.push(edge.source);
      tagContacts.set(edge.target, tc);
    }
  });

  // Layout zones: companies on left, tags on right
  const zoneGap = 500;

  // Place companies vertically on the left
  const companySpacing = 250;
  const companyX = 0;
  companies.sort(
    (a, b) =>
      (companyContacts.get(b)?.length || 0) -
      (companyContacts.get(a)?.length || 0)
  );
  companies.forEach((id, i) => {
    positions.set(id, {
      x: companyX,
      y: i * companySpacing,
    });
  });

  // Place tags vertically on the right
  const tagSpacing = 200;
  const tagX = zoneGap;
  tags.sort(
    (a, b) =>
      (tagContacts.get(b)?.length || 0) - (tagContacts.get(a)?.length || 0)
  );
  tags.forEach((id, i) => {
    positions.set(id, {
      x: tagX,
      y: i * tagSpacing,
    });
  });

  // Place contacts between their company and tag connections
  // Contacts with only company → near company; only tag → near tag; both → midpoint
  const placedContacts = new Set<string>();

  contacts.forEach((contactId) => {
    const myCompanies = contactCompanies.get(contactId) || [];
    const myTags = contactTags.get(contactId) || [];

    let targetX = zoneGap / 2;
    let targetY = 0;
    let influences = 0;

    myCompanies.forEach((cId) => {
      const pos = positions.get(cId);
      if (pos) {
        targetX += pos.x + 150; // bias toward right of company
        targetY += pos.y;
        influences++;
      }
    });

    myTags.forEach((tId) => {
      const pos = positions.get(tId);
      if (pos) {
        targetX += pos.x - 150; // bias toward left of tag
        targetY += pos.y;
        influences++;
      }
    });

    if (influences > 0) {
      targetX /= influences + 1; // +1 because we seeded with zoneGap/2
      targetY /= influences;
    } else {
      // No connections — place in middle area
      targetY = placedContacts.size * 80;
    }

    positions.set(contactId, { x: targetX, y: targetY });
    placedContacts.add(contactId);
  });

  // Place other node types below
  others.forEach((id, i) => {
    positions.set(id, {
      x: zoneGap / 2 + (i % 4) * 100,
      y:
        (Math.max(companies.length, tags.length) + 1) * companySpacing +
        Math.floor(i / 4) * 100,
    });
  });

  // Jitter pass: nudge contacts that are too close together
  const contactPositions = contacts
    .filter((id) => positions.has(id))
    .map((id) => ({
      id,
      ...positions.get(id)!,
    }));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < contactPositions.length; i++) {
      for (let j = i + 1; j < contactPositions.length; j++) {
        const a = contactPositions[i];
        const b = contactPositions[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const minDist = 70;
        if (dist < minDist && dist > 0) {
          const push = (minDist - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }
  contactPositions.forEach(({ id, x, y }) => positions.set(id, { x, y }));

  // Recenter
  if (centerNodeId && positions.has(centerNodeId)) {
    const center = positions.get(centerNodeId)!;
    const dx = 400 - center.x;
    const dy = 300 - center.y;
    positions.forEach((pos, id) => {
      positions.set(id, { x: pos.x + dx, y: pos.y + dy });
    });
  } else if (positions.size > 0) {
    // Center the whole graph
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    positions.forEach(({ x, y }) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    });
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const dx = 400 - cx;
    const dy = 300 - cy;
    positions.forEach((pos, id) => {
      positions.set(id, { x: pos.x + dx, y: pos.y + dy });
    });
  }

  return positions;
}

/**
 * useGraphLayout Hook
 *
 * @param data - PersonalFlow GraphData
 * @param options - Graph visualization options
 * @returns Transformed nodes and edges for React Flow
 */
export function useGraphLayout(data: GraphData, options: GraphOptions = {}) {
  const { t } = useTranslation();

  // Memoize relationship maps separately for better performance
  const relationshipMaps = useMemo(
    () => buildRelationshipMaps(data),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.edges, data.nodes] // Re-build only when edges or nodes change
  );

  // Detect layout mode from edge types
  const clusteredPositions = useMemo(() => {
    if (options.useForceLayout || data.edges.length === 0) return null;

    const edgeTypes = new Set(data.edges.map((e) => e.type));
    const hasWorksAt = edgeTypes.has('works_at');
    const hasTagged = edgeTypes.has('tagged_with');

    // Pure works_at → company-centered cluster layout
    if (hasWorksAt && !hasTagged && edgeTypes.size === 1) {
      return calculateClusteredPositions(
        data,
        'Company',
        ['works_at'],
        options.centerNodeId
      );
    }
    // Pure tagged_with → tag-centered cluster layout
    if (hasTagged && !hasWorksAt && edgeTypes.size === 1) {
      return calculateClusteredPositions(
        data,
        'Tag',
        ['tagged_with'],
        options.centerNodeId
      );
    }
    // Mixed (both works_at and tagged_with, or other types) → multi-hub layout
    if (hasWorksAt && hasTagged) {
      return calculateMultiHubPositions(data, options.centerNodeId);
    }
    // Predominantly works_at with some other edges → company clusters
    if (hasWorksAt) {
      return calculateClusteredPositions(
        data,
        'Company',
        ['works_at'],
        options.centerNodeId
      );
    }
    // Predominantly tagged_with with some other edges → tag clusters
    if (hasTagged) {
      return calculateClusteredPositions(
        data,
        'Tag',
        ['tagged_with'],
        options.centerNodeId
      );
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

    // Pre-compute hub types once (O(E)) instead of per-node (O(N*E))
    const hubTypes = new Set<string>();
    if (clusteredPositions !== null) {
      const hasWorksAt = data.edges.some((e) => e.type === 'works_at');
      const hasTagged = data.edges.some((e) => e.type === 'tagged_with');
      if (hasWorksAt) hubTypes.add('Company');
      if (hasTagged) hubTypes.add('Tag');
    }

    return data.nodes.map((node, index) => {
      const isHub = hubTypes.has(node.type);
      const isCenterOrHub = options.centerNodeId === node.id || isHub;
      return {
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
          isCenter: isCenterOrHub,
          worksAt: worksAtMap.get(node.id),
          jobTitle: jobTitleMap.get(node.id),
          employmentStatus: employmentStatusMap.get(node.id),
          employees: employeesMap.get(node.id),
          employeesWithTitles: employeesDetailedMap.get(node.id),
          tags: tagsMap.get(node.id),
          shouldDim: false,
          entityId: node.id,
        } as EntityNodeData,
        style: { zIndex: isCenterOrHub ? 10 : 1 },
      };
    });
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
    const inferredLabel: Edge['label'] = options.showLabels
      ? t('network.inferred', { defaultValue: 'Suggested' })
      : undefined;
    return data.edges.map((edge) => {
      const inferredEdge = buildInferredEdge(edge, inferredLabel);
      if (inferredEdge) return inferredEdge;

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

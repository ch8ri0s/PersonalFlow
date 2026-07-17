// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkGraphProcessor - Processes query results into network graph structure
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import type { NetworkNode, NetworkEdge } from '../../RelationshipService.types';

export interface GraphProcessingResult {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  cyclesDetected: number;
}

/**
 * Processes CTE query results into nodes and edges
 *
 * @param rows - Query result rows
 * @param entityId - Root entity ID
 * @param rowToEntity - Function to convert row to entity
 * @returns Processed graph with nodes, edges, and cycle count
 */
export function processQueryResults(
  rows: any[],
  entityId: string,
  rowToEntity: (row: any) => any
): GraphProcessingResult {
  const nodeMap = new Map<string, NetworkNode>();
  const edges: NetworkEdge[] = [];
  let cyclesDetected = 0;

  for (const row of rows) {
    const processedNode = processNodeFromRow(row, entityId, rowToEntity);
    cyclesDetected += processedNode.cycleDetected ? 1 : 0;

    if (!nodeMap.has(processedNode.entity.id)) {
      nodeMap.set(processedNode.entity.id, {
        entity: processedNode.entity,
        depth: processedNode.depth,
        path: processedNode.path,
      });
    }

    const edge = processEdgeFromRow(row, edges);
    if (edge) {
      edges.push(edge);
    }
  }

  return { nodes: Array.from(nodeMap.values()), edges, cyclesDetected };
}

/**
 * Processes a single node from a query row
 */
function processNodeFromRow(
  row: any,
  entityId: string,
  rowToEntity: (row: any) => any
): { entity: any; depth: number; path: string[]; cycleDetected: boolean } {
  const entity = rowToEntity(row);
  const depth = row.depth || 0;
  const path = row.path ? JSON.parse(row.path) : [entityId];

  const pathSet = new Set(path);
  const cycleDetected = pathSet.size < path.length;

  return { entity, depth, path, cycleDetected };
}

/**
 * Processes a single edge from a query row
 */
function processEdgeFromRow(
  row: any,
  existingEdges: NetworkEdge[]
): NetworkEdge | null {
  if (!row.relation_type || !row.from_entity_id || !row.to_entity_id) {
    return null;
  }

  const isDuplicate = existingEdges.some(
    (e) =>
      e.from === row.from_entity_id &&
      e.to === row.to_entity_id &&
      e.relationType === row.relation_type
  );

  if (isDuplicate) {
    return null;
  }

  const properties = row.relation_properties
    ? JSON.parse(row.relation_properties)
    : undefined;

  return {
    from: row.from_entity_id,
    to: row.to_entity_id,
    relationType: row.relation_type,
    isCurrent: deriveEdgeIsCurrent(properties, row.relation_is_current),
    properties,
  };
}

/**
 * Employment currency for an edge. It lives in the properties JSON
 * (`is_current`), NOT in the row-level relation_is_current column — that
 * column is the soft-delete flag and is always 1 for rows the network CTE
 * returns (it filters on it). Property wins; the column is only a fallback
 * for relation types that never carry the property.
 */
function deriveEdgeIsCurrent(
  properties: Record<string, unknown> | undefined,
  rowIsCurrent: unknown
): boolean | undefined {
  if (typeof properties?.is_current === 'boolean') {
    return properties.is_current;
  }
  if (rowIsCurrent !== undefined) {
    return Boolean(rowIsCurrent);
  }
  return undefined;
}

/**
 * Builds a lookup map for batch-fetched entities
 *
 * @param entities - Array of entities
 * @returns Map of entity ID to entity object
 */
export function buildEntityLookup(entities: any[]): Map<string, any> {
  const lookup = new Map<string, any>();
  for (const entity of entities) {
    lookup.set(entity.id, entity);
  }
  return lookup;
}

/**
 * Extracts unique entity IDs from query rows
 *
 * @param rows - Query result rows
 * @param existingNodeMap - Map of already-processed nodes
 * @returns Set of entity IDs to fetch
 */
export function extractEntityIdsToFetch(
  rows: any[],
  existingNodeMap: Map<string, NetworkNode>
): Set<string> {
  const entityIds = new Set<string>();

  for (const row of rows) {
    if (row.from_id && !existingNodeMap.has(row.from_id)) {
      entityIds.add(row.from_id);
    }
    if (row.to_id && !existingNodeMap.has(row.to_id)) {
      entityIds.add(row.to_id);
    }
  }

  return entityIds;
}

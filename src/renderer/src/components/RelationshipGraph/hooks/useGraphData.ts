// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphData Hook
 *
 * Manages graph data fetching, filtering, and state for KnowledgeGraphView.
 * Handles both "show all" and "centered on entity" modes, applying relation
 * type / employment / job-title / company / tag filters.
 */

import type { Dispatch, SetStateAction } from 'react';
import { useState, useEffect, useMemo } from 'react';
import { relationDirectClient, kgEntityClient } from '../../../ipc/clients';
import {
  useInferredConnections,
  mergeInferredConnections,
  inferredEndpointIds,
} from './useInferredConnections';
import { isCompany, isContact } from '../../../../../services/kg/entityType';
import { logger } from '../../../utils/logger';
import {
  transformRelationType,
  formatRelationLabel,
} from '../../../utils/relationshipTransformers';
import {
  applyGraphFilters,
  applyGraphFiltersWithCenter,
  removeInsignificantHubs,
  removeOrphanedNodes,
} from '../graphFilters';
import { fetchShowAllGraphData } from '../graphDataFetcher';
import { getMockGraphData } from '../knowledgeGraphHelpers';
import type { GraphNode, GraphEdge } from '../types';
import type { GraphData, GraphOptions } from '../ReactFlowGraph';

/** Props consumed by useGraphData — mirrors the relevant KnowledgeGraphView props. */
export interface UseGraphDataProps {
  contactId?: string;
  companyId?: string;
  entityId?: string;
  degrees?: number;
  filterByRelationType?: string[];
  showAll?: boolean;
  filterByJobTitle?: string;
  filterByCompany?: string;
  filterByTag?: string[];
  showOnlyCurrentEmployment?: boolean;
  refreshTrigger?: number;
}

/** Return type of the useGraphData hook. */
export interface UseGraphDataResult {
  graphData: GraphData;
  loading: boolean;
  error: string | null;
  centerEntityId: string | null;
  graphOptions: GraphOptions;
  setGraphOptions: Dispatch<SetStateAction<GraphOptions>>;
  /** Re-run the inferred-connection query (e.g. after promote/dismiss). */
  refetchInferred: () => void;
}

/**
 * Fetch, filter, and manage graph data state for the knowledge graph view.
 *
 * Supports two modes:
 * - **Show all**: loads all entities via `fetchShowAllGraphData`, applies
 *   filters, removes insignificant hubs and orphaned nodes.
 * - **Centered**: loads the network around a single entity via
 *   `relationDirectClient.network()`, applies filters and hub pruning.
 */
export function useGraphData({
  contactId,
  companyId,
  entityId,
  degrees = 2,
  filterByRelationType,
  showAll = false,
  filterByJobTitle,
  filterByCompany,
  filterByTag,
  showOnlyCurrentEmployment = false,
  refreshTrigger,
}: UseGraphDataProps): UseGraphDataResult {
  const [graphData, setGraphData] = useState<GraphData>({
    nodes: [],
    edges: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [centerEntityId, setCenterEntityId] = useState<string | null>(null);
  const [graphOptions, setGraphOptions] = useState<GraphOptions>({
    showLabels: true,
  });

  // Inferred co-attendance connections for the focal contact (flag-gated inside
  // the hook). Merged into the base graph below as dashed edges + stub nodes.
  const focalContactId = contactId ?? entityId;
  const { connections, refetch: refetchInferred } = useInferredConnections(
    focalContactId,
    refreshTrigger
  );
  const [endpointNames, setEndpointNames] = useState<Map<string, string>>(
    new Map()
  );

  // Resolve display names for inferred endpoints not already in the base graph.
  useEffect(() => {
    let stale = false;
    const list = connections ?? [];
    if (!focalContactId || list.length === 0) {
      setEndpointNames(new Map());
      return;
    }
    const present = new Set(graphData.nodes.map((n) => n.id));
    const missing = inferredEndpointIds(list, focalContactId).filter(
      (id) => !present.has(id)
    );
    if (missing.length === 0) return;
    kgEntityClient
      .getBatch({ ids: missing })
      .then((res) => {
        if (stale) return;
        const map = new Map<string, string>();
        for (const e of res.data ?? []) {
          const entity = e as { id?: string; name?: string };
          if (entity?.id) map.set(entity.id, entity.name ?? entity.id);
        }
        setEndpointNames(map);
      })
      .catch(() => {
        /* names are best-effort; merge falls back to short ids */
      });
    return () => {
      stale = true;
    };
  }, [connections, focalContactId, graphData.nodes]);

  // P-11: Stabilize array deps to prevent infinite re-render loops
  const filterByRelationTypeKey = JSON.stringify(filterByRelationType);
  const filterByTagKey = JSON.stringify(filterByTag);

  useEffect(() => {
    let stale = false;
    const fetchGraphData = async () => {
      setLoading(true);
      setError(null);

      try {
        let targetEntityId = entityId;

        // If we have contactId or companyId, those ARE the entity IDs in KG architecture
        if (!targetEntityId) {
          if (contactId) {
            targetEntityId = contactId;
          } else if (companyId) {
            targetEntityId = companyId;
          }
        }

        // If showAll is true, fetch all entities + all relationships
        if (showAll) {
          const rawData = await fetchShowAllGraphData(filterByRelationType);

          // Apply all filters (relation type, employment, job title, company, tag)
          const filtered = applyGraphFilters(rawData.nodes, rawData.edges, {
            filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          });
          let { nodes, edges } = filtered;

          // If a specific entity is targeted (e.g., tag click from contact table),
          // filter to only show the subgraph connected to that entity and center on it
          if (targetEntityId) {
            const connectedNodeIds = new Set<string>([targetEntityId]);
            edges.forEach((edge) => {
              if (edge.source === targetEntityId)
                connectedNodeIds.add(edge.target);
              if (edge.target === targetEntityId)
                connectedNodeIds.add(edge.source);
            });

            nodes = nodes.filter((n) => connectedNodeIds.has(n.id));
            edges = edges.filter(
              (e) =>
                connectedNodeIds.has(e.source) && connectedNodeIds.has(e.target)
            );

            // Mark center node
            nodes = nodes.map((n) =>
              n.id === targetEntityId
                ? {
                    ...n,
                    size: 25,
                    data: {
                      ...n.data,
                      metadata: { ...n.data?.metadata, isCenter: true },
                    },
                  }
                : n
            );

            const targetHubFiltered = removeInsignificantHubs(nodes, edges);
            nodes = targetHubFiltered.nodes;
            edges = targetHubFiltered.edges;
            nodes = removeOrphanedNodes(
              nodes,
              edges,
              new Set([targetEntityId])
            );

            if (stale) return;
            setCenterEntityId(targetEntityId);
            setGraphData({ nodes, edges });
            setGraphOptions((prev) => ({
              ...prev,
              showLabels: true,
              centerNodeId: targetEntityId,
            }));
            return;
          }

          const hasRelationFilter =
            filterByRelationType && filterByRelationType.length > 0;

          if (!hasRelationFilter) {
            const hubFiltered = removeInsignificantHubs(nodes, edges);
            nodes = hubFiltered.nodes;
            edges = hubFiltered.edges;
          }

          const preserveIds = !hasRelationFilter
            ? new Set(nodes.filter(isContact).map((n) => n.id))
            : undefined;
          nodes = removeOrphanedNodes(nodes, edges, preserveIds);

          // Ensure no edges reference removed nodes (defensive)
          const remainingNodeIds = new Set(nodes.map((n) => n.id));
          edges = edges.filter(
            (e) =>
              remainingNodeIds.has(e.source) && remainingNodeIds.has(e.target)
          );

          if (stale) return;
          setGraphData({ nodes, edges });
          setGraphOptions({ showLabels: true });
          return;
        }

        // Regular mode: center on specific entity
        if (!targetEntityId) {
          // If no entity selected and not showAll, show empty state
          if (stale) return;
          setGraphData({ nodes: [], edges: [] });
          return;
        }

        // Validate entity ID is a proper UUID before calling backend
        const uuidRegex =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(targetEntityId)) {
          logger.warn(
            'Invalid entity ID for graph center, showing all entities',
            {
              entityId: targetEntityId,
            }
          );
          if (stale) return;
          setGraphData({ nodes: [], edges: [] });
          return;
        }

        setCenterEntityId(targetEntityId);

        // Get entity network using relation.network API, passing relation type filter
        const networkResult = await relationDirectClient.network(
          targetEntityId,
          degrees,
          filterByRelationType?.length ? filterByRelationType : undefined
        );

        if (!networkResult.success || !networkResult.data) {
          throw new Error(
            networkResult.error || 'Failed to load entity network'
          );
        }

        const network = networkResult.data;

        // Transform NetworkGraph format (nodes/edges) to GraphData format
        // network.nodes = NetworkNode[] with { entity, depth, path }
        // network.edges = NetworkEdge[] with { from, to, relationType, properties }

        // Convert network nodes to graph nodes
        let nodes: GraphNode[] = network.nodes.map((node: any) => ({
          id: node.entity.id,
          label:
            node.entity.name ||
            `${node.entity.type} ${node.entity.id.slice(0, 8)}`,
          type: node.entity.type,
          data: {
            entity: {
              id: node.entity.id,
              type: node.entity.type,
              name: node.entity.name,
              properties: node.entity.properties || {},
            },
            metadata: {
              isCenter: node.entity.id === targetEntityId,
              depth: node.depth,
              confidence: node.entity.confidence || 1.0,
            },
          },
          size:
            node.entity.id === targetEntityId
              ? 25
              : isCompany(node.entity)
                ? 20
                : 15,
        }));

        // Convert network edges to graph edges
        let edges: GraphEdge[] = network.edges.map(
          (edge: any, index: number) => {
            // Transform relation type to camelCase
            const frontendRelationType = transformRelationType(
              edge.relationType
            );

            // Extract employment details if this is a worksAt relationship
            const employmentDetails =
              edge.relationType === 'works_at' ||
              edge.relationType === 'employee_of'
                ? {
                    jobTitle:
                      edge.properties?.jobTitle || edge.properties?.role,
                    isCurrent:
                      edge.properties?.isCurrent !== false &&
                      edge.properties?.isCurrent !== 0,
                    startDate: edge.properties?.startDate,
                    endDate: edge.properties?.endDate,
                  }
                : undefined;

            return {
              id: `edge-${edge.from}-${edge.to}-${index}`,
              source: edge.from,
              target: edge.to,
              label: formatRelationLabel(frontendRelationType),
              type: edge.relationType, // Keep backend format for filtering
              data: {
                relation: {
                  type: frontendRelationType,
                  properties: edge.properties || {},
                },
                employmentDetails, // Add employment metadata
                isCurrent:
                  edge.properties?.isCurrent !== false &&
                  edge.properties?.isCurrent !== 0,
              },
              strength: edge.properties?.strength || 0.5,
            };
          }
        );

        // Apply all filters (relation type, employment, job title, company, tag)
        // Uses applyGraphFiltersWithCenter to preserve the center node in tag filter
        const filtered = applyGraphFiltersWithCenter(
          nodes,
          edges,
          {
            filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          },
          targetEntityId
        );
        nodes = filtered.nodes;
        edges = filtered.edges;

        // Remove insignificant hubs (Company/Tag with <2 connections)
        const regularHubFiltered = removeInsignificantHubs(nodes, edges);
        nodes = regularHubFiltered.nodes;
        edges = regularHubFiltered.edges;

        // Remove orphaned nodes, always preserving the center node
        nodes = removeOrphanedNodes(nodes, edges, new Set([targetEntityId]));

        if (stale) return;
        setGraphData({ nodes, edges });

        // Update graph options with center node
        setGraphOptions((prev) => ({
          ...prev,
          centerNodeId: targetEntityId,
        }));
      } catch (err) {
        logger.error('Failed to load graph data:', { error: err });
        setError(
          err instanceof Error ? err.message : 'An unknown error occurred'
        );

        // Fallback to mock data for development
        if (process.env.NODE_ENV === 'development') {
          logger.warn('Using mock data for development');
          setGraphData(getMockGraphData());
        }
      } finally {
        setLoading(false);
      }
    };

    fetchGraphData();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterByRelationType/filterByTag stabilized via JSON keys
  }, [
    contactId,
    companyId,
    entityId,
    degrees,
    filterByRelationTypeKey,
    showAll,
    filterByJobTitle,
    filterByCompany,
    filterByTagKey,
    showOnlyCurrentEmployment,
    refreshTrigger,
  ]);

  // Merge inferred edges + stub endpoint nodes into the base graph (derived).
  const mergedGraphData = useMemo(() => {
    const list = connections ?? [];
    if (!focalContactId || list.length === 0) return graphData;
    return mergeInferredConnections(graphData, list, focalContactId, (id) =>
      endpointNames.get(id)
    );
  }, [graphData, connections, focalContactId, endpointNames]);

  return {
    graphData: mergedGraphData,
    loading,
    error,
    centerEntityId,
    graphOptions,
    setGraphOptions,
    refetchInferred,
  };
}

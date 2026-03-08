// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph.
 * Integrates with RelationshipService backend for real-time network traversal.
 */

import React, { useState, useEffect, useRef } from 'react';
import { ReactFlowGraph, GraphData, GraphOptions } from './ReactFlowGraph';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import {
  transformRelationType,
  formatRelationLabel,
} from '../../utils/relationshipTransformers';
import {
  applyGraphFilters,
  applyGraphFiltersWithCenter,
  removeOrphanedNodes,
} from './graphFilters';
import { getMockGraphData } from './knowledgeGraphHelpers';
import type { GraphNode, GraphEdge } from './types';

interface KnowledgeGraphViewProps {
  contactId?: string;
  companyId?: string;
  entityId?: string; // Direct entity ID from knowledge graph
  degrees?: number; // Degrees of separation (default: 2)
  width?: number;
  height?: number;
  onBack?: () => void;
  showObservations?: boolean;
  filterByRelationType?: string[];
  showAll?: boolean; // Show all entities (not just connected ones)
  // Enhanced filtering options
  filterByJobTitle?: string; // Filter to show only contacts with specific job title
  filterByCompany?: string; // Filter to show only contacts at specific company
  filterByTag?: string[]; // Filter to show only entities with specific tags
  showOnlyCurrentEmployment?: boolean; // Show only current employment relationships
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  refreshTrigger?: number;
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  contactId,
  companyId,
  entityId,
  degrees = 2,
  width: _width = 800,
  height: _height = 600,
  onBack,
  showObservations: _showObservations = false,
  filterByRelationType,
  showAll = false,
  filterByJobTitle,
  filterByCompany,
  filterByTag,
  showOnlyCurrentEmployment = false,
  onNodeClick: onNodeClickProp,
  onNodeDoubleClick: onNodeDoubleClickProp,
  refreshTrigger,
}) => {
  const [graphData, setGraphData] = useState<GraphData>({
    nodes: [],
    edges: [],
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [centerEntityId, setCenterEntityId] = useState<string | null>(null);
  const [graphOptions, setGraphOptions] = useState<GraphOptions>({
    showLabels: true,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const setGraphStats = useUIStore((state) => state.setGraphStats);

  // Push graph stats to store for sidebar consumption
  useEffect(() => {
    const entityTypeCounts: Record<string, number> = {};
    const availableTags: Array<{ id: string; name: string; color?: string }> =
      [];
    graphData.nodes.forEach((node) => {
      const type = node.type || 'unknown';
      entityTypeCounts[type] = (entityTypeCounts[type] || 0) + 1;
      if (type === 'Tag') {
        availableTags.push({
          id: node.id,
          name: node.label,
          color: node.data?.color,
        });
      }
    });
    setGraphStats({
      nodeCount: graphData.nodes.length,
      edgeCount: graphData.edges.length,
      entityTypeCounts,
      availableTags,
    });
  }, [graphData.nodes, graphData.edges, setGraphStats]);

  // Fetch graph data from knowledge graph service
  useEffect(() => {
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
          logger.info('Fetching all entities for network view');

          // Fetch all contacts, companies, and tags
          const [contactsResult, companiesResult, tagsResult] =
            await Promise.all([
              window.kg.entity.getByType({ type: 'Contact' }),
              window.kg.entity.getByType({ type: 'Company' }),
              window.kg.entity.getByType({ type: 'Tag' }),
            ]);

          const contactEntities =
            contactsResult.data?.entities || contactsResult.data || [];
          const companyEntities =
            companiesResult.data?.entities || companiesResult.data || [];
          const tagEntities =
            tagsResult.data?.entities || tagsResult.data || [];

          // Annotate entities with type from the API call context
          const annotatedContacts = (
            Array.isArray(contactEntities) ? contactEntities : []
          ).map((e: any) => ({ ...e, _graphType: 'Contact' }));
          const annotatedCompanies = (
            Array.isArray(companyEntities) ? companyEntities : []
          ).map((e: any) => ({ ...e, _graphType: 'Company' }));
          const annotatedTags = (
            Array.isArray(tagEntities) ? tagEntities : []
          ).map((e: any) => ({ ...e, _graphType: 'Tag' }));

          // Fetch all relationships
          const relationsResult = await window.kg.invoke(
            'kg:relation:query',
            {}
          );
          const relationsData = relationsResult.success
            ? relationsResult.data?.relations || relationsResult.data || []
            : [];
          const allRelations = Array.isArray(relationsData)
            ? relationsData
            : [];

          // Synthesize tag nodes and tagged_with edges from contact properties.tags
          // The contactTagHandlers stores tags as string arrays in properties.tags
          // rather than creating separate Tag entities and tagged_with relations.
          const syntheticTagMap = new Map<string, string>(); // tagName → syntheticId
          const syntheticTagEntities: any[] = [];
          const syntheticTagRelations: any[] = [];

          // Map existing tag names to their entity IDs for dedup
          const existingTagIdMap = new Map<string, string>();
          annotatedTags.forEach((t: any) => {
            const name = (t.name || t.properties?.name || '').toLowerCase();
            if (name) existingTagIdMap.set(name, t.id);
          });

          annotatedContacts.forEach((contact: any) => {
            const rawTags = contact.properties?.tags || contact.tags || [];
            const tags: string[] = Array.isArray(rawTags) ? rawTags : [];
            tags.forEach((tagName: string) => {
              if (!tagName) return;
              const tagKey = tagName.toLowerCase();

              // Use existing Tag entity ID if available, otherwise create synthetic
              let tagId = existingTagIdMap.get(tagKey);
              if (!tagId) {
                tagId = syntheticTagMap.get(tagKey);
                if (!tagId) {
                  tagId = `tag-${tagKey.replace(/\s+/g, '-')}`;
                  syntheticTagMap.set(tagKey, tagId);
                  syntheticTagEntities.push({
                    id: tagId,
                    name: tagName,
                    type: 'Tag',
                    _graphType: 'Tag',
                    properties: { name: tagName },
                  });
                }
              }

              // Check if a tagged_with relation already exists in allRelations
              const relExists = allRelations.some(
                (r: any) =>
                  r.relation_type === 'tagged_with' &&
                  r.from_entity_id === contact.id &&
                  r.to_entity_id === tagId
              );

              if (!relExists) {
                syntheticTagRelations.push({
                  from_entity_id: contact.id,
                  to_entity_id: tagId,
                  relation_type: 'tagged_with',
                  properties: {},
                });
              }
            });
          });

          const allEntities = [
            ...annotatedContacts,
            ...annotatedCompanies,
            ...annotatedTags,
            ...syntheticTagEntities,
          ];
          const combinedRelations = [...allRelations, ...syntheticTagRelations];

          // Transform to network format
          const network = {
            nodes: allEntities.map((entity: any) => ({
              entity,
              depth: 0,
              path: [entity.id],
            })),
            edges: combinedRelations.map((rel: any) => ({
              from: rel.from_entity_id,
              to: rel.to_entity_id,
              relationType: rel.relation_type,
              properties: rel.properties,
            })),
          };

          let nodes: GraphNode[] = network.nodes.map((node: any) => {
            const entity = node.entity;
            // getByType returns transformed entities:
            // - Contacts: { id, firstName, lastName, displayName, ... } (camelCase, no .type/.name)
            // - Companies: { id, name, ... } (camelCase, no .type)
            // - Tags: raw entity { id, type, name, properties, ... }
            // _graphType was annotated above to preserve the entity type
            const entityType =
              entity._graphType ||
              entity.type ||
              entity.entity_type ||
              'Unknown';
            let entityName: string;
            if (entityType === 'Contact') {
              const first =
                entity.firstName || entity.properties?.first_name || '';
              const last =
                entity.lastName || entity.properties?.last_name || '';
              entityName =
                entity.displayName ||
                `${first} ${last}`.trim() ||
                entity.name ||
                `Contact ${entity.id.slice(0, 8)}`;
            } else {
              entityName =
                entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
            }

            return {
              id: entity.id,
              label: entityName,
              type: entityType,
              data: {
                entity: {
                  id: entity.id,
                  type: entityType,
                  name: entityName,
                  properties: entity.properties || {},
                },
                metadata: {
                  isCenter: false,
                  depth: 0,
                  confidence: entity.confidence || 1.0,
                },
              },
              size: 12,
            };
          });

          let edges: GraphEdge[] = network.edges.map((edge: any) => {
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
                      edge.properties?.job_title || edge.properties?.role,
                    isCurrent:
                      edge.properties?.is_current !== false &&
                      edge.properties?.is_current !== 0,
                    startDate: edge.properties?.start_date,
                    endDate: edge.properties?.end_date,
                  }
                : undefined;

            return {
              id:
                edge.id || `edge-${edge.from}-${edge.to}-${edge.relationType}`,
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
                  edge.properties?.is_current !== false &&
                  edge.properties?.is_current !== 0,
              },
              strength: edge.properties?.strength || 0.5,
            };
          });

          // Apply all filters (relation type, employment, job title, company, tag)
          const filtered = applyGraphFilters(nodes, edges, {
            filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          });
          nodes = filtered.nodes;
          edges = filtered.edges;

          // If a specific entity is targeted (e.g., tag click from contact table),
          // filter to only show the subgraph connected to that entity and center on it
          if (targetEntityId) {
            // Find all nodes directly connected to the target
            const connectedNodeIds = new Set<string>([targetEntityId]);
            edges.forEach((edge) => {
              if (edge.source === targetEntityId)
                connectedNodeIds.add(edge.target);
              if (edge.target === targetEntityId)
                connectedNodeIds.add(edge.source);
            });

            // Filter to connected subgraph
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

            setCenterEntityId(targetEntityId);
            setGraphData({ nodes, edges });
            setGraphOptions((prev) => ({
              ...prev,
              showLabels: true,
              centerNodeId: targetEntityId,
            }));
            return;
          }

          // Remove orphaned nodes after filtering
          nodes = removeOrphanedNodes(nodes, edges);

          setGraphData({ nodes, edges });
          setGraphOptions({ showLabels: true });
          return;
        }

        // Regular mode: center on specific entity
        if (!targetEntityId) {
          // If no entity selected and not showAll, show empty state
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
          setGraphData({ nodes: [], edges: [] });
          return;
        }

        setCenterEntityId(targetEntityId);

        // Get entity network using relation.network API
        const networkResult = await window.kg.relation.network(
          targetEntityId,
          degrees
        );

        if (!networkResult.success || !networkResult.data) {
          throw new Error(
            networkResult.error || 'Failed to load entity network'
          );
        }

        const network = networkResult.data;

        // Transform NetworkGraph format (nodes/edges) to GraphData format (entities/relations)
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
              : node.entity.type === 'Company'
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
                      edge.properties?.job_title || edge.properties?.role,
                    isCurrent:
                      edge.properties?.is_current !== false &&
                      edge.properties?.is_current !== 0,
                    startDate: edge.properties?.start_date,
                    endDate: edge.properties?.end_date,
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
                  edge.properties?.is_current !== false &&
                  edge.properties?.is_current !== 0,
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

        // Remove orphaned nodes, always preserving the center node
        const filteredNodes = removeOrphanedNodes(
          nodes,
          edges,
          new Set([targetEntityId])
        );

        setGraphData({ nodes: filteredNodes, edges });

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
  }, [
    contactId,
    companyId,
    entityId,
    degrees,
    filterByRelationType,
    showAll,
    filterByJobTitle,
    filterByCompany,
    filterByTag,
    showOnlyCurrentEmployment,
    refreshTrigger,
  ]);

  // Get selected node and connections
  const selectedNode = selectedNodeId
    ? graphData.nodes.find((node) => node.id === selectedNodeId)
    : null;

  const selectedNodeConnections = selectedNodeId
    ? graphData.edges
        .filter(
          (edge) =>
            edge.source === selectedNodeId || edge.target === selectedNodeId
        )
        .map((edge) => {
          const connectedNodeId =
            edge.source === selectedNodeId ? edge.target : edge.source;
          const connectedNode = graphData.nodes.find(
            (node) => node.id === connectedNodeId
          );

          if (!connectedNode) return null;

          return {
            node: connectedNode,
            edge,
          };
        })
        .filter(Boolean)
    : [];

  // Control handlers
  const handleZoomIn = () =>
    setGraphOptions((prev) => ({ ...prev, zoom: (prev.zoom || 1) + 0.2 }));
  const handleZoomOut = () =>
    setGraphOptions((prev) => ({
      ...prev,
      zoom: Math.max(0.1, (prev.zoom || 1) - 0.2),
    }));
  const handleReset = () => {
    setGraphOptions({
      centerNodeId: centerEntityId || undefined,
      showLabels: graphOptions.showLabels,
    });
    setSelectedNodeId(null);
  };
  const handleCenterNode = () =>
    setGraphOptions((prev) => ({
      ...prev,
      centerNodeId: centerEntityId || undefined,
    }));
  const handleToggleLabels = () =>
    setGraphOptions((prev) => ({ ...prev, showLabels: !prev.showLabels }));
  const handleNodeClick = (nodeId: string) => setSelectedNodeId(nodeId);

  // Loading state
  if (loading) {
    return (
      <div className="graph-loading">
        <div className="loading-spinner"></div>
        <div>Loading relationship graph...</div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="graph-error">
        <div className="error-icon">⚠️</div>
        <div className="error-message">{error}</div>
        {onBack && (
          <button className="back-button" onClick={onBack}>
            Go Back
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relationship-graph-container"
      style={{ width: '100%', height: '100%' }}
    >
      {/* Graph visualization */}
      <ReactFlowGraph
        data={graphData}
        options={graphOptions}
        onNodeClick={onNodeClickProp || handleNodeClick}
        onNodeDoubleClick={onNodeDoubleClickProp}
      />

      {/* Controls */}
      <GraphControls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onReset={handleReset}
        onCenterNode={handleCenterNode}
        onToggleLabels={handleToggleLabels}
        showLabels={!!graphOptions.showLabels}
        hasCenterNode={!!centerEntityId}
      />

      {/* Node details */}
      {selectedNode && (
        <NodeDetailsPanel
          node={selectedNode}
          connections={selectedNodeConnections as any[]}
          onClose={() => setSelectedNodeId(null)}
        />
      )}
    </div>
  );
};

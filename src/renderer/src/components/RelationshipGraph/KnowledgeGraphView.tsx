// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph.
 * Integrates with RelationshipService backend for real-time network traversal.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { MultiGraph } from 'graphology';
import { ReactFlowGraph, GraphData, GraphOptions } from './ReactFlowGraph';
import { SigmaGraphCanvas } from './SigmaGraphCanvas';
import type { SigmaCameraControls } from './SigmaGraphCanvas';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { GraphLegend } from './GraphLegend';
import { useUIStore } from '../../stores/uiStore';
import { useGraphSeed } from '../../hooks/domain/useGraphSeed';
import type { GraphSeedMode } from '../../hooks/domain/useGraphSeed';
import { useTranslation } from '../../hooks';
import { logger } from '../../utils/logger';
import type {
  GraphMirrorState,
  GraphFilterOptions,
} from '../../hooks/domain/useExpandCollapseGraph';
import {
  transformRelationType,
  formatRelationLabel,
} from '../../utils/relationshipTransformers';
import {
  applyGraphFiltersWithCenter,
  removeInsignificantHubs,
  removeOrphanedNodes,
} from './graphFilters';
import { getMockGraphData } from './knowledgeGraphHelpers';
import type { GraphNode, GraphEdge } from './types';
import { LoadingSpinner } from '../LoadingSpinner';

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
  showAll: _showAll = false,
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
  const [sigmaEnabled, setSigmaEnabled] = useState(false);
  const [sigmaMirrorState, setSigmaMirrorState] =
    useState<GraphMirrorState | null>(null);
  // Callback ref for resetToSeedView from SigmaGraphCanvas
  const resetToSeedRef = useRef<(() => void) | null>(null);
  // Sigma camera controls ref — wired to GraphControls zoom/reset when sigma is active
  const cameraRef = useRef<SigmaCameraControls | null>(null);
  // Graphology graph ref — read-only access for bridge/community attrs
  const sigmaGraphRef = useRef<MultiGraph | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const setGraphStats = useUIStore((state) => state.setGraphStats);
  const { tGraphMode } = useTranslation();

  // Derive seed view mode from the active relation type filter
  const seedViewMode: GraphSeedMode = filterByRelationType?.includes(
    'tagged_with'
  )
    ? 'tagLinked'
    : filterByRelationType?.includes('works_at')
      ? 'workRelationships'
      : 'allRelationships';

  // Fetch seed nodes only when sigma is enabled — avoids wasted IPC calls
  // for the majority of users who have not enabled the experimental flag.
  const { seedNodes } = useGraphSeed({
    enabled: sigmaEnabled,
    viewMode: seedViewMode,
  });

  // Legend filter override — set when user clicks an edge type in the legend.
  // Merged on top of prop-based filterOptions (legend overrides filterByRelationType only).
  const [legendFilterOverride, setLegendFilterOverride] =
    useState<GraphFilterOptions | null>(null);

  const handleLegendFilterChange = (opts: GraphFilterOptions) => {
    setLegendFilterOverride((prev) => {
      // Toggle off if the same filterByRelationType is already active
      const same =
        JSON.stringify(prev?.filterByRelationType) ===
        JSON.stringify(opts.filterByRelationType);
      return same ? null : opts;
    });
  };

  // Memoized filter options to avoid creating a new object reference on every
  // render, which would invalidate useCallback deps in useExpandCollapseGraph.
  const filterOptions = useMemo(
    () =>
      legendFilterOverride
        ? {
            filterByRelationType:
              legendFilterOverride.filterByRelationType ?? filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          }
        : {
            filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          },
    [
      legendFilterOverride,
      filterByRelationType,
      showOnlyCurrentEmployment,
      filterByJobTitle,
      filterByCompany,
      filterByTag,
    ]
  );

  // Push graph stats to store for sidebar consumption.
  // When sigma is active, the graphData is empty (seed view has no center entity),
  // so use sigmaMirrorState.visibleNodeCount for the node count instead.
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
    const nodeCount =
      sigmaEnabled && sigmaMirrorState !== null
        ? sigmaMirrorState.visibleNodeCount
        : graphData.nodes.length;
    setGraphStats({
      nodeCount,
      edgeCount: graphData.edges.length,
      entityTypeCounts,
      availableTags,
    });
  }, [
    graphData.nodes,
    graphData.edges,
    setGraphStats,
    sigmaEnabled,
    sigmaMirrorState,
  ]);

  // Load experimental sigma flag on mount
  useEffect(() => {
    window.kg
      .invoke('kg:settings:get', { key: 'experimental.sigmaGraph' })
      .then((r: any) => {
        if (r.success && r.data === true) setSigmaEnabled(true);
      })
      .catch(() => {});
  }, []);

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

        // showAll without a center entity: show empty graph
        // (seed data for Sigma path is provided via useGraphSeed, not here)
        if (!targetEntityId) {
          setGraphData({ nodes: [], edges: [] });
          setGraphOptions({ showLabels: true });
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

        // Remove insignificant hubs (Company/Tag with <2 connections)
        const regularHubFiltered = removeInsignificantHubs(nodes, edges);
        nodes = regularHubFiltered.nodes;
        edges = regularHubFiltered.edges;

        // Remove orphaned nodes, always preserving the center node
        nodes = removeOrphanedNodes(nodes, edges, new Set([targetEntityId]));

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
  }, [
    contactId,
    companyId,
    entityId,
    degrees,
    filterByRelationType,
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

  // Compute bridge info for selected node from graphology attributes (sigma mode only).
  // sigmaMirrorState is included as a dep because it updates after every markBridges/
  // applyDegreeSizing call, making the memo reactive to graph topology changes.
  const bridgeInfo = useMemo(() => {
    if (!selectedNodeId || !sigmaGraphRef.current) return null;
    const graph = sigmaGraphRef.current;
    if (!graph.hasNode(selectedNodeId)) return null;
    if (graph.getNodeAttribute(selectedNodeId, 'isBridge') !== true)
      return null;
    const communityIds = new Set<number>();
    graph.forEachNeighbor(selectedNodeId, (_neighbor, attrs) => {
      const cid = attrs.communityId as number | undefined;
      if (cid != null && cid >= 0) communityIds.add(cid);
    });
    return { isBridge: true, communityCount: communityIds.size };
    // sigmaMirrorState is a reactive proxy for graph topology changes — it updates
    // after every markBridges/applyDegreeSizing call, ensuring this memo re-runs
    // when isBridge attributes change even though the ref itself is non-reactive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, sigmaMirrorState]);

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

  // Control handlers — delegate to Sigma camera when sigma is active
  const handleZoomIn = () => {
    if (sigmaEnabled && cameraRef.current) {
      cameraRef.current.zoomIn();
    } else {
      setGraphOptions((prev) => ({ ...prev, zoom: (prev.zoom || 1) + 0.2 }));
    }
  };
  const handleZoomOut = () => {
    if (sigmaEnabled && cameraRef.current) {
      cameraRef.current.zoomOut();
    } else {
      setGraphOptions((prev) => ({
        ...prev,
        zoom: Math.max(0.1, (prev.zoom || 1) - 0.2),
      }));
    }
  };
  const handleReset = () => {
    if (sigmaEnabled && cameraRef.current) {
      cameraRef.current.reset();
    } else {
      setGraphOptions({
        centerNodeId: centerEntityId || undefined,
        showLabels: graphOptions.showLabels,
      });
    }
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
      <div
        className="flex flex-col items-center justify-center h-full gap-3"
        role="status"
        aria-live="polite"
      >
        <LoadingSpinner size="md" centered={false} />
        <div className="text-sm text-muted-foreground">
          {tGraphMode('loading')}
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className="flex flex-col items-center justify-center h-full gap-3"
        role="alert"
      >
        <div className="text-3xl">⚠️</div>
        <div className="text-sm text-destructive">{error}</div>
        {onBack && (
          <button
            className="text-sm text-primary hover:underline"
            onClick={onBack}
          >
            {tGraphMode('goBack')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full h-full">
      {/* Graph visualization */}
      {sigmaEnabled ? (
        <SigmaGraphCanvas
          data={graphData}
          options={graphOptions}
          seedNodes={seedNodes}
          filterOptions={filterOptions}
          onNodeClick={onNodeClickProp || handleNodeClick}
          onNodeDoubleClick={onNodeDoubleClickProp}
          fallbackData={graphData}
          fallbackOptions={graphOptions}
          onFlagDisabled={() => setSigmaEnabled(false)}
          onMirrorStateChange={setSigmaMirrorState}
          resetToSeedRef={resetToSeedRef}
          cameraRef={cameraRef}
          graphRef={sigmaGraphRef}
        />
      ) : (
        <ReactFlowGraph
          data={graphData}
          options={graphOptions}
          onNodeClick={onNodeClickProp || handleNodeClick}
          onNodeDoubleClick={onNodeDoubleClickProp}
        />
      )}

      {/* Controls */}
      <GraphControls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onReset={handleReset}
        onCenterNode={handleCenterNode}
        onToggleLabels={handleToggleLabels}
        showLabels={!!graphOptions.showLabels}
        hasCenterNode={!!centerEntityId}
        onResetToSeed={
          sigmaEnabled ? () => resetToSeedRef.current?.() : undefined
        }
        visibleNodeCount={sigmaMirrorState?.visibleNodeCount}
      />

      {/* Legend (sigma mode only — ReactFlowGraph renders its own inside ReactFlow context) */}
      {sigmaEnabled && (
        <GraphLegend
          standalone
          filterOptions={filterOptions}
          onFilterChange={handleLegendFilterChange}
        />
      )}

      {/* Node details */}
      {selectedNode && (
        <NodeDetailsPanel
          node={selectedNode}
          connections={selectedNodeConnections as any[]}
          onClose={() => setSelectedNodeId(null)}
          isBridge={bridgeInfo?.isBridge}
          communityCount={bridgeInfo?.communityCount}
        />
      )}
    </div>
  );
};

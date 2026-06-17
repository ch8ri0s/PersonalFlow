// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph.
 * Integrates with RelationshipService backend for real-time network traversal.
 *
 * Data fetching and graph state are managed by `useGraphData` hook;
 * the raw "show all" fetch lives in `graphDataFetcher.ts`.
 */

import React, { useEffect, useRef } from 'react';
import { ReactFlowGraph } from './ReactFlowGraph';
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { useUIStore } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { useGraphData } from './hooks/useGraphData';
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
  showAll = false,
  filterByJobTitle,
  filterByCompany,
  filterByTag,
  showOnlyCurrentEmployment = false,
  onNodeClick: onNodeClickProp,
  onNodeDoubleClick: onNodeDoubleClickProp,
  refreshTrigger,
}) => {
  const {
    graphData,
    loading,
    error,
    centerEntityId,
    graphOptions,
    setGraphOptions,
    refetchInferred,
  } = useGraphData({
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
  });

  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(
    null
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const setGraphStats = useUIStore((state) => state.setGraphStats);
  const { tGraphMode } = useTranslation();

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
      <ReactFlowGraph
        data={graphData}
        options={graphOptions}
        onNodeClick={onNodeClickProp || handleNodeClick}
        onNodeDoubleClick={onNodeDoubleClickProp}
        onInferredChanged={refetchInferred}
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

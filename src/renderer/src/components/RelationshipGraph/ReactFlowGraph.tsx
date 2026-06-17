// SPDX-License-Identifier: EUPL-1.2
/**
 * React Flow Graph Visualization
 *
 * Modern graph visualization using React Flow (xyflow)
 * Replaces the canvas-based RelationshipGraph with a more powerful and maintainable solution
 */

/* Complex graph visualization component with necessary depth for interactive features */

import React, { useCallback, memo, useState, useEffect, useRef } from 'react';
import {
  ReactFlow,
  type Node as FlowNode,
  Background,
  Controls,
  MiniMap,
  ConnectionMode,
  Position,
  Handle,
  Panel,
  NodeProps,
} from '@xyflow/react';
import { HelpCircle } from 'lucide-react';
import { cn } from '../../utils/cn';
import {
  useGraphLayout,
  useGraphInteractions,
  useGraphNavigation,
  useTranslation,
  type EntityNodeData,
} from '../../hooks';
import { GraphLegend, ENTITY_COLORS } from './GraphLegend';
import { EntityContextMenu } from './EntityContextMenu';
import { EdgeContextMenu } from './EdgeContextMenu';
import { EntityDetailsModal } from './EntityDetailsModal';
import { kgRelationClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

export function getNodeInitials(label: string, entityType: string): string {
  if (entityType === 'Tag') return '#';
  if (entityType === 'Company') return (label[0] || '?').toUpperCase();
  // Contact: first letter of first two words
  const words = label.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (words[0]?.[0] || '?').toUpperCase();
}

// Custom Entity Node Component - Obsidian style (simple dots with enhanced tooltip)
const EntityNode = memo(
  ({ data, selected }: NodeProps & { data: EntityNodeData }) => {
    const color =
      ENTITY_COLORS[data.entityType as keyof typeof ENTITY_COLORS] || '#64748b';
    const size = data.isCenter ? 40 : 32; // Center node is larger
    const selectedRingSize = data.isCenter ? 50 : 44;
    const initials = getNodeInitials(data.label, data.entityType);
    const [showTooltip, setShowTooltip] = useState(false);
    const [fadeIn, setFadeIn] = useState(false);

    // Fade-in animation on mount
    useEffect(() => {
      const timeout = setTimeout(() => setFadeIn(true), 50);
      return () => clearTimeout(timeout);
    }, []);

    // Dimming effect when other nodes are selected
    const isDimmed = data.shouldDim && !selected;

    // Build tooltip content
    const tooltipContent = () => {
      const parts = [`${data.label} (${data.entityType})`];

      // Show employment information for contacts
      if (data.worksAt) {
        const statusBadge =
          data.employmentStatus === 'former' ? ' (Former)' : '';
        const jobInfo = data.jobTitle ? ` - ${data.jobTitle}` : '';
        parts.push(
          `${data.employmentStatus === 'former' ? 'Worked' : 'Works'} at: ${data.worksAt}${jobInfo}${statusBadge}`
        );
      }

      // Show employee information for companies
      if (data.employeesWithTitles && data.employeesWithTitles.length > 0) {
        const displayCount = Math.min(data.employeesWithTitles.length, 3);
        const employeesList = data.employeesWithTitles
          .slice(0, displayCount)
          .map((emp) => {
            const status = emp.isCurrent === false ? ' (Former)' : '';
            const title = emp.title ? ` - ${emp.title}` : '';
            return `${emp.name}${title}${status}`;
          })
          .join('\n  • ');
        const more =
          data.employeesWithTitles.length > 3
            ? `\n  • +${data.employeesWithTitles.length - 3} more`
            : '';
        parts.push(
          `Employees (${data.employeesWithTitles.length}):\n  • ${employeesList}${more}`
        );
      } else if (data.employees && data.employees.length > 0) {
        // Fallback to simple employee list
        const displayCount = Math.min(data.employees.length, 3);
        const employeesList = data.employees.slice(0, displayCount).join(', ');
        const more =
          data.employees.length > 3
            ? ` +${data.employees.length - 3} more`
            : '';
        parts.push(`Employees: ${employeesList}${more}`);
      }

      // Show tags
      if (data.tags && data.tags.length > 0) {
        parts.push(`Tags: ${data.tags.join(', ')}`);
      }

      return parts.join('\n');
    };

    return (
      <div
        className={cn(
          'relative flex flex-col items-center cursor-pointer transition-all hover:scale-110 group',
          fadeIn ? 'opacity-100' : 'opacity-0',
          isDimmed && 'opacity-30'
        )}
        style={{
          transition: 'opacity 0.4s ease-in-out, transform 0.2s ease-in-out',
        }}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        role="button"
        tabIndex={0}
        aria-label={`${data.entityType} node: ${data.label}`}
        aria-selected={selected}
      >
        {/* Enhanced Tooltip */}
        {showTooltip && (
          <div
            className="absolute z-50 px-3 py-2 text-xs rounded-lg shadow-lg pointer-events-none whitespace-pre-line bg-popover text-popover-foreground border"
            style={{
              bottom: '100%',
              left: '50%',
              transform: 'translateX(-50%) translateY(-8px)',
              minWidth: '120px',
              maxWidth: '250px',
            }}
          >
            {tooltipContent()}
            {/* Arrow */}
            <div
              className="absolute border-4 border-transparent"
              style={{
                top: '100%',
                left: '50%',
                transform: 'translateX(-50%)',
                borderTopColor: 'var(--popover)',
              }}
            />
          </div>
        )}

        {/* Selection ring */}
        {selected && (
          <div
            className="absolute rounded-full animate-pulse"
            style={{
              width: selectedRingSize,
              height: selectedRingSize,
              border: `2px solid ${color}`,
              opacity: 0.5,
              top: (size - selectedRingSize) / 2,
              left: '50%',
              transform: 'translateX(-50%)',
            }}
          />
        )}

        {/* Main dot with initials */}
        <div
          className="rounded-full transition-all flex items-center justify-center shrink-0"
          style={{
            width: size,
            height: size,
            backgroundColor: color,
            boxShadow: selected ? `0 0 12px ${color}` : `0 0 4px ${color}88`,
          }}
        >
          <span
            className="text-white font-semibold select-none leading-none"
            style={{ fontSize: size * 0.38 }}
          >
            {initials}
          </span>
        </div>

        {/* Name label below node */}
        <span
          className="mt-1 text-center select-none leading-tight text-foreground/80 max-w-[80px] truncate"
          style={{ fontSize: 10 }}
        >
          {data.label}
        </span>

        {/* Invisible handles for connections */}
        <Handle
          type="target"
          position={Position.Top}
          style={{ opacity: 0, width: 1, height: 1 }}
          isConnectable={false}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          style={{ opacity: 0, width: 1, height: 1 }}
          isConnectable={false}
        />
      </div>
    );
  }
);

EntityNode.displayName = 'EntityNode';

// Help button component
const GraphHelpButton: React.FC = () => {
  const [showHelp, setShowHelp] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const { tGraphMode } = useTranslation();

  // Close on outside click
  useEffect(() => {
    if (!showHelp) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target;
      if (
        helpRef.current &&
        target instanceof Node &&
        !helpRef.current.contains(target)
      ) {
        setShowHelp(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showHelp]);

  return (
    <Panel position="bottom-right">
      <div ref={helpRef} className="relative">
        {showHelp && (
          <div
            className="absolute bottom-full right-0 mb-2 w-56 bg-popover text-popover-foreground border rounded-lg shadow-lg p-3 text-xs space-y-1.5"
            data-testid="graph-help-tooltip"
          >
            <p className="font-semibold text-sm mb-2">
              {tGraphMode('help.title')}
            </p>
            <p>{tGraphMode('help.drag')}</p>
            <p>{tGraphMode('help.zoom')}</p>
            <p>{tGraphMode('help.click')}</p>
          </div>
        )}
        <button
          onClick={() => setShowHelp((prev) => !prev)}
          className="w-8 h-8 rounded-full bg-background/95 backdrop-blur-sm border shadow-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          aria-label={tGraphMode('help.title')}
          data-testid="graph-help-button"
        >
          <HelpCircle size={16} />
        </button>
      </div>
    </Panel>
  );
};

// Node types mapping
const nodeTypes = {
  entity: EntityNode,
};

// Props interface
export interface GraphData {
  nodes: Array<{
    id: string;
    label: string;
    type: string;
    subType?: string;
    size?: number;
    data?: any;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    label?: string;
    type: string;
    strength?: number;
    data?: any;
  }>;
}

export interface GraphOptions {
  showLabels?: boolean;
  zoom?: number;
  centerNodeId?: string;
  useForceLayout?: boolean; // Use force-directed layout instead of circular
}

// Inner component that uses hooks requiring ReactFlow provider context
const ReactFlowChildren: React.FC<{ flowReady: boolean }> = ({ flowReady }) => {
  const getNodeColor = useCallback((node: FlowNode) => {
    return (
      ENTITY_COLORS[node.data.entityType as keyof typeof ENTITY_COLORS] ||
      '#64748b'
    );
  }, []);

  return (
    <>
      {flowReady && <Background className="bg-muted/30" gap={20} size={0.5} />}
      <Controls showInteractive={false} />
      {flowReady && (
        <MiniMap
          nodeColor={getNodeColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={50}
          zoomable
          pannable
          className="bg-background border"
        />
      )}
      <GraphLegend />
      <GraphHelpButton />
    </>
  );
};

interface ReactFlowGraphProps {
  data: GraphData;
  options?: GraphOptions;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Called after an inferred edge is confirmed/dismissed so the parent can refetch. */
  onInferredChanged?: () => void;
}

export const ReactFlowGraph: React.FC<ReactFlowGraphProps> = ({
  data,
  options = {},
  onNodeClick,
  onNodeDoubleClick: onNodeDoubleClickProp,
  onInferredChanged,
}) => {
  const { tAccessibility } = useTranslation();
  const [selectedEntity, setSelectedEntity] = useState<EntityNodeData | null>(
    null
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerReady, setContainerReady] = useState(false);
  const [flowReady, setFlowReady] = useState(false);

  const handleInit = useCallback(() => {
    setFlowReady(true);
  }, []);

  // Reset flowReady when data changes so the viewport recalculates cleanly.
  // Without this, stale viewport transforms from a previous empty-node state
  // can produce NaN in Background / MiniMap / edge SVG attributes.
  const prevNodeCountRef = useRef(data.nodes.length);
  useEffect(() => {
    const prev = prevNodeCountRef.current;
    prevNodeCountRef.current = data.nodes.length;
    // Reset when transitioning from empty → populated data
    if (prev === 0 && data.nodes.length > 0) {
      setFlowReady(false);
    }
  }, [data.nodes.length]);

  // Wait for container to have non-zero dimensions before rendering ReactFlow.
  // ReactFlow's internal viewport computes NaN when the container is 0×0,
  // which cascades into Background, MiniMap, and edge SVG attributes.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const check = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) {
        setContainerReady(true);
      }
    };

    // Check immediately (container may already be sized)
    check();
    if (containerReady) return;

    // Observe resize in case the container is laid out asynchronously
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerReady]);

  // Use custom hooks for data transformation and interactions
  const { nodes: initialNodes, edges: initialEdges } = useGraphLayout(
    data,
    options
  );
  const {
    nodes,
    edges,
    contextMenu,
    edgeContextMenu,
    handleNodeClick,
    handleNodeContextMenu,
    handleEdgeContextMenu,
    handlePaneClick,
    closeContextMenu,
    closeEdgeContextMenu,
    onNodesChange,
    onEdgesChange,
  } = useGraphInteractions(initialNodes, initialEdges, onNodeClick);
  const { handleNodeDoubleClick: defaultDoubleClick, navigateToEntity } =
    useGraphNavigation();

  const handleNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: FlowNode) => {
      if (onNodeDoubleClickProp) {
        const entityId = (node.data as EntityNodeData).entityId || node.id;
        onNodeDoubleClickProp(entityId);
      } else {
        defaultDoubleClick(_event, node);
      }
    },
    [onNodeDoubleClickProp, defaultDoubleClick]
  );

  // Type guard for EntityNodeData
  const isEntityNodeData = (data: any): data is EntityNodeData => {
    return (
      data &&
      typeof data.label === 'string' &&
      typeof data.entityType === 'string'
    );
  };

  // Context menu actions
  const handleViewDetails = useCallback(() => {
    if (contextMenu.node && isEntityNodeData(contextMenu.node.data)) {
      setSelectedEntity(contextMenu.node.data);
      setIsModalOpen(true);
      closeContextMenu();
    }
  }, [contextMenu.node, closeContextMenu]);

  const handleNavigateToEntity = useCallback(() => {
    if (contextMenu.node && isEntityNodeData(contextMenu.node.data)) {
      const entityData = contextMenu.node.data;
      const entityType = entityData.entityType;
      const entityId = entityData.entityId || contextMenu.node.id;

      navigateToEntity(entityId, entityType);
      closeContextMenu();
    }
  }, [contextMenu.node, navigateToEntity, closeContextMenu]);

  // Inferred-edge actions
  type InferredEdgeData = {
    inferred?: {
      signalType: 'co_attendance';
      confidence: number;
      evidence: string;
    };
  };
  const getInferred = (edge: typeof edgeContextMenu.edge) =>
    (edge?.data as InferredEdgeData | undefined)?.inferred;

  const handleConfirmInferred = useCallback(async () => {
    const edge = edgeContextMenu.edge;
    const inferred = (edge?.data as InferredEdgeData | undefined)?.inferred;
    if (!edge || !inferred) return;
    closeEdgeContextMenu();
    try {
      await kgRelationClient.promoteInferred({
        fromEntityId: edge.source,
        toEntityId: edge.target,
        signalType: inferred.signalType,
        confidence: inferred.confidence,
        evidence: inferred.evidence,
      });
    } catch (err) {
      logger.error('Failed to confirm inferred connection', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    onEdgesChange([{ type: 'remove', id: edge.id }]);
    onInferredChanged?.();
  }, [
    edgeContextMenu.edge,
    closeEdgeContextMenu,
    onEdgesChange,
    onInferredChanged,
  ]);

  const handleDismissInferred = useCallback(async () => {
    const edge = edgeContextMenu.edge;
    const inferred = (edge?.data as InferredEdgeData | undefined)?.inferred;
    if (!edge || !inferred) return;
    closeEdgeContextMenu();
    try {
      await kgRelationClient.dismissInferred({
        fromEntityId: edge.source,
        toEntityId: edge.target,
        signalType: inferred.signalType,
      });
    } catch (err) {
      logger.error('Failed to dismiss inferred connection', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    onEdgesChange([{ type: 'remove', id: edge.id }]);
    onInferredChanged?.();
  }, [
    edgeContextMenu.edge,
    closeEdgeContextMenu,
    onEdgesChange,
    onInferredChanged,
  ]);

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%' }}
      className="bg-background"
      role="region"
      aria-label={tAccessibility('knowledgeGraphVisualization')}
    >
      {containerReady && nodes.length > 0 && (
        <ReactFlow
          nodes={nodes}
          edges={flowReady ? edges : []}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={handleNodeClick}
          onNodeDoubleClick={handleNodeDoubleClick}
          onNodeContextMenu={handleNodeContextMenu}
          onEdgeContextMenu={handleEdgeContextMenu}
          onPaneClick={handlePaneClick}
          onInit={handleInit}
          nodeTypes={nodeTypes}
          connectionMode={ConnectionMode.Loose}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1.2 }}
          minZoom={0.05}
          maxZoom={2}
          defaultEdgeOptions={{
            type: 'straight',
          }}
          proOptions={{ hideAttribution: true }}
          className="bg-background"
          aria-label={`Graph with ${nodes.length} nodes and ${edges.length} connections`}
        >
          <ReactFlowChildren flowReady={flowReady} />
        </ReactFlow>
      )}

      {/* Custom Context Menu */}
      {contextMenu.node &&
        contextMenu.position &&
        isEntityNodeData(contextMenu.node.data) && (
          <EntityContextMenu
            x={contextMenu.position.x}
            y={contextMenu.position.y}
            entity={contextMenu.node.data}
            onClose={closeContextMenu}
            onViewDetails={handleViewDetails}
            onNavigate={handleNavigateToEntity}
          />
        )}

      {/* Inferred-edge Context Menu */}
      {edgeContextMenu.edge &&
        edgeContextMenu.position &&
        getInferred(edgeContextMenu.edge) && (
          <EdgeContextMenu
            x={edgeContextMenu.position.x}
            y={edgeContextMenu.position.y}
            evidence={getInferred(edgeContextMenu.edge)!.evidence}
            onClose={closeEdgeContextMenu}
            onConfirm={handleConfirmInferred}
            onDismiss={handleDismissInferred}
          />
        )}

      {/* Entity Details Modal */}
      <EntityDetailsModal
        entity={selectedEntity}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
};

export default ReactFlowGraph;

/**
 * React Flow Graph Visualization
 *
 * Modern graph visualization using React Flow (xyflow)
 * Replaces the canvas-based RelationshipGraph with a more powerful and maintainable solution
 */

/* eslint-disable max-lines, max-lines-per-function, complexity, max-nested-callbacks */
/* Complex graph visualization component with necessary depth for interactive features */

import React, { useCallback, useMemo, memo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  ConnectionMode,
  Panel,
  Position,
  Handle,
  NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Users, Building2, Mail, Phone, Calendar, FileText, Tag, Eye, Edit, Trash2, ExternalLink } from 'lucide-react';
import { Badge } from '../../ui';
import { cn } from '../../utils/cn';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui/shadcn/dialog';

// Simple custom context menu component
interface ContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  children: React.ReactNode;
}

const CustomContextMenu: React.FC<ContextMenuProps> = ({ x, y, onClose, children }) => {
  useEffect(() => {
    const handleClick = () => onClose();
    const handleEscape = (e: KeyboardEvent) => e.key === 'Escape' && onClose();

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={{ left: x, top: y }}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
};

interface ContextMenuItemProps {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}

const CustomContextMenuItem: React.FC<ContextMenuItemProps> = ({ onClick, disabled, children }) => (
  <button
    className={cn(
      "w-full px-3 py-2 text-sm text-left hover:bg-accent hover:text-accent-foreground flex items-center gap-2 transition-colors",
      disabled && "opacity-50 cursor-not-allowed"
    )}
    onClick={disabled ? undefined : onClick}
    disabled={disabled}
  >
    {children}
  </button>
);

// Entity type colors matching PersonalFlow design system
const ENTITY_COLORS = {
  Contact: '#3b82f6', // blue
  Company: '#10b981', // emerald
  Email: '#6366f1', // indigo
  Phone: '#8b5cf6', // violet
  Meeting: '#f59e0b', // amber
  Note: '#64748b', // slate
  Tag: '#ec4899', // pink
  User: '#06b6d4', // cyan
} as const;

// Get icon for entity type
const getEntityIcon = (type: string) => {
  switch (type) {
    case 'Contact':
      return Users;
    case 'Company':
      return Building2;
    case 'Email':
      return Mail;
    case 'Phone':
      return Phone;
    case 'Meeting':
      return Calendar;
    case 'Note':
      return FileText;
    case 'Tag':
      return Tag;
    default:
      return Users;
  }
};

// Custom Entity Node Data Interface
interface EntityNodeData {
  label: string;
  entityType: string;
  properties?: Record<string, any>;
  relationCount?: number;
  isCenter?: boolean;
  worksAt?: string; // Company name for contacts
  jobTitle?: string; // Job title at company
  employmentStatus?: 'current' | 'former'; // Employment status
  employees?: string[]; // Employee names for companies
  employeesWithTitles?: Array<{ name: string; title?: string; isCurrent?: boolean }>; // Detailed employee info
  tags?: string[]; // Tags associated with this entity
  shouldDim?: boolean; // For dimming unrelated nodes
  entityId?: string; // Original entity ID for navigation
}

// Custom Entity Node Component - Obsidian style (simple dots with enhanced tooltip)
const EntityNode = memo(({ data, selected }: NodeProps & { data: EntityNodeData }) => {
  const color = ENTITY_COLORS[data.entityType as keyof typeof ENTITY_COLORS] || '#64748b';
  const size = data.isCenter ? 16 : 12; // Center node is larger
  const selectedRingSize = data.isCenter ? 24 : 18;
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
      const statusBadge = data.employmentStatus === 'former' ? ' (Former)' : '';
      const jobInfo = data.jobTitle ? ` - ${data.jobTitle}` : '';
      parts.push(`${data.employmentStatus === 'former' ? 'Worked' : 'Works'} at: ${data.worksAt}${jobInfo}${statusBadge}`);
    }

    // Show employee information for companies
    if (data.employeesWithTitles && data.employeesWithTitles.length > 0) {
      const displayCount = Math.min(data.employeesWithTitles.length, 3);
      const employeesList = data.employeesWithTitles
        .slice(0, displayCount)
        .map(emp => {
          const status = emp.isCurrent === false ? ' (Former)' : '';
          const title = emp.title ? ` - ${emp.title}` : '';
          return `${emp.name}${title}${status}`;
        })
        .join('\n  • ');
      const more = data.employeesWithTitles.length > 3 ? `\n  • +${data.employeesWithTitles.length - 3} more` : '';
      parts.push(`Employees (${data.employeesWithTitles.length}):\n  • ${employeesList}${more}`);
    } else if (data.employees && data.employees.length > 0) {
      // Fallback to simple employee list
      const displayCount = Math.min(data.employees.length, 3);
      const employeesList = data.employees.slice(0, displayCount).join(', ');
      const more = data.employees.length > 3 ? ` +${data.employees.length - 3} more` : '';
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
        "relative flex items-center justify-center cursor-pointer transition-all hover:scale-125 group",
        fadeIn ? "opacity-100" : "opacity-0",
        isDimmed && "opacity-30"
      )}
      style={{
        transition: "opacity 0.4s ease-in-out, transform 0.2s ease-in-out",
      }}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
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
              borderTopColor: 'hsl(var(--popover))',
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
          }}
        />
      )}

      {/* Main dot */}
      <div
        className="rounded-full transition-all"
        style={{
          width: size,
          height: size,
          backgroundColor: color,
          boxShadow: selected ? `0 0 12px ${color}` : `0 0 4px ${color}88`,
        }}
      />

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
});

EntityNode.displayName = 'EntityNode';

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

interface ReactFlowGraphProps {
  data: GraphData;
  options?: GraphOptions;
  onNodeClick?: (nodeId: string) => void;
}

export const ReactFlowGraph: React.FC<ReactFlowGraphProps> = ({
  data,
  options = {},
  onNodeClick,
}) => {
  const navigate = useNavigate();
  const [selectedEntity, setSelectedEntity] = useState<EntityNodeData | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [contextMenuNode, setContextMenuNode] = useState<Node | null>(null);
  const [contextMenuPosition, setContextMenuPosition] = useState<{ x: number; y: number } | null>(null);

  // Transform PersonalFlow GraphData to React Flow format
  const { nodes: initialNodes, edges: initialEdges } = useMemo(() => {
    // Build relationship maps for tooltip enrichment
    const worksAtMap = new Map<string, string>(); // contactId -> companyName
    const jobTitleMap = new Map<string, string>(); // contactId -> jobTitle
    const employmentStatusMap = new Map<string, 'current' | 'former'>(); // contactId -> status
    const employeesMap = new Map<string, string[]>(); // companyId -> [contactNames]
    const employeesDetailedMap = new Map<string, Array<{ name: string; title?: string; isCurrent?: boolean }>>(); // companyId -> detailed employee info
    const tagsMap = new Map<string, string[]>(); // entityId -> [tagNames]

    data.edges.forEach(edge => {
      // Process employment relationships
      if (edge.type === 'employee_of' || edge.type === 'works_at') {
        const contactNode = data.nodes.find(n => n.id === edge.source);
        const companyNode = data.nodes.find(n => n.id === edge.target);

        if (contactNode && companyNode) {
          // Map contact to company name
          worksAtMap.set(contactNode.id, companyNode.label);

          // Extract job title and employment status from edge data
          const jobTitle = edge.data?.employmentDetails?.jobTitle;
          const isCurrent = edge.data?.isCurrent !== false;

          if (jobTitle) {
            jobTitleMap.set(contactNode.id, jobTitle);
          }

          employmentStatusMap.set(contactNode.id, isCurrent ? 'current' : 'former');

          // Map company to employee details
          const employeesDetailed = employeesDetailedMap.get(companyNode.id) || [];
          employeesDetailed.push({
            name: contactNode.label,
            title: jobTitle,
            isCurrent,
          });
          employeesDetailedMap.set(companyNode.id, employeesDetailed);

          // Simple employee list for backward compatibility
          const employees = employeesMap.get(companyNode.id) || [];
          employees.push(contactNode.label);
          employeesMap.set(companyNode.id, employees);
        }
      }

      // Process tag relationships
      if (edge.type === 'tagged_with') {
        const entityNode = data.nodes.find(n => n.id === edge.source);
        const tagNode = data.nodes.find(n => n.id === edge.target);

        if (entityNode && tagNode) {
          const tags = tagsMap.get(entityNode.id) || [];
          tags.push(tagNode.label);
          tagsMap.set(entityNode.id, tags);
        }
      }
    });

    const nodes: Node[] = data.nodes.map((node, index) => {
      return {
        id: node.id,
        type: 'entity',
        position: options.useForceLayout
          ? { x: Math.random() * 800, y: Math.random() * 600 } // Random initial positions for force layout
          : calculateInitialPosition(index, data.nodes.length, options.centerNodeId === node.id),
        data: {
          label: node.label || `${node.type} ${node.id.slice(0, 8)}`,
          entityType: node.type,
          properties: node.data?.entity?.properties || node.data?.properties || {},
          relationCount: data.edges.filter(
            e => e.source === node.id || e.target === node.id
          ).length,
          isCenter: options.centerNodeId === node.id,
          // Employment information
          worksAt: worksAtMap.get(node.id),
          jobTitle: jobTitleMap.get(node.id),
          employmentStatus: employmentStatusMap.get(node.id),
          // Company employee information
          employees: employeesMap.get(node.id),
          employeesWithTitles: employeesDetailedMap.get(node.id),
          // Tags
          tags: tagsMap.get(node.id),
          shouldDim: false, // Will be set dynamically based on selection
          entityId: node.id, // Store original entity ID for navigation
        },
        // Make center node larger
        style: {
          zIndex: options.centerNodeId === node.id ? 10 : 1,
        },
      };
    });

    const edges: Edge[] = data.edges.map((edge) => {
      // Determine if this is an employment relationship
      const isEmployment = edge.type === 'employee_of' || edge.type === 'works_at';
      const isCurrent = edge.data?.isCurrent !== false;

      // Use subtle color from CSS variables (supports light/dark mode)
      let edgeOpacity = edge.strength ? 0.3 + (edge.strength * 0.4) : 0.4;

      // Reduce opacity for former employment relationships
      if (isEmployment && !isCurrent) {
        edgeOpacity = edgeOpacity * 0.5; // 50% opacity for former employment
      }

      // Determine stroke style
      const strokeDasharray = isEmployment && !isCurrent ? '5,5' : undefined; // Dashed for former employment

      // Determine stroke width (thicker for stronger relationships)
      const strokeWidth = edge.strength ? 1 + (edge.strength * 2) : 1.5;

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: options.showLabels ? (edge.label || edge.type.replace(/_/g, ' ')) : undefined,
        type: 'straight', // Straight lines
        animated: false,
        style: {
          stroke: 'hsl(var(--muted-foreground))',
          strokeWidth,
          opacity: edgeOpacity,
          strokeDasharray, // Dashed line for former employment
        },
        labelStyle: {
          fontSize: 9,
          fill: 'hsl(var(--muted-foreground))',
          fontWeight: 500,
          opacity: isEmployment && !isCurrent ? 0.6 : 1, // Dimmed labels for former employment
        },
        labelBgStyle: {
          fill: 'hsl(var(--background))',
          fillOpacity: 0.9,
        },
      };
    });

    return { nodes, edges };
  }, [data, options.showLabels, options.centerNodeId, options.useForceLayout]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);

  // Update node dimming based on selection
  useEffect(() => {
    if (selectedNodeId) {
      // Find connected node IDs
      const connectedNodeIds = new Set<string>();
      connectedNodeIds.add(selectedNodeId);

      edges.forEach(edge => {
        if (edge.source === selectedNodeId) connectedNodeIds.add(edge.target);
        if (edge.target === selectedNodeId) connectedNodeIds.add(edge.source);
      });

      // Update nodes with dimming state
      setNodes((nds) =>
        nds.map((node) => ({
          ...node,
          data: {
            ...node.data,
            shouldDim: !connectedNodeIds.has(node.id),
          },
        }))
      );
    } else {
      // Clear dimming
      setNodes((nds) =>
        nds.map((node) => ({
          ...node,
          data: {
            ...node.data,
            shouldDim: false,
          },
        }))
      );
    }
  }, [selectedNodeId, edges, setNodes]);

  // Handle single node click - update selection
  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      setSelectedNodeId(node.id);

      // Also call parent handler if provided
      if (onNodeClick) {
        onNodeClick(node.id);
      }
    },
    [onNodeClick]
  );

  // Handle double-click - navigate to detail page
  const handleNodeDoubleClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      if (!isEntityNodeData(node.data)) return;

      const entityData = node.data;
      const entityType = entityData.entityType.toLowerCase();
      const entityId = entityData.entityId || node.id;

      // Navigate based on entity type
      if (entityType === 'contact') {
        navigate(`/contacts/${entityId}`);
      } else if (entityType === 'company') {
        navigate(`/companies/${entityId}`);
      }
    },
    [navigate]
  );

  // Handle context menu
  const handleNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      setContextMenuNode(node);
      setContextMenuPosition({ x: event.clientX, y: event.clientY });
    },
    []
  );

  // Type guard for EntityNodeData
  const isEntityNodeData = (data: any): data is EntityNodeData => {
    return data && typeof data.label === 'string' && typeof data.entityType === 'string';
  };

  // Context menu actions
  const handleViewDetails = useCallback(() => {
    if (contextMenuNode && isEntityNodeData(contextMenuNode.data)) {
      setSelectedEntity(contextMenuNode.data);
      setIsModalOpen(true);
      setContextMenuNode(null);
      setContextMenuPosition(null);
    }
  }, [contextMenuNode]);

  const handleNavigateToEntity = useCallback(() => {
    if (contextMenuNode && isEntityNodeData(contextMenuNode.data)) {
      const entityData = contextMenuNode.data;
      const entityType = entityData.entityType.toLowerCase();
      const entityId = entityData.entityId || contextMenuNode.id;

      if (entityType === 'contact') {
        navigate(`/contacts/${entityId}`);
      } else if (entityType === 'company') {
        navigate(`/companies/${entityId}`);
      }
      setContextMenuNode(null);
      setContextMenuPosition(null);
    }
  }, [contextMenuNode, navigate]);

  const handleCloseContextMenu = useCallback(() => {
    setContextMenuNode(null);
    setContextMenuPosition(null);
  }, []);

  // Get node color for minimap
  const getNodeColor = useCallback((node: Node) => {
    return ENTITY_COLORS[node.data.entityType as keyof typeof ENTITY_COLORS] || '#64748b';
  }, []);

  // Clear selection on pane click
  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  return (
    <div style={{ width: '100%', height: '100%' }} className="bg-background">
      <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              onNodeDoubleClick={handleNodeDoubleClick}
              onNodeContextMenu={handleNodeContextMenu}
              onPaneClick={handlePaneClick}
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
            >
        <Background
          className="bg-muted/30"
          gap={20}
          size={0.5}
        />
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={getNodeColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={50}
          zoomable
          pannable
          className="bg-background border"
        />

        {/* Stats Panel */}
        <Panel position="top-right" className="bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3">
          <div className="flex gap-4 text-xs">
            <div className="flex flex-col">
              <span className="font-semibold text-foreground">{nodes.length}</span>
              <span className="text-muted-foreground">Nodes</span>
            </div>
            <div className="flex flex-col">
              <span className="font-semibold text-foreground">{edges.length}</span>
              <span className="text-muted-foreground">Links</span>
            </div>
          </div>
        </Panel>

        {/* Legend Panel */}
        <Panel position="bottom-left" className="bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3">
          <div className="text-xs font-semibold mb-2 text-foreground">Entity Types</div>
          <div className="flex flex-wrap gap-2 max-w-xs">
            {Object.entries(ENTITY_COLORS).map(([type, color]) => {
              const hasType = nodes.some(n => n.data.entityType === type);
              if (!hasType) return null;

              return (
                <div key={type} className="flex items-center gap-1.5">
                  <div
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: color, boxShadow: `0 0 4px ${color}88` }}
                  />
                  <span className="text-muted-foreground text-xs">{type}</span>
                </div>
              );
            })}
          </div>
        </Panel>
      </ReactFlow>

      {/* Custom Context Menu */}
      {contextMenuNode && contextMenuPosition && isEntityNodeData(contextMenuNode.data) && (
        <CustomContextMenu
          x={contextMenuPosition.x}
          y={contextMenuPosition.y}
          onClose={handleCloseContextMenu}
        >
          <div className="px-3 py-2 text-sm font-semibold border-b">
            {contextMenuNode.data.label}
          </div>
          <CustomContextMenuItem onClick={handleViewDetails}>
            <Eye className="h-4 w-4" />
            View Details
          </CustomContextMenuItem>
          <CustomContextMenuItem onClick={handleNavigateToEntity}>
            <ExternalLink className="h-4 w-4" />
            Open in Detail Page
          </CustomContextMenuItem>
          <div className="border-t my-1" />
          <CustomContextMenuItem onClick={() => {}} disabled>
            <Edit className="h-4 w-4" />
            Edit (Coming Soon)
          </CustomContextMenuItem>
          <CustomContextMenuItem onClick={() => {}} disabled>
            <Trash2 className="h-4 w-4" />
            Delete (Coming Soon)
          </CustomContextMenuItem>
        </CustomContextMenu>
      )}

      {/* Entity Details Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedEntity && (() => {
                const Icon = getEntityIcon(selectedEntity.entityType);
                const color = ENTITY_COLORS[selectedEntity.entityType as keyof typeof ENTITY_COLORS] || '#64748b';
                return (
                  <>
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: color, boxShadow: `0 0 4px ${color}88` }}
                    />
                    <Icon className="h-4 w-4" />
                    <span>{selectedEntity.label}</span>
                  </>
                );
              })()}
            </DialogTitle>
            <DialogDescription>
              {selectedEntity?.entityType} entity details
            </DialogDescription>
          </DialogHeader>

          {selectedEntity && (
            <div className="space-y-4 mt-4">
              {/* Basic Information */}
              <div>
                <h4 className="text-sm font-semibold mb-2 text-foreground">Basic Information</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Type:</span>
                    <Badge variant="outline">{selectedEntity.entityType}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Name:</span>
                    <span className="font-medium text-foreground">{selectedEntity.label}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Relationships:</span>
                    <span className="font-medium text-foreground">{selectedEntity.relationCount}</span>
                  </div>
                </div>
              </div>

              {/* Relationships */}
              {(selectedEntity.worksAt || (selectedEntity.employees && selectedEntity.employees.length > 0)) && (
                <div>
                  <h4 className="text-sm font-semibold mb-2 text-foreground">Relationships</h4>
                  <div className="space-y-2 text-sm">
                    {selectedEntity.worksAt && (
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Works at:</span>
                        <span className="font-medium text-foreground">{selectedEntity.worksAt}</span>
                      </div>
                    )}
                    {selectedEntity.employees && selectedEntity.employees.length > 0 && (
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <Users className="h-4 w-4 text-muted-foreground" />
                          <span className="text-muted-foreground">Employees ({selectedEntity.employees.length}):</span>
                        </div>
                        <div className="ml-6 space-y-1">
                          {selectedEntity.employees.map((employee, index) => (
                            <div key={index} className="text-foreground">{employee}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Properties */}
              {selectedEntity.properties && Object.keys(selectedEntity.properties).length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold mb-2 text-foreground">Properties</h4>
                  <div className="space-y-2 text-sm">
                    {Object.entries(selectedEntity.properties).map(([key, value]) => (
                      <div key={key} className="flex justify-between">
                        <span className="text-muted-foreground capitalize">{key.replace(/_/g, ' ')}:</span>
                        <span className="font-medium text-foreground truncate max-w-[300px]">
                          {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

// Helper function to calculate initial node positions
function calculateInitialPosition(
  index: number,
  total: number,
  isCenter: boolean
): { x: number; y: number } {
  if (isCenter) {
    // Place center node in the middle
    return { x: 400, y: 300 };
  }

  // Circular layout around center
  const angle = (2 * Math.PI * index) / total;
  const radius = 250 + (total > 20 ? 100 : 0); // Larger radius for bigger graphs

  return {
    x: 400 + radius * Math.cos(angle),
    y: 300 + radius * Math.sin(angle),
  };
}

export default ReactFlowGraph;

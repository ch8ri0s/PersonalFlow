// Export types
export interface GraphNodeData {
  entity?: {
    id: string;
    type: string;
    name: string;
    properties?: Record<string, string | number | boolean>;
  };
  contact?: {
    id: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
  };
  company?: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    sector?: string;
  };
  metadata?: Record<string, string | number | boolean>;
}

export interface GraphEdgeData {
  relation?: {
    type: string;
    subtype?: string;
    strength?: number;
    confidence?: number;
    properties?: Record<string, any>;
  };
  employmentDetails?: {
    jobTitle?: string;
    isCurrent?: boolean;
    startDate?: string;
    endDate?: string;
  };
  isCurrent?: boolean;
  metadata?: Record<string, string | number | boolean>;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'contact' | 'company' | 'entity' | string;
  subType?: string;
  data?: GraphNodeData;
  size?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  type: string;
  data?: GraphEdgeData;
  strength?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphOptions {
  centerNodeId?: string;
  nodeColors?: Record<string, string>;
  edgeColors?: Record<string, string>;
  edgeWidths?: Record<string, number>;
  backgroundColor?: string;
  highlightColor?: string;
  nodeSizes?: Record<string, number>;
  textColor?: string;
  showLabels?: boolean;
  labelSize?: number;
  animated?: boolean;
  zoom?: number;
}

// Export components
export { NodeDetailsPanel } from './NodeDetailsPanel';
export { GraphControls } from './GraphControls';
export { KnowledgeGraphView } from './KnowledgeGraphView';
export { ReactFlowGraph } from './ReactFlowGraph';
export { GraphStatsPanel } from './GraphStatsPanel';
export { GraphLegend, ENTITY_COLORS } from './GraphLegend';
export { EntityContextMenu } from './EntityContextMenu';
export { EntityDetailsModal } from './EntityDetailsModal';
export { getEntityIcon } from './entityIcons';
export { GraphEmptyState } from './GraphEmptyState';
export { GraphLoadingState } from './GraphLoadingState';
export { GraphLayoutSelector } from './GraphLayoutSelector';
export { GraphExportButton } from './GraphExportButton';
export { GraphSizeWarning } from './GraphSizeWarning';

// Import CSS

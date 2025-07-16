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
    strength: number;
    confidence_score: number;
    start_date?: string;
    end_date?: string;
  };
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
export { RelationshipGraph } from './RelationshipGraph';
export { NodeDetailsPanel } from './NodeDetailsPanel';
export { GraphControls } from './GraphControls';
export { GraphView } from './GraphView';

// Import CSS
import './RelationshipGraph.css';
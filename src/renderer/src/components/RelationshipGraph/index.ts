// Export types
export interface GraphNode {
    id: string;
    label: string;
    type: 'contact' | 'company' | string;
    subType?: string;
    data?: any;
    size?: number;
  }
  
  export interface GraphEdge {
    id: string;
    source: string;
    target: string;
    label?: string;
    type: string;
    data?: any;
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
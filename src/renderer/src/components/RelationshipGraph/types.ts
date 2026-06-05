// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for RelationshipGraph components
 * Extracted to avoid circular dependencies
 */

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
  /**
   * Present ONLY on inferred (suggested) co-attendance edges. Absent on real
   * relations — so with `experimental.inferredConnections` off, no inferred
   * edges are produced and the GraphData shape is byte-identical to pre-feature.
   * Additive + optional.
   */
  inferred?: {
    signalType: 'co_attendance';
    confidence: number;
    evidence: string;
    sharedMeetingCount: number;
    organizerLink: boolean;
    recurringLink: boolean;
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

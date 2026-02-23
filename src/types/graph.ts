// SPDX-License-Identifier: EUPL-1.2
/**
 * Centralized Graph Type Definitions and Validation
 *
 * Single source of truth for graph visualization types.
 * Provides runtime validation with Zod schemas to prevent invalid data errors.
 */

import { z } from 'zod';

/**
 * Entity Types in Knowledge Graph
 */
export const ENTITY_TYPES = [
  'Contact',
  'Company',
  'Email',
  'Phone',
  'Meeting',
  'Note',
  'Tag',
  'User',
  'Setting',
  'Preference',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * Graph Node Data Schema (Zod validation)
 */
export const GraphNodeDataSchema = z.object({
  entity: z
    .object({
      id: z.string(),
      type: z.string(),
      name: z.string(),
      properties: z.record(z.string(), z.any()).optional(),
    })
    .optional(),
  contact: z
    .object({
      id: z.string(),
      firstName: z.string().optional(),
      lastName: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
    })
    .optional(),
  company: z
    .object({
      id: z.string(),
      name: z.string(),
      domain: z.string().optional(),
      industry: z.string().optional(),
      sector: z.string().optional(),
    })
    .optional(),
  metadata: z
    .object({
      isCenter: z.boolean().optional(),
      depth: z.number().optional(),
      confidence: z.number().optional(),
    })
    .optional(),
});

export type GraphNodeData = z.infer<typeof GraphNodeDataSchema>;

/**
 * Graph Edge Data Schema (Zod validation)
 */
export const GraphEdgeDataSchema = z.object({
  relation: z
    .object({
      type: z.string(),
      subtype: z.string().optional(),
      strength: z.number().optional(),
      confidence: z.number().optional(),
      properties: z.record(z.string(), z.any()).optional(),
    })
    .optional(),
  employmentDetails: z
    .object({
      jobTitle: z.string().optional(),
      isCurrent: z.boolean().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    })
    .optional(),
  isCurrent: z.boolean().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

export type GraphEdgeData = z.infer<typeof GraphEdgeDataSchema>;

/**
 * Graph Node Schema (Zod validation)
 */
export const GraphNodeSchema = z.object({
  id: z.string().min(1, 'Node ID is required'),
  label: z.string().min(1, 'Node label is required'),
  type: z.string().min(1, 'Node type is required'),
  subType: z.string().optional(),
  size: z.number().positive().optional(),
  data: GraphNodeDataSchema.optional(),
});

export type GraphNode = z.infer<typeof GraphNodeSchema>;

/**
 * Graph Edge Schema (Zod validation)
 */
export const GraphEdgeSchema = z.object({
  id: z.string().min(1, 'Edge ID is required'),
  source: z.string().min(1, 'Edge source is required'),
  target: z.string().min(1, 'Edge target is required'),
  label: z.string().optional(),
  type: z.string().min(1, 'Edge type is required'),
  strength: z.number().min(0).max(1).optional(),
  data: GraphEdgeDataSchema.optional(),
});

export type GraphEdge = z.infer<typeof GraphEdgeSchema>;

/**
 * Graph Data Schema (Zod validation with edge reference validation)
 */
export const GraphDataSchema = z
  .object({
    nodes: z.array(GraphNodeSchema),
    edges: z.array(GraphEdgeSchema),
  })
  .refine(
    (data) => {
      // Validate that all edges reference existing nodes
      const nodeIds = new Set(data.nodes.map((n) => n.id));
      return data.edges.every(
        (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
      );
    },
    {
      message: 'All edges must reference existing nodes',
    }
  )
  .refine(
    (data) => {
      // Validate that node IDs are unique
      const nodeIds = data.nodes.map((n) => n.id);
      return nodeIds.length === new Set(nodeIds).size;
    },
    {
      message: 'All node IDs must be unique',
    }
  );

export type GraphData = z.infer<typeof GraphDataSchema>;

/**
 * Graph Options Schema (for visualization settings)
 */
export const GraphOptionsSchema = z.object({
  centerNodeId: z.string().optional(),
  nodeColors: z.record(z.string(), z.string()).optional(),
  edgeColors: z.record(z.string(), z.string()).optional(),
  edgeWidths: z.record(z.string(), z.number()).optional(),
  backgroundColor: z.string().optional(),
  highlightColor: z.string().optional(),
  nodeSizes: z.record(z.string(), z.number()).optional(),
  textColor: z.string().optional(),
  showLabels: z.boolean().optional(),
  labelSize: z.number().optional(),
  animated: z.boolean().optional(),
  zoom: z.number().optional(),
  useForceLayout: z.boolean().optional(),
});

export type GraphOptions = z.infer<typeof GraphOptionsSchema>;

/**
 * Filter Options Schema
 */
export const FilterOptionsSchema = z.object({
  relationTypes: z.array(z.string()).optional(),
  entityTypes: z.array(z.string()).optional(),
  minStrength: z.number().min(0).max(1).optional(),
  maxDepth: z.number().int().positive().optional(),
  showOnlyCurrent: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  jobTitles: z.array(z.string()).optional(),
  companies: z.array(z.string()).optional(),
  dateRange: z
    .object({
      from: z.string().or(z.date()).optional(),
      to: z.string().or(z.date()).optional(),
    })
    .optional(),
});

export type FilterOptions = z.infer<typeof FilterOptionsSchema>;

/**
 * Validation helper functions
 */
export function validateGraphNode(node: unknown): GraphNode {
  return GraphNodeSchema.parse(node);
}

export function validateGraphEdge(edge: unknown): GraphEdge {
  return GraphEdgeSchema.parse(edge);
}

export function validateGraphData(data: unknown): GraphData {
  return GraphDataSchema.parse(data);
}

export function validateGraphOptions(options: unknown): GraphOptions {
  return GraphOptionsSchema.parse(options);
}

/**
 * Safe validation (returns result object instead of throwing)
 */
export function safeValidateGraphData(data: unknown): {
  success: boolean;
  data?: GraphData;
  error?: z.ZodError;
} {
  const result = GraphDataSchema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}

/**
 * Entity color mapping (matches PersonalFlow design system)
 */
export const ENTITY_COLORS: Record<EntityType, string> = {
  Contact: '#3b82f6', // blue
  Company: '#10b981', // emerald
  Email: '#6366f1', // indigo
  Phone: '#8b5cf6', // violet
  Meeting: '#f59e0b', // amber
  Note: '#64748b', // slate
  Tag: '#ec4899', // pink
  User: '#06b6d4', // cyan
  Setting: '#8b5cf6', // violet
  Preference: '#06b6d4', // cyan
};

/**
 * Graph size limits (for performance warnings)
 */
export const GRAPH_SIZE_LIMITS = {
  WARNING_THRESHOLD: 200,
  ERROR_THRESHOLD: 500,
  RECOMMENDED_MAX: 100,
} as const;

/**
 * Layout types
 */
export const LAYOUT_TYPES = [
  'circular',
  'force',
  'hierarchical',
  'radial',
] as const;

export type LayoutType = (typeof LAYOUT_TYPES)[number];

/**
 * Employment status for worksAt relationships
 */
export const EMPLOYMENT_STATUS = ['current', 'former', 'all'] as const;

export type EmploymentStatus = (typeof EMPLOYMENT_STATUS)[number];

/**
 * Helper: Check if graph exceeds size limits
 */
export function checkGraphSize(nodeCount: number): 'ok' | 'warning' | 'error' {
  if (nodeCount >= GRAPH_SIZE_LIMITS.ERROR_THRESHOLD) {
    return 'error';
  }
  if (nodeCount >= GRAPH_SIZE_LIMITS.WARNING_THRESHOLD) {
    return 'warning';
  }
  return 'ok';
}

/**
 * Helper: Get graph statistics
 */
export interface GraphStatistics {
  nodeCount: number;
  edgeCount: number;
  avgDegree: number;
  maxDegree: number;
  minDegree: number;
  density: number;
  sizeStatus: 'ok' | 'warning' | 'error';
  entityTypeCounts: Record<string, number>;
  relationTypeCounts: Record<string, number>;
}

export function calculateGraphStatistics(data: GraphData): GraphStatistics {
  const nodeCount = data.nodes.length;
  const edgeCount = data.edges.length;

  // Calculate degree distribution
  const degrees = new Map<string, number>();
  data.nodes.forEach((node) => degrees.set(node.id, 0));
  data.edges.forEach((edge) => {
    degrees.set(edge.source, (degrees.get(edge.source) || 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) || 0) + 1);
  });

  const degreeValues = Array.from(degrees.values());
  const avgDegree =
    nodeCount > 0 ? degreeValues.reduce((sum, d) => sum + d, 0) / nodeCount : 0;
  const maxDegree = nodeCount > 0 ? Math.max(...degreeValues) : 0;
  const minDegree = nodeCount > 0 ? Math.min(...degreeValues) : 0;

  // Calculate density
  const maxPossibleEdges = nodeCount * (nodeCount - 1);
  const density = maxPossibleEdges > 0 ? edgeCount / maxPossibleEdges : 0;

  // Count entity types
  const entityTypeCounts: Record<string, number> = {};
  data.nodes.forEach((node) => {
    entityTypeCounts[node.type] = (entityTypeCounts[node.type] || 0) + 1;
  });

  // Count relation types
  const relationTypeCounts: Record<string, number> = {};
  data.edges.forEach((edge) => {
    relationTypeCounts[edge.type] = (relationTypeCounts[edge.type] || 0) + 1;
  });

  return {
    nodeCount,
    edgeCount,
    avgDegree,
    maxDegree,
    minDegree,
    density,
    sizeStatus: checkGraphSize(nodeCount),
    entityTypeCounts,
    relationTypeCounts,
  };
}

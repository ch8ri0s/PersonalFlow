// SPDX-License-Identifier: EUPL-1.2
// Export types from separate file to avoid circular dependencies
export type {
  GraphNodeData,
  GraphEdgeData,
  GraphNode,
  GraphEdge,
  GraphData,
  GraphOptions,
} from './types';
export { getNodeInitials } from './types';

// Export components
export { NodeDetailsPanel } from './NodeDetailsPanel';
export { GraphControls } from './GraphControls';
export { KnowledgeGraphView } from './KnowledgeGraphView';
export { GraphLegend, ENTITY_COLORS } from './GraphLegend';
export { EntityContextMenu } from './EntityContextMenu';
export { EntityDetailsModal } from './EntityDetailsModal';
export { getEntityIcon } from './entityIcons';
export { GraphEmptyState } from './GraphEmptyState';
export { GraphLoadingState } from './GraphLoadingState';
export { GraphStatsPanel } from './GraphStatsPanel';

// Import CSS

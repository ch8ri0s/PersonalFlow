// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph slice — graph-view sub-state (center/selected node, overlays, filters,
 * stats) and the refresh trigger used to force a graph re-fetch.
 */

import type {
  GraphModeState,
  GraphSlice,
  GraphStats,
  GraphViewMode,
  UISliceCreator,
} from './types';

export const initialGraphMode: GraphModeState = {
  centerEntityId: null,
  selectedNodeId: null,
  selectedNodeLabel: null,
  selectedNodeEntityType: null,
  zoom: 1,
  searchOverlayOpen: false,
  filterPanelOpen: false,
  nodeDetailOpen: false,
  degrees: 2,
  graphViewMode: 'allRelationships',
  minSeedConnections: 2,
  selectedRelations: [],
  selectedTags: [],
  graphStats: {
    nodeCount: 0,
    edgeCount: 0,
    entityTypeCounts: {},
    availableTags: [],
  },
};

export const createGraphSlice: UISliceCreator<GraphSlice> = (set) => ({
  graphMode: initialGraphMode,

  setMinSeedConnections: (min: number) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, minSeedConnections: min },
      }),
      false,
      'setMinSeedConnections'
    ),
  graphRefreshTrigger: 0,

  setGraphCenterEntity: (entityId: string | null) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, centerEntityId: entityId },
      }),
      false,
      'setGraphCenterEntity'
    ),

  setGraphSelectedNode: (nodeId: string | null) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, selectedNodeId: nodeId },
      }),
      false,
      'setGraphSelectedNode'
    ),

  openGraphSearch: () =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, searchOverlayOpen: true },
      }),
      false,
      'openGraphSearch'
    ),

  closeGraphSearch: () =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, searchOverlayOpen: false },
      }),
      false,
      'closeGraphSearch'
    ),

  toggleGraphFilter: () =>
    set(
      (state) => ({
        graphMode: {
          ...state.graphMode,
          filterPanelOpen: !state.graphMode.filterPanelOpen,
        },
      }),
      false,
      'toggleGraphFilter'
    ),

  openNodeDetail: (
    nodeId: string,
    nodeLabel?: string | null,
    nodeEntityType?: string | null
  ) =>
    set(
      (state) => ({
        graphMode: {
          ...state.graphMode,
          selectedNodeId: nodeId,
          selectedNodeLabel: nodeLabel ?? null,
          selectedNodeEntityType: nodeEntityType ?? null,
          nodeDetailOpen: true,
        },
      }),
      false,
      'openNodeDetail'
    ),

  closeNodeDetail: () =>
    set(
      (state) => ({
        graphMode: {
          ...state.graphMode,
          nodeDetailOpen: false,
          selectedNodeId: null,
          selectedNodeLabel: null,
          selectedNodeEntityType: null,
        },
      }),
      false,
      'closeNodeDetail'
    ),

  closeAllGraphOverlays: () =>
    set(
      (state) => ({
        graphMode: {
          ...state.graphMode,
          searchOverlayOpen: false,
          filterPanelOpen: false,
          nodeDetailOpen: false,
        },
      }),
      false,
      'closeAllGraphOverlays'
    ),

  setGraphDegrees: (degrees: number) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, degrees },
      }),
      false,
      'setGraphDegrees'
    ),

  setGraphRelations: (relations: string[]) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, selectedRelations: relations },
      }),
      false,
      'setGraphRelations'
    ),

  setGraphTags: (tags: string[]) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, selectedTags: tags },
      }),
      false,
      'setGraphTags'
    ),

  setGraphViewMode: (mode: GraphViewMode) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, graphViewMode: mode },
      }),
      false,
      'setGraphViewMode'
    ),

  setGraphStats: (stats: GraphStats) =>
    set(
      (state) => ({
        graphMode: { ...state.graphMode, graphStats: stats },
      }),
      false,
      'setGraphStats'
    ),

  triggerGraphRefresh: () =>
    set(
      (state) => ({ graphRefreshTrigger: state.graphRefreshTrigger + 1 }),
      false,
      'triggerGraphRefresh'
    ),
});

// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useUIStore } from '../uiStore';
import type { ViewMode, GraphModeState } from '../uiStore';

/**
 * UI Store - viewMode slice tests
 *
 * Tests the view mode state management including classic/graph switching,
 * graph overlay controls, localStorage persistence, and route restoration.
 */

// Helper to get the current graphMode state
const getGraphMode = (): GraphModeState => useUIStore.getState().graphMode;

describe('uiStore - viewMode', () => {
  beforeEach(() => {
    // Clear localStorage before each test to avoid cross-test pollution
    localStorage.clear();
    // Reset the store to its initial state
    useUIStore.setState({
      viewMode: 'classic',
      lastClassicRoute: '/contacts',
      graphMode: {
        centerEntityId: null,
        selectedNodeId: null,
        zoom: 1,
        searchOverlayOpen: false,
        filterPanelOpen: false,
        nodeDetailOpen: false,
        degrees: 2,
        graphViewMode: 'allRelationships',
        selectedRelations: [],
        selectedTags: [],
        graphStats: {
          nodeCount: 0,
          edgeCount: 0,
          entityTypeCounts: {},
          availableTags: [],
        },
      },
      showGlobalAddModal: false,
      globalAddModalInitialData: {},
      submittingContact: false,
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  // ---------------------------------------------------------------------------
  // Initial state
  // ---------------------------------------------------------------------------

  describe('initial state', () => {
    it('should have viewMode as classic by default', () => {
      expect(useUIStore.getState().viewMode).toBe('classic');
    });

    it('should have lastClassicRoute as /contacts by default', () => {
      expect(useUIStore.getState().lastClassicRoute).toBe('/contacts');
    });

    it('should have all graph overlays closed by default', () => {
      const gm = getGraphMode();
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);
    });

    it('should have degrees set to 2 by default', () => {
      expect(getGraphMode().degrees).toBe(2);
    });

    it('should have empty selectedRelations by default', () => {
      expect(getGraphMode().selectedRelations).toEqual([]);
    });

    it('should have null centerEntityId and selectedNodeId by default', () => {
      expect(getGraphMode().centerEntityId).toBeNull();
      expect(getGraphMode().selectedNodeId).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // setViewMode
  // ---------------------------------------------------------------------------

  describe('setViewMode', () => {
    it('should change viewMode to graph', () => {
      useUIStore.getState().setViewMode('graph');
      expect(useUIStore.getState().viewMode).toBe('graph');
    });

    it('should change viewMode to classic', () => {
      useUIStore.getState().setViewMode('graph');
      useUIStore.getState().setViewMode('classic');
      expect(useUIStore.getState().viewMode).toBe('classic');
    });

    it('should persist viewMode to localStorage', () => {
      useUIStore.getState().setViewMode('graph');
      expect(localStorage.getItem('viewMode')).toBe('graph');
    });

    it('should update localStorage when switching back to classic', () => {
      useUIStore.getState().setViewMode('graph');
      useUIStore.getState().setViewMode('classic');
      expect(localStorage.getItem('viewMode')).toBe('classic');
    });
  });

  // ---------------------------------------------------------------------------
  // switchToGraph
  // ---------------------------------------------------------------------------

  describe('switchToGraph', () => {
    it('should set viewMode to graph', () => {
      useUIStore.getState().switchToGraph('/companies');
      expect(useUIStore.getState().viewMode).toBe('graph');
    });

    it('should save the current route as lastClassicRoute', () => {
      useUIStore.getState().switchToGraph('/companies');
      expect(useUIStore.getState().lastClassicRoute).toBe('/companies');
    });

    it('should persist graph to localStorage', () => {
      useUIStore.getState().switchToGraph('/contacts');
      expect(localStorage.getItem('viewMode')).toBe('graph');
    });

    it('should overwrite any previous lastClassicRoute', () => {
      useUIStore.getState().switchToGraph('/contacts');
      useUIStore.getState().switchToClassic();
      useUIStore.getState().switchToGraph('/settings');
      expect(useUIStore.getState().lastClassicRoute).toBe('/settings');
    });
  });

  // ---------------------------------------------------------------------------
  // switchToClassic
  // ---------------------------------------------------------------------------

  describe('switchToClassic', () => {
    it('should set viewMode to classic', () => {
      useUIStore.getState().switchToGraph('/contacts');
      useUIStore.getState().switchToClassic();
      expect(useUIStore.getState().viewMode).toBe('classic');
    });

    it('should return the lastClassicRoute', () => {
      useUIStore.getState().switchToGraph('/companies');
      const route = useUIStore.getState().switchToClassic();
      expect(route).toBe('/companies');
    });

    it('should close all graph overlays', () => {
      // Open some overlays first
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().toggleGraphFilter();
      useUIStore.getState().openNodeDetail('node-1');

      useUIStore.getState().switchToClassic();

      const gm = getGraphMode();
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);
    });

    it('should persist classic to localStorage', () => {
      useUIStore.getState().switchToGraph('/contacts');
      useUIStore.getState().switchToClassic();
      expect(localStorage.getItem('viewMode')).toBe('classic');
    });

    it('should preserve other graphMode state like centerEntityId', () => {
      useUIStore.getState().setGraphCenterEntity('entity-42');
      useUIStore.getState().switchToClassic();
      expect(getGraphMode().centerEntityId).toBe('entity-42');
    });
  });

  // ---------------------------------------------------------------------------
  // openGraphSearch / closeGraphSearch
  // ---------------------------------------------------------------------------

  describe('openGraphSearch', () => {
    it('should set searchOverlayOpen to true', () => {
      useUIStore.getState().openGraphSearch();
      expect(getGraphMode().searchOverlayOpen).toBe(true);
    });
  });

  describe('closeGraphSearch', () => {
    it('should set searchOverlayOpen to false', () => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().closeGraphSearch();
      expect(getGraphMode().searchOverlayOpen).toBe(false);
    });

    it('should be idempotent when already closed', () => {
      useUIStore.getState().closeGraphSearch();
      expect(getGraphMode().searchOverlayOpen).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // toggleGraphFilter
  // ---------------------------------------------------------------------------

  describe('toggleGraphFilter', () => {
    it('should open the filter panel when closed', () => {
      useUIStore.getState().toggleGraphFilter();
      expect(getGraphMode().filterPanelOpen).toBe(true);
    });

    it('should close the filter panel when open', () => {
      useUIStore.getState().toggleGraphFilter();
      useUIStore.getState().toggleGraphFilter();
      expect(getGraphMode().filterPanelOpen).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // openNodeDetail / closeNodeDetail
  // ---------------------------------------------------------------------------

  describe('openNodeDetail', () => {
    it('should set nodeDetailOpen to true', () => {
      useUIStore.getState().openNodeDetail('node-1');
      expect(getGraphMode().nodeDetailOpen).toBe(true);
    });

    it('should set selectedNodeId to the provided nodeId', () => {
      useUIStore.getState().openNodeDetail('node-42');
      expect(getGraphMode().selectedNodeId).toBe('node-42');
    });

    it('should overwrite previously selected node', () => {
      useUIStore.getState().openNodeDetail('node-1');
      useUIStore.getState().openNodeDetail('node-2');
      expect(getGraphMode().selectedNodeId).toBe('node-2');
      expect(getGraphMode().nodeDetailOpen).toBe(true);
    });
  });

  describe('closeNodeDetail', () => {
    it('should set nodeDetailOpen to false', () => {
      useUIStore.getState().openNodeDetail('node-1');
      useUIStore.getState().closeNodeDetail();
      expect(getGraphMode().nodeDetailOpen).toBe(false);
    });

    it('should clear selectedNodeId', () => {
      useUIStore.getState().openNodeDetail('node-1');
      useUIStore.getState().closeNodeDetail();
      expect(getGraphMode().selectedNodeId).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // closeAllGraphOverlays
  // ---------------------------------------------------------------------------

  describe('closeAllGraphOverlays', () => {
    it('should close search overlay', () => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().closeAllGraphOverlays();
      expect(getGraphMode().searchOverlayOpen).toBe(false);
    });

    it('should close filter panel', () => {
      useUIStore.getState().toggleGraphFilter();
      useUIStore.getState().closeAllGraphOverlays();
      expect(getGraphMode().filterPanelOpen).toBe(false);
    });

    it('should close node detail', () => {
      useUIStore.getState().openNodeDetail('node-1');
      useUIStore.getState().closeAllGraphOverlays();
      expect(getGraphMode().nodeDetailOpen).toBe(false);
    });

    it('should close all overlays when all are open simultaneously', () => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().toggleGraphFilter();
      useUIStore.getState().openNodeDetail('node-1');

      useUIStore.getState().closeAllGraphOverlays();

      const gm = getGraphMode();
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);
    });

    it('should be safe to call when no overlays are open', () => {
      useUIStore.getState().closeAllGraphOverlays();

      const gm = getGraphMode();
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);
    });

    it('should preserve non-overlay state like centerEntityId and degrees', () => {
      useUIStore.getState().setGraphCenterEntity('entity-7');
      useUIStore.getState().setGraphDegrees(3);
      useUIStore.getState().openGraphSearch();

      useUIStore.getState().closeAllGraphOverlays();

      expect(getGraphMode().centerEntityId).toBe('entity-7');
      expect(getGraphMode().degrees).toBe(3);
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphDegrees
  // ---------------------------------------------------------------------------

  describe('setGraphDegrees', () => {
    it('should update degrees', () => {
      useUIStore.getState().setGraphDegrees(3);
      expect(getGraphMode().degrees).toBe(3);
    });

    it('should allow setting degrees to 1', () => {
      useUIStore.getState().setGraphDegrees(1);
      expect(getGraphMode().degrees).toBe(1);
    });

    it('should allow setting degrees to a large number', () => {
      useUIStore.getState().setGraphDegrees(10);
      expect(getGraphMode().degrees).toBe(10);
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphRelations
  // ---------------------------------------------------------------------------

  describe('setGraphRelations', () => {
    it('should update selectedRelations', () => {
      useUIStore.getState().setGraphRelations(['has_email', 'works_at']);
      expect(getGraphMode().selectedRelations).toEqual([
        'has_email',
        'works_at',
      ]);
    });

    it('should allow setting an empty array', () => {
      useUIStore.getState().setGraphRelations(['has_email']);
      useUIStore.getState().setGraphRelations([]);
      expect(getGraphMode().selectedRelations).toEqual([]);
    });

    it('should replace the entire array, not merge', () => {
      useUIStore.getState().setGraphRelations(['has_email', 'works_at']);
      useUIStore.getState().setGraphRelations(['knows']);
      expect(getGraphMode().selectedRelations).toEqual(['knows']);
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphCenterEntity / setGraphSelectedNode
  // ---------------------------------------------------------------------------

  describe('setGraphCenterEntity', () => {
    it('should set centerEntityId', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      expect(getGraphMode().centerEntityId).toBe('entity-1');
    });

    it('should allow clearing centerEntityId with null', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      useUIStore.getState().setGraphCenterEntity(null);
      expect(getGraphMode().centerEntityId).toBeNull();
    });
  });

  describe('setGraphSelectedNode', () => {
    it('should set selectedNodeId', () => {
      useUIStore.getState().setGraphSelectedNode('node-1');
      expect(getGraphMode().selectedNodeId).toBe('node-1');
    });

    it('should allow clearing selectedNodeId with null', () => {
      useUIStore.getState().setGraphSelectedNode('node-1');
      useUIStore.getState().setGraphSelectedNode(null);
      expect(getGraphMode().selectedNodeId).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // setMinSeedConnections
  // ---------------------------------------------------------------------------

  describe('setMinSeedConnections', () => {
    it('should update minSeedConnections', () => {
      useUIStore.getState().setMinSeedConnections(5);
      expect(getGraphMode().minSeedConnections).toBe(5);
    });

    it('should allow setting it to 0 (show all)', () => {
      useUIStore.getState().setMinSeedConnections(3);
      useUIStore.getState().setMinSeedConnections(0);
      expect(getGraphMode().minSeedConnections).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphViewMode
  // ---------------------------------------------------------------------------

  describe('setGraphViewMode', () => {
    it('should switch to workRelationships', () => {
      useUIStore.getState().setGraphViewMode('workRelationships');
      expect(getGraphMode().graphViewMode).toBe('workRelationships');
    });

    it('should switch to tagLinked', () => {
      useUIStore.getState().setGraphViewMode('tagLinked');
      expect(getGraphMode().graphViewMode).toBe('tagLinked');
    });

    it('should not disturb other graph state', () => {
      useUIStore.getState().setGraphCenterEntity('entity-9');
      useUIStore.getState().setGraphViewMode('tagLinked');
      expect(getGraphMode().centerEntityId).toBe('entity-9');
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphStats
  // ---------------------------------------------------------------------------

  describe('setGraphStats', () => {
    it('should replace graphStats with the provided object', () => {
      const stats = {
        nodeCount: 42,
        edgeCount: 17,
        entityTypeCounts: { Contact: 30, Company: 12 },
        availableTags: ['vip', 'tech'],
      };
      useUIStore.getState().setGraphStats(stats);
      expect(getGraphMode().graphStats).toEqual(stats);
    });
  });

  // ---------------------------------------------------------------------------
  // openNodeDetail / closeNodeDetail — label + entityType
  // ---------------------------------------------------------------------------

  describe('openNodeDetail with label and entityType', () => {
    it('stores the provided label and entityType', () => {
      useUIStore
        .getState()
        .openNodeDetail('node-1', 'Alice Anderson', 'Contact');
      const gm = getGraphMode();
      expect(gm.selectedNodeId).toBe('node-1');
      expect(gm.selectedNodeLabel).toBe('Alice Anderson');
      expect(gm.selectedNodeEntityType).toBe('Contact');
      expect(gm.nodeDetailOpen).toBe(true);
    });

    it('defaults label and entityType to null when omitted', () => {
      useUIStore.getState().openNodeDetail('node-2');
      const gm = getGraphMode();
      expect(gm.selectedNodeLabel).toBeNull();
      expect(gm.selectedNodeEntityType).toBeNull();
    });
  });

  describe('closeNodeDetail clears label and entityType', () => {
    it('resets the node detail metadata', () => {
      useUIStore.getState().openNodeDetail('node-1', 'Acme Inc', 'Company');
      useUIStore.getState().closeNodeDetail();
      const gm = getGraphMode();
      expect(gm.nodeDetailOpen).toBe(false);
      expect(gm.selectedNodeId).toBeNull();
      expect(gm.selectedNodeLabel).toBeNull();
      expect(gm.selectedNodeEntityType).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // triggerGraphRefresh
  // ---------------------------------------------------------------------------

  describe('triggerGraphRefresh', () => {
    it('increments the graphRefreshTrigger counter', () => {
      const before = useUIStore.getState().graphRefreshTrigger;
      useUIStore.getState().triggerGraphRefresh();
      expect(useUIStore.getState().graphRefreshTrigger).toBe(before + 1);
    });
  });

  // ---------------------------------------------------------------------------
  // localStorage persistence
  // ---------------------------------------------------------------------------

  describe('localStorage persistence', () => {
    it('should write to localStorage on setViewMode', () => {
      useUIStore.getState().setViewMode('graph');
      expect(localStorage.getItem('viewMode')).toBe('graph');
    });

    it('should write to localStorage on switchToGraph', () => {
      useUIStore.getState().switchToGraph('/contacts');
      expect(localStorage.getItem('viewMode')).toBe('graph');
    });

    it('should write to localStorage on switchToClassic', () => {
      useUIStore.getState().switchToGraph('/contacts');
      useUIStore.getState().switchToClassic();
      expect(localStorage.getItem('viewMode')).toBe('classic');
    });
  });

  // ---------------------------------------------------------------------------
  // Selectors
  // ---------------------------------------------------------------------------

  describe('selectors', () => {
    it('selectViewMode should return the current viewMode', async () => {
      const { selectViewMode } = await import('../uiStore');
      useUIStore.getState().setViewMode('graph');
      expect(selectViewMode(useUIStore.getState())).toBe('graph');
    });

    it('selectGraphMode should return the full graphMode state', async () => {
      const { selectGraphMode } = await import('../uiStore');
      useUIStore.getState().setGraphDegrees(5);
      useUIStore.getState().openGraphSearch();
      const gm = selectGraphMode(useUIStore.getState());
      expect(gm.degrees).toBe(5);
      expect(gm.searchOverlayOpen).toBe(true);
    });

    it('selectLastClassicRoute should return lastClassicRoute', async () => {
      const { selectLastClassicRoute } = await import('../uiStore');
      useUIStore.getState().switchToGraph('/settings');
      expect(selectLastClassicRoute(useUIStore.getState())).toBe('/settings');
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphTags
  // ---------------------------------------------------------------------------

  describe('setGraphTags', () => {
    it('should set selectedTags', () => {
      useUIStore.getState().setGraphTags(['tag-1', 'tag-2']);
      expect(getGraphMode().selectedTags).toEqual(['tag-1', 'tag-2']);
    });

    it('should clear selectedTags when given an empty array', () => {
      useUIStore.getState().setGraphTags(['tag-1', 'tag-2']);
      useUIStore.getState().setGraphTags([]);
      expect(getGraphMode().selectedTags).toEqual([]);
    });

    it('should replace the entire array, not merge', () => {
      useUIStore.getState().setGraphTags(['tag-a', 'tag-b']);
      useUIStore.getState().setGraphTags(['tag-c']);
      expect(getGraphMode().selectedTags).toEqual(['tag-c']);
    });

    it('should preserve other graphMode state', () => {
      useUIStore.getState().setGraphDegrees(4);
      useUIStore.getState().setGraphCenterEntity('entity-9');
      useUIStore.getState().setGraphTags(['tag-x']);

      const gm = getGraphMode();
      expect(gm.selectedTags).toEqual(['tag-x']);
      expect(gm.degrees).toBe(4);
      expect(gm.centerEntityId).toBe('entity-9');
    });
  });

  // ---------------------------------------------------------------------------
  // setGraphStats
  // ---------------------------------------------------------------------------

  describe('setGraphStats', () => {
    it('should set graph statistics', () => {
      const stats = {
        nodeCount: 42,
        edgeCount: 87,
        entityTypeCounts: { Contact: 20, Company: 12, Email: 10 },
        availableTags: [{ id: 't1', name: 'VIP', color: '#ff0000' }],
      };
      useUIStore.getState().setGraphStats(stats);
      expect(getGraphMode().graphStats).toEqual(stats);
    });

    it('should overwrite previous stats entirely', () => {
      useUIStore.getState().setGraphStats({
        nodeCount: 10,
        edgeCount: 5,
        entityTypeCounts: { Contact: 10 },
        availableTags: [],
      });
      const updatedStats = {
        nodeCount: 100,
        edgeCount: 200,
        entityTypeCounts: { Company: 50 },
        availableTags: [{ id: 't2', name: 'Lead' }],
      };
      useUIStore.getState().setGraphStats(updatedStats);
      expect(getGraphMode().graphStats).toEqual(updatedStats);
    });

    it('should preserve other graphMode state', () => {
      useUIStore.getState().setGraphTags(['tag-1']);
      useUIStore.getState().setGraphDegrees(3);
      useUIStore.getState().setGraphStats({
        nodeCount: 5,
        edgeCount: 3,
        entityTypeCounts: {},
        availableTags: [],
      });

      const gm = getGraphMode();
      expect(gm.graphStats.nodeCount).toBe(5);
      expect(gm.selectedTags).toEqual(['tag-1']);
      expect(gm.degrees).toBe(3);
    });
  });

  // ---------------------------------------------------------------------------
  // setShowGlobalAddModal
  // ---------------------------------------------------------------------------

  describe('setShowGlobalAddModal', () => {
    it('should open the modal with initialData', () => {
      const data = { firstName: 'Jane', lastName: 'Doe' };
      useUIStore.getState().setShowGlobalAddModal(true, data);

      const state = useUIStore.getState();
      expect(state.showGlobalAddModal).toBe(true);
      expect(state.globalAddModalInitialData).toEqual(data);
    });

    it('should open the modal without initialData and default to empty object', () => {
      useUIStore.getState().setShowGlobalAddModal(true);

      const state = useUIStore.getState();
      expect(state.showGlobalAddModal).toBe(true);
      expect(state.globalAddModalInitialData).toEqual({});
    });

    it('should close the modal and reset initialData', () => {
      useUIStore.getState().setShowGlobalAddModal(true, { firstName: 'John' });
      useUIStore.getState().setShowGlobalAddModal(false);

      const state = useUIStore.getState();
      expect(state.showGlobalAddModal).toBe(false);
      expect(state.globalAddModalInitialData).toEqual({});
    });

    it('should overwrite previous initialData when reopened with new data', () => {
      useUIStore.getState().setShowGlobalAddModal(true, { firstName: 'Old' });
      useUIStore.getState().setShowGlobalAddModal(true, {
        firstName: 'New',
        email: 'new@test.com',
      });

      expect(useUIStore.getState().globalAddModalInitialData).toEqual({
        firstName: 'New',
        email: 'new@test.com',
      });
    });
  });

  // ---------------------------------------------------------------------------
  // selectGlobalAddModal selector
  // ---------------------------------------------------------------------------

  describe('selectGlobalAddModal', () => {
    it('should include initialData in the selector result', async () => {
      const { selectGlobalAddModal } = await import('../uiStore');
      const data = { firstName: 'Alice', company: 'Acme' };
      useUIStore.getState().setShowGlobalAddModal(true, data);

      const result = selectGlobalAddModal(useUIStore.getState());
      expect(result.isOpen).toBe(true);
      expect(result.isSubmitting).toBe(false);
      expect(result.initialData).toEqual(data);
    });

    it('should reflect default empty initialData when no data provided', async () => {
      const { selectGlobalAddModal } = await import('../uiStore');
      useUIStore.getState().setShowGlobalAddModal(true);

      const result = selectGlobalAddModal(useUIStore.getState());
      expect(result.isOpen).toBe(true);
      expect(result.initialData).toEqual({});
    });

    it('should reflect submitting state', async () => {
      const { selectGlobalAddModal } = await import('../uiStore');
      useUIStore.getState().setShowGlobalAddModal(true, { firstName: 'Bob' });
      useUIStore.getState().setSubmittingContact(true);

      const result = selectGlobalAddModal(useUIStore.getState());
      expect(result.isSubmitting).toBe(true);
      expect(result.initialData).toEqual({ firstName: 'Bob' });
    });
  });
});

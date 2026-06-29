// SPDX-License-Identifier: EUPL-1.2
/**
 * View mode slice — classic/graph toggle and the route returned to when
 * leaving graph view. `switchToClassic` reaches into the graph and pagination
 * slices via `get()`.
 */

import type {
  PaginationTable,
  UISliceCreator,
  ViewMode,
  ViewModeSlice,
} from './types';

export const getInitialViewMode = (): ViewMode => {
  try {
    const stored = localStorage.getItem('viewMode');
    if (stored === 'classic' || stored === 'graph') return stored;
  } catch {
    // localStorage may be unavailable
  }
  return 'classic';
};

export const createViewModeSlice: UISliceCreator<ViewModeSlice> = (
  set,
  get
) => ({
  viewMode: getInitialViewMode(),
  lastClassicRoute: '/contacts',

  setViewMode: (mode: ViewMode) => {
    try {
      localStorage.setItem('viewMode', mode);
    } catch {
      // localStorage may be unavailable
    }
    set({ viewMode: mode }, false, 'setViewMode');
  },

  switchToGraph: (currentRoute: string) => {
    try {
      localStorage.setItem('viewMode', 'graph');
    } catch {
      // localStorage may be unavailable
    }
    set(
      { viewMode: 'graph', lastClassicRoute: currentRoute },
      false,
      'switchToGraph'
    );
  },

  switchToClassic: () => {
    try {
      localStorage.setItem('viewMode', 'classic');
    } catch {
      // localStorage may be unavailable
    }
    const { lastClassicRoute, graphMode } = get();
    set(
      {
        viewMode: 'classic',
        graphMode: {
          ...graphMode,
          searchOverlayOpen: false,
          filterPanelOpen: false,
          nodeDetailOpen: false,
        },
      },
      false,
      'switchToClassic'
    );

    // Reset page index (but keep sort and pageSize) for the table the user is returning to
    const resetPageIndex = (table: PaginationTable) => {
      // eslint-disable-next-line security/detect-object-injection
      const current = get().paginationState[table];
      get().setPaginationFor(table, { ...current, pageIndex: 0 });
    };

    if (lastClassicRoute.startsWith('/contacts')) {
      resetPageIndex('contacts');
    } else if (lastClassicRoute.startsWith('/companies')) {
      resetPageIndex('companies');
    } else {
      resetPageIndex('contacts');
      resetPageIndex('companies');
    }

    return lastClassicRoute;
  },
});

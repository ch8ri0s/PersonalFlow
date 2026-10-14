// SPDX-License-Identifier: EUPL-1.2
/**
 * View mode slice — the classic/graph mode and `navigateClassic`, the one
 * action that leaves Graph mode (Story 86.6, AD-116). Leaving Graph mode
 * reaches into the graph and pagination slices via `get()`.
 *
 * `navigateClassic` navigates through the router `AppRoutes` registers with
 * `registerClassicRouter`. The registration lives in this slice's closure,
 * never in the (persisted) store state.
 *
 * `lastClassicRoute` is still recorded by `switchToGraph` (and drives the
 * deprecated `switchToClassic`'s pagination reset), but nothing reads it to
 * navigate any more; both are removed in Story 86.9.
 */

import { logger } from '../../utils/logger';

import type {
  ClassicRouter,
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

const persistViewMode = (mode: ViewMode): void => {
  try {
    localStorage.setItem('viewMode', mode);
  } catch {
    // localStorage may be unavailable
  }
};

/**
 * The tables a Classic route shows: `/contacts…` the contacts table,
 * `/companies…` the companies table, anything else (or no route) both.
 */
const tablesForRoute = (route: string | undefined): PaginationTable[] => {
  if (route?.startsWith('/contacts')) return ['contacts'];
  if (route?.startsWith('/companies')) return ['companies'];
  return ['contacts', 'companies'];
};

export const createViewModeSlice: UISliceCreator<ViewModeSlice> = (
  set,
  get
) => {
  /** Registered by `AppRoutes`; outside the store state, never persisted. */
  let classicRouter: ClassicRouter | null = null;

  /** Classic mode, persisted, with the graph overlays closed. */
  const enterClassic = (actionName: string): void => {
    persistViewMode('classic');
    const { graphMode } = get();
    set(
      {
        viewMode: 'classic',
        graphMode: {
          ...graphMode,
          searchOverlayOpen: false,
          nodeDetailOpen: false,
        },
      },
      false,
      actionName
    );
  };

  /**
   * Reset the page index — keeping sort and page size — of the table(s)
   * `route` shows.
   */
  const resetPageIndexFor = (route: string | undefined): void => {
    for (const table of tablesForRoute(route)) {
      // eslint-disable-next-line security/detect-object-injection
      const current = get().paginationState[table];
      get().setPaginationFor(table, { ...current, pageIndex: 0 });
    }
  };

  return {
    viewMode: getInitialViewMode(),
    lastClassicRoute: '/contacts',

    setViewMode: (mode: ViewMode) => {
      persistViewMode(mode);
      set({ viewMode: mode }, false, 'setViewMode');
    },

    switchToGraph: (currentRoute: string) => {
      persistViewMode('graph');
      set(
        { viewMode: 'graph', lastClassicRoute: currentRoute },
        false,
        'switchToGraph'
      );
    },

    switchToClassic: () => {
      const { lastClassicRoute } = get();
      enterClassic('switchToClassic');
      resetPageIndexFor(lastClassicRoute);
      return lastClassicRoute;
    },

    registerClassicRouter: (router: ClassicRouter) => {
      classicRouter = router;
      return () => {
        if (classicRouter === router) classicRouter = null;
      };
    },

    navigateClassic: (path?: string) => {
      const router = classicRouter;
      const wasGraph = get().viewMode === 'graph';
      // Already Classic: no mode write, no new `graphMode`, no reset.
      if (wasGraph) {
        enterClassic('navigateClassic');
        // Without a router the URL does not move and its pathname is
        // unknown, so the destination is unknown: reset both tables.
        resetPageIndexFor(router ? (path ?? router.getPathname()) : undefined);
      }

      if (router) {
        if (path !== undefined) router.navigate(path);
      } else if (path !== undefined) {
        logger.warn(
          'navigateClassic: no router registered; navigation dropped',
          { path }
        );
      } else if (wasGraph) {
        logger.warn(
          'navigateClassic: no router registered; pathname unknown, both tables reset'
        );
      }
    },
  };
};

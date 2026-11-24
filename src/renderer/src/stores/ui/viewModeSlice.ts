// SPDX-License-Identifier: EUPL-1.2
/**
 * View mode slice — the classic/graph mode and `navigateClassic`, the one way
 * to a shell route and out of Graph mode (Stories 86.6, 86.9; AD-116).
 * Leaving Graph mode reaches into the graph and pagination slices via `get()`.
 *
 * `navigateClassic` navigates through the router `AppRoutes` registers with
 * `registerClassicRouter`, and knows whether the shell is on screen through
 * `registerShellMount` (`AppShell`). Both live in this slice's closure, never
 * in the (persisted) store state. Entering Graph mode (`switchToGraph()`)
 * never navigates, so the URL keeps the Classic location and no second copy
 * of it is kept here.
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

const NAVIGATION_DROPPED_WARNING =
  'navigateClassic: no router registered; navigation dropped';

/**
 * How long a deferred leave waits for the router to report its navigation
 * before leaving Graph mode anyway (Story 86.9).
 */
export const LEAVE_COMMIT_TIMEOUT_MS = 500;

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
  /** Mounted `AppShell`s, reported by `registerShellMount`. */
  let shellMounts = 0;
  /**
   * The Graph → Classic leave waiting for the router to commit its path
   * (Story 86.9), and its fallback timer. A newer leave replaces it and a
   * mode write clears it, so a superseded leave changes nothing.
   */
  let pendingLeave: object | null = null;
  let pendingLeaveTimer: ReturnType<typeof setTimeout> | undefined;

  const cancelPendingLeave = (): void => {
    clearTimeout(pendingLeaveTimer);
    pendingLeaveTimer = undefined;
    pendingLeave = null;
  };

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

  /** Leave Graph mode now, resetting the page index of `route`'s table(s). */
  const leaveGraph = (route: string | undefined): void => {
    cancelPendingLeave();
    enterClassic('navigateClassic');
    resetPageIndexFor(route);
  };

  /**
   * No stale page (Story 86.9): the router's location update is a
   * transition, so switching modes first would render the Classic slot — the
   * page at the previous URL — before the new location lands. Navigate
   * first; leave Graph mode in the commit that renders `path`, or after
   * `LEAVE_COMMIT_TIMEOUT_MS` if the router never reports it.
   */
  const deferLeave = (
    router: ClassicRouter,
    path: string,
    state: unknown
  ): void => {
    cancelPendingLeave();
    const leave = {};
    pendingLeave = leave;
    const complete = (): void => {
      if (pendingLeave !== leave) return;
      cancelPendingLeave();
      if (get().viewMode === 'graph') leaveGraph(path);
    };
    pendingLeaveTimer = setTimeout(() => {
      if (pendingLeave !== leave) return;
      logger.warn(
        'navigateClassic: the router did not report the navigation; leaving Graph mode anyway',
        { path }
      );
      complete();
    }, LEAVE_COMMIT_TIMEOUT_MS);
    if (state === undefined) router.navigate(path, complete);
    else router.navigate(path, complete, state);
  };

  /** `router.navigate(path)`, with `state` only when one was given. */
  const go = (router: ClassicRouter, path: string, state: unknown): void => {
    if (state === undefined) router.navigate(path);
    else router.navigate(path, undefined, state);
  };

  /** Navigate from Classic mode: no mode write, no new `graphMode`, no reset. */
  const navigateInClassic = (
    router: ClassicRouter | null,
    path: string | undefined,
    state: unknown
  ): void => {
    if (path === undefined) return;
    if (router) {
      go(router, path, state);
    } else {
      logger.warn(NAVIGATION_DROPPED_WARNING, { path });
    }
  };

  return {
    viewMode: getInitialViewMode(),

    setViewMode: (mode: ViewMode) => {
      cancelPendingLeave();
      persistViewMode(mode);
      set({ viewMode: mode }, false, 'setViewMode');
    },

    switchToGraph: () => {
      cancelPendingLeave();
      persistViewMode('graph');
      set({ viewMode: 'graph' }, false, 'switchToGraph');
    },

    registerClassicRouter: (router: ClassicRouter) => {
      classicRouter = router;
      return () => {
        if (classicRouter === router) classicRouter = null;
      };
    },

    registerShellMount: () => {
      shellMounts += 1;
      let mounted = true;
      return () => {
        if (!mounted) return;
        mounted = false;
        shellMounts -= 1;
      };
    },

    navigateClassic: (path?: string, state?: unknown) => {
      const router = classicRouter;
      if (get().viewMode !== 'graph') {
        navigateInClassic(router, path, state);
        return;
      }

      if (!router) {
        // Without a router the URL does not move and its pathname is
        // unknown, so the destination is unknown: reset both tables.
        leaveGraph(undefined);
        if (path === undefined) {
          logger.warn(
            'navigateClassic: no router registered; pathname unknown, both tables reset'
          );
        } else {
          logger.warn(NAVIGATION_DROPPED_WARNING, { path });
        }
        return;
      }

      if (path === undefined) {
        leaveGraph(router.getPathname());
        return;
      }

      if (shellMounts === 0) {
        // No shell on screen (a shell-less route: the OAuth callback,
        // onboarding), so no Classic page can go stale; deferring would
        // mount the shell with the Graph slot and rail first. Leave, then
        // navigate.
        leaveGraph(path);
        go(router, path, state);
        return;
      }

      deferLeave(router, path, state);
    },
  };
};

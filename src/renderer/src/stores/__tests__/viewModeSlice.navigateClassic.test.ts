// SPDX-License-Identifier: EUPL-1.2
/**
 * viewModeSlice — `navigateClassic`, the one action that leaves Graph mode
 * (Story 86.6, AR16, AD-116), driven through a fake registered router.
 *
 * It switches to Classic (persisted) and closes the graph overlays; it
 * navigates only when given a path; it resets the destination table's page
 * index — keeping sort and page size — only when it actually left Graph
 * mode; without a registered router it still switches mode and warns.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUIStore } from '../uiStore';
import type { ClassicRouter, TablePaginationState } from '../uiStore';
import { initialGraphMode } from '../ui/graphSlice';
import { logger } from '../../utils/logger';

const CONTACTS_PAGE: TablePaginationState = {
  pageIndex: 5,
  pageSize: 50,
  sort: { field: 'last_name', direction: 'asc' },
};
const COMPANIES_PAGE: TablePaginationState = {
  pageIndex: 3,
  pageSize: 100,
  sort: { field: 'name', direction: 'desc' },
};

const state = () => useUIStore.getState();
const pagination = () => state().paginationState;

/** A router whose pathname is `pathname`, with spied `navigate`. */
const createFakeRouter = (pathname: string) => ({
  navigate: vi.fn<ClassicRouter['navigate']>(),
  getPathname: vi.fn<ClassicRouter['getPathname']>(() => pathname),
});

/** Graph mode with both graph overlays open. */
const enterGraphWithOverlays = () => {
  state().switchToGraph('/contacts');
  state().openGraphSearch();
  state().openNodeDetail('node-1', 'Ada', 'person');
};

describe('viewModeSlice — navigateClassic (Story 86.6)', () => {
  let router: ReturnType<typeof createFakeRouter>;
  let unregister: () => void;

  const registerRouterAt = (pathname: string) => {
    unregister();
    router = createFakeRouter(pathname);
    unregister = state().registerClassicRouter(router);
  };

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      viewMode: 'classic',
      lastClassicRoute: '/contacts',
      graphMode: initialGraphMode,
      paginationState: { contacts: CONTACTS_PAGE, companies: COMPANIES_PAGE },
    });
    unregister = () => undefined;
    registerRouterAt('/contacts');
  });

  afterEach(() => {
    unregister();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('from Graph mode', () => {
    it('with no path: Classic, overlays closed, no navigation, the current table reset', () => {
      enterGraphWithOverlays();

      state().navigateClassic();

      expect(state().viewMode).toBe('classic');
      expect(localStorage.getItem('viewMode')).toBe('classic');
      expect(state().graphMode.searchOverlayOpen).toBe(false);
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(router.getPathname).toHaveBeenCalled();
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('with no path on /companies: resets companies only', () => {
      registerRouterAt('/companies/9');
      enterGraphWithOverlays();

      state().navigateClassic();

      expect(router.navigate).not.toHaveBeenCalled();
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
    });

    it('with a path: navigates there and resets that table only', () => {
      enterGraphWithOverlays();

      state().navigateClassic('/companies/7');

      expect(state().viewMode).toBe('classic');
      expect(state().graphMode.searchOverlayOpen).toBe(false);
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(router.navigate).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith('/companies/7');
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
    });

    it('to another destination: resets both tables, keeping sort and size', () => {
      enterGraphWithOverlays();

      state().navigateClassic('/settings');

      expect(router.navigate).toHaveBeenCalledWith('/settings');
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
    });

    it('keeps the rest of the graph state', () => {
      state().switchToGraph('/contacts');
      state().setGraphCenterEntity('entity-42');

      state().navigateClassic();

      expect(state().graphMode.centerEntityId).toBe('entity-42');
    });
  });

  describe('from Classic mode', () => {
    it('navigates and never touches pagination', () => {
      state().navigateClassic('/settings');

      expect(state().viewMode).toBe('classic');
      expect(router.navigate).toHaveBeenCalledWith('/settings');
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('to a table route: still no pagination reset', () => {
      state().navigateClassic('/contacts');

      expect(router.navigate).toHaveBeenCalledWith('/contacts');
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
    });

    it('with no path: no navigation, nothing reset', () => {
      state().navigateClassic();

      expect(state().viewMode).toBe('classic');
      expect(router.navigate).not.toHaveBeenCalled();
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('writes no view mode and keeps the graphMode object', () => {
      const graphModeBefore = state().graphMode;

      state().navigateClassic('/settings');
      state().navigateClassic();

      expect(state().graphMode).toBe(graphModeBefore);
      expect(localStorage.getItem('viewMode')).toBeNull();
    });
  });

  describe('without a registered router', () => {
    const silenceWarn = () =>
      vi.spyOn(logger, 'warn').mockImplementation(() => {});

    it('with a path from Graph: switches mode, drops the navigation, resets both tables', () => {
      const warn = silenceWarn();
      unregister();
      enterGraphWithOverlays();

      expect(() => state().navigateClassic('/contacts')).not.toThrow();

      expect(state().viewMode).toBe('classic');
      expect(localStorage.getItem('viewMode')).toBe('classic');
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toContain('navigation dropped');
      expect(warn.mock.calls[0]![1]).toEqual({ path: '/contacts' });
      // The URL did not move, so `/contacts` is not the destination: both
      // tables reset, not just contacts.
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
    });

    it('with no path from Graph: pathname unknown, resets both tables', () => {
      const warn = silenceWarn();
      unregister();
      state().switchToGraph('/contacts');

      state().navigateClassic();

      expect(state().viewMode).toBe('classic');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toContain(
        'pathname unknown, both tables reset'
      );
      expect(pagination().contacts.pageIndex).toBe(0);
      expect(pagination().companies.pageIndex).toBe(0);
    });

    it('with a path from Classic: warns the navigation was dropped, resets nothing', () => {
      const warn = silenceWarn();
      unregister();

      state().navigateClassic('/settings');

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toContain('navigation dropped');
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });
  });

  describe('registerClassicRouter', () => {
    it('a newer registration replaces the older, whose unregister is then a no-op', () => {
      const older = router;
      const newer = createFakeRouter('/companies');
      const unregisterNewer = state().registerClassicRouter(newer);

      unregister(); // the older one's — must not clear `newer`
      state().navigateClassic('/settings');

      expect(newer.navigate).toHaveBeenCalledWith('/settings');
      expect(older.navigate).not.toHaveBeenCalled();
      unregisterNewer();
    });

    it('is held outside the store state', () => {
      expect(Object.values(state())).not.toContain(router);
    });
  });
});

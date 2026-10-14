// SPDX-License-Identifier: EUPL-1.2
/**
 * viewModeSlice — `navigateClassic`, the one action that leaves Graph mode
 * (Stories 86.6, 86.9; AR16, AD-116), driven through a fake registered
 * router.
 *
 * It switches to Classic (persisted) and closes the graph overlays; it
 * navigates only when given a path; it resets the destination table's page
 * index — keeping sort and page size — only when it actually left Graph
 * mode; without a registered router it still switches mode and warns.
 *
 * No stale page (Story 86.9): from Graph mode with a path, while the shell
 * is mounted (`registerShellMount`), it navigates first and switches mode
 * only once the router reports that navigation committed (the fake router's
 * `commit()`), so the Classic slot never shows the page at the previous URL
 * — or, if no report comes, after `LEAVE_COMMIT_TIMEOUT_MS`, with a warning.
 * A later mode write or leave supersedes a leave still waiting. With no
 * shell mounted (a shell-less route) it leaves first, then navigates.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUIStore } from '../uiStore';
import type { ClassicRouter, TablePaginationState } from '../uiStore';
import { initialGraphMode } from '../ui/graphSlice';
import { LEAVE_COMMIT_TIMEOUT_MS } from '../ui/viewModeSlice';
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

/**
 * A router whose pathname is `pathname`, with spied `navigate`. `commit()`
 * reports the pending navigations committed, as AppRoutes' registration
 * does in the layout phase of the commit that renders the new location.
 */
const createFakeRouter = (pathname: string) => {
  const pendingCommits: Array<() => void> = [];
  return {
    navigate: vi.fn<ClassicRouter['navigate']>((_path, onCommitted) => {
      if (onCommitted) pendingCommits.push(onCommitted);
    }),
    getPathname: vi.fn<ClassicRouter['getPathname']>(() => pathname),
    commit: () => {
      for (const onCommitted of pendingCommits.splice(0)) onCommitted();
    },
  };
};

/** Graph mode with both graph overlays open. */
const enterGraphWithOverlays = () => {
  state().switchToGraph();
  state().openGraphSearch();
  state().openNodeDetail('node-1', 'Ada', 'person');
};

describe('viewModeSlice — navigateClassic (Story 86.6)', () => {
  let router: ReturnType<typeof createFakeRouter>;
  let unregister: () => void;
  let unregisterShell: () => void;

  const registerRouterAt = (pathname: string) => {
    unregister();
    router = createFakeRouter(pathname);
    unregister = state().registerClassicRouter(router);
  };

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      viewMode: 'classic',
      graphMode: initialGraphMode,
      paginationState: { contacts: CONTACTS_PAGE, companies: COMPANIES_PAGE },
    });
    unregister = () => undefined;
    registerRouterAt('/contacts');
    unregisterShell = state().registerShellMount();
  });

  afterEach(() => {
    unregister();
    unregisterShell();
    vi.useRealTimers();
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
      router.commit();

      expect(state().viewMode).toBe('classic');
      expect(localStorage.getItem('viewMode')).toBe('classic');
      expect(state().graphMode.searchOverlayOpen).toBe(false);
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(router.navigate).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith(
        '/companies/7',
        expect.any(Function)
      );
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
    });

    it('with a path: stays in Graph mode, untouched, until the navigation commits', () => {
      enterGraphWithOverlays();
      const graphModeBefore = state().graphMode;

      state().navigateClassic('/companies/7');

      expect(router.navigate).toHaveBeenCalledTimes(1);
      expect(state().viewMode).toBe('graph');
      expect(localStorage.getItem('viewMode')).toBe('graph');
      expect(state().graphMode).toBe(graphModeBefore);
      expect(pagination().companies).toEqual(COMPANIES_PAGE);

      router.commit();

      expect(state().viewMode).toBe('classic');
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(pagination().companies.pageIndex).toBe(0);
    });

    it('a newer leave supersedes one still waiting: only the last destination resets', () => {
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');
      state().navigateClassic('/contacts/3');

      router.commit();

      expect(state().viewMode).toBe('classic');
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('re-entering Graph mode before the commit cancels the pending leave', () => {
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');

      state().switchToGraph();
      router.commit();

      expect(state().viewMode).toBe('graph');
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('a mode write before the commit cancels the pending leave', () => {
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');

      state().setViewMode('graph');
      router.commit();

      expect(state().viewMode).toBe('graph');
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('a pathless leave before the commit wins: the later commit resets nothing more', () => {
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');

      state().navigateClassic();
      expect(state().viewMode).toBe('classic');
      // The registered pathname (`/contacts`) is where the URL still is.
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      router.commit();

      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('a commit after something else already left Graph mode resets nothing', () => {
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');

      useUIStore.setState({ viewMode: 'classic' });
      router.commit();

      expect(pagination().companies).toEqual(COMPANIES_PAGE);
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
    });

    it('to another destination: resets both tables, keeping sort and size', () => {
      enterGraphWithOverlays();

      state().navigateClassic('/settings');
      router.commit();

      expect(router.navigate).toHaveBeenCalledWith(
        '/settings',
        expect.any(Function)
      );
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
    });

    it('keeps the rest of the graph state', () => {
      state().switchToGraph();
      state().setGraphCenterEntity('entity-42');

      state().navigateClassic();

      expect(state().graphMode.centerEntityId).toBe('entity-42');
    });
  });

  describe('the fallback when the router never reports the commit', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('leaves Graph mode after LEAVE_COMMIT_TIMEOUT_MS, resets that table and warns', () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');

      vi.advanceTimersByTime(LEAVE_COMMIT_TIMEOUT_MS - 1);
      expect(state().viewMode).toBe('graph');
      expect(warn).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(state().viewMode).toBe('classic');
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
      expect(pagination().contacts).toEqual(CONTACTS_PAGE);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('did not report the navigation'),
        { path: '/companies/7' }
      );

      // A report that arrives late changes nothing more.
      state().setPaginationFor('companies', COMPANIES_PAGE);
      router.commit();
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('a commit in time cancels the fallback', () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');
      router.commit();
      state().setPaginationFor('companies', COMPANIES_PAGE);

      vi.advanceTimersByTime(LEAVE_COMMIT_TIMEOUT_MS * 2);

      expect(warn).not.toHaveBeenCalled();
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('a superseded leave never falls back; the newer one does, once', () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');
      vi.advanceTimersByTime(LEAVE_COMMIT_TIMEOUT_MS - 1);
      state().navigateClassic('/contacts/3');

      vi.advanceTimersByTime(LEAVE_COMMIT_TIMEOUT_MS - 1);
      expect(state().viewMode).toBe('graph');
      vi.advanceTimersByTime(1);

      expect(state().viewMode).toBe('classic');
      expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
        path: '/contacts/3',
      });
      expect(pagination().companies).toEqual(COMPANIES_PAGE);
    });

    it('re-entering Graph mode cancels the fallback too', () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      enterGraphWithOverlays();
      state().navigateClassic('/companies/7');
      state().switchToGraph();

      vi.advanceTimersByTime(LEAVE_COMMIT_TIMEOUT_MS * 2);

      expect(state().viewMode).toBe('graph');
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('with no shell mounted (a shell-less route)', () => {
    it('leaves Graph mode first, then navigates — nothing waits for a commit', () => {
      unregisterShell();
      enterGraphWithOverlays();
      const modeAtNavigate: string[] = [];
      router.navigate.mockImplementation(() => {
        modeAtNavigate.push(state().viewMode);
      });

      state().navigateClassic('/settings');

      expect(modeAtNavigate).toEqual(['classic']);
      expect(router.navigate).toHaveBeenCalledExactlyOnceWith('/settings');
      expect(state().graphMode.nodeDetailOpen).toBe(false);
      expect(pagination().contacts).toEqual({ ...CONTACTS_PAGE, pageIndex: 0 });
      expect(pagination().companies).toEqual({
        ...COMPANIES_PAGE,
        pageIndex: 0,
      });
    });

    it('counts mounts: one shell still mounted keeps the deferral; a repeated unmount report is a no-op', () => {
      const second = state().registerShellMount();
      try {
        unregisterShell();
        unregisterShell();
        enterGraphWithOverlays();

        state().navigateClassic('/settings');
        expect(state().viewMode).toBe('graph');
        router.commit();
        expect(state().viewMode).toBe('classic');
      } finally {
        second();
      }

      state().switchToGraph();
      state().navigateClassic('/contacts');
      expect(state().viewMode).toBe('classic');
      expect(router.navigate).toHaveBeenLastCalledWith('/contacts');
    });
  });

  describe('from Classic mode', () => {
    it('navigates and never touches pagination', () => {
      state().navigateClassic('/settings');

      expect(state().viewMode).toBe('classic');
      // A plain navigation: nothing waits for its commit.
      expect(router.navigate).toHaveBeenCalledWith('/settings');
      expect(router.navigate.mock.calls[0]).toHaveLength(1);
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
      state().switchToGraph();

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

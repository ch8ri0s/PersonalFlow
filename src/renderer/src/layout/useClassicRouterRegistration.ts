// SPDX-License-Identifier: EUPL-1.2
/**
 * Registers the router with `viewModeSlice`, so the store's
 * `navigateClassic` can navigate and read the current pathname (Story 86.6,
 * AD-116). `AppRoutes` calls it once, above its routes, so the registration
 * exists in both view modes and on the shell-less routes.
 *
 * It registers once per mount: `useNavigate` returns a new function on every
 * location change, so the registered functions read the latest `navigate`
 * and pathname through refs instead of re-registering.
 *
 * It is also where the store learns a navigation landed (Story 86.9, no stale
 * page): the router's location update is a transition, so a navigation's
 * `onCommitted` runs here, in the layout phase of the first commit whose
 * location differs (by `key`) from the one it navigated away from — every
 * navigation creates a new location key, even to the same path. One
 * `onCommitted` is held at a time: a later navigation replaces it, and an
 * unmount drops it, so it may never run (the store has a fallback).
 */
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useUIStore } from '../stores/uiStore';

/** A navigation's `onCommitted`, with the location key it navigated from. */
interface PendingCommit {
  fromKey: string;
  onCommitted: () => void;
}

export const useClassicRouterRegistration = (): void => {
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  const registerClassicRouter = useUIStore(
    (state) => state.registerClassicRouter
  );

  const navigateRef = useRef(navigate);
  const pathnameRef = useRef(pathname);
  const keyRef = useRef(key);
  const pendingCommitRef = useRef<PendingCommit | null>(null);

  // Both run in the layout phase. React runs every layout effect of a commit
  // before any of its `useEffect`s, so the registration and current refs are
  // in place for every `useEffect` in the tree — including a descendant's
  // mount effect that calls `navigateClassic` (the OAuth callback, Story
  // 86.7) — and for every event handler. A descendant's `useLayoutEffect`
  // runs before these, so it must not call `navigateClassic`.
  //
  // An update `onCommitted` makes here (leaving Graph mode) renders
  // synchronously, before the browser paints the commit that ran it.
  useLayoutEffect(() => {
    navigateRef.current = navigate;
    pathnameRef.current = pathname;
    keyRef.current = key;
    const pending = pendingCommitRef.current;
    if (pending && pending.fromKey !== key) {
      pendingCommitRef.current = null;
      pending.onCommitted();
    }
  }, [navigate, pathname, key]);

  useLayoutEffect(
    () =>
      registerClassicRouter({
        navigate: (path, onCommitted, state) => {
          if (onCommitted) {
            pendingCommitRef.current = { fromKey: keyRef.current, onCommitted };
          }
          if (state === undefined) navigateRef.current(path);
          else navigateRef.current(path, { state });
        },
        getPathname: () => pathnameRef.current,
      }),
    [registerClassicRouter]
  );
};

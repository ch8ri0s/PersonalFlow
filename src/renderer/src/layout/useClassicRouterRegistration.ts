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
 */
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useUIStore } from '../stores/uiStore';

export const useClassicRouterRegistration = (): void => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const registerClassicRouter = useUIStore(
    (state) => state.registerClassicRouter
  );

  const navigateRef = useRef(navigate);
  const pathnameRef = useRef(pathname);

  // Both run in the layout phase. React runs every layout effect of a commit
  // before any of its `useEffect`s, so the registration and current refs are
  // in place for every `useEffect` in the tree — including a descendant's
  // mount effect that calls `navigateClassic` (the OAuth callback, Story
  // 86.7) — and for every event handler. A descendant's `useLayoutEffect`
  // runs before these, so it must not call `navigateClassic`.
  useLayoutEffect(() => {
    navigateRef.current = navigate;
    pathnameRef.current = pathname;
  }, [navigate, pathname]);

  useLayoutEffect(
    () =>
      registerClassicRouter({
        navigate: (path) => {
          navigateRef.current(path);
        },
        getPathname: () => pathnameRef.current,
      }),
    [registerClassicRouter]
  );
};

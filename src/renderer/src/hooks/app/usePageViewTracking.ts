// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPage } from '../../utils/analytics';

/**
 * The single source of `$pageview` events: one per route change, named by
 * the router path ("/contacts/:id" after main-side id redaction).
 *
 * Pages must not track their own views — doing so double-counted screens and,
 * from table hooks keyed on search/sort state, emitted a "page view" per
 * keystroke. Under HashRouter `window.location.pathname` is the bundle's file
 * path, so the router location is the only meaningful screen name.
 * Consent is enforced main-side: before opt-in these calls are dropped there.
 */
export function usePageViewTracking(): void {
  const { pathname } = useLocation();
  const lastTracked = useRef<string | null>(null);

  useEffect(() => {
    if (lastTracked.current === pathname) return;
    lastTracked.current = pathname;
    void trackPage(pathname);
  }, [pathname]);
}

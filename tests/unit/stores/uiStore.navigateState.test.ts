// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — `navigateClassic(path, state)` hands `state` to the router on
 * every path (Classic, Graph with the shell mounted, Graph without it), and
 * omits it when none was given, so existing callers are unchanged.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

describe('uiStore - navigateClassic router state (Story 70.6)', () => {
  const cleanups: Array<() => void> = [];

  function router() {
    const navigate = vi.fn(
      (_path: string, onCommitted?: () => void, _state?: unknown) =>
        onCommitted?.()
    );
    cleanups.push(
      useUIStore.getState().registerClassicRouter({
        navigate,
        getPathname: () => '/contacts',
      })
    );
    return navigate;
  }

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    useUIStore.setState({ viewMode: 'classic' });
  });

  it('Classic mode: passes the state, and nothing extra without one', () => {
    useUIStore.setState({ viewMode: 'classic' });
    const navigate = router();
    useUIStore.getState().navigateClassic('/settings', { a: 1 });
    useUIStore.getState().navigateClassic('/contacts');
    expect(navigate.mock.calls[0]).toEqual(['/settings', undefined, { a: 1 }]);
    expect(navigate.mock.calls[1]).toEqual(['/contacts']);
  });

  it('Graph mode with the shell mounted: the deferred leave carries the state', () => {
    const navigate = router();
    cleanups.push(useUIStore.getState().registerShellMount());
    useUIStore.getState().switchToGraph();
    useUIStore.getState().navigateClassic('/settings', { a: 1 });
    expect(navigate).toHaveBeenCalledWith('/settings', expect.any(Function), {
      a: 1,
    });
    expect(useUIStore.getState().viewMode).toBe('classic');
  });

  it('Graph mode on a shell-less route: leaves first, then navigates with the state', () => {
    const navigate = router();
    useUIStore.getState().switchToGraph();
    useUIStore.getState().navigateClassic('/settings', { a: 1 });
    expect(navigate).toHaveBeenCalledWith('/settings', undefined, { a: 1 });
    expect(useUIStore.getState().viewMode).toBe('classic');
  });
});

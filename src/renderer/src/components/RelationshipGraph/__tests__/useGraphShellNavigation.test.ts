// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * useGraphShellNavigation — the graph's empty-state and hidden-count remedies
 * reach their Classic route through `navigateClassic` (Story 86.9, AD-116).
 * A fake registered router stands in for AppRoutes' and reports each
 * navigation committed at once.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useGraphShellNavigation } from '../useGraphShellNavigation';
import { useUIStore } from '../../../stores/uiStore';
import type { ClassicRouter } from '../../../stores/uiStore';

const routerNavigate = vi.fn<ClassicRouter['navigate']>((_path, onCommitted) =>
  onCommitted?.()
);

describe('useGraphShellNavigation', () => {
  let unregister: () => void;
  /** The registered router's pathname. */
  let pathname: string;

  beforeEach(() => {
    routerNavigate.mockClear();
    pathname = '/contacts';
    unregister = useUIStore.getState().registerClassicRouter({
      navigate: routerNavigate,
      getPathname: () => pathname,
    });
  });

  afterEach(() => {
    unregister();
    localStorage.clear();
  });

  it('from Graph mode, lands on the route in Classic', () => {
    useUIStore.getState().switchToGraph();
    const { result } = renderHook(() => useGraphShellNavigation());

    act(() => result.current('/settings'));

    expect(routerNavigate).toHaveBeenCalledTimes(1);
    expect(routerNavigate.mock.calls[0]![0]).toBe('/settings');
    expect(useUIStore.getState().viewMode).toBe('classic');
  });

  it('on Classic /network, just navigates', () => {
    pathname = '/network';
    useUIStore.setState({ viewMode: 'classic' });
    const { result } = renderHook(() => useGraphShellNavigation());

    act(() => result.current('/settings'));

    expect(routerNavigate).toHaveBeenCalledExactlyOnceWith('/settings');
    expect(useUIStore.getState().viewMode).toBe('classic');
  });
});

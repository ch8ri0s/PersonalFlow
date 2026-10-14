/**
 * @vitest-environment happy-dom
 */
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useGraphNavigation — double-click navigation from the graph.
 *
 * Graph mode ignores the route (the shell's content slot renders the graph
 * while viewMode === 'graph'), so navigateToEntity goes through
 * `navigateClassic` (Story 86.9, AD-116), which lands the URL and leaves
 * Graph mode. A fake registered router stands in for AppRoutes' and reports
 * each navigation committed at once. Types without a classic detail page
 * (Tag, Meeting, Note) must NOT navigate at all — their routes don't exist
 * and would land on NotFound.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useGraphNavigation } from '../useGraphNavigation';
import { useUIStore } from '../../../stores/uiStore';
import type { ClassicRouter } from '../../../stores/uiStore';

const mockNavigate = vi.fn<ClassicRouter['navigate']>((_path, onCommitted) =>
  onCommitted?.()
);

/** The paths the router was asked to navigate to, in order. */
const navigatedPaths = () => mockNavigate.mock.calls.map(([path]) => path);

describe('useGraphNavigation.navigateToEntity', () => {
  let unregister: () => void;

  beforeEach(() => {
    mockNavigate.mockClear();
    unregister = useUIStore.getState().registerClassicRouter({
      navigate: mockNavigate,
      getPathname: () => '/contacts',
    });
    useUIStore.getState().switchToGraph();
  });

  afterEach(() => {
    unregister();
    localStorage.clear();
  });

  it('exposes only navigateToEntity', () => {
    const { result } = renderHook(() => useGraphNavigation());

    expect(Object.keys(result.current)).toEqual(['navigateToEntity']);
  });

  it('switches to classic view and navigates for a Company', () => {
    const { result } = renderHook(() => useGraphNavigation());

    let navigated: boolean | undefined;
    act(() => {
      navigated = result.current.navigateToEntity('co-1', 'Company');
    });

    expect(navigated).toBe(true);
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(navigatedPaths()).toEqual(['/companies/co-1']);
  });

  it('switches to classic view and navigates for a Contact', () => {
    const { result } = renderHook(() => useGraphNavigation());

    act(() => {
      result.current.navigateToEntity('c-1', 'Contact');
    });

    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(navigatedPaths()).toEqual(['/contacts/c-1']);
  });

  it('does not navigate for a Tag (no classic detail page) and stays in graph', () => {
    const { result } = renderHook(() => useGraphNavigation());

    let navigated: boolean | undefined;
    act(() => {
      navigated = result.current.navigateToEntity('tag-1', 'Tag');
    });

    expect(navigated).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useUIStore.getState().viewMode).toBe('graph');
  });

  it('routes Email and Phone to the parent contact page', () => {
    const { result } = renderHook(() => useGraphNavigation());

    act(() => {
      result.current.navigateToEntity('e-1', 'Email');
      result.current.navigateToEntity('p-1', 'Phone');
    });

    expect(navigatedPaths()).toEqual(['/contacts/e-1', '/contacts/p-1']);
  });
});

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
import { MultiGraph } from 'graphology';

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

  it('exposes navigateToEntity, isOrphanIdentifier and navigateActionFor', () => {
    const { result } = renderHook(() => useGraphNavigation());

    expect(Object.keys(result.current)).toEqual([
      'navigateToEntity',
      'isOrphanIdentifier',
      'navigateActionFor',
    ]);
  });

  it('isOrphanIdentifier: only an Email/Phone with no owner in the graph', () => {
    const graph = new MultiGraph();
    graph.addNode('c', { entityType: 'Contact' });
    graph.addNode('e-owned', { entityType: 'Email' });
    graph.addNode('e-orphan', { entityType: 'Email' });
    graph.addEdge('c', 'e-owned', { relationType: 'has_email' });
    const { result } = renderHook(() => useGraphNavigation(graph));

    expect(result.current.isOrphanIdentifier('e-owned', 'Email')).toBe(false);
    expect(result.current.isOrphanIdentifier('e-orphan', 'Email')).toBe(true);
    expect(result.current.isOrphanIdentifier('c', 'Contact')).toBe(false);
  });

  it('navigateActionFor: none for an orphan or a missing id; otherwise navigates then calls onDone', () => {
    const graph = new MultiGraph();
    graph.addNode('c', { entityType: 'Contact' });
    graph.addNode('e-owned', { entityType: 'Email' });
    graph.addNode('e-orphan', { entityType: 'Email' });
    graph.addEdge('c', 'e-owned', { relationType: 'has_email' });
    const { result } = renderHook(() => useGraphNavigation(graph));
    const onDone = vi.fn();

    expect(
      result.current.navigateActionFor('e-orphan', 'Email')
    ).toBeUndefined();
    expect(
      result.current.navigateActionFor(undefined, 'Email')
    ).toBeUndefined();
    const action = result.current.navigateActionFor('e-owned', 'Email', onDone);
    act(() => action?.());

    expect(navigatedPaths()).toEqual(['/contacts/c']);
    expect(onDone).toHaveBeenCalledTimes(1);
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

  it('routes Email and Phone to their OWNING contact, not their own id (DW-244)', () => {
    const graph = new MultiGraph();
    graph.addNode('c-owner', { entityType: 'Contact' });
    graph.addNode('e-1', { entityType: 'Email' });
    graph.addNode('p-1', { entityType: 'Phone' });
    graph.addEdge('c-owner', 'e-1', { relationType: 'has_email' });
    graph.addEdge('c-owner', 'p-1', { relationType: 'has_phone' });
    const { result } = renderHook(() => useGraphNavigation(graph));

    const outcomes: boolean[] = [];
    act(() => {
      outcomes.push(result.current.navigateToEntity('e-1', 'Email'));
      outcomes.push(result.current.navigateToEntity('p-1', 'Phone'));
    });

    expect(outcomes).toEqual([true, true]);
    expect(navigatedPaths()).toEqual([
      '/contacts/c-owner',
      '/contacts/c-owner',
    ]);
  });

  it('does nothing for an orphan Email (no owner edge in the graph)', () => {
    const graph = new MultiGraph();
    graph.addNode('c-1', { entityType: 'Contact' });
    graph.addNode('e-1', { entityType: 'Email' });
    // An unrelated in-edge is not ownership.
    graph.addEdge('c-1', 'e-1', { relationType: 'related_to' });
    const { result } = renderHook(() => useGraphNavigation(graph));

    let navigated: boolean | undefined;
    act(() => {
      navigated = result.current.navigateToEntity('e-1', 'Email');
    });

    expect(navigated).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useUIStore.getState().viewMode).toBe('graph');
  });

  it('does nothing for an Email/Phone when no graph is available', () => {
    const { result } = renderHook(() => useGraphNavigation());

    let navigated: boolean | undefined;
    act(() => {
      navigated = result.current.navigateToEntity('p-1', 'Phone');
    });

    expect(navigated).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

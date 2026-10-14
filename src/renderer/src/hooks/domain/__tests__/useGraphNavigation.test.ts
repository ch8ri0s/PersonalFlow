/**
 * @vitest-environment happy-dom
 */
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useGraphNavigation — double-click navigation from the graph.
 *
 * Graph mode ignores the route (the shell's content slot renders the graph
 * while viewMode === 'graph'), so navigateToEntity must switch to classic view
 * before navigating or the URL changes invisibly. Types without a classic
 * detail page (Tag, Meeting, Note) must NOT navigate at all — their routes
 * don't exist and would land on NotFound.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

import { useGraphNavigation } from '../useGraphNavigation';
import { useUIStore } from '../../../stores/uiStore';

describe('useGraphNavigation.navigateToEntity', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    useUIStore.getState().switchToGraph('/contacts');
  });

  it('switches to classic view and navigates for a Company', () => {
    const { result } = renderHook(() => useGraphNavigation());

    let navigated: boolean | undefined;
    act(() => {
      navigated = result.current.navigateToEntity('co-1', 'Company');
    });

    expect(navigated).toBe(true);
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(mockNavigate).toHaveBeenCalledWith('/companies/co-1');
  });

  it('switches to classic view and navigates for a Contact', () => {
    const { result } = renderHook(() => useGraphNavigation());

    act(() => {
      result.current.navigateToEntity('c-1', 'Contact');
    });

    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(mockNavigate).toHaveBeenCalledWith('/contacts/c-1');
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

    expect(mockNavigate).toHaveBeenNthCalledWith(1, '/contacts/e-1');
    expect(mockNavigate).toHaveBeenNthCalledWith(2, '/contacts/p-1');
  });
});

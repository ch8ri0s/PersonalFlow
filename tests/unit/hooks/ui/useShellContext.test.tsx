// SPDX-License-Identifier: EUPL-1.2
/**
 * useShellContext — the shell's page context (Story 86.4, AD-112).
 *
 * Classic derives the page, the target entity and the active nav route from
 * the pathname; Graph mode reports `graph` and the selected node, and nothing
 * pathname-derived.
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  getShellContext,
  useShellContext,
} from '../../../../src/renderer/src/hooks/ui/useShellContext';
import type { ShellContext } from '../../../../src/renderer/src/hooks/ui/useShellContext';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../src/renderer/src/stores/ui/graphSlice';
import { getNavRoute } from '../../../../src/renderer/src/utils/routeMetadata';

describe('getShellContext — Classic', () => {
  it.each<[string, ShellContext]>([
    [
      '/contacts/42',
      {
        currentPage: 'contact-detail',
        selectedEntityId: '42',
        activeNavRoute: '/contacts',
      },
    ],
    [
      '/contacts',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        activeNavRoute: '/contacts',
      },
    ],
    [
      '/contacts/42/edit',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        activeNavRoute: '/contacts',
      },
    ],
    [
      '/contacts/new',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        activeNavRoute: '/contacts',
      },
    ],
    [
      '/companies',
      {
        currentPage: 'companies',
        selectedEntityId: null,
        activeNavRoute: '/companies',
      },
    ],
    [
      '/companies/c-9',
      {
        currentPage: 'companies',
        selectedEntityId: null,
        activeNavRoute: '/companies',
      },
    ],
    [
      '/organizations/o-1',
      {
        currentPage: 'companies',
        selectedEntityId: null,
        activeNavRoute: '/organizations',
      },
    ],
    [
      '/settings',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        activeNavRoute: '/settings',
      },
    ],
    [
      '/duplicates',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        activeNavRoute: '/duplicates',
      },
    ],
    [
      '/',
      {
        currentPage: 'dashboard',
        selectedEntityId: null,
        // Story 87.3: the index route renders Dashboard.
        activeNavRoute: '/dashboard',
      },
    ],
  ])('%s', (pathname, expected) => {
    expect(
      getShellContext({
        viewMode: 'classic',
        pathname,
        selectedNodeId: 'n7',
        nodeDetailOpen: true,
      })
    ).toEqual(expected);
  });
});

describe('getShellContext — Graph mode', () => {
  it('reports graph and the node whose detail is open, nothing from the pathname', () => {
    expect(
      getShellContext({
        viewMode: 'graph',
        pathname: '/contacts/42',
        selectedNodeId: 'n7',
        nodeDetailOpen: true,
      })
    ).toEqual({
      currentPage: 'graph',
      selectedEntityId: 'n7',
      activeNavRoute: null,
    });
  });

  it('has no selected entity while the node detail is closed (stale selectedNodeId)', () => {
    expect(
      getShellContext({
        viewMode: 'graph',
        pathname: '/contacts/42',
        selectedNodeId: 'n7',
        nodeDetailOpen: false,
      })
    ).toEqual({
      currentPage: 'graph',
      selectedEntityId: null,
      activeNavRoute: null,
    });
  });

  it('has no selected entity when no node is selected', () => {
    expect(
      getShellContext({
        viewMode: 'graph',
        pathname: '/contacts/42',
        selectedNodeId: null,
        nodeDetailOpen: false,
      })
    ).toEqual({
      currentPage: 'graph',
      selectedEntityId: null,
      activeNavRoute: null,
    });
  });
});

describe('getNavRoute', () => {
  it.each<[string, string | null]>([
    ['/contacts/42', '/contacts'],
    ['/contacts', '/contacts'],
    ['/contacts/', '/contacts'],
    ['/recheck-queue', '/recheck-queue'],
    ['/', '/dashboard'],
    ['/dashboard', '/dashboard'],
    ['', null],
  ])('%s → %s', (path, expected) => {
    expect(getNavRoute(path)).toBe(expected);
  });
});

describe('useShellContext', () => {
  const renderAt = (pathname: string) =>
    renderHook(() => useShellContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <MemoryRouter initialEntries={[pathname]}>{children}</MemoryRouter>
      ),
    });

  beforeEach(() => {
    useUIStore.setState({ viewMode: 'classic', graphMode: initialGraphMode });
  });

  it('Classic /contacts/42 → contact detail, contact 42, /contacts', () => {
    const { result } = renderAt('/contacts/42');

    expect(result.current).toEqual({
      currentPage: 'contact-detail',
      selectedEntityId: '42',
      activeNavRoute: '/contacts',
    });
  });

  it('Classic / → /dashboard, the page the index route renders (Story 87.3)', () => {
    const { result } = renderAt('/');

    expect(result.current.activeNavRoute).toBe('/dashboard');
  });

  it('Graph mode with node n7 opened on /contacts/42 → graph, n7, no nav route', () => {
    useUIStore.setState({ viewMode: 'graph' });
    useUIStore.getState().openNodeDetail('n7', 'Ada Lovelace', 'Contact');

    const { result } = renderAt('/contacts/42');

    expect(result.current).toEqual({
      currentPage: 'graph',
      selectedEntityId: 'n7',
      activeNavRoute: null,
    });
  });

  it('follows the node detail: open → n7, close → none', () => {
    useUIStore.setState({ viewMode: 'graph' });
    const { result } = renderAt('/contacts/42');
    expect(result.current.selectedEntityId).toBeNull();

    act(() => {
      useUIStore.getState().openNodeDetail('n7', 'Ada Lovelace', 'Contact');
    });
    expect(result.current.selectedEntityId).toBe('n7');

    act(() => {
      useUIStore.getState().closeNodeDetail();
    });
    expect(result.current.selectedEntityId).toBeNull();
  });

  it('a Graph → Classic → Graph round trip leaves no stale node selected', () => {
    useUIStore.setState({ viewMode: 'graph' });
    useUIStore.getState().openNodeDetail('n7', 'Ada Lovelace', 'Contact');
    const { result } = renderAt('/contacts/42');
    expect(result.current.selectedEntityId).toBe('n7');

    // Leave through navigateClassic() — the URL stays on /contacts/42. The
    // registered router stands in for AppRoutes'.
    const unregister = useUIStore.getState().registerClassicRouter({
      navigate: () => undefined,
      getPathname: () => '/contacts/42',
    });
    try {
      act(() => {
        useUIStore.getState().navigateClassic();
      });
    } finally {
      unregister();
    }
    // Classic reads the pathname: contact 42, not the graph node.
    expect(result.current).toEqual({
      currentPage: 'contact-detail',
      selectedEntityId: '42',
      activeNavRoute: '/contacts',
    });

    act(() => {
      useUIStore.getState().switchToGraph();
    });
    // navigateClassic closed the node detail but kept selectedNodeId.
    expect(useUIStore.getState().graphMode.selectedNodeId).toBe('n7');
    expect(result.current).toEqual({
      currentPage: 'graph',
      selectedEntityId: null,
      activeNavRoute: null,
    });
  });

  it('returns the same object while its inputs are unchanged', () => {
    const { result, rerender } = renderAt('/contacts/42');
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});

// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The Classic `/network` page wiring for the search box's Escape (DW-248).
 *
 * With a picked entity (selected, graph node focused) and a query, Escape in
 * the search box clears only the query and closes the results: the selected
 * entity is kept, the graph is not remounted (no `refresh()`), the graph's
 * own Escape leaves its focus alone, and the input keeps focus. The clear
 * button keeps its old behaviour (deselect + remount).
 *
 * The graph container is mocked: it counts mounts, fills the page's focus
 * seam and registers the real `useGraphEscape` with spies.
 */

import React, { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const { graph, mounts, bootstrapCalls } = vi.hoisted(() => ({
  graph: {
    clearIsolation: vi.fn(() => true),
    clearFocus: vi.fn(() => true),
    closeNodeDetail: vi.fn(() => true),
    focusEntity: vi.fn(),
  },
  mounts: { count: 0 },
  bootstrapCalls: [] as Array<string | null>,
}));

vi.mock('../../../src/renderer/src/hooks/domain/useNetworkSearch', () => ({
  useNetworkSearch: (query: string) => ({
    results: query
      ? [
          {
            entity: { id: 'e-nora', name: 'Nora', type: 'person' },
            bm25_rank: 1,
          },
        ]
      : [],
    isSearching: false,
    fallbackUsed: false,
    error: null,
  }),
}));

vi.mock('../../../src/renderer/src/pages/Network/useBootstrapEntity', () => ({
  useBootstrapEntity: ({
    selectedEntityId,
  }: {
    selectedEntityId: string | null;
  }) => {
    bootstrapCalls.push(selectedEntityId);
  },
}));

vi.mock('../../../src/renderer/src/pages/Network/NetworkHeader', () => ({
  NetworkHeader: () => null,
}));

vi.mock(
  '../../../src/renderer/src/pages/Network/NetworkGraphContainer',
  async () => {
    const { useGraphEscape } =
      await import('../../../src/renderer/src/components/RelationshipGraph/useGraphEscape');
    return {
      NetworkGraphContainer: ({
        graphFocusRef,
      }: {
        graphFocusRef: React.RefObject<unknown>;
      }) => {
        useEffect(() => {
          mounts.count += 1;
          graphFocusRef.current = {
            focusEntity: graph.focusEntity,
            isEntityVisible: () => true,
          };
        }, [graphFocusRef]);
        useGraphEscape({
          clearIsolation: graph.clearIsolation,
          clearFocus: graph.clearFocus,
          closeNodeDetail: graph.closeNodeDetail,
        });
        return <div data-testid="mock-network-graph" />;
      },
    };
  }
);

import Network from '../../../src/renderer/src/pages/Network';

/** Render the page, type a query and pick the result (selects + focuses). */
function renderWithPickedEntity(): HTMLInputElement {
  render(<Network />);
  const input = screen.getByTestId(
    'page-network-search-input'
  ) as HTMLInputElement;
  input.focus();
  fireEvent.change(input, { target: { value: 'nor' } });
  fireEvent.click(screen.getByText('Nora'));
  return input;
}

describe('Network page — Escape in the search box', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mounts.count = 0;
    bootstrapCalls.length = 0;
  });

  it('clears only the query: keeps the selection, does not remount the graph, keeps focus', () => {
    const input = renderWithPickedEntity();
    expect(graph.focusEntity).toHaveBeenCalledWith('e-nora');
    expect(bootstrapCalls.at(-1)).toBe('e-nora');
    expect(input.value).toBe('Nora');
    expect(mounts.count).toBe(1);
    input.focus();

    fireEvent.keyDown(input, { key: 'Escape', cancelable: true });

    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(bootstrapCalls.at(-1)).toBe('e-nora');
    expect(mounts.count).toBe(1);
    expect(screen.queryByText('Nora')).toBeNull();
    expect(graph.clearFocus).not.toHaveBeenCalled();
    expect(graph.clearIsolation).not.toHaveBeenCalled();
    expect(graph.closeNodeDetail).not.toHaveBeenCalled();
  });

  it('with results open and nothing picked, Escape closes the results and empties the query', () => {
    render(<Network />);
    const input = screen.getByTestId(
      'page-network-search-input'
    ) as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: 'nor' } });
    expect(screen.getByText('Nora')).toBeDefined();

    fireEvent.keyDown(input, { key: 'Escape', cancelable: true });

    expect(screen.queryByText('Nora')).toBeNull();
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(mounts.count).toBe(1);
  });

  it('the clear button still deselects and remounts the graph', () => {
    renderWithPickedEntity();

    fireEvent.click(screen.getByTestId('page-network-search-clear-button'));

    expect(bootstrapCalls.at(-1)).toBeNull();
    expect(mounts.count).toBe(2);
  });
});

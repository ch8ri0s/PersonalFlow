// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The Classic `/network` search box (DW-248): Escape with a query clears it
 * through `onClearQuery` (never `onClearSearch`, which deselects and remounts
 * the graph) and keeps focus in the input, and the graph's Escape (mounted
 * alongside, with a focused node) leaves the graph alone. An IME-cancelling
 * or held Escape leaves the query.
 * The clear button is named by `accessibility.clearSearch`, not the
 * placeholder.
 */

import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';

import { SearchInput } from '../../../src/renderer/src/pages/Network/components/SearchInput';
import { useGraphEscape } from '../../../src/renderer/src/components/RelationshipGraph/useGraphEscape';

const t = (key: string) => key;

function renderSearch(
  initialQuery: string,
  onClear = vi.fn(),
  onClearSearch = vi.fn()
) {
  const Host = () => {
    const [query, setQuery] = useState(initialQuery);
    return (
      <SearchInput
        searchQuery={query}
        onSearchChange={setQuery}
        onClearSearch={onClearSearch}
        onClearQuery={() => {
          onClear();
          setQuery('');
        }}
        searchResults={[]}
        showResults={false}
        searching={false}
        fallbackUsed={false}
        searchError={null}
        onPickEntity={vi.fn()}
        onSearchFocus={vi.fn()}
        tNetwork={t}
        t={t}
      />
    );
  };
  render(<Host />);
  return screen.getByTestId('page-network-search-input') as HTMLInputElement;
}

describe('Network SearchInput', () => {
  it('Escape with a query clears it, keeps focus in the input, and leaves the focused graph node alone', () => {
    const graph = {
      clearIsolation: vi.fn(() => true),
      clearFocus: vi.fn(() => true),
      closeNodeDetail: vi.fn(() => true),
    };
    renderHook(() => useGraphEscape(graph));
    const onClear = vi.fn();
    const onClearSearch = vi.fn();
    const input = renderSearch('nora', onClear, onClearSearch);
    input.focus();

    const notCancelled = fireEvent.keyDown(input, {
      key: 'Escape',
      cancelable: true,
    });

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onClearSearch).not.toHaveBeenCalled();
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(notCancelled).toBe(false);
    expect(graph.clearFocus).not.toHaveBeenCalled();
    expect(graph.clearIsolation).not.toHaveBeenCalled();
    expect(graph.closeNodeDetail).not.toHaveBeenCalled();
  });

  it('Escape with an empty query does nothing', () => {
    const onClear = vi.fn();
    const input = renderSearch('', onClear);
    input.focus();

    const notCancelled = fireEvent.keyDown(input, {
      key: 'Escape',
      cancelable: true,
    });

    expect(onClear).not.toHaveBeenCalled();
    expect(notCancelled).toBe(true);
  });

  it('an IME-composing Escape leaves the query', () => {
    const onClear = vi.fn();
    const input = renderSearch('nora', onClear);
    input.focus();

    fireEvent.keyDown(input, { key: 'Escape', isComposing: true });

    expect(onClear).not.toHaveBeenCalled();
    expect(input.value).toBe('nora');
  });

  it('a held (auto-repeated) Escape leaves the query', () => {
    const onClear = vi.fn();
    const input = renderSearch('nora', onClear);

    fireEvent.keyDown(input, { key: 'Escape', repeat: true });

    expect(onClear).not.toHaveBeenCalled();
  });

  it('the clear button still calls onClearSearch', () => {
    const onClear = vi.fn();
    const onClearSearch = vi.fn();
    renderSearch('nora', onClear, onClearSearch);

    fireEvent.click(screen.getByTestId('page-network-search-clear-button'));

    expect(onClearSearch).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();
  });

  it('other keys do not clear the query', () => {
    const onClear = vi.fn();
    const input = renderSearch('nora', onClear);

    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onClear).not.toHaveBeenCalled();
  });

  it('names the clear button with accessibility.clearSearch', () => {
    renderSearch('nora');

    expect(
      screen
        .getByTestId('page-network-search-clear-button')
        .getAttribute('aria-label')
    ).toBe('accessibility.clearSearch');
  });
});

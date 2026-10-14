// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * GraphSearchOverlay and the graph's one Escape handler (Story 86.10).
 *
 * The overlay's dialog carries `data-graph-overlay`, so the graph handler
 * does not yield to it, and it has no Escape of its own. With the handler
 * mounted the way Graph mode wires it (`onEscapeOverlays` closes the search),
 * Escape from its input closes the search alone: isolation, focus and node
 * detail are kept.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';

import { GraphSearchOverlay } from '../overlays/GraphSearchOverlay';
import { useGraphEscape } from '../../components/RelationshipGraph/useGraphEscape';
import { useUIStore } from '../../stores/uiStore';
import { initialGraphMode } from '../../stores/ui/graphSlice';

vi.mock('../../hooks', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => key }),
}));

vi.mock('../../hooks/domain/useContactTextSearch', () => ({
  useContactTextSearch: () => ({
    results: [],
    isSearching: false,
    setSearchQuery: vi.fn(),
    clearSearch: vi.fn(),
  }),
}));

/** The graph clears, plus Graph mode's `onEscapeOverlays`. */
function mountGraphEscape() {
  const clears = {
    clearIsolation: vi.fn(() => true),
    clearFocus: vi.fn(() => true),
    closeNodeDetail: vi.fn(() => true),
  };
  const onEscapeOverlays = () => {
    if (!useUIStore.getState().graphMode.searchOverlayOpen) return false;
    useUIStore.getState().closeGraphSearch();
    return true;
  };
  renderHook(() => useGraphEscape({ ...clears, onEscapeOverlays }));
  return clears;
}

describe('GraphSearchOverlay — Escape (Story 86.10)', () => {
  beforeEach(() => {
    act(() => {
      useUIStore.setState({
        graphMode: { ...initialGraphMode, searchOverlayOpen: true },
      });
    });
  });

  afterEach(() => {
    act(() => {
      useUIStore.setState({ graphMode: initialGraphMode });
    });
  });

  it('marks its root and its dialog as graph overlays', () => {
    render(<GraphSearchOverlay />);

    const dialog = screen.getByRole('dialog');
    expect(dialog.hasAttribute('data-graph-overlay')).toBe(true);
    expect(dialog.parentElement?.hasAttribute('data-graph-overlay')).toBe(true);
  });

  it('has no Escape of its own', () => {
    render(<GraphSearchOverlay />);

    const notCancelled = fireEvent.keyDown(
      screen.getByTestId('graph-search-input'),
      { key: 'Escape', cancelable: true }
    );

    expect(notCancelled).toBe(true);
    expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(true);
  });

  it('Escape from its input closes only the search', () => {
    const clears = mountGraphEscape();
    render(<GraphSearchOverlay />);
    const input = screen.getByTestId('graph-search-input');
    expect(document.activeElement).toBe(input);

    let notCancelled = true;
    act(() => {
      notCancelled = fireEvent.keyDown(input, {
        key: 'Escape',
        cancelable: true,
      });
    });

    expect(notCancelled).toBe(false);
    expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(false);
    expect(clears.clearIsolation).not.toHaveBeenCalled();
    expect(clears.clearFocus).not.toHaveBeenCalled();
    expect(clears.closeNodeDetail).not.toHaveBeenCalled();
  });
});

describe('GraphSearchOverlay — backdrop click', () => {
  beforeEach(() => {
    act(() => {
      useUIStore.setState({
        graphMode: { ...initialGraphMode, searchOverlayOpen: true },
      });
    });
  });

  afterEach(() => {
    act(() => {
      useUIStore.setState({ graphMode: initialGraphMode });
    });
  });

  it('closes on a click on the backdrop itself', () => {
    render(<GraphSearchOverlay />);

    const backdrop = screen.getByRole('dialog').parentElement as HTMLElement;
    fireEvent.click(backdrop);

    expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(false);
  });

  it('stays open on a click inside the dialog', () => {
    render(<GraphSearchOverlay />);

    fireEvent.click(screen.getByRole('dialog'));
    fireEvent.click(screen.getByTestId('graph-search-input'));

    expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(true);
  });
});
